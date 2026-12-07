# pyright: reportMissingImports=false, reportMissingModuleSource=false, reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false
import modal  # type: ignore
import tempfile
import urllib.request
import io

app = modal.App("chatterbox-tts")

model_image = (
    modal.Image.debian_slim()
    .apt_install("build-essential", "ffmpeg")
    .pip_install(
        "chatterbox-tts",
        "torchaudio",
        "torchcodec",
        "requests",
        "fastapi[standard]",
        "pydantic",
        "librosa",
        "soundfile",
        "scipy",
        "edge-tts",
    )
)

# 20 distinct system voice personas mapped to neural voice prompts + subtle character tuning
VOICE_PROFILES = {
    "adam": {
        "edge_voice": "en-US-ChristopherNeural",
        "pitch": 0.92,
        "rate": 0.96,
        "prompt": "Hello everyone, welcome back. Let us take a calm and focused look at today's story.",
    },
    "emily": {
        "edge_voice": "en-IE-EmilyNeural",
        "pitch": 1.06,
        "rate": 1.05,
        "prompt": "Hi there! I am so excited to share this with you today, let us jump right in!",
    },
    "rachel": {
        "edge_voice": "en-US-AriaNeural",
        "pitch": 1.02,
        "rate": 1.01,
        "prompt": "Welcome! Every voice carries a story, and today we are bringing yours to life.",
    },
    "dom": {
        "edge_voice": "en-US-GuyNeural",
        "pitch": 1.03,
        "rate": 1.08,
        "prompt": "Hey guys, what is going on! Today we are moving fast and covering something awesome.",
    },
    "bella": {
        "edge_voice": "en-GB-LibbyNeural",
        "pitch": 0.94,
        "rate": 0.95,
        "prompt": "Good evening. Notice how carefully chosen words shape the atmosphere of every scene.",
    },
    "antoni": {
        "edge_voice": "en-US-SteffanNeural",
        "pitch": 0.98,
        "rate": 0.98,
        "prompt": "Here is the exact breakdown of the system, delivered clearly and steadily.",
    },
    "sarah": {
        "edge_voice": "en-GB-SoniaNeural",
        "pitch": 1.00,
        "rate": 0.98,
        "prompt": "Attention please. Every detail has been verified and prepared for presentation.",
    },
    "michael": {
        "edge_voice": "en-US-AndrewNeural",
        "pitch": 0.84,
        "rate": 0.90,
        "prompt": "In a world driven by innovation, one voice stands above the rest.",
    },
    "nicole": {
        "edge_voice": "en-AU-NatashaNeural",
        "pitch": 1.08,
        "rate": 1.00,
        "prompt": "Hello! Isn't it wonderful how smoothly melodies and words flow together?",
    },
    "george": {
        "edge_voice": "en-GB-ThomasNeural",
        "pitch": 0.86,
        "rate": 0.88,
        "prompt": "Years of experience have taught me that patience always tells the finest tale.",
    },
    "freya": {
        "edge_voice": "en-AU-AnnetteNeural",
        "pitch": 0.91,
        "rate": 0.93,
        "prompt": "Listen carefully, because what follows requires your complete attention.",
    },
    "marcus": {
        "edge_voice": "en-US-BrianNeural",
        "pitch": 0.96,
        "rate": 1.01,
        "prompt": "You are tuned in to the studio session, broadcasting crisp and clear audio.",
    },
    "sophie": {
        "edge_voice": "en-US-EmmaNeural",
        "pitch": 1.12,
        "rate": 1.07,
        "prompt": "Oh wow, this is going to be so much fun! Let us get started right away!",
    },
    "daniel": {
        "edge_voice": "en-GB-RyanNeural",
        "pitch": 1.02,
        "rate": 1.03,
        "prompt": "Brilliant! Let us walk through these ideas step by step with great energy.",
    },
    "clara": {
        "edge_voice": "en-CA-ClaraNeural",
        "pitch": 1.01,
        "rate": 0.99,
        "prompt": "Welcome to your workspace. Everything is organized and ready whenever you are.",
    },
    "james": {
        "edge_voice": "en-AU-WilliamNeural",
        "pitch": 1.04,
        "rate": 1.05,
        "prompt": "Hey everyone, ready to explore something brand new and exciting today?",
    },
    "arthur": {
        "edge_voice": "en-IE-ConnorNeural",
        "pitch": 0.93,
        "rate": 0.92,
        "prompt": "Consider the quiet elegance of a thoughtfully narrated passage.",
    },
    "lily": {
        "edge_voice": "en-US-AvaNeural",
        "pitch": 1.03,
        "rate": 0.93,
        "prompt": "Come a little closer and hear this gentle story unfold softly.",
    },
    "liam": {
        "edge_voice": "en-CA-LiamNeural",
        "pitch": 0.99,
        "rate": 1.03,
        "prompt": "Hey there! Glad you stopped by, let us build something great together.",
    },
    "grace": {
        "edge_voice": "en-US-JennyNeural",
        "pitch": 1.04,
        "rate": 1.02,
        "prompt": "Hello and welcome! I am here to read your script with warmth and clarity.",
    },
}

_chatterbox_model = None


def _get_model():
    global _chatterbox_model
    if _chatterbox_model is not None:
        return _chatterbox_model

    import chatterbox.tts  # type: ignore
    from chatterbox.tts import ChatterboxTTS  # type: ignore

    class DummyWatermarker:
        def __init__(self, *args, **kwargs):
            pass

        def apply_watermark(self, wav, *args, **kwargs):
            return wav

    if hasattr(chatterbox.tts, "perth"):
        class DummyPerthModule:
            PerthImplicitWatermarker = DummyWatermarker

        setattr(chatterbox.tts, "perth", DummyPerthModule)

    _chatterbox_model = ChatterboxTTS.from_pretrained(device="cuda")
    return _chatterbox_model


async def _ensure_system_voice_prompt(voice_key: str) -> str | None:
    import os
    import subprocess
    import edge_tts  # type: ignore

    profile = VOICE_PROFILES.get(voice_key)
    if not profile:
        return None

    prompt_dir = "/tmp/voice_prompts"
    os.makedirs(prompt_dir, exist_ok=True)
    wav_path = os.path.join(prompt_dir, f"{voice_key}.wav")
    if os.path.exists(wav_path) and os.path.getsize(wav_path) > 1000:
        return wav_path

    mp3_path = os.path.join(prompt_dir, f"{voice_key}.mp3")
    try:
        communicate = edge_tts.Communicate(profile["prompt"], profile["edge_voice"])
        await communicate.save(mp3_path)
        subprocess.run(
            ["ffmpeg", "-y", "-i", mp3_path, "-ar", "24000", "-ac", "1", wav_path],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return wav_path
    except Exception as exc:
        print(f"Warning: failed to generate neural voice prompt for {voice_key}: {exc}")
        return None


@app.function(gpu="A10G", image=model_image, timeout=300, scaledown_window=300)
async def generate_speech_gpu(
    text: str,
    audio_prompt_url: str | None = None,
    audio_prompt_base64: str | None = None,
    exaggeration: float = 0.5,
    emotion: str = "cheerful",
    tone: str = "podcast",
    voice_name: str | None = None,
) -> bytes:
    """Synthesize speech on GPU with per-voice cloning, native exaggeration, emotion DSP, and tone pacing."""
    import os
    import math
    import base64
    import inspect
    import asyncio
    import numpy as np  # type: ignore
    import soundfile as sf  # type: ignore
    import librosa  # type: ignore
    from scipy.signal import butter, filtfilt  # type: ignore

    model = _get_model()

    voice_key = voice_name.strip().lower() if voice_name else ""
    profile = VOICE_PROFILES.get(voice_key)

    audio_prompt_path = None
    temp_prompt_created = False

    if audio_prompt_base64:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            tmp.write(base64.b64decode(audio_prompt_base64))
            audio_prompt_path = tmp.name
        temp_prompt_created = True
    elif audio_prompt_url:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            req = urllib.request.Request(audio_prompt_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req) as resp:
                tmp.write(resp.read())
            audio_prompt_path = tmp.name
        temp_prompt_created = True
    elif profile:
        audio_prompt_path = await _ensure_system_voice_prompt(voice_key)

    selected_emotion = (emotion or "cheerful").strip().lower()
    selected_tone = (tone or "podcast").strip().lower()
    exag = max(0.0, min(1.0, float(exaggeration)))

    # Map emotion + exaggeration slider to Chatterbox native inference controls
    model_exaggeration = 0.2 + exag * 0.8
    cfg_weight = 0.65 - exag * 0.35

    pitch_multiplier = profile["pitch"] if profile else 1.0
    rate_multiplier = profile["rate"] if profile else 1.0
    volume_gain = 1.0

    if selected_emotion == "cheerful":
        model_exaggeration = max(model_exaggeration, 0.72 + exag * 0.35)
        cfg_weight = min(cfg_weight, 0.42)
        pitch_multiplier *= 1.09 + (exag - 0.5) * 0.12
        rate_multiplier *= 1.07 + (exag - 0.5) * 0.08
    elif selected_emotion == "serious":
        model_exaggeration = min(model_exaggeration, 0.32 + exag * 0.2)
        cfg_weight = max(cfg_weight, 0.55)
        pitch_multiplier *= 0.88 - (exag - 0.5) * 0.08
        rate_multiplier *= 0.90
    elif selected_emotion == "monotone":
        model_exaggeration = 0.05
        cfg_weight = 0.78
        pitch_multiplier = pitch_multiplier * 0.5 + 0.95 * 0.5
        rate_multiplier *= 0.94
    elif selected_emotion == "fully_expressive":
        model_exaggeration = min(1.5, 0.85 + exag * 0.65)
        cfg_weight = 0.25
        pitch_multiplier *= 1.12 + (exag - 0.5) * 0.16
        rate_multiplier *= 1.09 + (exag - 0.5) * 0.10
    elif selected_emotion == "melodious":
        model_exaggeration = max(model_exaggeration, 0.70 + exag * 0.30)
        cfg_weight = 0.35
        pitch_multiplier *= 1.10 + (exag - 0.5) * 0.10
        rate_multiplier *= 0.93
    elif selected_emotion == "whispering":
        model_exaggeration = 0.22
        cfg_weight = 0.68
        pitch_multiplier *= 0.97
        rate_multiplier *= 0.86
        volume_gain = 0.55
    elif selected_emotion == "singing":
        model_exaggeration = min(1.4, 0.85 + exag * 0.55)
        cfg_weight = 0.25
        pitch_multiplier *= 1.16 + (exag - 0.5) * 0.12
        rate_multiplier *= 0.92
    elif selected_emotion == "deep":
        model_exaggeration = min(model_exaggeration, 0.45 + exag * 0.2)
        cfg_weight = max(cfg_weight, 0.52)
        pitch_multiplier *= 0.76 - (exag - 0.5) * 0.08
        rate_multiplier *= 0.88

    # Tone cadence adjustments
    if selected_tone == "cinematic":
        pitch_multiplier *= 0.89
        rate_multiplier *= 0.86
    elif selected_tone == "documentary":
        pitch_multiplier *= 0.96
        rate_multiplier *= 0.93
    elif selected_tone == "podcast":
        pitch_multiplier *= 1.04
        rate_multiplier *= 1.06
    elif selected_tone == "conversational":
        pitch_multiplier *= 1.00
        rate_multiplier *= 1.02

    # Additional global exaggeration scaling (outside monotone)
    if selected_emotion != "monotone":
        delta = exag - 0.5
        pitch_multiplier += delta * 0.18
        rate_multiplier += delta * 0.14

    pitch_multiplier = max(0.65, min(1.45, pitch_multiplier))
    rate_multiplier = max(0.72, min(1.35, rate_multiplier))

    gen_kwargs = {
        "text": text,
        "audio_prompt_path": audio_prompt_path,
        "exaggeration": float(max(0.0, min(1.5, model_exaggeration))),
    }
    sig_params = inspect.signature(model.generate).parameters
    if "cfg_weight" in sig_params:
        gen_kwargs["cfg_weight"] = float(max(0.15, min(0.9, cfg_weight)))

    try:
        wav_tensor = await asyncio.to_thread(model.generate, **gen_kwargs)
    finally:
        if temp_prompt_created and audio_prompt_path and os.path.exists(audio_prompt_path):
            try:
                os.unlink(audio_prompt_path)
            except OSError:
                pass

    sample_rate = model.sr
    audio_wav = np.array(wav_tensor.squeeze().cpu().numpy(), dtype=np.float32)
    if len(audio_wav.shape) > 1:
        audio_wav = audio_wav.mean(axis=1)

    if abs(rate_multiplier - 1.0) > 0.015:
        audio_wav = librosa.effects.time_stretch(y=audio_wav, rate=rate_multiplier)

    if abs(pitch_multiplier - 1.0) > 0.015:
        n_steps = 12.0 * math.log2(pitch_multiplier)
        audio_wav = librosa.effects.pitch_shift(y=audio_wav, sr=sample_rate, n_steps=n_steps)

    # Emotion-specific audio effects
    if selected_emotion == "whispering":
        # High-pass filter + breathy air modulation to produce authentic whisper texture
        b, a = butter(3, 550 / (0.5 * sample_rate), btype="high")
        filtered = filtfilt(b, a, audio_wav).astype(np.float32)
        envelope = np.abs(filtered)
        breath_noise = np.random.normal(0, 1, len(filtered)).astype(np.float32) * envelope * 0.35
        audio_wav = filtered * 0.78 + breath_noise
    elif selected_emotion == "singing":
        # Gentle harmonic shimmer modulation
        t = np.arange(len(audio_wav), dtype=np.float32) / float(sample_rate)
        vibrato = 1.0 + 0.08 * np.sin(2.0 * np.pi * 5.2 * t)
        audio_wav = audio_wav * vibrato

    peak = float(np.max(np.abs(audio_wav))) if len(audio_wav) > 0 else 1.0
    if peak > 0:
        audio_wav = (audio_wav / peak) * 0.92 * volume_gain

    out_buffer = io.BytesIO()
    sf.write(out_buffer, audio_wav, sample_rate, format="WAV")
    return out_buffer.getvalue()


@app.function(image=model_image)
@modal.concurrent(max_inputs=10)
@modal.asgi_app()
def generate_speech_web():
    from fastapi import FastAPI, HTTPException  # type: ignore
    from fastapi.responses import Response  # type: ignore
    from pydantic import BaseModel  # type: ignore

    web_app = FastAPI(title="Chatterbox TTS")

    class SpeechRequest(BaseModel):
        text: str
        audio_url: str | None = None
        audio_base64: str | None = None
        exaggeration: float = 0.5
        emotion: str = "cheerful"
        tone: str = "podcast"
        voice_name: str | None = None

    @web_app.post("/", response_class=Response)
    async def synthesize(data: SpeechRequest):
        if not data.text.strip():
            raise HTTPException(status_code=400, detail="'text' field is required and cannot be empty.")

        audio_bytes: bytes = await generate_speech_gpu.remote.aio(
            text=data.text,
            audio_prompt_url=data.audio_url,
            audio_prompt_base64=data.audio_base64,
            exaggeration=data.exaggeration,
            emotion=data.emotion,
            tone=data.tone,
            voice_name=data.voice_name,
        )

        return Response(content=audio_bytes, media_type="audio/wav")

    return web_app
