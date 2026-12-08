import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../../trpc";
import { cloneVoiceSpeech } from "@/lib/modal";
import { uploadToR2, deleteFromR2 } from "@/lib/r2";
import { generateSpeechLocal } from "@/lib/tts-local";
import { applyVoiceEffects, mp3DurationSeconds, resolveStyle, shapeTextForEmotion } from "@/lib/audio-effects";
import { loadVoiceSample } from "@/lib/voice-sample";
import fs from "fs";
import path from "path";

function isR2Configured(): boolean {
  return !!process.env.CLOUDFLARE_R2_BUCKET && !!process.env.CLOUDFLARE_R2_ACCOUNT_ID;
}

/**
 * Translates text with Google Translate. Also returns a Latin-script romanization
 * (e.g. Hindi -> "namaste") because the cloning model reads Latin letters best.
 */
async function translate(text: string, lang: string): Promise<{ text: string; romanized?: string }> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Translation failed (${response.status})`);

  const data = (await response.json()) as unknown[][];
  const rows = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
  const translated = rows
    .map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
    .join("")
    .trim();
  // The romanization row looks like [null, null, "romanized target", ...]
  const romanRow = rows.find((row) => Array.isArray(row) && row[0] == null && typeof row[2] === "string");
  const romanized = romanRow ? String(romanRow[2]).trim() : undefined;

  return { text: translated || text, romanized: romanized || undefined };
}

export const ttsRouter = router({
  generateSpeech: protectedProcedure
    .input(
      z.object({
        text: z.string().min(1),
        voiceId: z.string(),
        exaggeration: z.number().min(0).max(1).default(0.5),
        targetLang: z.string().optional(),
        tone: z.string().optional(),
        emotion: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { text, voiceId, exaggeration, targetLang, tone, emotion } = input;
      const user = ctx.dbUser;

      // 1. Enforce plan character and usage limits (FREE: 500 chars & 10 runs, PRO: 5000 chars & unlimited)
      const maxChars = user.plan === "PRO" ? 5000 : 500;
      if (text.length > maxChars) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Text length exceeds maximum allowed for your plan (${maxChars} characters).`,
        });
      }

      if (user.plan === "FREE" && user.usageCount >= 10) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "You have reached the free tier limit of 10 generations. Please upgrade to Pro for unlimited generations.",
        });
      }

      // 2. Verify the selected voice exists and belongs to the system or current user
      const voice = await ctx.prisma.voice.findUnique({
        where: { id: voiceId },
      });

      if (!voice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Voice not found.",
        });
      }

      if (!voice.isSystem && voice.userId !== user.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You do not have access to this voice.",
        });
      }

      const lang = targetLang || "en";
      const selectedTone = tone || "podcast";
      const selectedEmotion = emotion || "cheerful";
      const isClonedVoice = !voice.isSystem;

      try {
        // 3. Translate when a non-English language is chosen
        let spokenText = text;
        let cloneText = text;
        if (lang !== "en") {
          const result = await translate(text, lang);
          spokenText = result.text;
          cloneText = result.romanized ?? result.text;
        }

        // 4. Synthesize the audio (always returns an MP3 with emotion + tone effects)
        let audioBuffer: Buffer;
        if (isClonedVoice) {
          // CLONED VOICE: Chatterbox speaks in the user's own recorded voice.
          // No computer-voice fallback - if cloning fails, the user gets a clear error.
          if (!voice.r2Key) throw new Error("This cloned voice has no recording attached. Please re-create it.");
          const sample = await loadVoiceSample(voice.r2Key);
          const style = resolveStyle(selectedEmotion, selectedTone, exaggeration);
          const clips = await cloneVoiceSpeech(
            shapeTextForEmotion(cloneText, selectedEmotion, exaggeration),
            sample.toString("base64"),
            style.chatterboxExaggeration
          );
          audioBuffer = await applyVoiceEffects(clips, {
            emotion: selectedEmotion,
            tone: selectedTone,
            exaggeration,
            shiftPitchAndTempo: true,
          });
        } else {
          // LIBRARY VOICE: one of the 20 built-in neural speakers.
          audioBuffer = await generateSpeechLocal(spokenText, voice.name, exaggeration, selectedTone, lang, selectedEmotion);
        }

        // 5. Store the MP3 (Cloudflare R2 if configured, otherwise public/generations/)
        const generationId = crypto.randomUUID();
        const finalR2Key = `generations/${user.id}/${generationId}.mp3`;
        let audioUrl = `/api/audio/${finalR2Key}`;
        if (isR2Configured()) {
          audioUrl = await uploadToR2(finalR2Key, audioBuffer, "audio/mpeg");
        } else {
          const filePath = path.join(process.cwd(), "public", finalR2Key);
          fs.mkdirSync(path.dirname(filePath), { recursive: true });
          fs.writeFileSync(filePath, audioBuffer);
        }
        const duration = mp3DurationSeconds(audioBuffer);
        const translatedText = spokenText;

        // 6. Save database record and increment usage count
        const generation = await ctx.prisma.generation.create({
          data: {
            id: generationId,
            userId: user.id,
            text: translatedText,
            voiceId,
            r2Key: finalR2Key,
            duration,
            targetLang: lang,
            tone: selectedTone,
            emotion: selectedEmotion,
          },
        });

        await ctx.prisma.user.update({
          where: { id: user.id },
          data: {
            usageCount: { increment: 1 },
          },
        });

        return {
          ...generation,
          url: audioUrl,
        };
      } catch (error: unknown) {
        console.error("Speech generation error:", error);
        const message =
          error instanceof Error
            ? error.message
            : "Failed to generate speech. Please try again later.";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message,
        });
      }
    }),

  getGenerations: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.generation.findMany({
      where: { userId: ctx.dbUser.id },
      orderBy: { createdAt: "desc" },
      include: {
        voice: true,
      },
    });
  }),

  deleteGeneration: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const generation = await ctx.prisma.generation.findUnique({
        where: { id: input.id },
      });

      if (!generation) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Generation not found.",
        });
      }

      if (generation.userId !== ctx.dbUser.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You do not have permission to delete this generation.",
        });
      }

      try {
        if (generation.r2Key) {
          if (isR2Configured() && generation.r2Key.startsWith("generations/")) {
            await deleteFromR2(generation.r2Key);
          } else {
            const localPath = path.join(process.cwd(), "public", generation.r2Key);
            if (fs.existsSync(localPath)) {
              fs.unlinkSync(localPath);
            }
          }
        }

        await ctx.prisma.generation.delete({
          where: { id: input.id },
        });

        return { success: true };
      } catch (error) {
        console.error("Error deleting generation:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete generation.",
        });
      }
    }),
});
