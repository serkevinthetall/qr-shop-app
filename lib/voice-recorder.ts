/**
 * Chat voice notes: MediaRecorder on web, expo-audio on native.
 * Max length is 60 seconds.
 */
import { Platform } from "react-native";

export const MAX_VOICE_MS = 60_000;

export type VoiceClip = {
  uri: string;
  blob?: Blob;
  mime: string;
  filename: string;
  durationMs: number;
};

export type VoiceSession = {
  stop: () => Promise<VoiceClip>;
  cancel: () => void;
};

function extForMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) return ".m4a";
  if (lower.includes("ogg")) return ".ogg";
  if (lower.includes("mpeg") || lower.includes("mp3")) return ".mp3";
  if (lower.includes("wav")) return ".wav";
  return ".webm";
}

function pickWebMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const types = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
  ];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function startWebRecording(): Promise<VoiceSession> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone is not available in this browser.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = pickWebMime();
  const recorder = mime
    ? new MediaRecorder(stream, { mimeType: mime })
    : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };
  const startedAt = Date.now();
  recorder.start();

  const stopTracks = () => {
    stream.getTracks().forEach((track) => track.stop());
  };

  return {
    cancel() {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        /* already stopped */
      }
      stopTracks();
    },
    stop() {
      return new Promise<VoiceClip>((resolve, reject) => {
        recorder.onerror = () => {
          stopTracks();
          reject(new Error("Could not record voice message."));
        };
        recorder.onstop = () => {
          stopTracks();
          const type = recorder.mimeType || mime || "audio/webm";
          const blob = new Blob(chunks, { type });
          if (!blob.size) {
            reject(new Error("Voice message was empty."));
            return;
          }
          const filename = `voice-${Date.now()}${extForMime(type)}`;
          resolve({
            uri: URL.createObjectURL(blob),
            blob,
            mime: type.split(";")[0] || "audio/webm",
            filename,
            durationMs: Math.min(MAX_VOICE_MS, Date.now() - startedAt),
          });
        };
        try {
          if (recorder.state !== "inactive") recorder.stop();
          else recorder.onstop?.(new Event("stop"));
        } catch (err) {
          stopTracks();
          reject(err instanceof Error ? err : new Error("Could not record voice message."));
        }
      });
    },
  };
}

async function startNativeRecording(): Promise<VoiceSession> {
  const audio = await import("expo-audio");
  const perm = await audio.requestRecordingPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Microphone permission is required for voice messages.");
  }
  await audio.setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: true,
  });
  const recorder = new audio.AudioModule.AudioRecorder(audio.RecordingPresets.LOW_QUALITY);
  await recorder.prepareToRecordAsync();
  const startedAt = Date.now();
  recorder.record();

  return {
    cancel() {
      void recorder.stop().catch(() => {});
    },
    async stop() {
      await recorder.stop();
      const uri = String(recorder.uri || "").trim();
      if (!uri) throw new Error("Voice message was empty.");
      const lower = uri.toLowerCase();
      const mime = lower.endsWith(".webm")
        ? "audio/webm"
        : lower.endsWith(".3gp")
          ? "audio/3gpp"
          : "audio/mp4";
      return {
        uri,
        mime,
        filename: `voice-${Date.now()}${extForMime(mime)}`,
        durationMs: Math.min(MAX_VOICE_MS, Date.now() - startedAt),
      };
    },
  };
}

export async function startVoiceRecording(): Promise<VoiceSession> {
  if (Platform.OS === "web") return startWebRecording();
  return startNativeRecording();
}

export function formatVoiceDuration(ms?: number | null): string {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
