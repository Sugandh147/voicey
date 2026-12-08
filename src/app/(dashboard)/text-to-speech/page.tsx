/**
 * Text-to-Speech Studio page:
 * Allows writing/rewriting scripts, picking a voice, language, tone, emotion tag,
 * and exaggeration strength, then playing and downloading the generated speech.
 */
"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { WaveformPlayer } from "@/components/WaveformPlayer";
import { SUPPORTED_LANGUAGES, getLanguageDetails } from "@/lib/languages";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AudioLines,
  Sparkles,
  Volume2,
  History,
  Play,
  Download,
  Calendar,
  Layers,
  ArrowUpCircle,
  Globe,
  Wand2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { rewriteTextForTone } from "@/lib/rewriter";

const EMOTIONS = [
  { id: "cheerful", name: "Cheerful", emoji: "😊" },
  { id: "serious", name: "Serious", emoji: "🏛️" },
  { id: "monotone", name: "Monotone", emoji: "🤖" },
  { id: "fully_expressive", name: "Fully Expressive", emoji: "🔥" },
  { id: "melodious", name: "Melodious", emoji: "🎶" },
  { id: "whispering", name: "Whispering", emoji: "🤫" },
  { id: "singing", name: "Singing", emoji: "🎤" },
  { id: "deep", name: "Deep", emoji: "🌊" },
];

const TONE_LABELS: Record<string, string> = {
  cinematic: "🎬 Cinematic",
  documentary: "📽️ Documentary",
  conversational: "💬 Conversational",
  podcast: "🎙️ Podcast",
};

const EMOTION_LABELS: Record<string, string> = {
  cheerful: "😊 Cheerful",
  serious: "🏛️ Serious",
  monotone: "🤖 Monotone",
  fully_expressive: "🔥 Expressive",
  melodious: "🎶 Melodious",
  whispering: "🤫 Whispering",
  singing: "🎤 Singing",
  deep: "🌊 Deep",
};

function TextToSpeechContent() {
  const searchParams = useSearchParams();
  const voiceQueryParam = searchParams.get("voice");

  const [inputText, setInputText] = useState("");
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const [exaggeration, setExaggeration] = useState(0.5);
  const [targetLang, setTargetLang] = useState("en");
  const [tone, setTone] = useState("podcast");
  const [emotion, setEmotion] = useState("cheerful");
  const [autoRewrite, setAutoRewrite] = useState(false);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);

  const { data: planData, refetch: refetchPlan } = trpc.billing.getUserPlan.useQuery();
  const { data: voices, isLoading: voicesLoading } = trpc.voices.getVoices.useQuery();
  const { data: generations, isLoading: genLoading, refetch: refetchGen } =
    trpc.tts.getGenerations.useQuery();

  const effectiveVoiceId =
    selectedVoiceId ||
    (voices && voices.length > 0
      ? voiceQueryParam && voices.some((v) => v.id === voiceQueryParam)
        ? voiceQueryParam
        : voices[0].id
      : "");

  const handleToneChange = (newTone: string) => {
    setTone(newTone);
    if (autoRewrite && inputText.trim()) {
      const rewritten = rewriteTextForTone(inputText, newTone);
      setInputText(rewritten);
      toast.info(`Script rewritten in ${newTone} style!`);
    }
  };

  const maxChars = planData?.plan === "PRO" ? 5000 : 500;
  const isOverLimit = inputText.length > maxChars;

  const generateSpeechMutation = trpc.tts.generateSpeech.useMutation({
    onSuccess: (data) => {
      toast.success("Speech generated successfully!");
      setActiveAudioUrl(`/api/audio/${data.r2Key}`);
      refetchGen();
      refetchPlan();
    },
    onError: (error) => {
      toast.error(error.message || "Failed to generate speech. Please try again.");
    },
  });

  const deleteGenerationMutation = trpc.tts.deleteGeneration.useMutation({
    onSuccess: () => {
      toast.success("Generation removed from history.");
      refetchGen();
    },
    onError: (error) => {
      toast.error(error.message || "Failed to delete generation.");
    },
  });

  const handleGenerate = () => {
    if (!inputText.trim()) {
      toast.error("Please enter some text to generate speech.");
      return;
    }
    if (!effectiveVoiceId) {
      toast.error("Please select a voice first.");
      return;
    }
    if (isOverLimit) {
      toast.error(`Text length exceeds maximum allowed character limit (${maxChars} chars).`);
      return;
    }

    generateSpeechMutation.mutate({
      text: inputText,
      voiceId: effectiveVoiceId,
      exaggeration,
      targetLang,
      tone,
      emotion,
    });
  };

  const selectedVoice = voices?.find((v) => v.id === effectiveVoiceId);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-1.5">
        <div className="inline-flex w-fit items-center gap-2 px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/25 text-[10px] font-extrabold tracking-widest uppercase text-violet-600 dark:text-violet-300">
          Neural Speech Engine
        </div>
        <h1 className="text-3xl font-black tracking-tight text-zinc-900 dark:text-white">
          Text to Speech{" "}
          <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">
            Studio
          </span>
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400 text-sm font-medium">
          Shape vocal identity, tone, emotion, and expressiveness with sub-second neural synthesis.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] shadow-sm dark:shadow-[0_0_45px_-18px_rgba(139,92,246,0.3)] rounded-3xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-violet-500/70 to-transparent" />
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2 text-zinc-800 dark:text-white">
                <Sparkles className="h-5 w-5 text-violet-400 animate-float" />
                Synthesis Console
              </CardTitle>
              <CardDescription className="text-zinc-500 dark:text-zinc-400 font-medium">
                Configure script, speaker persona, emotion, and acoustic intensity.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2.5">
                <div className="flex justify-between items-center text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <label htmlFor="tts-text" className="uppercase tracking-wider text-[11px]">
                    Script Input
                  </label>
                  <span
                    className={`font-mono ${
                      isOverLimit ? "text-rose-500 font-extrabold" : "text-zinc-400 dark:text-zinc-400"
                    }`}
                  >
                    {inputText.length} / {maxChars} chars
                  </span>
                </div>
                <Textarea
                  id="tts-text"
                  placeholder="Enter your script here — e.g. a dramatic movie narration, a lively podcast intro, or a multilingual greeting..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="min-h-[150px] bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 focus-visible:ring-violet-500/25 focus-visible:border-violet-500/60 text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 font-medium rounded-2xl p-4 leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-white/[0.06] mt-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="auto-rewrite-toggle"
                      checked={autoRewrite}
                      onChange={(e) => setAutoRewrite(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300 dark:border-white/20 text-violet-600 focus:ring-violet-500/25 cursor-pointer accent-violet-500"
                    />
                    <label
                      htmlFor="auto-rewrite-toggle"
                      className="text-xs font-bold text-zinc-500 dark:text-zinc-400 cursor-pointer select-none"
                    >
                      Auto-Rewrite on Tone Change
                    </label>
                  </div>

                  <Button
                    type="button"
                    onClick={() => {
                      if (!inputText.trim()) {
                        toast.error("Please enter some text first.");
                        return;
                      }
                      const rewritten = rewriteTextForTone(inputText, tone);
                      setInputText(rewritten);
                      toast.success(`Rewritten for ${tone} tone!`);
                    }}
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs font-bold gap-1.5 border-zinc-200 dark:border-violet-500/30 bg-white dark:bg-violet-500/10 text-zinc-700 dark:text-violet-200 hover:bg-zinc-50 dark:hover:bg-violet-500/20 rounded-xl active:scale-95 transition-all cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-violet-400" />
                    Rewrite to {tone} style
                  </Button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-5">
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    Language
                  </label>
                  <Select value={targetLang} onValueChange={setTargetLang}>
                    <SelectTrigger className="w-full bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 focus:ring-violet-500/20 text-left text-zinc-800 dark:text-zinc-100 font-semibold rounded-xl">
                      <SelectValue placeholder="Select Language" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 shadow-2xl max-h-[220px]">
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <SelectItem
                          key={lang.code}
                          value={lang.code}
                          className="focus:bg-violet-50 dark:focus:bg-violet-500/15 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <span>{lang.flag}</span>
                            <span>{lang.name}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    Voice Persona
                  </label>
                  {voicesLoading ? (
                    <Skeleton className="h-10 w-full bg-zinc-100 dark:bg-white/5 rounded-xl" />
                  ) : (
                    <Select value={effectiveVoiceId} onValueChange={setSelectedVoiceId}>
                      <SelectTrigger className="w-full bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 focus:ring-violet-500/20 text-left text-zinc-800 dark:text-zinc-100 font-semibold rounded-xl">
                        <SelectValue placeholder="Select a voice model" />
                      </SelectTrigger>
                      <SelectContent className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 shadow-2xl">
                        {voices &&
                          voices.map((v) => (
                            <SelectItem
                              key={v.id}
                              value={v.id}
                              className="focus:bg-violet-50 dark:focus:bg-violet-500/15 font-medium cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                {v.name}
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                                    v.isSystem
                                      ? "bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/25"
                                      : "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-500/25"
                                  }`}
                                >
                                  {v.isSystem ? "System" : "Custom"}
                                </span>
                              </span>
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    Delivery Tone
                  </label>
                  <Select value={tone} onValueChange={handleToneChange}>
                    <SelectTrigger className="w-full bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 focus:ring-violet-500/20 text-left text-zinc-800 dark:text-zinc-100 font-semibold rounded-xl">
                      <SelectValue placeholder="Select Tone" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 shadow-2xl">
                      <SelectItem value="podcast" className="focus:bg-violet-500/15 cursor-pointer font-medium">
                        🎙️ Podcast
                      </SelectItem>
                      <SelectItem value="cinematic" className="focus:bg-violet-500/15 cursor-pointer font-medium">
                        🎬 Cinematic
                      </SelectItem>
                      <SelectItem value="documentary" className="focus:bg-violet-500/15 cursor-pointer font-medium">
                        📽️ Documentary
                      </SelectItem>
                      <SelectItem value="conversational" className="focus:bg-violet-500/15 cursor-pointer font-medium">
                        💬 Conversational
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                    <span>Exaggeration</span>
                    <span className="text-violet-600 dark:text-cyan-400 font-mono font-extrabold">
                      {exaggeration.toFixed(2)}
                    </span>
                  </div>
                  <div className="pt-2.5 px-1">
                    <Slider
                      value={[exaggeration]}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      onValueChange={(val) => setExaggeration(val[0])}
                      className="[&>span:first-child]:bg-zinc-200 dark:[&>span:first-child]:bg-white/10 [&>span:first-child>span]:bg-gradient-to-r [&>span:first-child>span]:from-violet-500 [&>span:first-child>span]:to-cyan-400"
                    />
                    <div className="flex justify-between text-[9px] font-mono text-zinc-400 dark:text-zinc-500 font-bold mt-2">
                      <span>0.0 FLAT</span>
                      <span>1.0 MAX</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-zinc-200 dark:border-white/[0.06]">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-extrabold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest">
                    Emotion Style Tag
                  </label>
                  <span className="text-[10px] text-violet-600 dark:text-cyan-300 font-extrabold bg-violet-50 dark:bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-violet-100 dark:border-cyan-500/25 capitalize">
                    {EMOTIONS.find((e) => e.id === emotion)?.name || emotion}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {EMOTIONS.map((emo) => (
                    <button
                      key={emo.id}
                      type="button"
                      onClick={() => setEmotion(emo.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-300 active:scale-95 flex items-center gap-2 cursor-pointer border ${
                        emotion === emo.id
                          ? "bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 border-violet-400/50 text-white shadow-[0_0_20px_-4px_rgba(139,92,246,0.7)] scale-[1.03]"
                          : "bg-zinc-50 hover:bg-zinc-100 dark:bg-white/[0.03] dark:hover:bg-white/[0.07] border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                      }`}
                    >
                      <span className="text-sm shrink-0">{emo.emoji}</span>
                      <span>{emo.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <Button
                onClick={handleGenerate}
                disabled={generateSpeechMutation.isPending || !inputText.trim() || isOverLimit}
                className="relative overflow-hidden w-full h-12 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold rounded-2xl shadow-[0_0_30px_-5px_rgba(139,92,246,0.65)] hover:shadow-[0_0_40px_-4px_rgba(139,92,246,0.85)] active:scale-[0.98] transition-all duration-300 gap-2.5 cursor-pointer"
              >
                {generateSpeechMutation.isPending ? (
                  <>
                    <div className="flex items-end gap-0.5 h-4">
                      <span className="w-0.5 bg-white rounded-full h-full origin-bottom animate-wave-1" />
                      <span className="w-0.5 bg-cyan-200 rounded-full h-full origin-bottom animate-wave-2" />
                      <span className="w-0.5 bg-white rounded-full h-full origin-bottom animate-wave-3" />
                    </div>
                    {selectedVoice && !selectedVoice.isSystem
                      ? "Cloning your voice on GPU (first run ~1 min)..."
                      : "Synthesizing Neural Speech..."}
                  </>
                ) : (
                  <>
                    <AudioLines className="h-4.5 w-4.5" />
                    Generate Audio Speech
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {activeAudioUrl && (
            <div className="space-y-2.5 animate-in slide-in-from-top-3 duration-300">
              <div className="flex items-center gap-2 px-1">
                <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_#22d3ee]" />
                <h3 className="text-[11px] font-extrabold text-zinc-500 dark:text-cyan-300 uppercase tracking-widest">
                  Live Output Waveform
                </h3>
              </div>
              <WaveformPlayer src={activeAudioUrl} />
            </div>
          )}
        </div>

        {/* Right Telemetry Sidebar */}
        <div className="space-y-6">
          <Card className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] p-5 text-sm space-y-4 rounded-2xl">
            <h4 className="font-bold text-zinc-700 dark:text-white flex items-center gap-2 text-xs uppercase tracking-widest">
              <Layers className="h-4 w-4 text-violet-400" />
              Active Voice Spec
            </h4>
            {selectedVoice ? (
              <div className="space-y-3 text-zinc-500 dark:text-zinc-400 text-xs font-semibold">
                <div className="flex justify-between items-center py-1.5 border-b border-zinc-100 dark:border-white/[0.06]">
                  <span>Persona</span>
                  <span className="font-bold text-zinc-800 dark:text-white">{selectedVoice.name}</span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-zinc-100 dark:border-white/[0.06]">
                  <span>Engine</span>
                  <span className="text-zinc-800 dark:text-violet-300 font-bold">
                    {selectedVoice.isSystem ? "Neural Studio" : "Modal GPU Clone"}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1.5 border-b border-zinc-100 dark:border-white/[0.06]">
                  <span>Emotion</span>
                  <span className="text-zinc-800 dark:text-fuchsia-300 font-bold capitalize">
                    {emotion.replace("_", " ")}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span>Status</span>
                  <span className="text-emerald-600 dark:text-emerald-300 font-bold bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    ONLINE
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400 font-bold">Select a voice model to inspect telemetry.</p>
            )}
          </Card>

          {planData?.plan === "FREE" && (
            <Card className="bg-gradient-to-br from-violet-600/10 via-fuchsia-600/5 to-cyan-500/10 border border-violet-500/25 p-5 space-y-3 rounded-2xl">
              <div className="flex items-center gap-2">
                <ArrowUpCircle className="h-5 w-5 text-violet-400 animate-float" />
                <h4 className="font-bold text-zinc-800 dark:text-white text-sm">
                  Need longer scripts?
                </h4>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed font-medium">
                Upgrade to Pro to expand synthesis limits from 500 to{" "}
                <strong className="text-zinc-800 dark:text-cyan-300 font-bold">5,000 characters</strong> per generation.
              </p>
            </Card>
          )}
        </div>
      </div>

      {/* Generation History */}
      <div className="space-y-5 pt-8 border-t border-zinc-200 dark:border-white/[0.07]">
        <h2 className="text-lg font-bold tracking-tight text-zinc-800 dark:text-white flex items-center gap-2">
          <History className="h-4 w-4 text-violet-400" />
          Synthesis History
        </h2>

        {genLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
            <Skeleton className="h-16 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
          </div>
        ) : generations && generations.length > 0 ? (
          <div className="grid gap-3 w-full min-w-0">
            {generations.map((gen) => {
              const audioUrl = `/api/audio/${gen.r2Key}`;
              const langDetails = getLanguageDetails(gen.targetLang || "en");
              const ext = gen.r2Key.endsWith(".wav") ? "wav" : "mp3";
              return (
                <div
                  key={gen.id}
                  className="flex flex-col sm:flex-row justify-between items-start sm:items-center w-full min-w-0 p-4 bg-white dark:bg-[#08080f]/90 backdrop-blur-md border border-zinc-200 dark:border-white/[0.08] hover:border-violet-400 dark:hover:border-violet-500/40 dark:hover:shadow-[0_0_25px_-10px_rgba(139,92,246,0.45)] rounded-2xl gap-4 transition-all duration-300 hover:translate-x-0.5"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0 w-full">
                    <div className="h-10 w-10 rounded-xl bg-zinc-50 dark:bg-white/[0.04] flex items-center justify-center text-violet-400 shrink-0 border border-zinc-200 dark:border-white/10">
                      <Volume2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold truncate text-zinc-800 dark:text-zinc-100">
                        &ldquo;{gen.text}&rdquo;
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-zinc-500 dark:text-zinc-400 font-bold mt-1">
                        <span className="text-zinc-700 dark:text-zinc-200 font-bold">
                          Voice: {gen.voice?.name || "Deleted"}
                        </span>
                        <span>•</span>
                        <span className="capitalize font-bold text-violet-600 dark:text-violet-300 bg-violet-500/10 px-2 py-0.5 rounded-full border border-violet-500/20 text-[9px]">
                          {TONE_LABELS[gen.tone || "podcast"] || "🎙️ Podcast"}
                        </span>
                        <span>•</span>
                        <span className="capitalize font-bold text-fuchsia-600 dark:text-fuchsia-300 bg-fuchsia-500/10 px-2 py-0.5 rounded-full border border-fuchsia-500/20 text-[9px]">
                          {EMOTION_LABELS[gen.emotion || "cheerful"] || "😊 Cheerful"}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1 text-cyan-600 dark:text-cyan-300">
                          <Globe className="h-3 w-3" />
                          {langDetails.flag} {langDetails.name}
                        </span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(gen.createdAt).toLocaleDateString()}
                        </span>
                        {gen.duration && (
                          <>
                            <span>•</span>
                            <span className="font-mono">{gen.duration}s</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <Button
                      onClick={() => {
                        setActiveAudioUrl(audioUrl);
                        setTargetLang(gen.targetLang || "en");
                        setTone(gen.tone || "podcast");
                        setEmotion(gen.emotion || "cheerful");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      size="sm"
                      variant="secondary"
                      className="bg-zinc-100 dark:bg-white/[0.06] hover:bg-violet-600 hover:text-white text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 text-xs h-8 px-3.5 gap-1.5 rounded-xl active:scale-95 transition-all font-bold"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Listen
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      variant="ghost"
                      className="text-zinc-400 hover:text-cyan-400 hover:bg-white/[0.06] h-8 w-8 rounded-lg transition-colors"
                      title="Download"
                    >
                      <a href={`${audioUrl}?download=true`} download={`voicey-gen-${gen.id}.${ext}`}>
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                    <Button
                      onClick={() => {
                        if (confirm("Delete this generation from history?")) {
                          deleteGenerationMutation.mutate({ id: gen.id });
                        }
                      }}
                      disabled={deleteGenerationMutation.isPending}
                      size="sm"
                      variant="ghost"
                      className="text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 h-8 w-8 rounded-lg transition-colors"
                      title="Delete generation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center p-12 bg-white/40 dark:bg-white/[0.02] border border-dashed border-zinc-200 dark:border-white/10 rounded-2xl text-center">
            <AudioLines className="h-8 w-8 text-violet-400 mb-3 animate-float" />
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm font-medium">
              Your generation history is empty. Enter a script above and click Generate to synthesize speech.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TextToSpeechPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-12 w-64 bg-zinc-200 dark:bg-white/5 rounded-xl" />
          <Skeleton className="h-96 w-full bg-zinc-200 dark:bg-white/5 rounded-3xl" />
        </div>
      }
    >
      <TextToSpeechContent />
    </Suspense>
  );
}
