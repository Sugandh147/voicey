import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../../trpc";
import { deleteFromR2, getPresignedUploadUrl } from "@/lib/r2";
import { loadVoiceSample, localVoicePath } from "@/lib/voice-sample";
import fs from "fs";

// 20 built-in system voices auto-seeded if the database starts empty.
const SYSTEM_VOICE_NAMES = [
  "Adam", "Emily", "Rachel", "Dom", "Bella",
  "Antoni", "Sarah", "Michael", "Nicole", "George",
  "Freya", "Marcus", "Sophie", "Daniel", "Clara",
  "James", "Arthur", "Lily", "Liam", "Grace",
];

const ALLOWED_EXTENSIONS = new Set(["wav", "mp3", "webm", "ogg", "m4a"]);

function isR2Configured(): boolean {
  return !!process.env.CLOUDFLARE_R2_BUCKET && !!process.env.CLOUDFLARE_R2_ACCOUNT_ID;
}

export const voicesRouter = router({
  // Return all system preset voices plus the signed-in user's cloned voices.
  getVoices: protectedProcedure.query(async ({ ctx }) => {
    const queryVoices = () =>
      ctx.prisma.voice.findMany({
        where: {
          OR: [{ isSystem: true }, { userId: ctx.dbUser.id }],
        },
        orderBy: [{ isSystem: "desc" }, { createdAt: "desc" }],
      });

    const voices = await queryVoices();
    const hasSystemVoices = voices.some((v) => v.isSystem);

    if (!hasSystemVoices) {
      await Promise.all(
        SYSTEM_VOICE_NAMES.map((name) => {
          const id = `system-${name.toLowerCase()}`;
          return ctx.prisma.voice.upsert({
            where: { id },
            update: { name, isSystem: true, r2Key: null },
            create: { id, name, isSystem: true, r2Key: null },
          });
        })
      );
      return queryVoices();
    }

    return voices;
  }),

  // Step 1 of cloning: issue a presigned R2 upload URL (or local /api/mock-upload URL).
  getPresignedUploadUrl: protectedProcedure
    .input(
      z.object({
        filename: z.string(),
        contentType: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { filename, contentType } = input;

      if (!contentType.startsWith("audio/")) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only audio files are allowed.",
        });
      }

      const rawExt = filename.split(".").pop()?.toLowerCase() || "wav";
      const fileExtension = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : "wav";
      const randomId = crypto.randomUUID();
      const r2Key = `voices/${ctx.dbUser.id}/${randomId}.${fileExtension}`;

      if (!isR2Configured()) {
        return {
          uploadUrl: `/api/mock-upload?key=${encodeURIComponent(r2Key)}`,
          r2Key,
        };
      }

      try {
        const uploadUrl = await getPresignedUploadUrl(r2Key, contentType);
        return {
          uploadUrl,
          r2Key,
        };
      } catch (error) {
        console.error("Error generating presigned URL:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to generate file upload link.",
        });
      }
    }),

  // Step 2 of cloning: store the uploaded voice record in PostgreSQL.
  createVoice: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(50),
        r2Key: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { name, r2Key } = input;

      const expectedPrefix = `voices/${ctx.dbUser.id}/`;
      if (!r2Key.startsWith(expectedPrefix)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Unauthorized key access. The key does not belong to your account.",
        });
      }

      try {
        // Make sure the uploaded recording is real, audible speech before saving it.
        await loadVoiceSample(r2Key);
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: error instanceof Error ? error.message : "Could not read the voice recording.",
        });
      }

      try {
        return await ctx.prisma.voice.create({
          data: {
            userId: ctx.dbUser.id,
            name: name.trim(),
            r2Key,
            isSystem: false,
          },
        });
      } catch (error) {
        console.error("Error creating voice in DB:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to save voice to library.",
        });
      }
    }),

  // Delete a user-owned cloned voice from storage and PostgreSQL.
  deleteVoice: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const { id } = input;

      const voice = await ctx.prisma.voice.findUnique({
        where: { id },
      });

      if (!voice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Voice not found.",
        });
      }

      if (voice.isSystem || voice.userId !== ctx.dbUser.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You do not have permission to delete this voice.",
        });
      }

      try {
        if (voice.r2Key) {
          if (isR2Configured()) {
            await deleteFromR2(voice.r2Key);
          } else if (fs.existsSync(localVoicePath(voice.r2Key))) {
            fs.unlinkSync(localVoicePath(voice.r2Key));
          }
        }

        await ctx.prisma.voice.delete({
          where: { id },
        });

        return { success: true };
      } catch (error) {
        console.error("Error deleting voice:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete voice.",
        });
      }
    }),
});
