import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../../trpc";
import { generateSpeechFromModal } from "@/lib/modal";
import { uploadToR2, deleteFromR2, getPresignedDownloadUrl } from "@/lib/r2";
import { generateSpeechLocal } from "@/lib/tts-local";
import { applyEmotionToneDspToWav } from "@/lib/wav-dsp";
import fs from "fs";
import path from "path";

function isR2Configured(): boolean {
  return !!process.env.CLOUDFLARE_R2_BUCKET && !!process.env.CLOUDFLARE_R2_ACCOUNT_ID;
}

// Loads a locally stored custom voice sample as Base64 so the remote Modal GPU can clone it.
function loadLocalVoiceSampleBase64(r2Key: string): string | undefined {
  const candidates = [
    path.join(process.cwd(), "public", "demo-voices", r2Key),
    path.join(process.cwd(), "public", "demo-voices", `${r2Key}.wav`),
    path.join(process.cwd(), "public", "demo-voices", `${r2Key.replace(/\.wav$/i, "")}.wav`),
    path.join(process.cwd(), "public", r2Key),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath).toString("base64");
    }
  }
  return undefined;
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

      // 3. Translate input text when a non-English target language is chosen
      const lang = targetLang || "en";
      let translatedText = text;
      if (lang !== "en") {
        try {
          const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
          const response = await fetch(url);
          if (response.ok) {
            const data = (await response.json()) as unknown[][];
            if (data && Array.isArray(data[0])) {
              const joined = data[0]
                .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
                .join("")
                .trim();
              if (joined) translatedText = joined;
            }
          }
        } catch (error) {
          console.error("Translation helper failed in generateSpeech:", error);
        }
      }

      // 4. Resolve voice sample source (R2 presigned URL or local Base64) for custom cloned voices
      const hasModal = !!process.env.MODAL_GENERATION_URL;
      const hasR2 = isR2Configured();
      const isEnglish = lang === "en" || lang.startsWith("en-");
      const isCustomClonedVoice = !voice.isSystem && !!voice.r2Key;

      let voiceSampleUrl: string | undefined;
      let voiceSampleBase64: string | undefined;

      if (voice.r2Key) {
        if (hasR2 && !voice.r2Key.startsWith("demo-voice-key-")) {
          voiceSampleUrl = await getPresignedDownloadUrl(voice.r2Key);
        } else {
          try {
            voiceSampleBase64 = loadLocalVoiceSampleBase64(voice.r2Key);
          } catch (e) {
            console.error("Failed to load local voice file to Base64:", e);
          }
        }
      }

      try {
        const generationId = crypto.randomUUID();
        let finalR2Key = `demo-generations/${generationId}.mp3`;
        let audioUrl = `/api/audio/${finalR2Key}`;
        let duration = 5.0;
        let usedModal = false;

        // Use Modal GPU zero-shot cloning for custom cloned voices in English,
        // then shape the returned WAV with emotion, tone, and exaggeration DSP.
        if (hasModal && isEnglish && isCustomClonedVoice && (voiceSampleUrl || voiceSampleBase64)) {
          try {
            const rawWav = await generateSpeechFromModal(
              translatedText,
              voiceSampleUrl,
              voiceSampleBase64,
              exaggeration,
              emotion,
              tone,
              voice.name
            );
            const audioBuffer = applyEmotionToneDspToWav(
              rawWav,
              emotion || "cheerful",
              tone || "podcast",
              exaggeration
            );

            finalR2Key = `generations/${user.id}/${generationId}.wav`;
            if (hasR2) {
              audioUrl = await uploadToR2(finalR2Key, audioBuffer, "audio/wav");
            } else {
              const dir = path.join(process.cwd(), "public", "generations", user.id);
              if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
              }
              fs.writeFileSync(path.join(dir, `${generationId}.wav`), audioBuffer);
              audioUrl = `/api/audio/${finalR2Key}`;
            }

            duration = Math.max(1.0, Math.round((audioBuffer.length / 48000) * 10) / 10);
            usedModal = true;
          } catch (modalError) {
            console.warn("Modal GPU generation failed, falling back to local neural TTS:", modalError);
          }
        }

        // System library voices (20 distinct neural personas) and multilingual speech
        if (!usedModal) {
          const localTtsResult = await generateSpeechLocal(
            translatedText,
            voice.name,
            exaggeration,
            tone || "podcast",
            lang,
            emotion || "cheerful"
          );

          const ext = localTtsResult.format === "wav" ? "wav" : "mp3";
          finalR2Key = `demo-generations/${generationId}.${ext}`;
          const dir = path.join(process.cwd(), "public", "demo-generations");
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
          fs.writeFileSync(path.join(dir, `${generationId}.${ext}`), localTtsResult.buffer);

          audioUrl = `/api/audio/${finalR2Key}`;
          const wordCount = translatedText.split(/\s+/).filter(Boolean).length;
          duration = Math.max(1.5, Math.round((wordCount / 2.5) * 10) / 10);
        }

        // 5. Save database record and increment usage count
        const generation = await ctx.prisma.generation.create({
          data: {
            id: generationId,
            userId: user.id,
            text: translatedText,
            voiceId,
            r2Key: finalR2Key,
            duration,
            targetLang: lang,
            tone: tone || "podcast",
            emotion: emotion || "cheerful",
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
