# Voicey — AI Voice Synthesis, Cloning & Translation Studio

Voicey is a full-stack AI voice workstation built with **Next.js 16**, **TypeScript**, **tRPC**, **Prisma (PostgreSQL)**, **Clerk Authentication**, **Microsoft Neural TTS (`edge-tts`)**, and **Chatterbox TTS on Modal GPU**.

---

## Key Features
1. **Text-to-Speech Studio (`/text-to-speech`)**
   - 20 distinct built-in system voices (American, British, Irish, Australian, Canadian, and NZ accents).
   - 4 delivery tones (`Podcast`, `Cinematic`, `Documentary`, `Conversational`) with a script **Rewrite** assistant.
   - 8 emotion style tags (`Cheerful`, `Serious`, `Monotone`, `Fully Expressive`, `Melodious`, `Whispering`, `Singing`, `Deep`) + an `Exaggeration` slider (`0.0` to `1.0`).
   - Multilingual synthesis across 38 languages.
2. **Voice Library & Voice Cloning (`/voices`)**
   - Upload WAV/MP3 samples or record directly from your microphone (converted to 16-bit PCM WAV in the browser).
   - Cloned voices are synthesized via Modal GPU (`chatterbox_modal.py`) with emotion/tone DSP shaping.
3. **Speech Translator (`/speech-translation`)**
   - Real-time browser microphone speech-to-text, instant translation across 38 languages, native-accented voice playback, and persistent history.
4. **Dashboard & Billing (`/`)**
   - Usage tracking (`FREE`: 10 generations / 500 chars; `PRO`: unlimited / 5,000 chars) and Pro upgrade modal.

---

## Project Architecture
- **Frontend (`src/app`, `src/components`)**: TypeScript + React 19 + Tailwind CSS v4 + WaveSurfer.js.
- **Backend API (`src/server`, `src/app/api`)**: Next.js Route Handlers + tRPC routers (`tts`, `voices`, `translation`, `billing`).
- **Database (`prisma/schema.prisma`)**: PostgreSQL managed with Prisma ORM (`User`, `Voice`, `Generation`, `Translation`).
- **Speech Engines (`src/lib/tts-local.ts`, `chatterbox_modal.py`)**: Python `edge-tts` neural voices + Windows SAPI / Google TTS fallbacks + Modal A10G GPU Chatterbox worker.

---

## Useful Commands

```bash
# 1. Install Node.js dependencies (also generates Prisma client via postinstall)
npm install

# 2. Install Python neural TTS dependency in the local virtual environment
.venv\Scripts\python.exe -m pip install edge-tts

# 3. Sync database schema and seed the 20 system voices
npx prisma db push
npx prisma db seed

# 4. Run development server (http://localhost:3000)
npm run dev

# 5. Verify code quality, TypeScript types, and production build
npx tsc --noEmit
npm run lint
npm run build
```
