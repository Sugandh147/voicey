/**
 * Voice Library & Voice Cloning page:
 * Displays the 20 preset voices and lets users upload audio or record via microphone
 * (encoded to 16-bit PCM WAV in browser) to create custom cloned voices.
 */
"use client";

import React, { useState, useRef } from "react";
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Mic,
  Trash2,
  UploadCloud,
  Sparkles,
  Volume2,
  Loader2,
  Plus,
  AudioLines,
  Square,
} from "lucide-react";
import { toast } from "sonner";

/** Convert any browser-recorded Audio Blob into a genuine 16-bit mono PCM WAV Blob. */
async function convertBlobToWav(blob: Blob): Promise<Blob> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const sampleRate = audioBuffer.sampleRate;
    const channelData = audioBuffer.getChannelData(0);
    const numSamples = channelData.length;
    const dataSize = numSamples * 2;
    const wavBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(wavBuffer);

    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      const sample = Math.max(-1, Math.min(1, channelData[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }

    return new Blob([wavBuffer], { type: "audio/wav" });
  } finally {
    await audioCtx.close();
  }
}

export default function VoicesPage() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [voiceName, setVoiceName] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const recordedUrlRef = useRef<string | null>(null);

  const { data: voices, isLoading: voicesLoading, refetch: refetchVoices } = trpc.voices.getVoices.useQuery();
  const getPresignedUrlMutation = trpc.voices.getPresignedUploadUrl.useMutation();
  const createVoiceMutation = trpc.voices.createVoice.useMutation();
  const deleteVoiceMutation = trpc.voices.deleteVoice.useMutation({
    onSuccess: () => {
      toast.success("Voice deleted successfully.");
      refetchVoices();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to delete voice.");
    },
  });

  const resetRecorder = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
    setIsRecording(false);
    setRecordedBlob(null);
    setRecordingSeconds(0);
    setRecordedUrl(null);
    mediaRecorderRef.current = null;
    streamRef.current = null;
  };

  const handleDialogOpenChange = (open: boolean) => {
    setIsDialogOpen(open);
    if (!open) {
      setVoiceName("");
      setUploadFile(null);
      resetRecorder();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }
  };

  const startRecording = async () => {
    try {
      resetRecorder();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined;
      const mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      const chunks: BlobPart[] = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const rawBlob = new Blob(chunks, { type: mediaRecorder.mimeType || "audio/webm" });
        try {
          const wavBlob = await convertBlobToWav(rawBlob);
          const url = URL.createObjectURL(wavBlob);
          recordedUrlRef.current = url;
          setRecordedBlob(wavBlob);
          setRecordedUrl(url);
          toast.success("Recording completed. Review your sample below.");
        } catch {
          const url = URL.createObjectURL(rawBlob);
          recordedUrlRef.current = url;
          setRecordedBlob(rawBlob);
          setRecordedUrl(url);
          toast.success("Recording completed. Review your sample below.");
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 29) {
            stopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);

      toast.info("Recording started. Talk clearly into your microphone.");
    } catch (error) {
      console.error("Microphone access error:", error);
      toast.error("Could not access microphone. Ensure permissions are granted.");
    }
  };

  const handleCloneVoice = async () => {
    if (!voiceName.trim()) {
      toast.error("Please provide a name for the custom voice.");
      return;
    }

    let sampleBlob: Blob | File | null = null;
    let filename = "sample.wav";
    let contentType = "audio/wav";

    if (uploadFile) {
      sampleBlob = uploadFile;
      filename = uploadFile.name;
      contentType = uploadFile.type || "audio/wav";
    } else if (recordedBlob) {
      sampleBlob = recordedBlob;
      contentType = recordedBlob.type || "audio/wav";
      filename = contentType.includes("webm") ? "recording.webm" : "recording.wav";
    }

    if (!sampleBlob) {
      toast.error("Please either upload an audio sample or record one.");
      return;
    }

    setIsSubmitting(true);
    const loadingToastId = toast.loading("Uploading voice sample and cloning model...");

    try {
      const { uploadUrl, r2Key } = await getPresignedUrlMutation.mutateAsync({
        filename,
        contentType,
      });

      const response = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
        },
        body: sampleBlob,
      });

      if (!response.ok) {
        throw new Error("Failed to upload voice sample payload.");
      }

      await createVoiceMutation.mutateAsync({
        name: voiceName.trim(),
        r2Key,
      });

      toast.success("Voice successfully added to library!", { id: loadingToastId });
      handleDialogOpenChange(false);
      refetchVoices();
    } catch (error: unknown) {
      console.error("Cloning error:", error);
      const msg = error instanceof Error ? error.message : "Failed to clone voice sample. Please try again.";
      toast.error(msg, { id: loadingToastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete "${name}"? This cannot be undone.`)) {
      deleteVoiceMutation.mutate({ id });
    }
  };

  const formatSeconds = (sec: number) => `0:${sec < 10 ? "0" : ""}${sec}`;

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-fuchsia-500/10 border border-fuchsia-500/25 text-[10px] font-extrabold tracking-widest uppercase text-fuchsia-600 dark:text-fuchsia-300">
            Voice Matrix & Cloning Lab
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-zinc-900 dark:text-white">
            Voice{" "}
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
              Library
            </span>
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-sm font-medium">
            20 studio neural voices ready out-of-the-box, plus instant zero-shot cloning from your microphone or audio.
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={handleDialogOpenChange}>
          <DialogTrigger asChild>
            <Button className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold gap-2 h-11 px-5 rounded-xl active:scale-[0.98] transition-all duration-300 shadow-[0_0_25px_-4px_rgba(139,92,246,0.65)] cursor-pointer">
              <Plus className="h-4 w-4" />
              Clone Custom Voice
            </Button>
          </DialogTrigger>

          <DialogContent className="bg-white dark:bg-[#08080f] border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-100 max-w-md shadow-2xl dark:shadow-[0_0_50px_-10px_rgba(139,92,246,0.45)] rounded-3xl animate-in zoom-in-95 duration-200">
            <DialogHeader>
              <DialogTitle className="text-lg font-black text-zinc-800 dark:text-white">
                Clone New Voice
              </DialogTitle>
              <DialogDescription className="text-zinc-500 dark:text-zinc-400 text-xs font-semibold">
                Upload or record a 5–30s clear voice sample to synthesize speech in that voice.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                  Voice Name
                </label>
                <Input
                  placeholder="e.g. Morgan's Clone"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="bg-zinc-50 dark:bg-[#040408] border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus-visible:ring-violet-500/20 focus-visible:border-violet-500/60 font-semibold rounded-xl"
                />
              </div>

              <div className="space-y-3 pt-2">
                <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                  Voice Sample (choose one)
                </label>

                <div className="border border-dashed border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#040408] hover:bg-zinc-100/60 dark:hover:bg-white/[0.04] rounded-2xl p-5 flex flex-col items-center justify-center text-center relative hover:border-violet-500/50 transition-all duration-300">
                  <Input
                    type="file"
                    accept="audio/wav,audio/mp3,audio/mpeg,audio/x-wav,audio/webm,audio/ogg"
                    disabled={isRecording}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setUploadFile(e.target.files[0]);
                        resetRecorder();
                      }
                    }}
                    className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <UploadCloud className="h-8 w-8 text-violet-400 mb-2 animate-float" />
                  <p className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                    {uploadFile ? uploadFile.name : "Drop or click to upload audio sample"}
                  </p>
                  <p className="text-[10px] text-zinc-400 dark:text-zinc-500 font-bold mt-1">
                    WAV or MP3 • max 30s
                  </p>
                </div>

                <div className="relative flex py-1.5 items-center">
                  <div className="flex-grow border-t border-zinc-200 dark:border-white/10"></div>
                  <span className="flex-shrink mx-3 text-[10px] text-zinc-400 dark:text-zinc-500 font-bold uppercase tracking-wider">
                    or
                  </span>
                  <div className="flex-grow border-t border-zinc-200 dark:border-white/10"></div>
                </div>

                <div
                  className={`bg-zinc-50 dark:bg-[#040408] border border-zinc-200 dark:border-white/10 rounded-2xl p-4 flex flex-col items-center justify-center space-y-3 transition-all ${
                    isRecording ? "animate-pulse-glow border-rose-500/60" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isRecording ? (
                      <Button
                        onClick={stopRecording}
                        size="sm"
                        variant="destructive"
                        className="h-9 gap-1.5 px-4 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl cursor-pointer shadow-[0_0_18px_rgba(225,29,72,0.5)]"
                      >
                        <Square className="h-3.5 w-3.5 fill-current animate-pulse" />
                        Stop ({formatSeconds(recordingSeconds)})
                      </Button>
                    ) : (
                      <Button
                        onClick={startRecording}
                        disabled={!!uploadFile}
                        size="sm"
                        variant="secondary"
                        className="bg-white dark:bg-white/[0.05] hover:bg-zinc-100 dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 h-9 gap-1.5 px-4 rounded-xl active:scale-95 transition-all duration-300 font-semibold cursor-pointer"
                      >
                        <Mic className="h-4 w-4 text-violet-400" />
                        Record Live Mic
                      </Button>
                    )}
                  </div>

                  {recordedUrl && (
                    <div className="w-full pt-1.5 flex items-center justify-between gap-3 bg-white dark:bg-white/[0.04] border border-zinc-200 dark:border-white/10 rounded-xl p-2 px-3 animate-in fade-in duration-200">
                      <span className="text-[10px] text-zinc-500 dark:text-cyan-300 font-extrabold uppercase tracking-widest flex items-center gap-1.5">
                        <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
                        WAV Ready
                      </span>
                      <audio src={recordedUrl} controls className="h-7 w-40 select-none outline-none scale-90" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <DialogFooter className="border-t border-zinc-200 dark:border-white/[0.08] pt-4">
              <Button
                variant="ghost"
                onClick={() => handleDialogOpenChange(false)}
                className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 rounded-xl"
              >
                Cancel
              </Button>
              <Button
                onClick={handleCloneVoice}
                disabled={isSubmitting || !voiceName.trim() || (!uploadFile && !recordedBlob)}
                className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white font-bold gap-1.5 rounded-xl shadow-[0_0_20px_-4px_rgba(139,92,246,0.6)] cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Clone Voice
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {voicesLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          <Skeleton className="h-48 w-full bg-zinc-200/50 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
          <Skeleton className="h-48 w-full bg-zinc-200/50 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
          <Skeleton className="h-48 w-full bg-zinc-200/50 dark:bg-white/[0.04] rounded-2xl animate-pulse" />
        </div>
      ) : voices && voices.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
          {voices.map((voice) => (
            <Card
              key={voice.id}
              className="bg-white/95 dark:bg-[#08080f]/90 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] hover:border-violet-400 dark:hover:border-violet-500/50 rounded-2xl flex flex-col justify-between shadow-xs dark:hover:shadow-[0_0_30px_-10px_rgba(139,92,246,0.45)] overflow-hidden group hover:-translate-y-1 transition-all duration-300 relative"
            >
              <div
                className={`absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent ${
                  voice.isSystem ? "via-violet-500/60" : "via-fuchsia-500/70"
                } to-transparent opacity-60 group-hover:opacity-100 transition-opacity`}
              />

              <CardHeader className="pb-3 relative">
                <div className="flex justify-between items-start">
                  <span
                    className={`text-[9px] font-extrabold tracking-widest uppercase px-2.5 py-0.5 rounded-full border ${
                      voice.isSystem
                        ? "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25"
                        : "bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/30"
                    }`}
                  >
                    {voice.isSystem ? "Neural Preset" : "Custom Clone"}
                  </span>

                  {!voice.isSystem && (
                    <Button
                      onClick={() => handleDelete(voice.id, voice.name)}
                      disabled={deleteVoiceMutation.isPending}
                      variant="ghost"
                      size="icon"
                      className="text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 h-7 w-7 rounded-lg active:scale-95 transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-3 mt-3">
                  <div
                    className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      voice.isSystem
                        ? "bg-gradient-to-tr from-violet-600/20 to-indigo-600/20 border-violet-500/30 text-violet-400"
                        : "bg-gradient-to-tr from-fuchsia-600/20 to-cyan-600/20 border-fuchsia-500/30 text-fuchsia-400"
                    }`}
                  >
                    <AudioLines className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold text-zinc-800 dark:text-white">
                      {voice.name}
                    </CardTitle>
                    <CardDescription className="text-zinc-400 dark:text-zinc-500 text-[11px] font-semibold">
                      {voice.isSystem
                        ? "Studio Neural Model"
                        : `Cloned ${new Date(voice.createdAt).toLocaleDateString()}`}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pb-4 space-y-2">
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Ready for synthesis</span>
                </div>
                {!voice.isSystem && voice.r2Key && (
                  <audio src={`/api/audio/${voice.r2Key}`} controls preload="none" className="w-full h-8 opacity-90" />
                )}
              </CardContent>

              <CardFooter className="border-t border-zinc-200 dark:border-white/[0.06] p-4 bg-zinc-50/40 dark:bg-white/[0.02] flex gap-2">
                <Link href={`/text-to-speech?voice=${voice.id}`} className="w-full">
                  <Button
                    variant="secondary"
                    className="w-full bg-zinc-100 dark:bg-white/[0.05] hover:bg-gradient-to-r hover:from-violet-600 hover:to-fuchsia-600 hover:text-white text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 text-xs h-9 gap-1.5 rounded-xl active:scale-95 transition-all font-bold cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Use Voice
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-16 bg-white/40 dark:bg-white/[0.02] border border-dashed border-zinc-200 dark:border-white/10 rounded-2xl text-center">
          <Mic className="h-10 w-10 text-violet-400 mb-4 animate-float" />
          <h3 className="font-bold text-zinc-700 dark:text-white mb-1">Your voice library is empty</h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mb-4 font-semibold">
            Upload custom WAV/MP3 samples or use your microphone to clone a voice model.
          </p>
        </div>
      )}
    </div>
  );
}
