/**
 * Library-voice Text-to-Speech (used for the 20 built-in voices and translated speech).
 *
 * Pipeline:  text --(emotion punctuation)--> edge-tts neural voice (pitch/rate per emotion)
 *                 --> ffmpeg effects (whisper, vibrato, reverb, EQ...)  --> MP3
 *
 * Fallback: if edge-tts is unavailable we use Google Translate TTS and still apply the effects.
 */
import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { applyVoiceEffects, resolveStyle, shapeTextForEmotion } from "./audio-effects";

interface VoiceProfile {
  neuralVoice: string;
  isFemale: boolean;
  basePitchHz: number; // gives every persona its own character
  baseRatePct: number;
}

// Each built-in voice maps to a different Microsoft neural speaker.
const SYSTEM_VOICE_PROFILES: Record<string, VoiceProfile> = {
  adam: { neuralVoice: "en-US-ChristopherNeural", isFemale: false, basePitchHz: -10, baseRatePct: -5 },
  emily: { neuralVoice: "en-IE-EmilyNeural", isFemale: true, basePitchHz: 6, baseRatePct: 6 },
  rachel: { neuralVoice: "en-US-AriaNeural", isFemale: true, basePitchHz: 4, baseRatePct: 2 },
  dom: { neuralVoice: "en-US-GuyNeural", isFemale: false, basePitchHz: 6, baseRatePct: 12 },
  bella: { neuralVoice: "en-GB-LibbyNeural", isFemale: true, basePitchHz: -8, baseRatePct: -6 },
  antoni: { neuralVoice: "en-US-SteffanNeural", isFemale: false, basePitchHz: -2, baseRatePct: -2 },
  sarah: { neuralVoice: "en-GB-SoniaNeural", isFemale: true, basePitchHz: 0, baseRatePct: -3 },
  michael: { neuralVoice: "en-US-AndrewNeural", isFemale: false, basePitchHz: -18, baseRatePct: -10 },
  nicole: { neuralVoice: "en-AU-NatashaNeural", isFemale: true, basePitchHz: 10, baseRatePct: 0 },
  george: { neuralVoice: "en-GB-ThomasNeural", isFemale: false, basePitchHz: -20, baseRatePct: -14 },
  freya: { neuralVoice: "en-NZ-MollyNeural", isFemale: true, basePitchHz: -10, baseRatePct: -8 },
  marcus: { neuralVoice: "en-US-BrianNeural", isFemale: false, basePitchHz: -4, baseRatePct: 2 },
  sophie: { neuralVoice: "en-US-EmmaNeural", isFemale: true, basePitchHz: 14, baseRatePct: 10 },
  daniel: { neuralVoice: "en-GB-RyanNeural", isFemale: false, basePitchHz: 4, baseRatePct: 4 },
  clara: { neuralVoice: "en-CA-ClaraNeural", isFemale: true, basePitchHz: 2, baseRatePct: 0 },
  james: { neuralVoice: "en-AU-WilliamMultilingualNeural", isFemale: false, basePitchHz: 8, baseRatePct: 8 },
  arthur: { neuralVoice: "en-IE-ConnorNeural", isFemale: false, basePitchHz: -8, baseRatePct: -10 },
  lily: { neuralVoice: "en-US-AvaNeural", isFemale: true, basePitchHz: 2, baseRatePct: -12 },
  liam: { neuralVoice: "en-CA-LiamNeural", isFemale: false, basePitchHz: 0, baseRatePct: 5 },
  grace: { neuralVoice: "en-US-JennyNeural", isFemale: true, basePitchHz: 4, baseRatePct: 3 },
};

// Native-accent neural speakers for translated speech.
const MULTILINGUAL_NEURAL_VOICES: Record<string, { female: string; male: string }> = {
  es: { female: "es-ES-ElviraNeural", male: "es-ES-AlvaroNeural" },
  fr: { female: "fr-FR-DeniseNeural", male: "fr-FR-HenriNeural" },
  de: { female: "de-DE-KatjaNeural", male: "de-DE-ConradNeural" },
  it: { female: "it-IT-ElsaNeural", male: "it-IT-DiegoNeural" },
  pt: { female: "pt-PT-RaquelNeural", male: "pt-PT-DuarteNeural" },
  ru: { female: "ru-RU-SvetlanaNeural", male: "ru-RU-DmitryNeural" },
  "zh-cn": { female: "zh-CN-XiaoxiaoNeural", male: "zh-CN-YunxiNeural" },
  ja: { female: "ja-JP-NanamiNeural", male: "ja-JP-KeitaNeural" },
  ko: { female: "ko-KR-SunHiNeural", male: "ko-KR-InJoonNeural" },
  hi: { female: "hi-IN-SwaraNeural", male: "hi-IN-MadhurNeural" },
  ar: { female: "ar-SA-ZariyahNeural", male: "ar-SA-HamedNeural" },
  tr: { female: "tr-TR-EmelNeural", male: "tr-TR-AhmetNeural" },
  nl: { female: "nl-NL-ColetteNeural", male: "nl-NL-MaartenNeural" },
  sv: { female: "sv-SE-SofieNeural", male: "sv-SE-MattiasNeural" },
  pl: { female: "pl-PL-ZofiaNeural", male: "pl-PL-MarekNeural" },
  vi: { female: "vi-VN-HoaiMyNeural", male: "vi-VN-NamMinhNeural" },
  th: { female: "th-TH-PremwadeeNeural", male: "th-TH-NiwatNeural" },
  id: { female: "id-ID-GadisNeural", male: "id-ID-ArdiNeural" },
  el: { female: "el-GR-AthinaNeural", male: "el-GR-NestorasNeural" },
  he: { female: "he-IL-HilaNeural", male: "he-IL-AvriNeural" },
  uk: { female: "uk-UA-PolinaNeural", male: "uk-UA-OstapNeural" },
  ro: { female: "ro-RO-AlinaNeural", male: "ro-RO-EmilNeural" },
  hu: { female: "hu-HU-NoemiNeural", male: "hu-HU-TamasNeural" },
  cs: { female: "cs-CZ-VlastaNeural", male: "cs-CZ-AntoninNeural" },
  da: { female: "da-DK-ChristelNeural", male: "da-DK-JeppeNeural" },
  fi: { female: "fi-FI-NooraNeural", male: "fi-FI-HarriNeural" },
  no: { female: "nb-NO-PernilleNeural", male: "nb-NO-FinnNeural" },
  fa: { female: "fa-IR-DilaraNeural", male: "fa-IR-FaridNeural" },
  ur: { female: "ur-PK-UzmaNeural", male: "ur-PK-AsadNeural" },
  bn: { female: "bn-IN-TanishaaNeural", male: "bn-IN-BashkarNeural" },
  ta: { female: "ta-IN-PallaviNeural", male: "ta-IN-ValluvarNeural" },
  te: { female: "te-IN-ShrutiNeural", male: "te-IN-MohanNeural" },
  ml: { female: "ml-IN-SobhanaNeural", male: "ml-IN-MidhunNeural" },
  ms: { female: "ms-MY-YasminNeural", male: "ms-MY-OsmanNeural" },
  fil: { female: "fil-PH-BlessicaNeural", male: "fil-PH-AngeloNeural" },
  sw: { female: "sw-KE-ZuriNeural", male: "sw-KE-RafikiNeural" },
};

function resolveVoiceProfile(voiceName: string): VoiceProfile {
  const key = (voiceName || "").trim().toLowerCase();
  return SYSTEM_VOICE_PROFILES[key] ?? SYSTEM_VOICE_PROFILES.grace;
}

function resolveNeuralVoice(profile: VoiceProfile, lang: string): string {
  const key = (lang || "en").toLowerCase();
  if (key === "en" || key.startsWith("en-")) return profile.neuralVoice;
  const voices = MULTILINGUAL_NEURAL_VOICES[key] ?? MULTILINGUAL_NEURAL_VOICES[key.split("-")[0]];
  if (!voices) throw new Error(`No neural voice available for language: ${lang}`);
  return profile.isFemale ? voices.female : voices.male;
}

function getPythonExecutable(): string {
  const candidates = [
    path.join(process.cwd(), ".venv", "Scripts", "python.exe"),
    path.join(process.cwd(), ".venv", "bin", "python"),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Python .venv with edge-tts not found.");
  return found;
}

/** Calls the edge-tts CLI and returns raw MP3 bytes. */
function runEdgeTts(text: string, neuralVoice: string, pitchHz: number, ratePct: number): Promise<Buffer> {
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const outPath = path.join(os.tmpdir(), `voicey-edge-${crypto.randomUUID()}.mp3`);
  const args = [
    "-m", "edge_tts",
    `--voice=${neuralVoice}`,
    `--pitch=${sign(pitchHz)}Hz`,
    `--rate=${sign(ratePct)}%`,
    `--text=${text}`,
    `--write-media=${outPath}`,
  ];

  return new Promise((resolve, reject) => {
    execFile(getPythonExecutable(), args, { timeout: 60000, windowsHide: true }, (err, _out, stderr) => {
      try {
        if (err) return reject(new Error(`edge-tts failed: ${stderr || err.message}`));
        const buf = fs.readFileSync(outPath);
        if (buf.length < 100) return reject(new Error("edge-tts returned empty audio"));
        resolve(buf);
      } catch (readErr) {
        reject(readErr);
      } finally {
        try { fs.unlinkSync(outPath); } catch {}
      }
    });
  });
}

/**
 * Generates expressive speech for a built-in library voice and returns an MP3 buffer.
 */
export async function generateSpeechLocal(
  text: string,
  voiceName: string,
  exaggeration = 0.5,
  tone = "podcast",
  targetLang = "en",
  emotion = "cheerful"
): Promise<Buffer> {
  const profile = resolveVoiceProfile(voiceName);
  const style = resolveStyle(emotion, tone, exaggeration);

  // Emotion pitch/speed is applied by the neural voice itself (sounds most natural).
  const pitchHz = Math.max(-60, Math.min(60, Math.round(profile.basePitchHz + style.pitchSemitones * 8)));
  const ratePct = Math.max(-45, Math.min(60, Math.round(profile.baseRatePct + (style.tempo - 1) * 100)));
  const spokenText = shapeTextForEmotion(text, emotion, exaggeration);

  let raw: Buffer;
  try {
    raw = await runEdgeTts(spokenText, resolveNeuralVoice(profile, targetLang), pitchHz, ratePct);
  } catch (err) {
    console.warn("edge-tts unavailable, falling back to Google Translate TTS:", err);
    raw = await generateSpeechGoogleTranslate(text, targetLang);
  }

  // Effects only (pitch/tempo already handled above).
  return applyVoiceEffects(raw, { emotion, tone, exaggeration, shiftPitchAndTempo: false });
}

/** Free Google Translate TTS (used for the Speech Translation page and as a fallback). */
export async function generateSpeechGoogleTranslate(text: string, lang: string): Promise<Buffer> {
  // Google limits each request to ~200 characters, so split on word boundaries.
  const chunks: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    if ((current + " " + word).trim().length > 200 && current) {
      chunks.push(current);
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current) chunks.push(current);

  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${lang}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" } });
    if (!res.ok) throw new Error(`Google Translate TTS returned status ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(buffers);
}
