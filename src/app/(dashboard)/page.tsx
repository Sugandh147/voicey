/**
 * Dashboard Command Center:
 * Displays user welcome banner, plan usage progress, AI engine telemetry, and recent audio generations.
 */
"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { trpc } from "@/lib/trpc";
import {
  Zap,
  Mic,
  AudioLines,
  History,
  ArrowRight,
  TrendingUp,
  Cpu,
  Volume2,
  Play,
  Pause,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import ProUpgradeModal from "@/components/ProUpgradeModal";

export default function DashboardPage() {
  const { user } = useUser();
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { data: planData, isLoading: planLoading } = trpc.billing.getUserPlan.useQuery();
  const { data: generations, isLoading: genLoading } = trpc.tts.getGenerations.useQuery();

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const checkoutMutation = trpc.billing.createCheckoutSession.useMutation({
    onSuccess: (data) => {
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      }
    },
    onError: (error) => {
      toast.error(error.message || "Failed to initiate upgrade process");
    },
  });

  const handleRealCheckout = () => {
    const successUrl = window.location.origin;
    checkoutMutation.mutate({ successUrl });
  };

  const playAudio = (id: string, r2Key: string) => {
    if (playingId === id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(`/api/audio/${r2Key}`);
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => {
      toast.error("Could not play audio");
      setPlayingId(null);
    };
    audio.play().catch(() => {
      toast.error("Could not play audio");
      setPlayingId(null);
    });
    audioRef.current = audio;
    setPlayingId(id);
  };

  const usageCount = planData?.usageCount || 0;
  const usageLimit = planData?.plan === "PRO" ? null : 10;
  const usagePercentage = usageLimit === null ? 0 : Math.min((usageCount / usageLimit) * 100, 100);

  return (
    <>
      <ProUpgradeModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        onRealCheckout={handleRealCheckout}
        isCheckoutPending={checkoutMutation.isPending}
        polarEnabled={planData?.polarEnabled}
      />
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Hero Command Banner */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 bg-white/95 dark:bg-[#08080f]/95 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] p-6 md:p-8 rounded-3xl shadow-sm dark:shadow-[0_0_50px_-15px_rgba(139,92,246,0.28)] transition-all duration-300 relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-violet-500/70 to-transparent" />
          <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-violet-600/15 blur-3xl animate-aurora pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

          <div className="space-y-3 relative z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-[10px] font-extrabold tracking-widest uppercase text-violet-600 dark:text-violet-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Neural Workstation Online
            </div>
            <h1 className="text-2xl md:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
              Welcome back,{" "}
              <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
                {user?.firstName || "Creator"}
              </span>
            </h1>
            <p className="text-zinc-500 dark:text-zinc-400 text-sm max-w-xl font-medium leading-relaxed">
              Synthesize studio-grade neural voices, clone custom vocals, and translate speech across 38 languages in real time.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 relative z-10 shrink-0">
            <Link href="/text-to-speech">
              <Button className="relative overflow-hidden bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold gap-2 h-11 px-5 rounded-xl active:scale-[0.98] transition-all duration-300 shadow-[0_0_25px_-4px_rgba(139,92,246,0.6)]">
                <AudioLines className="h-4 w-4 animate-float" />
                Generate Speech
              </Button>
            </Link>
            <Link href="/voices">
              <Button
                variant="outline"
                className="border-zinc-200 dark:border-white/15 bg-white dark:bg-white/[0.03] hover:bg-zinc-50 dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 font-bold gap-2 h-11 px-5 rounded-xl active:scale-[0.98] transition-all duration-300"
              >
                <Mic className="h-4 w-4 text-violet-400" />
                Clone Voice
              </Button>
            </Link>
          </div>
        </div>

        {/* Telemetry & Usage Grid */}
        <div className="grid md:grid-cols-3 gap-6">
          <Card className="col-span-1 md:col-span-2 bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] shadow-sm dark:hover:border-violet-500/30 hover:-translate-y-0.5 transition-all duration-300 rounded-2xl relative overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs font-bold text-zinc-500 dark:text-zinc-400 tracking-widest uppercase flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-violet-400" />
                Synthesis Quota Telemetry
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {planLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-1/3 bg-zinc-200 dark:bg-white/10" />
                  <Skeleton className="h-6 w-full bg-zinc-200 dark:bg-white/10" />
                </div>
              ) : (
                <>
                  <div className="flex justify-between items-end">
                    <div>
                      <span className="text-4xl font-black text-zinc-900 dark:text-white tabular-nums">
                        {usageCount}
                      </span>
                      <span className="text-zinc-500 dark:text-zinc-400 font-bold ml-1.5 text-sm">
                        / {usageLimit === null ? "Unlimited generations" : `${usageLimit} generations`}
                      </span>
                    </div>
                    <span className="text-xs text-violet-600 dark:text-violet-300 bg-violet-500/10 px-3 py-1 rounded-full font-extrabold border border-violet-500/25 tracking-wide">
                      {planData?.plan || "FREE"} TIER
                    </span>
                  </div>
                  {usageLimit !== null && (
                    <div className="space-y-2.5">
                      <Progress
                        value={usagePercentage}
                        className="h-2.5 bg-zinc-100 dark:bg-white/[0.06] [&>div]:bg-gradient-to-r [&>div]:from-violet-500 [&>div]:via-fuchsia-500 [&>div]:to-cyan-400"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-zinc-500 font-bold">
                        <span>{Math.round(usagePercentage)}% ALLOCATED</span>
                        <span>{Math.max(0, usageLimit - usageCount)} REMAINING</span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
            {planData?.plan === "FREE" && (
              <CardFooter className="border-t border-zinc-100 dark:border-white/[0.06] pt-4 mt-2">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 w-full">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                    Unlock unlimited generations and 5,000-character synthesis.
                  </span>
                  <Button
                    onClick={() => setUpgradeModalOpen(true)}
                    disabled={checkoutMutation.isPending}
                    size="sm"
                    className="bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold text-xs gap-1.5 h-8.5 px-3.5 rounded-lg active:scale-[0.98] transition-all shadow-[0_0_15px_-3px_rgba(139,92,246,0.5)]"
                  >
                    <Zap className="h-3 w-3 fill-current" />
                    Upgrade Now
                  </Button>
                </div>
              </CardFooter>
            )}
          </Card>

          <Card className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] shadow-sm dark:hover:border-cyan-500/30 hover:-translate-y-0.5 transition-all duration-300 rounded-2xl flex flex-col justify-between">
            <CardHeader className="pb-3">
              <CardTitle className="text-xs font-bold text-zinc-500 dark:text-zinc-400 tracking-widest uppercase flex items-center gap-2">
                <Cpu className="h-4 w-4 text-cyan-400" />
                AI Inference Core
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-zinc-500 dark:text-zinc-400 space-y-3.5 leading-relaxed font-medium">
              <p>Hybrid Neural TTS + Modal A10G Zero-Shot Voice Cloning pipeline active.</p>
              <div className="flex items-center justify-between gap-2.5 bg-zinc-50 dark:bg-white/[0.03] p-3 border border-zinc-200 dark:border-white/[0.08] rounded-xl animate-pulse-glow">
                <div className="flex items-center gap-2.5">
                  <div className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
                  <div>
                    <p className="font-bold text-zinc-800 dark:text-white">Neural + Chatterbox</p>
                    <p className="text-[10px] text-zinc-500 font-mono">20 Voices • 38 Languages</p>
                  </div>
                </div>
                <div className="flex items-end gap-0.5 h-4">
                  <span className="w-0.5 bg-violet-400 rounded-full h-full origin-bottom animate-wave-1" />
                  <span className="w-0.5 bg-fuchsia-400 rounded-full h-full origin-bottom animate-wave-2" />
                  <span className="w-0.5 bg-cyan-400 rounded-full h-full origin-bottom animate-wave-3" />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t border-zinc-100 dark:border-white/[0.06] pt-4">
              <a
                href="https://github.com/resemble-ai/chatterbox"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-violet-600 dark:text-cyan-400 hover:text-violet-400 font-bold inline-flex items-center gap-1 transition-all"
              >
                Explore Chatterbox Architecture
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </CardFooter>
          </Card>
        </div>

        {/* Recent Generations Deck */}
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
              <History className="h-4 w-4 text-violet-400" />
              Recent Synthesis Logs
            </h2>
            {generations && generations.length > 0 && (
              <Link
                href="/text-to-speech"
                className="text-xs text-violet-600 dark:text-violet-400 hover:text-cyan-400 font-extrabold inline-flex items-center gap-1 transition-colors"
              >
                Open Full Studio
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>

          {genLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-xl animate-pulse" />
              <Skeleton className="h-16 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-xl animate-pulse" />
            </div>
          ) : generations && generations.length > 0 ? (
            <div className="grid gap-3 w-full min-w-0">
              {generations.slice(0, 3).map((gen) => (
                <div
                  key={gen.id}
                  className="flex justify-between items-center w-full min-w-0 p-4 bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-md border border-zinc-200 dark:border-white/[0.08] hover:border-violet-400 dark:hover:border-violet-500/40 dark:hover:shadow-[0_0_25px_-10px_rgba(139,92,246,0.45)] rounded-2xl transition-all duration-300 hover:translate-x-0.5"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-zinc-50 dark:bg-white/[0.04] flex items-center justify-center text-violet-500 flex-shrink-0 border border-zinc-200 dark:border-white/10">
                      <Volume2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-zinc-800 dark:text-zinc-100 pr-4">
                        &ldquo;{gen.text}&rdquo;
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                        Voice:{" "}
                        <strong className="text-zinc-700 dark:text-violet-300 font-bold">
                          {gen.voice?.name || "Deleted"}
                        </strong>{" "}
                        • {new Date(gen.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {gen.duration && (
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-300 bg-zinc-50 dark:bg-white/[0.04] px-2.5 py-0.5 rounded-full border border-zinc-200 dark:border-white/10 font-bold flex-shrink-0">
                        {gen.duration}s
                      </span>
                    )}
                    <Button
                      onClick={() => playAudio(gen.id, gen.r2Key)}
                      variant="ghost"
                      size="icon"
                      className={`h-9 w-9 rounded-full transition-all ${
                        playingId === gen.id
                          ? "bg-violet-600 text-white shadow-[0_0_15px_rgba(139,92,246,0.6)]"
                          : "text-zinc-500 dark:text-zinc-300 hover:text-white hover:bg-violet-600"
                      }`}
                    >
                      {playingId === gen.id ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-10 bg-white/40 dark:bg-white/[0.02] border border-dashed border-zinc-200 dark:border-white/10 rounded-2xl text-center">
              <Sparkles className="h-7 w-7 text-violet-400 mb-3 animate-float" />
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-4 font-medium">
                No speech generations yet. Launch the Text-to-Speech Studio to synthesize your first track.
              </p>
              <Link href="/text-to-speech">
                <Button
                  size="sm"
                  className="bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-bold h-9 px-4 rounded-xl active:scale-95 transition-all"
                >
                  Generate First Audio
                </Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
