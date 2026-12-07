import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../../trpc";
import { generateSpeechGoogleTranslate } from "@/lib/tts-local";

export const translationRouter = router({
  // Translate text from sourceLang to targetLang via Google Translate API.
  translateText: protectedProcedure
    .input(
      z.object({
        text: z.string().min(1),
        sourceLang: z.string().default("auto"),
        targetLang: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      const { text, sourceLang, targetLang } = input;
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(text)}`;
        const response = await fetch(url);

        if (!response.ok) {
          throw new Error(`Translation API returned status: ${response.status}`);
        }

        const data = (await response.json()) as unknown[][];
        if (!data || !Array.isArray(data[0])) {
          throw new Error("Invalid response format from translation service");
        }

        const translatedText = data[0]
          .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
          .join("");
        return { translatedText };
      } catch (error: unknown) {
        console.error("Translation API fetch error:", error);
        const message =
          error instanceof Error
            ? error.message
            : "Failed to translate text. Please try again.";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message,
        });
      }
    }),

  // Synthesize translated text into MP3 audio with native language accent.
  speakTranslation: protectedProcedure
    .input(
      z.object({
        text: z.string().min(1).max(2000),
        lang: z.string().min(1),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const buffer = await generateSpeechGoogleTranslate(input.text, input.lang);
        return {
          audioBase64: buffer.toString("base64"),
          mimeType: "audio/mpeg",
        };
      } catch (error: unknown) {
        console.error("Translation TTS error:", error);
        const message =
          error instanceof Error ? error.message : "Failed to synthesize translated audio.";
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message,
        });
      }
    }),

  // Persist translation pair in PostgreSQL history.
  createTranslation: protectedProcedure
    .input(
      z.object({
        sourceText: z.string().min(1),
        sourceLang: z.string(),
        targetText: z.string().min(1),
        targetLang: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { sourceText, sourceLang, targetText, targetLang } = input;
      try {
        return await ctx.prisma.translation.create({
          data: {
            userId: ctx.dbUser.id,
            sourceText,
            sourceLang,
            targetText,
            targetLang,
          },
        });
      } catch (error: unknown) {
        console.error("Error creating database translation record:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to save translation record to database.",
        });
      }
    }),

  getTranslations: protectedProcedure.query(async ({ ctx }) => {
    try {
      return await ctx.prisma.translation.findMany({
        where: { userId: ctx.dbUser.id },
        orderBy: { createdAt: "desc" },
      });
    } catch (error) {
      console.error("Error fetching translations:", error);
      return [];
    }
  }),

  deleteTranslation: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const { id } = input;

      const translation = await ctx.prisma.translation.findUnique({
        where: { id },
      });

      if (!translation) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Translation record not found.",
        });
      }

      if (translation.userId !== ctx.dbUser.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You do not have access to this translation.",
        });
      }

      try {
        await ctx.prisma.translation.delete({
          where: { id },
        });
        return { success: true };
      } catch (error) {
        console.error("Error deleting translation record:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete translation.",
        });
      }
    }),
});
