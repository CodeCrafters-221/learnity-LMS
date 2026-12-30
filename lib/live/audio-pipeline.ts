'use client';

/**
 * Browser-native Web Audio API pipeline for Gemini Live API:
 * - Captures microphone audio -> resamples to 16kHz mono PCM16 LE -> base64 chunks
 * - Decodes incoming 24kHz (or mimeType-specified) PCM16 LE -> plays seamlessly
 * - Supports instant barge-in interruption (`interrupt()`)
 */

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function downsampleTo16k(
  input: Float32Array,
  inputSampleRate: number
): Int16Array {
  const targetRate = 16_000;
  if (inputSampleRate === targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  return out;
}

function parseSampleRateFromMime(mimeType: string | undefined): number {
  if (!mimeType) return 24_000;
  const match = /rate=(\d+)/i.exec(mimeType);
  if (!match) return 24_000;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000
    ? parsed
    : 24_000;
}

export interface LiveAudioCaptureHandle {
  stop: () => void;
}

/**
 * Starts capturing PCM 16kHz audio chunks from a MediaStream microphone track.
 */
export async function startMicPcmCapture(params: {
  stream: MediaStream;
  isMuted: () => boolean;
  onPcmChunk: (base64Pcm16k: string, mimeType: string) => void;
  onLevel?: (rmsLevel: number) => void;
}): Promise<LiveAudioCaptureHandle> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  const ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  const source = ctx.createMediaStreamSource(params.stream);
  // ScriptProcessorNode works across all browsers without requiring an external worklet file
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;

  let stopped = false;

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    if (params.isMuted()) {
      params.onLevel?.(0);
      return;
    }

    const channelData = event.inputBuffer.getChannelData(0);
    // Compute RMS for live microphone level indicator
    let sumSq = 0;
    for (let i = 0; i < channelData.length; i += 1) {
      sumSq += channelData[i] * channelData[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    params.onLevel?.(Math.min(1, rms * 5));

    const pcm16 = downsampleTo16k(channelData, ctx.sampleRate);
    const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
    params.onPcmChunk(bytesToBase64(bytes), 'audio/pcm;rate=16000');
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        processor.disconnect();
        source.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
      void ctx.close().catch(() => {});
    },
  };
}

/**
 * Gapless PCM 24kHz audio player for Gemini Live responses with instant barge-in support.
 */
export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(options?: { onSpeakingChange?: (speaking: boolean) => void }) {
    this.onSpeakingChange = options?.onSpeakingChange;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ sampleRate: 24_000 });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
  }

  public enqueuePcm(base64Data: string, mimeType?: string): void {
    const ctx = this.ensureContext();
    if (!ctx || !base64Data) return;

    const bytes = base64ToBytes(base64Data);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const sampleRate = parseSampleRateFromMime(mimeType);
    const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, sampleCount);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      float32[i] = int16[i] / 32_768;
    }

    const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.onSpeakingChange?.(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onSpeakingChange?.(false);
      }
    };

    source.start(startAt);
  }

  public interrupt(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.onSpeakingChange?.(false);
  }

  public close(): void {
    this.interrupt();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
