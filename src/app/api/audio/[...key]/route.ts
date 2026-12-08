/**
 * Authenticated audio streaming & download endpoint (/api/audio/[...key]).
 * Serves files from Cloudflare R2 or local public/ storage and regenerates missing tracks if needed.
 */
import { NextRequest } from "next/server";
import { getR2FileBuffer } from "@/lib/r2";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { generateSpeechLocal } from "@/lib/tts-local";
import fs from "fs";
import path from "path";

function isR2Configured(): boolean {
  return !!process.env.CLOUDFLARE_R2_BUCKET && !!process.env.CLOUDFLARE_R2_ACCOUNT_ID;
}

function detectAudioContentType(filePath: string, buffer: Buffer): string {
  if (buffer.slice(0, 4).toString("ascii") === "RIFF") return "audio/wav";
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".webm") return "audio/webm";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".m4a") return "audio/mp4";
  return "audio/wav";
}

function buildHeaders(contentType: string, filename: string, download: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
  };
  if (download) {
    headers["Content-Disposition"] = `attachment; filename="${filename}"`;
  }
  return headers;
}

async function regenerateMissingGenerationAudio(generationId: string, targetPath: string): Promise<boolean> {
  try {
    const gen = await prisma.generation.findUnique({
      where: { id: generationId },
      include: { voice: true },
    });
    // Only library voices can be re-synthesized; cloned audio must never be replaced by a computer voice.
    if (!gen || !gen.voice?.isSystem) return false;

    const buffer = await generateSpeechLocal(
      gen.text,
      gen.voice.name,
      0.5,
      gen.tone || "podcast",
      gen.targetLang || "en",
      gen.emotion || "cheerful"
    );

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buffer);
    return true;
  } catch (err) {
    console.error("Failed to dynamically regenerate missing audio file:", err);
    return false;
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const authSession = await auth();
  const clerkUserId = authSession.userId;
  if (!clerkUserId) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { key } = await params;
  const r2Key = key.join("/");
  if (!r2Key || r2Key.includes("..")) {
    return new Response("Invalid audio key", { status: 400 });
  }

  const download = req.nextUrl.searchParams.get("download") === "true";
  const filename = r2Key.split("/").pop() || "audio.wav";

  try {
    const isVoicePath = r2Key.startsWith("voices/");
    const isGenPath = r2Key.startsWith("generations/");
    const isDemoGenPath = r2Key.startsWith("demo-generations/");

    if (isVoicePath || isGenPath) {
      const dbUser = await prisma.user.findUnique({
        where: { clerkId: clerkUserId },
      });

      if (!dbUser) {
        return new Response("User not found", { status: 404 });
      }

      const ownerId = r2Key.split("/")[1];
      if (ownerId && ownerId !== dbUser.id) {
        const systemVoice = await prisma.voice.findFirst({
          where: { r2Key, isSystem: true },
        });
        if (!systemVoice) {
          return new Response("Unauthorized file access", { status: 403 });
        }
      }
    }

    if (r2Key.startsWith("demo-voice-key-")) {
      const filePath = path.join(process.cwd(), "public", "demo-voices", `${r2Key}.wav`);
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        return new Response(new Uint8Array(buf), {
          headers: buildHeaders("audio/wav", filename, download),
        });
      }
      return new Response("Audio file not found", { status: 404 });
    }

    if (isR2Configured() && !isDemoGenPath) {
      try {
        const fileBuffer = await getR2FileBuffer(r2Key);
        return new Response(new Uint8Array(fileBuffer), {
          headers: buildHeaders(detectAudioContentType(r2Key, fileBuffer), filename, download),
        });
      } catch (r2Error) {
        console.warn("R2 fetch failed, checking local fallback:", r2Error);
      }
    }

    const candidates = [
      path.join(process.cwd(), "public", r2Key),
      path.join(process.cwd(), "public", "demo-voices", r2Key),
      path.join(process.cwd(), "public", "demo-voices", `${r2Key.replace(/\.wav$/i, "")}.wav`),
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const fileBuffer = fs.readFileSync(candidate);
        return new Response(new Uint8Array(fileBuffer), {
          headers: buildHeaders(detectAudioContentType(candidate, fileBuffer), filename, download),
        });
      }
    }

    // Dynamically regenerate missing generation audio from DB metadata
    if (isDemoGenPath || isGenPath) {
      const generationId = path.basename(r2Key, path.extname(r2Key));
      const fallbackLocalPath = path.join(process.cwd(), "public", r2Key);
      if (generationId && (await regenerateMissingGenerationAudio(generationId, fallbackLocalPath))) {
        const fileBuffer = fs.readFileSync(fallbackLocalPath);
        return new Response(new Uint8Array(fileBuffer), {
          headers: buildHeaders(detectAudioContentType(fallbackLocalPath, fileBuffer), filename, download),
        });
      }
    }

    return new Response("Audio file not found", { status: 404 });
  } catch (error) {
    console.error("Audio proxy file fetch error:", error);
    return new Response("Audio file not found", { status: 404 });
  }
}
