/**
 * Loads a user's uploaded/recorded voice sample (from Cloudflare R2 or local disk)
 * and cleans it up so the cloning model gets clear reference audio.
 */
import fs from "fs";
import path from "path";
import { getR2FileBuffer } from "./r2";
import { prepareVoiceSample } from "./audio-effects";

function isR2Configured(): boolean {
  return !!process.env.CLOUDFLARE_R2_BUCKET && !!process.env.CLOUDFLARE_R2_ACCOUNT_ID;
}

/** Path where the local upload route stores voice samples. */
export function localVoicePath(r2Key: string): string {
  return path.join(process.cwd(), "public", "demo-voices", r2Key);
}

async function readRawSample(r2Key: string): Promise<Buffer> {
  if (isR2Configured()) return getR2FileBuffer(r2Key);

  const filePath = localVoicePath(r2Key);
  if (!fs.existsSync(filePath)) {
    throw new Error("The recording for this cloned voice was not found. Please delete it and clone it again.");
  }
  return fs.readFileSync(filePath);
}

/** Returns a clean 24 kHz mono WAV of the voice sample, ready for cloning. */
export async function loadVoiceSample(r2Key: string): Promise<Buffer> {
  return prepareVoiceSample(await readRawSample(r2Key));
}
