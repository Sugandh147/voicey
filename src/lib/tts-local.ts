/**
 * Neural & fallback Text-to-Speech synthesizer.
 * 1. Primary: Microsoft Edge Neural TTS (edge-tts) with 20 distinct voice personas & 36 languages.
 * 2. Fallback (English on Windows): Windows System.Speech (SAPI) with SSML prosody.
 * 3. Fallback (Other languages): Google Translate TTS audio stream.
 */
import { exec, execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";

interface VoiceProfile {
  neuralVoice: string;
  isFemale: boolean;
  basePitchHz: number;
  baseRatePct: number;
  baseVolumePct: number;
}

const SYSTEM_VOICE_PROFILES: Record<string, VoiceProfile> = {
  adam: { neuralVoice: "en-US-ChristopherNeural", isFemale: false, basePitchHz: -10, baseRatePct: -5, baseVolumePct: 0 },
  emily: { neuralVoice: "en-IE-EmilyNeural", isFemale: true, basePitchHz: 6, baseRatePct: 6, baseVolumePct: 0 },
  rachel: { neuralVoice: "en-US-AriaNeural", isFemale: true, basePitchHz: 4, baseRatePct: 2, baseVolumePct: 0 },
  dom: { neuralVoice: "en-US-GuyNeural", isFemale: false, basePitchHz: 6, baseRatePct: 12, baseVolumePct: 0 },
  bella: { neuralVoice: "en-GB-LibbyNeural", isFemale: true, basePitchHz: -8, baseRatePct: -6, baseVolumePct: 0 },
  antoni: { neuralVoice: "en-US-SteffanNeural", isFemale: false, basePitchHz: -2, baseRatePct: -2, baseVolumePct: 0 },
  sarah: { neuralVoice: "en-GB-SoniaNeural", isFemale: true, basePitchHz: 0, baseRatePct: -3, baseVolumePct: 0 },
  michael: { neuralVoice: "en-US-AndrewNeural", isFemale: false, basePitchHz: -18, baseRatePct: -10, baseVolumePct: 0 },
  nicole: { neuralVoice: "en-AU-NatashaNeural", isFemale: true, basePitchHz: 10, baseRatePct: 0, baseVolumePct: 0 },
  george: { neuralVoice: "en-GB-ThomasNeural", isFemale: false, basePitchHz: -20, baseRatePct: -14, baseVolumePct: 0 },
  freya: { neuralVoice: "en-NZ-MollyNeural", isFemale: true, basePitchHz: -10, baseRatePct: -8, baseVolumePct: 0 },
  marcus: { neuralVoice: "en-US-BrianNeural", isFemale: false, basePitchHz: -4, baseRatePct: 2, baseVolumePct: 0 },
  sophie: { neuralVoice: "en-US-EmmaNeural", isFemale: true, basePitchHz: 14, baseRatePct: 10, baseVolumePct: 0 },
  daniel: { neuralVoice: "en-GB-RyanNeural", isFemale: false, basePitchHz: 4, baseRatePct: 4, baseVolumePct: 0 },
  clara: { neuralVoice: "en-CA-ClaraNeural", isFemale: true, basePitchHz: 2, baseRatePct: 0, baseVolumePct: 0 },
  james: { neuralVoice: "en-AU-WilliamMultilingualNeural", isFemale: false, basePitchHz: 8, baseRatePct: 8, baseVolumePct: 0 },
  arthur: { neuralVoice: "en-IE-ConnorNeural", isFemale: false, basePitchHz: -8, baseRatePct: -10, baseVolumePct: -10 },
  lily: { neuralVoice: "en-US-AvaNeural", isFemale: true, basePitchHz: 2, baseRatePct: -12, baseVolumePct: -15 },
  liam: { neuralVoice: "en-CA-LiamNeural", isFemale: false, basePitchHz: 0, baseRatePct: 5, baseVolumePct: 0 },
  grace: { neuralVoice: "en-US-JennyNeural", isFemale: true, basePitchHz: 4, baseRatePct: 3, baseVolumePct: 0 },
};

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
  const vn = (voiceName || "").trim().toLowerCase();
  for (const [key, profile] of Object.entries(SYSTEM_VOICE_PROFILES)) {
    if (vn === key || vn.includes(key)) {
      return profile;
    }
  }

  // Deterministic persona for custom voices when synthesized locally
  const hash = vn.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const isFemale = hash % 2 === 0;
  return {
    neuralVoice: isFemale ? "en-US-JennyNeural" : "en-US-GuyNeural",
    isFemale,
    basePitchHz: ((hash % 7) - 3) * 4,
    baseRatePct: (((hash * 7) % 7) - 3) * 4,
    baseVolumePct: 0,
  };
}

function computeProsody(
  profile: VoiceProfile,
  exaggeration: number,
  tone: string,
  emotion: string
): { pitchHz: number; ratePct: number; volumePct: number; textForSpeech: (t: string) => string } {
  const exag = Math.max(0, Math.min(1, exaggeration));
  const delta = exag - 0.5;
  const emo = (emotion || "cheerful").toLowerCase();
  const tn = (tone || "podcast").toLowerCase();

  let pitchHz = profile.basePitchHz;
  let ratePct = profile.baseRatePct;
  let volumePct = profile.baseVolumePct;

  // Emotion adjustments
  if (emo === "cheerful") {
    pitchHz += 16 + delta * 18;
    ratePct += 10 + delta * 12;
    volumePct += 5;
  } else if (emo === "serious") {
    pitchHz -= 14 + delta * 8;
    ratePct -= 12;
  } else if (emo === "monotone") {
    // Flatten inflection toward neutral while keeping distinct speaker voice
    pitchHz = Math.round(profile.basePitchHz * 0.4) - 6;
    ratePct = Math.round(profile.baseRatePct * 0.4) - 6;
  } else if (emo === "fully_expressive") {
    pitchHz += 22 + delta * 24;
    ratePct += 14 + delta * 16;
    volumePct += 8;
  } else if (emo === "melodious") {
    pitchHz += 14 + delta * 12;
    ratePct -= 8;
  } else if (emo === "whispering") {
    pitchHz -= 8;
    ratePct -= 16;
    volumePct = -55;
  } else if (emo === "singing") {
    pitchHz += 26 + delta * 20;
    ratePct -= 6;
  } else if (emo === "deep") {
    pitchHz -= 28 + delta * 14;
    ratePct -= 16;
  }

  // Tone adjustments
  if (tn === "cinematic") {
    pitchHz -= 12;
    ratePct -= 12;
  } else if (tn === "documentary") {
    pitchHz -= 5;
    ratePct -= 7;
  } else if (tn === "podcast") {
    pitchHz += 6;
    ratePct += 8;
  } else if (tn === "conversational") {
    ratePct += 3;
  }

  // Global exaggeration scaling (outside monotone)
  if (emo !== "monotone") {
    pitchHz += delta * 16;
    ratePct += delta * 14;
  }

  pitchHz = Math.max(-45, Math.min(45, Math.round(pitchHz)));
  ratePct = Math.max(-35, Math.min(45, Math.round(ratePct)));
  volumePct = Math.max(-65, Math.min(15, Math.round(volumePct)));

  const textForSpeech = (raw: string) => {
    let out = raw.trim();
    if (emo === "monotone" || (exag < 0.2 && emo !== "fully_expressive")) {
      out = out.replace(/[!?]+/g, ".").replace(/[,;:]+/g, " ");
    } else if (emo === "fully_expressive" || exag > 0.78) {
      out = out.replace(/,\s+/g, "... ").replace(/\.\s+/g, "! ");
    } else if (emo === "whispering") {
      out = out.replace(/\.\s+/g, "... ");
    } else if (emo === "singing") {
      out = out.replace(/,\s+/g, " ~ ").replace(/\.\s+/g, "... ");
    }
    return out;
  };

  return { pitchHz, ratePct, volumePct, textForSpeech };
}

function getPythonExecutable(): string | null {
  const winVenv = path.join(process.cwd(), ".venv", "Scripts", "python.exe");
  if (fs.existsSync(winVenv)) return winVenv;
  const unixVenv = path.join(process.cwd(), ".venv", "bin", "python");
  if (fs.existsSync(unixVenv)) return unixVenv;
  return null;
}

async function generateSpeechEdgeTts(
  text: string,
  voiceName: string,
  exaggeration: number,
  tone: string,
  targetLang: string,
  emotion: string
): Promise<Buffer> {
  const pythonBin = getPythonExecutable();
  if (!pythonBin) {
    throw new Error("Local Python venv not found for edge-tts.");
  }

  const profile = resolveVoiceProfile(voiceName);
  const prosody = computeProsody(profile, exaggeration, tone, emotion);

  const langKey = (targetLang || "en").toLowerCase();
  const isEnglish = langKey === "en" || langKey.startsWith("en-");

  let selectedNeuralVoice = profile.neuralVoice;
  if (!isEnglish) {
    const langVoices = MULTILINGUAL_NEURAL_VOICES[langKey] || MULTILINGUAL_NEURAL_VOICES[langKey.split("-")[0]];
    if (langVoices) {
      selectedNeuralVoice = profile.isFemale ? langVoices.female : langVoices.male;
    } else {
      throw new Error(`No neural edge-tts voice mapped for language: ${targetLang}`);
    }
  }

  const processedText = prosody.textForSpeech(text);
  const pitchArg = `--pitch=${prosody.pitchHz >= 0 ? "+" : ""}${prosody.pitchHz}Hz`;
  const rateArg = `--rate=${prosody.ratePct >= 0 ? "+" : ""}${prosody.ratePct}%`;
  const volumeArg = `--volume=${prosody.volumePct >= 0 ? "+" : ""}${prosody.volumePct}%`;
  const outPath = path.join(os.tmpdir(), `voicey-edge-${crypto.randomUUID()}.mp3`);

  return new Promise((resolve, reject) => {
    execFile(
      pythonBin,
      [
        "-m",
        "edge_tts",
        `--voice=${selectedNeuralVoice}`,
        pitchArg,
        rateArg,
        volumeArg,
        `--text=${processedText}`,
        `--write-media=${outPath}`,
      ],
      { timeout: 30000 },
      (err, _stdout, stderr) => {
        if (err) {
          try {
            if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
          } catch {}
          return reject(new Error(`edge-tts failed: ${stderr || err.message}`));
        }
        try {
          const buf = fs.readFileSync(outPath);
          try {
            fs.unlinkSync(outPath);
          } catch {}
          if (buf.length < 100) {
            return reject(new Error("edge-tts generated empty audio"));
          }
          resolve(buf);
        } catch (readErr) {
          reject(readErr);
        }
      }
    );
  });
}

function escapeXml(unsafe: string): string {
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case "'": return "&apos;";
      case '"': return "&quot;";
      default: return c;
    }
  });
}

/**
 * Generate speech locally with neural voices (edge-tts) first,
 * falling back to Windows SAPI for English or Google Translate TTS for other languages.
 */
export async function generateSpeechLocal(
  text: string,
  voiceName: string,
  exaggeration: number = 0.5,
  tone: string = "podcast",
  targetLang: string = "en",
  emotion: string = "cheerful"
): Promise<{ buffer: Buffer; format: "wav" | "mp3" }> {
  try {
    const buffer = await generateSpeechEdgeTts(text, voiceName, exaggeration, tone, targetLang, emotion);
    return { buffer, format: "mp3" };
  } catch (edgeErr) {
    console.warn("edge-tts failed, using fallback synthesizer:", edgeErr);
  }

  const isWindows = process.platform === "win32";
  const isEnglish = targetLang === "en" || targetLang.startsWith("en-");

  if (isWindows && isEnglish) {
    try {
      return await generateSpeechWindows(text, voiceName, exaggeration, tone, emotion);
    } catch (err) {
      console.error("Local Windows TTS failed, falling back to Google Translate:", err);
    }
  }

  const buffer = await generateSpeechGoogleTranslate(text, targetLang);
  return { buffer, format: "mp3" };
}

async function generateSpeechWindows(
  text: string,
  voiceName: string,
  exaggeration: number,
  tone: string,
  emotion: string
): Promise<{ buffer: Buffer; format: "wav" }> {
  return new Promise((resolve, reject) => {
    const tempId = crypto.randomUUID();
    const tempDir = os.tmpdir();
    const tempPsFile = path.join(tempDir, `voicey-speak-${tempId}.ps1`);
    const ssmlFile = path.join(tempDir, `voicey-ssml-${tempId}.xml`);
    const outputPath = path.join(tempDir, `voicey-output-${tempId}.wav`);

    const profile = resolveVoiceProfile(voiceName);
    const prosody = computeProsody(profile, exaggeration, tone, emotion);
    const systemVoiceName = profile.isFemale ? "Microsoft Zira Desktop" : "Microsoft David Desktop";

    const pitchSemitones = Math.max(-8, Math.min(8, Math.round(prosody.pitchHz / 4)));
    const pitchStr = pitchSemitones >= 0 ? `+${pitchSemitones}st` : `${pitchSemitones}st`;
    const rateStr = prosody.ratePct >= 0 ? `+${prosody.ratePct}%` : `${prosody.ratePct}%`;
    const volumeLevel = Math.max(20, Math.min(100, 100 + prosody.volumePct));

    const processedText = escapeXml(prosody.textForSpeech(text));
    const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${systemVoiceName}'><prosody pitch='${pitchStr}' rate='${rateStr}' volume='${volumeLevel}'>${processedText}</prosody></voice></speak>`;

    fs.writeFileSync(ssmlFile, ssml, "utf8");

    const psCode = `
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SetOutputToWaveFile("${outputPath}")
$ssmlText = Get-Content -Raw -Path "${ssmlFile}" -Encoding UTF8
$synth.SpeakSsml($ssmlText)
$synth.Dispose()
`;
    fs.writeFileSync(tempPsFile, psCode, "utf8");

    exec(`powershell -ExecutionPolicy Bypass -File "${tempPsFile}"`, (err, _stdout, stderr) => {
      try { fs.unlinkSync(tempPsFile); } catch {}
      try { fs.unlinkSync(ssmlFile); } catch {}

      if (err) {
        try { fs.unlinkSync(outputPath); } catch {}
        console.error("PowerShell TTS error:", err, stderr);
        return reject(err);
      }

      try {
        if (fs.existsSync(outputPath)) {
          const buffer = fs.readFileSync(outputPath);
          try { fs.unlinkSync(outputPath); } catch {}
          resolve({ buffer, format: "wav" });
        } else {
          reject(new Error("Output WAV file was not generated by PowerShell."));
        }
      } catch (readErr) {
        reject(readErr);
      }
    });
  });
}

export async function generateSpeechGoogleTranslate(text: string, lang: string): Promise<Buffer> {
  const maxTtsLength = 200;
  const textChunks: string[] = [];

  if (text.length <= maxTtsLength) {
    textChunks.push(text);
  } else {
    const words = text.split(/\s+/);
    let currentChunk = "";
    for (const word of words) {
      if ((currentChunk + " " + word).trim().length > maxTtsLength) {
        if (currentChunk) textChunks.push(currentChunk.trim());
        currentChunk = word;
      } else {
        currentChunk = (currentChunk + " " + word).trim();
      }
    }
    if (currentChunk) {
      textChunks.push(currentChunk.trim());
    }
  }

  const audioBuffers: Buffer[] = [];
  for (const chunk of textChunks) {
    if (!chunk) continue;
    const googleTtsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${lang}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const response = await fetch(googleTtsUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      },
    });

    if (!response.ok) {
      throw new Error(`Google Translate TTS returned status: ${response.status} for chunk: ${chunk}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    audioBuffers.push(Buffer.from(arrayBuffer));
  }

  return Buffer.concat(audioBuffers);
}
