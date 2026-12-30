/**
 * Chat voice notes: local Opus 8 kbps / 16 kHz / mono / 40 ms when possible.
 * AAC/M4A fallback, silence trim, 60 second cap.
 */
import { Buffer } from "buffer";
import { Platform } from "react-native";

import {
  compressPcmToVoiceClip,
  decodeOpusOggToWav,
  encodeWav,
  floatToInt16,
  parseWavPcm,
  resampleMono,
  VOICE_SAMPLE_RATE,
} from "@/lib/voice-opus";
import { getApiBaseUrl } from "@/constants/api";
import { resolvePlatformMediaUrl } from "@/services/platform-envelope";

export const MAX_VOICE_MS = 60_000;
const playbackUriCache = new Map<string, string>();

function waitMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nativeFileUri(uri: string): string {
  const raw = String(uri || "").trim();
  if (!raw) return raw;
  if (/^(file|content|https?|blob|data):/i.test(raw)) return raw;
  return raw.startsWith("/") ? `file://${raw}` : raw;
}

async function writeNativeFileBytes(file: Record<string, any>, bytes: Uint8Array) {
  if (typeof file.writeSync === "function") {
    file.writeSync(bytes);
  } else {
    const written = file.write(bytes);
    if (written && typeof written.then === "function") await written;
  }
  const size = Number(file.size);
  if (file.exists === false || (Number.isFinite(size) && size > 0 && size < bytes.length)) {
    throw new Error("Could not save voice recording");
  }
}

async function applyVoiceAudioMode(recording: boolean): Promise<void> {
  if (Platform.OS === "web") return;
  const audio = await import("expo-audio");
  const mode = {
    playsInSilentMode: true,
    allowsRecording: recording,
    interruptionMode: (recording ? "mixWithOthers" : "doNotMix") as "mixWithOthers" | "doNotMix",
    shouldRouteThroughEarpiece: false,
  };
  // PCM recording leaves iOS in `.record`, which cannot play to the speaker.
  // Always drop that session, then switch mode and turn audio back on.
  try {
    try {
      await audio.setIsAudioActiveAsync(false);
    } catch {
      /* session may already be inactive */
    }
    await waitMs(100);
    await audio.setAudioModeAsync(mode);
  } finally {
    await audio.setIsAudioActiveAsync(true);
  }
}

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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof btoa === "function") return btoa(binary);
  return Buffer.from(bytes).toString("base64");
}

function base64ToBytes(value: string): Uint8Array {
  if (typeof atob === "function") {
    const binary = atob(value);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }
  return Uint8Array.from(Buffer.from(value, "base64"));
}

async function readUriBytes(uri: string): Promise<Uint8Array> {
  if (Platform.OS === "web" || uri.startsWith("blob:") || uri.startsWith("http")) {
    const res = await fetch(uri);
    if (!res.ok) throw new Error("Could not load voice message.");
    return new Uint8Array(await res.arrayBuffer());
  }
  try {
    const fs = (await import("expo-file-system")) as Record<string, any>;
    if (typeof fs.File === "function") {
      const file = new fs.File(uri);
      return new Uint8Array(await file.arrayBuffer());
    }
    if (typeof fs.readAsStringAsync === "function") {
      const b64 = await fs.readAsStringAsync(uri, { encoding: "base64" });
      return base64ToBytes(b64);
    }
  } catch {
    /* fall through */
  }
  const res = await fetch(uri);
  if (!res.ok) throw new Error("Could not load voice message.");
  return new Uint8Array(await res.arrayBuffer());
}

async function writeCacheBytes(filename: string, bytes: Uint8Array, mime: string): Promise<string> {
  if (Platform.OS === "web") {
    const blob = new Blob([bytes.slice()], { type: mime });
    return URL.createObjectURL(blob);
  }
  try {
    const fs = (await import("expo-file-system")) as Record<string, any>;
    if (fs.File && fs.Paths?.cache) {
      const file = new fs.File(fs.Paths.cache, filename);
      if (!file.exists) file.create({ intermediates: true, overwrite: true });
      await writeNativeFileBytes(file, bytes);
      return nativeFileUri(file.uri);
    }
    if (fs.cacheDirectory && typeof fs.writeAsStringAsync === "function") {
      const uri = `${fs.cacheDirectory}${filename}`;
      await fs.writeAsStringAsync(uri, bytesToBase64(bytes), { encoding: "base64" });
      return uri;
    }
  } catch {
    /* fall through */
  }
  throw new Error("Could not save voice recording");
}

async function clipFromPcm(pcm: Int16Array, sampleRate: number): Promise<VoiceClip> {
  if (!pcm.length) throw new Error('Voice message was empty.');
  try {
    const compressed = await compressPcmToVoiceClip(pcm, sampleRate);
    const uri = await writeCacheBytes(compressed.filename, compressed.bytes, compressed.mime);
    return {
      uri,
      blob: Platform.OS === "web" ? new Blob([compressed.bytes.slice()], { type: compressed.mime }) : undefined,
      mime: compressed.mime,
      filename: compressed.filename,
      durationMs: compressed.durationMs,
    };
  } catch {
    const wav = encodeWav(pcm, sampleRate);
    const filename = `voice-${Date.now()}.wav`;
    const uri = await writeCacheBytes(filename, wav, "audio/wav");
    return {
      uri,
      blob: Platform.OS === "web" ? new Blob([wav.slice()], { type: "audio/wav" }) : undefined,
      mime: "audio/wav",
      filename,
      durationMs: Math.round((pcm.length / sampleRate) * 1000),
    };
  }
}

function concatInt16(chunks: Int16Array[]): Int16Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Int16Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function pcmFromStreamBuffer(data: ArrayBuffer | ArrayBufferView): Int16Array {
  if (data instanceof Int16Array) return new Int16Array(data);
  if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView;
    return new Int16Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
  }
  return new Int16Array(data.slice(0));
}

function snapSampleRate(value: number): number {
  const candidates = [8000, 16000, 22050, 24000, 32000, 44100, 48000];
  return candidates.reduce((best, rate) =>
    Math.abs(rate - value) < Math.abs(best - value) ? rate : best,
  );
}

function resolveCapturedSampleRate(
  sampleCount: number,
  channels: number,
  elapsedMs: number,
  reportedRate: number,
): number {
  const reported = snapSampleRate(reportedRate || VOICE_SAMPLE_RATE);
  const elapsed = elapsedMs / 1000;
  if (!(elapsed >= 0.35) || sampleCount <= 0) return reported;
  const inferred = sampleCount / Math.max(1, channels) / elapsed;
  const snapped = snapSampleRate(inferred);
  const reportedSeconds = sampleCount / Math.max(1, channels) / reported;
  if (reportedSeconds < elapsed * 0.72 || reportedSeconds > elapsed * 1.35) {
    return snapped >= 16000 ? snapped : reported;
  }
  return reported;
}

async function startWebRecording(): Promise<VoiceSession> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone is not available in this browser.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    stream.getTracks().forEach((track) => track.stop());
    return startWebMediaFallback(stream);
  }

  const context = new AudioCtx();
  if (context.state === "suspended") await context.resume();
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const mute = context.createGain();
  mute.gain.value = 0;
  const chunks: Float32Array[] = [];
  let captured = 0;
  const maxSamples = Math.round((context.sampleRate * MAX_VOICE_MS) / 1000);
  const startedAt = Date.now();

  processor.onaudioprocess = (event) => {
    if (captured >= maxSamples) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);
    chunks.push(copy);
    captured += copy.length;
  };
  source.connect(processor);
  processor.connect(mute);
  mute.connect(context.destination);

  const cleanup = () => {
    try {
      processor.disconnect();
      source.disconnect();
      mute.disconnect();
    } catch {
      /* already stopped */
    }
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  };

  return {
    cancel() {
      cleanup();
    },
    async stop() {
      cleanup();
      const merged = new Float32Array(captured);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      if (!merged.length) throw new Error("Voice message was empty.");
      const mono = resampleMono(merged, context.sampleRate, 1, VOICE_SAMPLE_RATE);
      const pcm = floatToInt16(mono);
      const clip = await clipFromPcm(pcm, VOICE_SAMPLE_RATE);
      return {
        ...clip,
        durationMs: Math.min(MAX_VOICE_MS, clip.durationMs || Date.now() - startedAt),
      };
    },
  };
}

function pickFallbackMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const types = ["audio/mp4", "audio/aac", "audio/webm;codecs=opus", "audio/webm"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function startWebMediaFallback(existing?: MediaStream): Promise<VoiceSession> {
  const stream =
    existing ||
    (await navigator.mediaDevices.getUserMedia({
      audio: true,
    }));
  const mime = pickFallbackMime();
  const recorder = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 16000 }) : new MediaRecorder(stream);
  const parts: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) parts.push(event.data);
  };
  const startedAt = Date.now();
  recorder.start();
  const stopTracks = () => stream.getTracks().forEach((track) => track.stop());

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
          const type = recorder.mimeType || mime || "audio/mp4";
          const blob = new Blob(parts, { type });
          if (!blob.size) {
            reject(new Error("Voice message was empty."));
            return;
          }
          const ext = type.includes("mp4") || type.includes("aac") ? ".m4a" : ".webm";
          resolve({
            uri: URL.createObjectURL(blob),
            blob,
            mime: type.split(";")[0] || "audio/mp4",
            filename: `voice-${Date.now()}${ext}`,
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

async function startNativePcmRecording(): Promise<VoiceSession> {
  const audio = await import("expo-audio");
  const perm = await audio.requestRecordingPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Microphone permission is required for voice messages.");
  }
  await applyVoiceAudioMode(true);
  const StreamCtor = (audio as { AudioModule?: { AudioStream?: new (opts: {
    sampleRate: number;
    channels: number;
    encoding: string;
  }) => {
    sampleRate: number;
    channels: number;
    start: () => Promise<void>;
    stop: () => void;
    addListener: (event: string, cb: (buffer: { data: ArrayBuffer; sampleRate: number; channels: number }) => void) => { remove: () => void };
  } } }).AudioModule?.AudioStream;
  if (!StreamCtor) throw new Error("PCM recording is not available");

  const stream = new StreamCtor({
    sampleRate: VOICE_SAMPLE_RATE,
    channels: 1,
    encoding: "int16",
  });
  const chunks: Int16Array[] = [];
  let captured = 0;
  let capturedRate = VOICE_SAMPLE_RATE;
  let capturedChannels = 1;
  const startedAt = Date.now();
  const sub = stream.addListener("audioStreamBuffer", (buffer) => {
    const rate = buffer.sampleRate || stream.sampleRate || VOICE_SAMPLE_RATE;
    const channels = buffer.channels || 1;
    capturedRate = rate;
    capturedChannels = channels;
    const maxSamples = Math.round((rate * MAX_VOICE_MS) / 1000) * channels;
    if (captured >= maxSamples) return;
    const pcm = pcmFromStreamBuffer(buffer.data);
    chunks.push(pcm);
    captured += pcm.length;
  });
  await stream.start();

  const finish = async () => {
    sub.remove();
    try {
      stream.stop();
    } catch {
      /* already stopped */
    }
    try {
      await prepareVoicePlayback();
    } catch {
      /* playback mode is retried on the next play tap */
    }
  };

  return {
    cancel() {
      void finish();
    },
    async stop() {
      const elapsedMs = Date.now() - startedAt;
      await finish();
      const pcm = concatInt16(chunks);
      if (!pcm.length) throw new Error("Voice message was empty.");
      const channels = capturedChannels || stream.channels || 1;
      const rate = resolveCapturedSampleRate(
        pcm.length,
        channels,
        elapsedMs,
        capturedRate || stream.sampleRate || VOICE_SAMPLE_RATE,
      );
      const mono =
        rate === VOICE_SAMPLE_RATE && channels === 1
          ? pcm
          : floatToInt16(resampleMono(
              Float32Array.from(pcm, (sample) => sample / 0x8000),
              rate,
              channels,
              VOICE_SAMPLE_RATE,
            ));
      const clip = await clipFromPcm(mono, VOICE_SAMPLE_RATE);
      return {
        ...clip,
        durationMs: Math.min(MAX_VOICE_MS, clip.durationMs || elapsedMs),
      };
    },
  };
}

async function startNativeAacFallback(): Promise<VoiceSession> {
  const audio = await import("expo-audio");
  const perm = await audio.requestRecordingPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Microphone permission is required for voice messages.");
  }
  await applyVoiceAudioMode(true);
  const recorder = new audio.AudioModule.AudioRecorder({
    extension: ".m4a",
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 16000,
    android: {
      extension: ".m4a",
      outputFormat: "mpeg4",
      audioEncoder: "aac",
    },
    ios: {
      extension: ".m4a",
      outputFormat: audio.IOSOutputFormat.MPEG4AAC,
      audioQuality: audio.AudioQuality.MIN,
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    web: {
      mimeType: "audio/mp4",
      bitsPerSecond: 16000,
    },
  });
  await recorder.prepareToRecordAsync();
  const startedAt = Date.now();
  recorder.record();

  return {
    cancel() {
      void recorder
        .stop()
        .catch(() => {})
        .then(() => prepareVoicePlayback())
        .catch(() => {});
    },
    async stop() {
      await recorder.stop();
      await prepareVoicePlayback();
      const uri = String(recorder.uri || "").trim();
      if (!uri) throw new Error("Voice message was empty.");
      const bytes = await readUriBytes(uri);
      if (bytes.length < 200) throw new Error("Voice message was empty.");
      try {
        if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "RIFF") {
          const wav = parseWavPcm(bytes);
          return clipFromPcm(wav.pcm, wav.sampleRate);
        }
      } catch (err) {
        if (err instanceof Error && err.message === "Voice message was empty.") throw err;
        /* keep AAC file */
      }
      return {
        uri,
        mime: "audio/mp4",
        filename: `voice-${Date.now()}.m4a`,
        durationMs: Math.min(MAX_VOICE_MS, Date.now() - startedAt),
      };
    },
  };
}

export async function startVoiceRecording(): Promise<VoiceSession> {
  if (Platform.OS === "web") return startWebRecording();
  try {
    return await startNativePcmRecording();
  } catch (err) {
    if (err instanceof Error && /permission/i.test(err.message)) throw err;
    try {
      await prepareVoicePlayback();
    } catch {
      /* AAC fallback still tries to open the mic */
    }
    return startNativeAacFallback();
  }
}

export async function resolveVoicePlaybackUri(url: string): Promise<string> {
  const resolved = resolvePlatformMediaUrl(getApiBaseUrl(), url) || url;
  const lower = resolved.toLowerCase();
  const isOpus = lower.includes(".ogg") || lower.includes(".opus") || lower.includes("audio/ogg");
  if (!isOpus) return resolved;

  const cached = playbackUriCache.get(resolved);
  if (cached) return cached;

  if (Platform.OS === "web") {
    const audio = document.createElement("audio");
    const nativeOk = Boolean(
      audio.canPlayType('audio/ogg; codecs="opus"') || audio.canPlayType("audio/ogg"),
    );
    if (nativeOk) {
      playbackUriCache.set(resolved, resolved);
      return resolved;
    }
    const bytes = await readUriBytes(resolved);
    if (bytes.length < 200) throw new Error("Voice message was empty.");
    const wav = await decodeOpusOggToWav(bytes);
    const playUri = await writeCacheBytes(`voice-play-${Date.now()}.wav`, wav, "audio/wav");
    playbackUriCache.set(resolved, playUri);
    return playUri;
  }

  // iPhone and many Android builds cannot play Ogg Opus directly.
  const bytes = await readUriBytes(resolved);
  if (bytes.length < 200) throw new Error("Voice message was empty.");
  const wav = await decodeOpusOggToWav(bytes);
  const playUri = await writeCacheBytes(`voice-play-${Date.now()}.wav`, wav, "audio/wav");
  playbackUriCache.set(resolved, playUri);
  return playUri;
}

export async function prepareVoicePlayback(): Promise<void> {
  await applyVoiceAudioMode(false);
}

export function formatVoiceDuration(ms?: number | null): string {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
