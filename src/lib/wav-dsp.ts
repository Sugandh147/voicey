/**
 * Lightweight 16-bit PCM WAV DSP processor for applying emotion, tone,
 * and exaggeration characteristics to raw WAV buffers returned by Modal GPU.
 */
export function applyEmotionToneDspToWav(
  wavBuffer: Buffer,
  emotion: string = "cheerful",
  tone: string = "podcast",
  exaggeration: number = 0.5
): Buffer {
  if (wavBuffer.length < 44 || wavBuffer.subarray(0, 4).toString("ascii") !== "RIFF") {
    return wavBuffer;
  }

  const audioFormat = wavBuffer.readUInt16LE(20);
  const numChannels = wavBuffer.readUInt16LE(22);
  const sampleRate = wavBuffer.readUInt32LE(24);
  const bitsPerSample = wavBuffer.readUInt16LE(34);

  if (audioFormat !== 1 || bitsPerSample !== 16) {
    return wavBuffer;
  }

  // Locate the 'data' chunk robustly
  let offset = 12;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === "data") {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, wavBuffer.length - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset === -1 || dataSize < 4) {
    return wavBuffer;
  }

  const bytesPerFrame = numChannels * 2;
  const numFrames = Math.floor(dataSize / bytesPerFrame);
  const mono = new Float32Array(numFrames);

  for (let i = 0; i < numFrames; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      sum += wavBuffer.readInt16LE(dataOffset + i * bytesPerFrame + ch * 2) / 32768;
    }
    mono[i] = sum / numChannels;
  }

  const emo = (emotion || "cheerful").toLowerCase();
  const tn = (tone || "podcast").toLowerCase();
  const exag = Math.max(0, Math.min(1, exaggeration));
  const delta = exag - 0.5;

  let speedRatio = 1.0;
  let gain = 1.0;

  if (emo === "cheerful") {
    speedRatio *= 1.08 + delta * 0.08;
  } else if (emo === "serious") {
    speedRatio *= 0.90 - delta * 0.04;
  } else if (emo === "monotone") {
    speedRatio *= 0.96;
  } else if (emo === "fully_expressive") {
    speedRatio *= 1.11 + delta * 0.10;
  } else if (emo === "melodious") {
    speedRatio *= 1.04 + delta * 0.05;
  } else if (emo === "whispering") {
    speedRatio *= 0.92;
    gain = 0.45;
  } else if (emo === "singing") {
    speedRatio *= 1.10 + delta * 0.08;
  } else if (emo === "deep") {
    speedRatio *= 0.80 - delta * 0.06;
  }

  if (tn === "cinematic") {
    speedRatio *= 0.89;
  } else if (tn === "documentary") {
    speedRatio *= 0.95;
  } else if (tn === "podcast") {
    speedRatio *= 1.04;
  }

  speedRatio = Math.max(0.72, Math.min(1.32, speedRatio));

  // Resample if speed/pitch ratio differs noticeably from 1.0
  const outLength = Math.max(1, Math.floor(numFrames / speedRatio));
  let processed = new Float32Array(outLength);

  if (Math.abs(speedRatio - 1.0) < 0.015) {
    processed.set(mono.subarray(0, outLength));
  } else {
    for (let i = 0; i < outLength; i++) {
      const pos = i * speedRatio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = mono[Math.min(idx, numFrames - 1)];
      const s1 = mono[Math.min(idx + 1, numFrames - 1)];
      processed[i] = s0 + (s1 - s0) * frac;
    }
  }

  // Emotion-specific signal shaping
  if (emo === "whispering") {
    // Simple 1-pole high-pass filter + soft breath noise modulated by speech envelope
    let prevIn = 0;
    let prevOut = 0;
    const alpha = 0.88;
    const whispered = new Float32Array(processed.length);
    for (let i = 0; i < processed.length; i++) {
      const hp = alpha * (prevOut + processed[i] - prevIn);
      prevIn = processed[i];
      prevOut = hp;
      const breath = (Math.random() * 2 - 1) * Math.abs(hp) * 0.35;
      whispered[i] = hp * 0.8 + breath;
    }
    processed = whispered;
  } else if (emo === "singing") {
    // Gentle 5.2 Hz vibrato shimmer
    for (let i = 0; i < processed.length; i++) {
      const t = i / sampleRate;
      processed[i] *= 1.0 + 0.08 * Math.sin(2 * Math.PI * 5.2 * t);
    }
  } else if (emo === "monotone") {
    // Soft dynamic compression to flatten loudness spikes
    for (let i = 0; i < processed.length; i++) {
      processed[i] = Math.tanh(processed[i] * 1.6) * 0.65;
    }
  }

  // Normalize cleanly and encode 16-bit mono PCM WAV
  let peak = 0;
  for (let i = 0; i < processed.length; i++) {
    const abs = Math.abs(processed[i]);
    if (abs > peak) peak = abs;
  }
  const scale = peak > 0 ? (0.92 * gain) / peak : 1.0;

  const outDataSize = processed.length * 2;
  const outWav = Buffer.alloc(44 + outDataSize);
  outWav.write("RIFF", 0);
  outWav.writeUInt32LE(36 + outDataSize, 4);
  outWav.write("WAVE", 8);
  outWav.write("fmt ", 12);
  outWav.writeUInt32LE(16, 16);
  outWav.writeUInt16LE(1, 20);
  outWav.writeUInt16LE(1, 22);
  outWav.writeUInt32LE(sampleRate, 24);
  outWav.writeUInt32LE(sampleRate * 2, 28);
  outWav.writeUInt16LE(2, 32);
  outWav.writeUInt16LE(16, 34);
  outWav.write("data", 36);
  outWav.writeUInt32LE(outDataSize, 40);

  for (let i = 0; i < processed.length; i++) {
    const clamped = Math.max(-1, Math.min(1, processed[i] * scale));
    outWav.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  return outWav;
}

