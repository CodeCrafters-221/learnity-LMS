'use client';

/**
 * Browser-native Web Audio API pipeline for Gemini Live API:
 * - Captures microphone audio via AudioWorkletNode (off main thread, ~32ms chunks)
 *   with automatic ScriptProcessorNode fallback for older browsers
 * - Resamples to 16kHz mono PCM16 LE -> base64 chunks
 * - Decodes incoming 24kHz (or mimeType-specified) PCM16 LE -> gapless playback
 *   through a GainNode (volume + mute support) with instant barge-in (`interrupt()`)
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

/**
 * Inline AudioWorkletProcessor source (~32ms batches at 48kHz = 1536 samples)
 * so microphone capture never stalls on main-thread React/Monaco work.
 */
const PCM_WORKLET_PROCESSOR_SOURCE = `
class LearnityPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._bufferSize = 1536;
    this._buffer = new Float32Array(this._bufferSize);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    let readIndex = 0;
    while (readIndex < channel.length) {
      const remaining = this._bufferSize - this._offset;
      const toCopy = Math.min(remaining, channel.length - readIndex);
      this._buffer.set(channel.subarray(readIndex, readIndex + toCopy), this._offset);
      this._offset += toCopy;
      readIndex += toCopy;

      if (this._offset >= this._bufferSize) {
        const frame = this._buffer;
        let sumSq = 0;
        for (let i = 0; i < frame.length; i += 1) {
          sumSq += frame[i] * frame[i];
        }
        const rms = Math.sqrt(sumSq / frame.length);
        this.port.postMessage({ samples: frame, rms }, [frame.buffer]);
        this._buffer = new Float32Array(this._bufferSize);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('learnity-pcm-capture-processor', LearnityPcmCaptureProcessor);
`;

export interface LiveAudioCaptureHandle {
  stop: () => void;
  mode: 'worklet' | 'script-processor';
}

/**
 * Starts capturing PCM 16kHz audio chunks from a MediaStream microphone track.
 * Prefers AudioWorkletNode for low-latency off-thread capture and falls back
 * transparently to ScriptProcessorNode when AudioWorklet is unavailable.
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
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;

  let stopped = false;

  const emitChunk = (channelData: Float32Array, precomputedRms?: number) => {
    if (stopped) return;
    if (params.isMuted()) {
      params.onLevel?.(0);
      return;
    }

    let rms = precomputedRms;
    if (rms === undefined) {
      let sumSq = 0;
      for (let i = 0; i < channelData.length; i += 1) {
        sumSq += channelData[i] * channelData[i];
      }
      rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    }
    params.onLevel?.(Math.min(1, rms * 5));

    const pcm16 = downsampleTo16k(channelData, ctx.sampleRate);
    const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
    params.onPcmChunk(bytesToBase64(bytes), 'audio/pcm;rate=16000');
  };

  // Primary path: AudioWorkletNode (modern, off main thread, low latency)
  if (
    typeof AudioWorkletNode !== 'undefined' &&
    ctx.audioWorklet &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    let moduleUrl: string | null = null;
    try {
      const blob = new Blob([PCM_WORKLET_PROCESSOR_SOURCE], {
        type: 'application/javascript',
      });
      moduleUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(moduleUrl);
      URL.revokeObjectURL(moduleUrl);
      moduleUrl = null;

      if (stopped) {
        void ctx.close().catch(() => {});
        return { stop: () => {}, mode: 'worklet' };
      }

      const workletNode = new AudioWorkletNode(ctx, 'learnity-pcm-capture-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });

      workletNode.port.onmessage = (
        event: MessageEvent<{ samples?: Float32Array; rms?: number }>
      ) => {
        if (stopped || !event.data?.samples) return;
        emitChunk(event.data.samples, event.data.rms);
      };

      source.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(ctx.destination);

      return {
        mode: 'worklet',
        stop: () => {
          if (stopped) return;
          stopped = true;
          try {
            workletNode.port.onmessage = null;
            workletNode.disconnect();
            source.disconnect();
            silentGain.disconnect();
          } catch {
            // ignore disconnect errors
          }
          void ctx.close().catch(() => {});
        },
      };
    } catch {
      if (moduleUrl) {
        try {
          URL.revokeObjectURL(moduleUrl);
        } catch {
          // ignore
        }
      }
      // Fall through cleanly to ScriptProcessorNode
    }
  }

  // Fallback path: ScriptProcessorNode with smaller 2048-sample buffer
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  processor.onaudioprocess = (event) => {
    if (stopped) return;
    emitChunk(event.inputBuffer.getChannelData(0));
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);

  return {
    mode: 'script-processor',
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
 * Gapless PCM 24kHz audio player for Gemini Live responses with speaker volume/mute
 * control and instant barge-in interruption support.
 */
export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private volume = 1;
  private muted = false;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onSpeakingChange?: (speaking: boolean) => void;

  constructor(options?: { onSpeakingChange?: (speaking: boolean) => void }) {
    this.onSpeakingChange = options?.onSpeakingChange;
  }

  private applyGain(): void {
    if (this.gainNode && this.ctx) {
      const target = this.muted ? 0 : this.volume;
      this.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ sampleRate: 24_000 });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    this.applyGain();
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    this.applyGain();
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
    source.connect(this.gainNode ?? ctx.destination);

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
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.gainNode = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
