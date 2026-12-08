/**
 * Voice cloning client for the Chatterbox TTS model running on a Modal GPU.
 *
 * Chatterbox is a zero-shot cloner: it listens to the user's reference recording
 * and speaks new text in that same voice. `exaggeration` is Chatterbox's own
 * emotion-intensity control (0.25 = flat, 1.0+ = very dramatic).
 */

const MAX_CHARS_PER_REQUEST = 280; // Chatterbox is most stable on short passages
const REQUEST_TIMEOUT_MS = 240_000; // first request can take ~60-90s while the GPU boots

/** Splits text into sentence groups that each fit in one Chatterbox request. */
export function splitIntoChunks(text: string, maxChars = MAX_CHARS_PER_REQUEST): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if ((current + sentence).length > maxChars && current) {
      chunks.push(current.trim());
      current = "";
    }
    // A single very long sentence is split on commas/words.
    if (sentence.length > maxChars) {
      for (const word of sentence.split(" ")) {
        if ((current + " " + word).length > maxChars && current) {
          chunks.push(current.trim());
          current = "";
        }
        current += word + " ";
      }
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function cloneOneChunk(text: string, voiceSampleBase64: string, exaggeration: number): Promise<Buffer> {
  const modalUrl = process.env.MODAL_GENERATION_URL;
  if (!modalUrl) throw new Error("Voice cloning server is not configured (MODAL_GENERATION_URL missing).");

  const response = await fetch(modalUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, audio_base64: voiceSampleBase64, exaggeration }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 300);
    throw new Error(`Voice cloning server error (${response.status}): ${details}`);
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length < 1000) throw new Error("Voice cloning server returned empty audio.");
  return audio;
}

/**
 * Speaks `text` in the voice of the reference recording.
 * Returns one WAV buffer per text chunk (they are joined later by the effects engine).
 */
export async function cloneVoiceSpeech(text: string, voiceSampleBase64: string, exaggeration: number): Promise<Buffer[]> {
  const results: Buffer[] = [];
  for (const chunk of splitIntoChunks(text)) {
    results.push(await cloneOneChunk(chunk, voiceSampleBase64, exaggeration));
  }
  return results;
}
