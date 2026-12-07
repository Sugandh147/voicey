/**
 * Interactive audio waveform player powered by WaveSurfer.js.
 * Supports play/pause, timeline toggle, mute, and downloading generated WAV/MP3 files.
 */
"use client";

import React, { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Play, Pause, Download, Volume2, VolumeX, Loader2, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "./ui/button";

function getProxyDownloadUrl(src: string): string {
  if (!src.startsWith("http://") && !src.startsWith("https://")) {
    return `${src}${src.includes("?") ? "&" : "?"}download=true`;
  }

  const prefixes = ["generations/", "voices/", "demo-generations/", "demo-voice-key-"];
  for (const prefix of prefixes) {
    const index = src.indexOf(prefix);
    if (index !== -1) {
      const key = src.substring(index);
      return `/api/audio/${key}?download=true`;
    }
  }

  return `${src}${src.includes("?") ? "&" : "?"}download=true`;
}

function getDownloadFilename(src: string): string {
  const cleanSrc = src.split("?")[0];
  const ext = cleanSrc.endsWith(".wav") ? "wav" : "mp3";
  return `voicey-generation.${ext}`;
}

export function WaveformPlayer({ src }: { src: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [showDurationBar, setShowDurationBar] = useState(true);

  useEffect(() => {
    if (!containerRef.current) return;
    setIsReady(false);
    setLoadError(false);
    setIsPlaying(false);

    const isDark =
      typeof document !== "undefined" && document.documentElement.classList.contains("dark");

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: isDark ? "rgba(161, 161, 181, 0.25)" : "#cbd5e1",
      progressColor: "#8b5cf6",
      cursorColor: "#22d3ee",
      barWidth: 2,
      barGap: 3,
      barRadius: 3,
      height: 52,
      normalize: true,
      url: src,
    });

    wavesurferRef.current = ws;

    ws.on("play", () => setIsPlaying(true));
    ws.on("pause", () => setIsPlaying(false));
    ws.on("finish", () => setIsPlaying(false));
    ws.on("audioprocess", (time) => setCurrentTime(time));
    ws.on("error", () => {
      setLoadError(true);
      setIsReady(true);
    });

    ws.on("ready", (dur) => {
      setDuration(dur);
      setCurrentTime(0);
      setIsReady(true);
      ws.play().catch((err) => {
        console.warn("Playback blocked by browser autoplay policy:", err);
      });
    });

    return () => {
      ws.destroy();
      wavesurferRef.current = null;
    };
  }, [src]);

  const togglePlay = () => {
    if (wavesurferRef.current && isReady && !loadError) {
      wavesurferRef.current.playPause();
    }
  };

  const toggleMute = () => {
    if (wavesurferRef.current) {
      const nextMuted = !isMuted;
      wavesurferRef.current.setMuted(nextMuted);
      setIsMuted(nextMuted);
    }
  };

  const formatTime = (time: number) => {
    const min = Math.floor(time / 60);
    const sec = Math.floor(time % 60);
    return `${min}:${sec < 10 ? "0" : ""}${sec}`;
  };

  return (
    <div className="bg-white/95 dark:bg-[#08080f]/95 backdrop-blur-xl border border-zinc-200 dark:border-violet-500/25 rounded-2xl p-4.5 flex flex-col space-y-3 w-full shadow-md dark:shadow-[0_0_35px_-10px_rgba(139,92,246,0.35)] transition-all relative overflow-hidden">
      {/* Futuristic neon top hairline */}
      <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-violet-500/70 to-transparent" />

      {isPlaying && (
        <div className="absolute right-4 top-2.5 flex items-end gap-0.5 h-3.5 w-7 select-none opacity-90 z-20">
          <span className="w-0.5 bg-violet-500 rounded-full h-full origin-bottom animate-wave-1" />
          <span className="w-0.5 bg-fuchsia-500 rounded-full h-full origin-bottom animate-wave-2" />
          <span className="w-0.5 bg-cyan-400 rounded-full h-full origin-bottom animate-wave-3" />
          <span className="w-0.5 bg-violet-400 rounded-full h-full origin-bottom animate-wave-4" />
          <span className="w-0.5 bg-fuchsia-400 rounded-full h-full origin-bottom animate-wave-5" />
        </div>
      )}

      {!isReady && (
        <div className="absolute inset-0 bg-white/80 dark:bg-[#06060b]/85 backdrop-blur-xs flex items-center justify-center gap-2.5 z-10">
          <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
          <span className="text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-300">
            Decoding neural waveform...
          </span>
        </div>
      )}

      <div className="flex items-center gap-4">
        <Button
          onClick={togglePlay}
          disabled={!isReady || loadError}
          size="icon"
          className="h-11 w-11 rounded-full bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white shrink-0 shadow-[0_0_20px_-2px_rgba(139,92,246,0.55)] hover:shadow-[0_0_26px_0px_rgba(139,92,246,0.75)] active:scale-95 transition-all duration-300 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </Button>

        {loadError ? (
          <div className="flex-1 text-center text-xs font-semibold text-rose-500 py-2">
            Unable to load audio waveform. Try downloading or regenerating.
          </div>
        ) : (
          <div ref={containerRef} className={`flex-1 min-w-0 ${showDurationBar ? "" : "hidden"}`} />
        )}

        {!loadError && !showDurationBar && (
          <div className="flex-1 text-center text-xs font-bold text-zinc-500 dark:text-zinc-400 select-none animate-in fade-in duration-200 bg-zinc-50 dark:bg-white/[0.03] py-2.5 rounded-xl border border-dashed border-zinc-200 dark:border-white/10">
            Waveform minimized • {formatTime(currentTime)} / {formatTime(duration)}
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <Button
            onClick={() => setShowDurationBar((prev) => !prev)}
            variant="ghost"
            size="icon"
            className={`text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] h-9 w-9 rounded-lg transition-all ${!showDurationBar ? "text-violet-500 dark:text-violet-400 bg-violet-500/10" : ""
              }`}
            title={showDurationBar ? "Hide waveform timeline" : "Show waveform timeline"}
          >
            {showDurationBar ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>

          <Button
            onClick={toggleMute}
            variant="ghost"
            size="icon"
            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] h-9 w-9 rounded-lg transition-colors"
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </Button>

          <Button
            asChild
            variant="ghost"
            size="icon"
            className="text-zinc-400 hover:text-cyan-500 dark:hover:text-cyan-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06] h-9 w-9 rounded-lg transition-colors"
            title="Download audio"
          >
            <a href={getProxyDownloadUrl(src)} download={getDownloadFilename(src)}>
              <Download className="h-4 w-4" />
            </a>
          </Button>
        </div>
      </div>

      {showDurationBar && !loadError && (
        <div className="flex justify-between text-[10px] font-mono text-zinc-500 dark:text-zinc-400 font-bold tracking-wider px-1 animate-in slide-in-from-top-1 duration-200">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      )}
    </div>
  );
}
