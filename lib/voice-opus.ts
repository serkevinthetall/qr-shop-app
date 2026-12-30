/**
 * Local chat-voice compression: 16 kHz mono Opus at 8 kbps, 40 ms frames.
 * AAC/M4A is the fallback when Opus cannot be encoded or played.
 */
import { Buffer } from "buffer";
import { Platform } from "react-native";

import { demuxOggOpus, isOggOpus, muxOggOpus } from "@/lib/voice-ogg";

export const VOICE_SAMPLE_RATE = 16000;
export const VOICE_CHANNELS = 1;
export const VOICE_BITRATE = 8000;
export const VOICE_FRAME_MS = 40;
export const VOICE_FRAME_SAMPLES = (VOICE_SAMPLE_RATE * VOICE_FRAME_MS) / 1000;
export const VOICE_FRAME_SAMPLES_48K = 1920;

type OpusCodec = {
  encode: (buffer: Buffer, frameSize: number) => Buffer;
  decode: (buffer: Buffer) => Buffer;
  setBitrate: (bitrate: number) => void;
  encoderCTL: (ctl: number, arg: number) => void;
  delete: () => void;
};

type OpusCtor = {
  new (
    sampleRate: number,
    channels: number,
    application: number,
    options?: { wasm?: boolean },
  ): OpusCodec;
  Application: { VOIP: number };
};

function ensureBuffer() {
  const g = globalThis as typeof globalThis & { Buffer?: typeof Buffer };
  if (!g.Buffer) g.Buffer = Buffer;
}

async function loadOpus(): Promise<OpusCtor> {
  ensureBuffer();
  const mod = (await import("opusscript")) as unknown as { default?: OpusCtor } & OpusCtor;
  return (mod.default || mod) as OpusCtor;
}

export function resampleMono(
  input: Float32Array,
  fromRate: number,
  channels: number,
  toRate = VOICE_SAMPLE_RATE,
): Float32Array {
  const frames = Math.floor(input.length / Math.max(1, channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch += 1) sum += input[i * channels + ch] || 0;
    mono[i] = sum / channels;
  }
  if (fromRate === toRate) return mono;
  const outLen = Math.max(1, Math.round((mono.length * toRate) / fromRate));
  const out = new Float32Array(outLen);
  const ratio = (mono.length - 1) / Math.max(1, outLen - 1);
  for (let i = 0; i < outLen; i += 1) {
    const src = i * ratio;
    const left = Math.floor(src);
    const right = Math.min(mono.length - 1, left + 1);
    const frac = src - left;
    out[i] = mono[left] * (1 - frac) + mono[right] * frac;
  }
  return out;
}

export function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i] || 0));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return out;
}

export function int16ToFloat(input: Int16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = input[i] / 0x8000;
  return out;
}

/** Trim leading/trailing silence. Keep a short pad so speech onsets are not cut. */
export function trimSilence(pcm: Int16Array, sampleRate = VOICE_SAMPLE_RATE): Int16Array {
  if (pcm.length < sampleRate * 0.2) return pcm;
  const window = Math.max(1, Math.round(sampleRate * 0.02));
  const windows = Math.floor(pcm.length / window);
  if (windows < 4) return pcm;
  const rms: number[] = [];
  for (let w = 0; w < windows; w += 1) {
    let sum = 0;
    const start = w * window;
    for (let i = 0; i < window; i += 1) {
      const sample = pcm[start + i] / 0x8000;
      sum += sample * sample;
    }
    rms.push(Math.sqrt(sum / window));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.2)] || 0;
  // Phone speech is often quiet. A high floor treated real words as silence
  // and cut a 4s hold down to about 2s after upload.
  const threshold = Math.max(0.0035, noise * 2.2);
  let first = rms.findIndex((value) => value >= threshold);
  let last = -1;
  for (let i = rms.length - 1; i >= 0; i -= 1) {
    if (rms[i] >= threshold) {
      last = i;
      break;
    }
  }
  if (first < 0 || last < first) return pcm;
  const pad = Math.round(sampleRate * 0.2);
  const start = Math.max(0, first * window - pad);
  const end = Math.min(pcm.length, (last + 1) * window + pad);
  if (end - start < sampleRate * 0.2) return pcm;
  if (start === 0 && end === pcm.length) return pcm;
  const trimmed = pcm.subarray(start, end);
  // Keep the recorded length unless we are only dropping a short silent head/tail.
  if (pcm.length - trimmed.length < sampleRate * 0.45) return pcm;
  if (trimmed.length < pcm.length * 0.8) return pcm;
  return trimmed;
}

function pcmBuffer(frame: Int16Array): Buffer {
  ensureBuffer();
  const bytes = new Uint8Array(frame.byteLength);
  bytes.set(new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength));
  return Buffer.from(bytes);
}

export async function encodeOpusOgg(pcm: Int16Array): Promise<Uint8Array> {
  const OpusScript = await loadOpus();
  const preferWasm = Platform.OS === "web";
  let encoder: OpusCodec;
  try {
    encoder = new OpusScript(VOICE_SAMPLE_RATE, VOICE_CHANNELS, OpusScript.Application.VOIP, {
      wasm: preferWasm,
    });
  } catch {
    encoder = new OpusScript(VOICE_SAMPLE_RATE, VOICE_CHANNELS, OpusScript.Application.VOIP, {
      wasm: false,
    });
  }
  try {
    encoder.setBitrate(VOICE_BITRATE);
    encoder.encoderCTL(4006, 0); // CBR
    encoder.encoderCTL(4024, 3001); // VOICE
    const packets: Uint8Array[] = [];
    const frame = new Int16Array(VOICE_FRAME_SAMPLES);
    for (let offset = 0; offset < pcm.length; offset += VOICE_FRAME_SAMPLES) {
      frame.fill(0);
      frame.set(pcm.subarray(offset, offset + VOICE_FRAME_SAMPLES));
      const packet = encoder.encode(pcmBuffer(frame), VOICE_FRAME_SAMPLES);
      packets.push(Uint8Array.from(packet));
    }
    if (!packets.length) throw new Error("Voice message was empty.");
    return muxOggOpus(packets, VOICE_SAMPLE_RATE, VOICE_CHANNELS, VOICE_FRAME_SAMPLES_48K);
  } finally {
    encoder.delete();
  }
}

export async function decodeOpusOggToWav(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isOggOpus(bytes)) throw new Error("Not an Ogg Opus voice note");
  const packets = demuxOggOpus(bytes);
  const OpusScript = await loadOpus();
  let decoder: OpusCodec;
  try {
    decoder = new OpusScript(VOICE_SAMPLE_RATE, VOICE_CHANNELS, OpusScript.Application.VOIP, {
      wasm: Platform.OS === "web",
    });
  } catch {
    decoder = new OpusScript(VOICE_SAMPLE_RATE, VOICE_CHANNELS, OpusScript.Application.VOIP, {
      wasm: false,
    });
  }
  try {
    const chunks: Int16Array[] = [];
    let total = 0;
    for (const packet of packets) {
      const decoded = decoder.decode(Buffer.from(packet));
      const pcm = new Int16Array(
        decoded.buffer,
        decoded.byteOffset,
        Math.floor(decoded.byteLength / 2),
      );
      chunks.push(new Int16Array(pcm));
      total += pcm.length;
    }
    const pcm = new Int16Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    return encodeWav(pcm, VOICE_SAMPLE_RATE);
  } finally {
    decoder.delete();
  }
}

export function encodeWav(pcm: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = pcm.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) out[offset + i] = text.charCodeAt(i);
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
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
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < pcm.length; i += 1) view.setInt16(44 + i * 2, pcm[i], true);
  return out;
}

export function parseWavPcm(bytes: Uint8Array): {
  pcm: Int16Array;
  sampleRate: number;
  channels: number;
} {
  if (bytes.length < 44) throw new Error("Invalid WAV recording");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = view.getUint16(22, true) || 1;
  const sampleRate = view.getUint32(24, true) || VOICE_SAMPLE_RATE;
  const bits = view.getUint16(34, true) || 16;
  if (bits !== 16) throw new Error("Voice WAV must be 16-bit PCM");
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = view.getUint32(offset + 4, true);
    if (id === "data") {
      const start = offset + 8;
      const pcmBytes = bytes.subarray(start, Math.min(bytes.length, start + size));
      const samples = new Int16Array(Math.floor(pcmBytes.length / 2));
      const pcmView = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
      for (let i = 0; i < samples.length; i += 1) samples[i] = pcmView.getInt16(i * 2, true);
      if (channels === 1) return { pcm: samples, sampleRate, channels };
      const frames = Math.floor(samples.length / channels);
      const mono = new Int16Array(frames);
      for (let i = 0; i < frames; i += 1) {
        let sum = 0;
        for (let ch = 0; ch < channels; ch += 1) sum += samples[i * channels + ch];
        mono[i] = Math.round(sum / channels);
      }
      return { pcm: mono, sampleRate, channels: 1 };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("WAV recording is missing audio data");
}

export function canPlayNatively(mimeOrUrl: string): boolean {
  if (typeof document === "undefined") return false;
  const audio = document.createElement("audio");
  const value = mimeOrUrl.toLowerCase();
  if (value.includes(".ogg") || value.includes("opus") || value.includes("audio/ogg")) {
    return Boolean(
      audio.canPlayType('audio/ogg; codecs="opus"') || audio.canPlayType("audio/ogg"),
    );
  }
  if (value.includes(".webm") || value.includes("webm")) {
    return Boolean(audio.canPlayType('audio/webm; codecs="opus"') || audio.canPlayType("audio/webm"));
  }
  if (value.includes(".m4a") || value.includes("mp4") || value.includes("aac")) {
    return Boolean(audio.canPlayType("audio/mp4") || audio.canPlayType("audio/aac"));
  }
  return true;
}

export async function compressPcmToVoiceClip(pcm: Int16Array, sampleRate: number): Promise<{
  bytes: Uint8Array;
  mime: string;
  filename: string;
  durationMs: number;
}> {
  const mono =
    sampleRate === VOICE_SAMPLE_RATE
      ? pcm
      : floatToInt16(resampleMono(int16ToFloat(pcm), sampleRate, 1, VOICE_SAMPLE_RATE));
  const trimmed = trimSilence(mono, VOICE_SAMPLE_RATE);
  const durationMs = Math.round((trimmed.length / VOICE_SAMPLE_RATE) * 1000);
  const bytes = await encodeOpusOgg(trimmed);
  return {
    bytes,
    mime: "audio/ogg",
    filename: `voice-${Date.now()}.ogg`,
    durationMs,
  };
}
