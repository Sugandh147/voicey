/**
 * Audio effects engine (runs ffmpeg on the server).
 *
 * Every emotion and tone is described by a small "style" below:
 *   - pitchSemitones / tempo  -> how high/fast the voice sounds
 *   - filters                 -> real audio effects (whisper, vibrato, reverb, EQ, compression)
 *   - chatterboxExaggeration  -> native emotion strength sent to the Chatterbox cloning model
 *
 * The Exaggeration slider (0..1) scales all of these, so 0 = very subtle and 1 = extreme.
 */
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import ffmpegStatic from "ffmpeg-static";

type FilterBuilder = (k: number) => string[];

interface EmotionStyle {
  pitchSemitones: number;
  tempo: number;
  chatterboxExaggeration: number;
  loudness: number; // target loudness in LUFS (whispering is quieter)
  filters: FilterBuilder;
}

// Real "whisper" effect: keeps the spectrum but randomises the phase, removing the voiced buzz.
const WHISPER_FILTER =
  "afftfilt=real='hypot(re,im)*cos((random(0)*2-1)*2*3.14)':imag='hypot(re,im)*sin((random(1)*2-1)*2*3.14)':win_size=512:overlap=0.75";

export const EMOTION_STYLES: Record<string, EmotionStyle> = {
  cheerful: {
    pitchSemitones: 2.5, tempo: 1.1, chatterboxExaggeration: 0.8, loudness: -15,
    filters: (k) => [`treble=g=${(3 * k).toFixed(1)}:f=3500`],
  },
  serious: {
    pitchSemitones: -2, tempo: 0.88, chatterboxExaggeration: 0.35, loudness: -17,
    filters: (k) => [`bass=g=${(3 * k).toFixed(1)}:f=180`, "treble=g=-2:f=4000", "acompressor=threshold=-20dB:ratio=3"],
  },
  monotone: {
    pitchSemitones: -0.5, tempo: 0.94, chatterboxExaggeration: 0.25, loudness: -18,
    filters: () => ["acompressor=threshold=-28dB:ratio=10:attack=5:release=50", "lowpass=f=5000"],
  },
  fully_expressive: {
    pitchSemitones: 3.5, tempo: 1.15, chatterboxExaggeration: 1.2, loudness: -14,
    filters: (k) => [`treble=g=${(3 * k).toFixed(1)}:f=3000`, `bass=g=${(2 * k).toFixed(1)}:f=150`],
  },
  melodious: {
    pitchSemitones: 1.5, tempo: 0.9, chatterboxExaggeration: 0.7, loudness: -16,
    filters: (k) => [
      "chorus=0.6:0.9:50|60:0.3|0.25:0.25|0.3:2|1.5",
      `aecho=0.8:0.7:40|80:${(0.25 * k).toFixed(2)}|${(0.15 * k).toFixed(2)}`,
    ],
  },
  whispering: {
    pitchSemitones: 0, tempo: 0.88, chatterboxExaggeration: 0.3, loudness: -24,
    filters: () => [WHISPER_FILTER, "highpass=f=350", "lowpass=f=7500"],
  },
  singing: {
    pitchSemitones: 2, tempo: 0.85, chatterboxExaggeration: 1.0, loudness: -15,
    filters: (k) => [
      `vibrato=f=5.5:d=${Math.min(0.9, 0.35 * k).toFixed(2)}`,
      `aecho=0.8:0.85:60|120:${(0.3 * k).toFixed(2)}|${(0.2 * k).toFixed(2)}`,
    ],
  },
  deep: {
    pitchSemitones: -4, tempo: 0.88, chatterboxExaggeration: 0.45, loudness: -16,
    filters: (k) => [`bass=g=${(6 * k).toFixed(1)}:f=110`, "lowpass=f=6500"],
  },
};

export const TONE_STYLES: Record<string, { tempo: number; filters: FilterBuilder }> = {
  // Close-mic radio sound: presence boost + compression
  podcast: {
    tempo: 1.05,
    filters: () => ["highpass=f=80", "equalizer=f=3000:t=q:w=1:g=3", "acompressor=threshold=-18dB:ratio=3:makeup=2"],
  },
  // Big trailer sound: bass boost + hall reverb
  cinematic: {
    tempo: 0.92,
    filters: (k) => ["bass=g=3:f=90", `aecho=0.8:0.88:90|180:${(0.3 * k).toFixed(2)}|${(0.18 * k).toFixed(2)}`],
  },
  // Warm narrator in a small room
  documentary: {
    tempo: 0.96,
    filters: () => ["equalizer=f=250:t=q:w=1:g=2", "aecho=0.8:0.5:25:0.12"],
  },
  // Dry and natural
  conversational: { tempo: 1.0, filters: () => [] },
};

/** Converts the 0..1 exaggeration slider into an effect intensity (0.2x .. 1.8x). */
function intensity(exaggeration: number): number {
  return 0.2 + Math.max(0, Math.min(1, exaggeration)) * 1.6;
}

/** Combines emotion + tone + exaggeration into concrete numbers. */
export function resolveStyle(emotion: string, tone: string, exaggeration: number) {
  const emo = EMOTION_STYLES[emotion] ?? EMOTION_STYLES.cheerful;
  const tn = TONE_STYLES[tone] ?? TONE_STYLES.podcast;
  const k = intensity(exaggeration);

  const tempo = (1 + (emo.tempo - 1) * k) * tn.tempo;
  return {
    k,
    emotion: emo,
    pitchSemitones: emo.pitchSemitones * k,
    tempo: Math.max(0.6, Math.min(1.6, tempo)),
    chatterboxExaggeration: Math.max(0.25, Math.min(1.5, emo.chatterboxExaggeration + (exaggeration - 0.5) * 0.6)),
    filters: [...emo.filters(k), ...tn.filters(k)],
  };
}

/** Punctuation strongly changes how neural voices deliver a line, so we shape it per emotion. */
export function shapeTextForEmotion(text: string, emotion: string, exaggeration: number): string {
  let out = text.trim();
  switch (emotion) {
    case "cheerful":
    case "fully_expressive":
      out = out.replace(/\.(\s|$)/g, "!$1");
      if (emotion === "fully_expressive" || exaggeration > 0.7) out = out.replace(/,\s+/g, "! ");
      break;
    case "serious":
    case "deep":
      out = out.replace(/!+/g, ".");
      break;
    case "monotone":
      out = out.replace(/[!?]+/g, ".").replace(/[,;:]+/g, "");
      break;
    case "whispering":
    case "melodious":
      out = out.replace(/,\s+/g, "... ").replace(/!+/g, ".");
      break;
    case "singing":
      out = out.replace(/,\s+/g, "... ").replace(/\.(\s|$)/g, "...$1");
      break;
  }
  return out;
}

function getFfmpegPath(): string {
  const p = (ffmpegStatic as unknown as string) || "ffmpeg";
  return p;
}

/**
 * Runs ffmpeg on one or more input audio buffers (concatenated in order),
 * applies the given filter chain, and returns the output file as a Buffer.
 */
async function runFfmpeg(inputs: Buffer[], filters: string[], outputArgs: string[], outExt: "mp3" | "wav"): Promise<Buffer> {
  const id = crypto.randomUUID();
  const tmp = os.tmpdir();
  const inPaths = inputs.map((buf, i) => {
    const p = path.join(tmp, `voicey-in-${id}-${i}`);
    fs.writeFileSync(p, buf);
    return p;
  });
  const outPath = path.join(tmp, `voicey-out-${id}.${outExt}`);

  // Normalise each input to 24 kHz mono first, then concatenate, then apply effects.
  const prep = inPaths.map((_, i) => `[${i}:a]aresample=24000,aformat=channel_layouts=mono[a${i}]`).join(";");
  const joined = inPaths.map((_, i) => `[a${i}]`).join("");
  const chain = filters.length ? `,${filters.join(",")}` : "";
  const graph = `${prep};${joined}concat=n=${inPaths.length}:v=0:a=1${chain}[out]`;

  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  inPaths.forEach((p) => args.push("-i", p));
  args.push("-filter_complex", graph, "-map", "[out]", "-ar", "24000", "-ac", "1", ...outputArgs, outPath);

  try {
    await new Promise<void>((resolve, reject) => {
      execFile(getFfmpegPath(), args, { timeout: 120000, windowsHide: true }, (err, _out, stderr) =>
        err ? reject(new Error(`ffmpeg failed: ${stderr || err.message}`)) : resolve()
      );
    });
    return fs.readFileSync(outPath);
  } finally {
    for (const p of [...inPaths, outPath]) {
      try { fs.unlinkSync(p); } catch {}
    }
  }
}

/**
 * Applies the emotion + tone effects to synthesized speech and returns a 128 kbps MP3.
 * `shiftPitchAndTempo` is used for cloned voices (system voices already get pitch/rate from edge-tts).
 * Pitch shifting uses Rubber Band with formant preservation so a cloned voice still sounds like its owner.
 */
export async function applyVoiceEffects(
  audio: Buffer | Buffer[],
  opts: { emotion: string; tone: string; exaggeration: number; shiftPitchAndTempo: boolean }
): Promise<Buffer> {
  const style = resolveStyle(opts.emotion, opts.tone, opts.exaggeration);
  const filters: string[] = [];

  if (opts.shiftPitchAndTempo) {
    const semis = Math.max(-4, Math.min(4, style.pitchSemitones));
    const pitchRatio = Math.pow(2, semis / 12);
    filters.push(`rubberband=pitch=${pitchRatio.toFixed(4)}:tempo=${style.tempo.toFixed(4)}:formant=preserved:pitchq=quality`);
  }
  filters.push(...style.filters);
  filters.push(`loudnorm=I=${style.emotion.loudness}:TP=-1.5:LRA=11`);

  const inputs = Array.isArray(audio) ? audio : [audio];
  return runFfmpeg(inputs, filters, ["-c:a", "libmp3lame", "-b:a", "128k"], "mp3");
}

/**
 * Cleans a user's voice sample before cloning: mono 24 kHz WAV, leading silence removed,
 * loudness normalised, max 20 seconds. Clean reference audio = much more accurate clone.
 */
export async function prepareVoiceSample(sample: Buffer): Promise<Buffer> {
  const wav = await runFfmpeg(
    [sample],
    ["silenceremove=start_periods=1:start_threshold=-45dB", "highpass=f=70", "loudnorm=I=-18:TP=-2"],
    ["-t", "20", "-c:a", "pcm_s16le"],
    "wav"
  );
  const seconds = (wav.length - 44) / (24000 * 2);
  if (seconds < 2) {
    throw new Error("Your voice sample is too short or silent. Please record at least 5-10 seconds of clear speech.");
  }
  return wav;
}

/** Duration of a constant-bitrate 128 kbps MP3 produced by applyVoiceEffects. */
export function mp3DurationSeconds(mp3: Buffer): number {
  return Math.max(0.5, Math.round(((mp3.length * 8) / 128000) * 10) / 10);
}
