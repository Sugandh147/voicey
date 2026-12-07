/**
 * Speech Translator page:
 * Uses Web Speech Recognition for live voice-to-text, Google Translate for multilingual
 * translation across 38 languages, and neural speech playback with saved history.
 */
"use client";

import React, { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { SUPPORTED_LANGUAGES, getLanguageDetails } from "@/lib/languages";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Mic,
  Play,
  Trash2,
  History,
  Sparkles,
  ArrowRight,
  Languages,
  Volume2,
  Loader2,
  Globe,
  MicOff,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; [index: number]: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function SpeechTranslationPage() {
  const [sourceText, setSourceText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [sourceLang, setSourceLang] = useState("en");
  const [targetLang, setTargetLang] = useState("es");
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechVoicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const { data: history, isLoading: historyLoading, refetch: refetchHistory } =
    trpc.translation.getTranslations.useQuery();
  const translateTextMutation = trpc.translation.translateText.useMutation();
  const speakTranslationMutation = trpc.translation.speakTranslation.useMutation();
  const createTranslationMutation = trpc.translation.createTranslation.useMutation();
  const deleteTranslationMutation = trpc.translation.deleteTranslation.useMutation({
    onSuccess: () => {
      toast.success("Translation deleted from history.");
      refetchHistory();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to delete item.");
    },
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const loadVoices = () => {
      speechVoicesRef.current = window.speechSynthesis.getVoices();
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
      window.speechSynthesis.cancel();
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = sourceLang;

    rec.onresult = (event) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript) {
        setSourceText((prev) => {
          const cleanedPrev = prev.trim();
          return cleanedPrev ? `${cleanedPrev} ${finalTranscript.trim()}` : finalTranscript.trim();
        });
      }
    };

    rec.onerror = (event) => {
      if (event.error === "aborted") {
        setIsRecording(false);
        return;
      }
      if (event.error === "not-allowed") {
        toast.error("Microphone access denied. Please grant microphone permissions.");
      } else if (event.error === "no-speech") {
        toast.info("No speech detected. Try speaking closer to your microphone.");
      } else {
        toast.error(`Speech recognition error: ${event.error}`);
      }
      setIsRecording(false);
    };

    rec.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = rec;

    return () => {
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
      recognitionRef.current = null;
    };
  }, [sourceLang]);

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      toast.error(
        "Web Speech Recognition is not supported in this browser. Please use Chrome, Edge, or Safari."
      );
      return;
    }

    if (isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
      toast.success("Recording stopped. Feel free to refine the text before translating.");
    } else {
      setTranslatedText("");
      try {
        recognitionRef.current.lang = sourceLang;
        recognitionRef.current.start();
        setIsRecording(true);
        toast.info("Microphone is active. Speak clearly...");
      } catch (err) {
        console.error("Failed to start Speech Recognition:", err);
        setIsRecording(false);
      }
    }
  };

  const handleTranslate = async () => {
    if (!sourceText.trim()) {
      toast.error("Please provide some text or speak into your microphone to translate.");
      return;
    }

    const loaderId = toast.loading("Translating and processing text...");
    try {
      const res = await translateTextMutation.mutateAsync({
        text: sourceText,
        sourceLang,
        targetLang,
      });

      setTranslatedText(res.translatedText);

      await createTranslationMutation.mutateAsync({
        sourceText,
        sourceLang,
        targetText: res.translatedText,
        targetLang,
      });

      toast.success("Translation completed successfully!", { id: loaderId });
      refetchHistory();
    } catch (err: unknown) {
      console.error(err);
      const msg = err instanceof Error ? err.message : "Failed to translate speech.";
      toast.error(msg, { id: loaderId });
    }
  };

  const stopPlayback = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
  };

  const playWithBrowserFallback = (textToSpeak: string, langCode: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      toast.error("Speech Synthesis is not supported in this browser.");
      setIsPlaying(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = langCode;

    const match = speechVoicesRef.current.find(
      (v) =>
        v.lang.toLowerCase() === langCode.toLowerCase() ||
        v.lang.toLowerCase().startsWith(langCode.toLowerCase() + "-") ||
        v.lang.toLowerCase().startsWith(langCode.toLowerCase())
    );
    if (match) utterance.voice = match;

    utterance.onend = () => setIsPlaying(false);
    utterance.onerror = () => setIsPlaying(false);
    window.speechSynthesis.speak(utterance);
  };

  const handlePlayVoice = async (textToSpeak: string, langCode: string) => {
    if (isPlaying) {
      stopPlayback();
      return;
    }

    setIsPlaying(true);
    try {
      const res = await speakTranslationMutation.mutateAsync({
        text: textToSpeak,
        lang: langCode,
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => playWithBrowserFallback(textToSpeak, langCode);
      await audio.play();
    } catch {
      playWithBrowserFallback(textToSpeak, langCode);
    }
  };

  const handleSwapLanguages = () => {
    const temp = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(temp);
    setSourceText(translatedText);
    setTranslatedText("");
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-[10px] font-extrabold tracking-widest uppercase text-cyan-600 dark:text-cyan-300">
          Multilingual Bridge
        </div>
        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-zinc-900 dark:text-white flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-cyan-500 flex items-center justify-center text-white shadow-[0_0_20px_-3px_rgba(139,92,246,0.6)]">
            <Languages className="h-5 w-5" />
          </div>
          Speech{" "}
          <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">
            Translator
          </span>
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400 text-sm font-medium mt-1">
          Translate live speech and text across 38 languages with authentic accented audio playback.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] shadow-sm dark:shadow-[0_0_45px_-18px_rgba(139,92,246,0.3)] rounded-3xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-cyan-400/70 to-transparent" />
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2 text-zinc-800 dark:text-white">
                <Sparkles className="h-5 w-5 text-cyan-400 animate-pulse" />
                Translation Console
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-3 bg-zinc-50 dark:bg-[#040408] p-3.5 rounded-2xl border border-zinc-200 dark:border-white/[0.08]">
                <div className="w-full">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                    From
                  </label>
                  <Select value={sourceLang} onValueChange={setSourceLang}>
                    <SelectTrigger className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 font-semibold h-10 rounded-xl">
                      <SelectValue placeholder="Select Language" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 shadow-2xl max-h-[300px]">
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <SelectItem
                          key={lang.code}
                          value={lang.code}
                          className="focus:bg-violet-500/15 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <span>{lang.flag}</span>
                            <span>{lang.name}</span>
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                              ({lang.nativeName})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  onClick={handleSwapLanguages}
                  variant="ghost"
                  size="icon"
                  className="shrink-0 h-9 w-9 rounded-xl hover:bg-zinc-200/70 dark:hover:bg-white/10 text-zinc-500 dark:text-cyan-400 mt-4 active:scale-95 transition-all"
                  title="Swap languages"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>

                <div className="w-full">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-1">
                    To
                  </label>
                  <Select value={targetLang} onValueChange={setTargetLang}>
                    <SelectTrigger className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 font-semibold h-10 rounded-xl">
                      <SelectValue placeholder="Select Language" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#0b0b14] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 shadow-2xl max-h-[300px]">
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <SelectItem
                          key={lang.code}
                          value={lang.code}
                          className="focus:bg-violet-500/15 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <span>{lang.flag}</span>
                            <span>{lang.name}</span>
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                              ({lang.nativeName})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between items-center text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <label htmlFor="source-text" className="uppercase tracking-wider text-[11px]">
                    Original Speech / Text
                  </label>
                  {isRecording && (
                    <span className="flex items-center gap-1.5 text-rose-500 font-extrabold animate-pulse">
                      <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                      Listening Live...
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Textarea
                    id="source-text"
                    placeholder="Click the microphone button to speak, or type text directly here..."
                    value={sourceText}
                    onChange={(e) => setSourceText(e.target.value)}
                    className="min-h-[130px] pr-14 bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus-visible:ring-violet-500/20 focus-visible:border-violet-500/60 font-medium rounded-2xl p-4 leading-relaxed"
                  />

                  <Button
                    onClick={toggleRecording}
                    variant="ghost"
                    size="icon"
                    className={`absolute bottom-3.5 right-3.5 h-10 w-10 rounded-full transition-all ${
                      isRecording
                        ? "bg-rose-600 hover:bg-rose-500 text-white shadow-[0_0_20px_rgba(225,29,72,0.65)] scale-105"
                        : "bg-white/5 text-zinc-500 dark:text-zinc-300 hover:bg-violet-600 hover:text-white"
                    }`}
                    title={isRecording ? "Stop recording" : "Record your speech"}
                  >
                    {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              <Button
                onClick={handleTranslate}
                disabled={translateTextMutation.isPending || !sourceText.trim()}
                className="w-full h-12 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold rounded-2xl shadow-[0_0_28px_-5px_rgba(139,92,246,0.65)] active:scale-[0.98] transition-all duration-300 gap-2 cursor-pointer"
              >
                {translateTextMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    Translating Multilingual Speech...
                  </>
                ) : (
                  <>
                    <Languages className="h-4 w-4" />
                    Translate Speech
                  </>
                )}
              </Button>

              {translatedText && (
                <div className="pt-2 animate-in fade-in duration-300">
                  <div className="bg-violet-50/50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 rounded-2xl p-4.5 space-y-3">
                    <div className="flex justify-between items-center text-xs font-bold text-violet-600 dark:text-cyan-300">
                      <span>Translated Output ({getLanguageDetails(targetLang).name})</span>
                      <Button
                        onClick={() => handlePlayVoice(translatedText, targetLang)}
                        disabled={speakTranslationMutation.isPending}
                        size="sm"
                        className="bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold h-8 text-xs gap-1.5 px-3.5 rounded-xl active:scale-95 transition-all shrink-0"
                      >
                        {speakTranslationMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className={`h-3.5 w-3.5 ${isPlaying ? "animate-bounce" : ""}`} />
                        )}
                        {isPlaying ? "Stop" : "Speak Out Loud"}
                      </Button>
                    </div>
                    <p className="text-sm font-semibold text-zinc-800 dark:text-white leading-relaxed">
                      {translatedText}
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border-zinc-200 dark:border-white/[0.08] p-5 text-sm space-y-4 rounded-2xl">
            <h4 className="font-bold text-zinc-700 dark:text-white flex items-center gap-2 text-xs uppercase tracking-widest">
              <Globe className="h-4 w-4 text-cyan-400" />
              Translator Telemetry
            </h4>
            <div className="space-y-3 text-zinc-500 dark:text-zinc-400 text-xs font-semibold leading-relaxed">
              <p>
                Speech-to-text uses live browser recognition, while playback streams native-accented neural speech.
              </p>
              <div className="flex justify-between items-center bg-zinc-50 dark:bg-white/[0.03] p-3 rounded-xl border border-zinc-200 dark:border-white/[0.08]">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Accented Playback</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">ENABLED</span>
              </div>
              <div className="flex justify-between items-center bg-zinc-50 dark:bg-white/[0.03] p-3 rounded-xl border border-zinc-200 dark:border-white/[0.08]">
                <span className="font-bold text-zinc-700 dark:text-zinc-300">Live Mic Recognition</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">READY</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="space-y-4 pt-4">
        <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
          <History className="h-4 w-4 text-cyan-400" />
          Translation History
        </h2>

        {historyLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
            <Skeleton className="h-20 w-full bg-zinc-200/60 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
          </div>
        ) : history && history.length > 0 ? (
          <div className="grid gap-3 w-full min-w-0">
            {history.map((item) => {
              const srcDetails = getLanguageDetails(item.sourceLang);
              const tgtDetails = getLanguageDetails(item.targetLang);
              return (
                <div
                  key={item.id}
                  className="flex flex-col md:flex-row justify-between items-start md:items-center p-4.5 bg-white dark:bg-[#08080f]/90 backdrop-blur-md border border-zinc-200 dark:border-white/[0.08] hover:border-violet-400 dark:hover:border-cyan-500/40 rounded-2xl gap-4 transition-all duration-300 hover:translate-x-0.5"
                >
                  <div className="flex-1 space-y-2 min-w-0 w-full">
                    <div className="flex items-center gap-2.5 text-[10px] text-zinc-500 font-extrabold uppercase">
                      <span className="flex items-center gap-1 bg-zinc-100 dark:bg-white/[0.05] px-2.5 py-0.5 rounded-full border border-zinc-200/60 dark:border-white/10 text-zinc-700 dark:text-zinc-300">
                        {srcDetails.flag} {srcDetails.name}
                      </span>
                      <ArrowRight className="h-3 w-3 text-cyan-400" />
                      <span className="flex items-center gap-1 bg-violet-500/10 px-2.5 py-0.5 rounded-full border border-violet-500/25 text-violet-700 dark:text-cyan-300">
                        {tgtDetails.flag} {tgtDetails.name}
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] font-bold text-zinc-500 block">Original</span>
                        <p className="font-semibold text-zinc-700 dark:text-zinc-300 truncate">
                          &ldquo;{item.sourceText}&rdquo;
                        </p>
                      </div>
                      <div className="border-t sm:border-t-0 sm:border-l border-zinc-100 dark:border-white/[0.08] pt-2 sm:pt-0 sm:pl-3">
                        <span className="text-[10px] font-bold text-cyan-500/80 block">Translated</span>
                        <p className="font-extrabold text-violet-700 dark:text-cyan-300 truncate">
                          &ldquo;{item.targetText}&rdquo;
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                    <Button
                      onClick={() => handlePlayVoice(item.targetText, item.targetLang)}
                      size="sm"
                      variant="secondary"
                      className="bg-zinc-100 dark:bg-white/[0.06] hover:bg-violet-600 hover:text-white text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 text-xs h-8 px-3.5 gap-1.5 rounded-xl active:scale-95 transition-all font-bold"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Replay
                    </Button>
                    <Button
                      onClick={() => {
                        if (confirm("Are you sure you want to remove this translation from history?")) {
                          deleteTranslationMutation.mutate({ id: item.id });
                        }
                      }}
                      disabled={deleteTranslationMutation.isPending}
                      size="sm"
                      variant="ghost"
                      className="text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 h-8 w-8 rounded-lg transition-colors"
                      title="Delete Translation"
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
            <Languages className="h-8 w-8 text-cyan-400 mb-3 animate-float" />
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-xs font-medium">
              No translation history yet. Enter text or speak into the mic to translate.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
