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

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return ctor ?? null;
}

/**
 * Creates and immediately attempts to unlock a native-rate AudioContext synchronously
 * inside a user gesture handler (click/tap) so Safari/iOS autoplay policies never block
 * playback after async session negotiation.
 */
export function createPlaybackAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Stateful 16kHz downsampler with a 2nd-order Butterworth low-pass anti-aliasing filter
 * (cutoff 7.2kHz < 8kHz Nyquist) and continuous fractional phase preserved across chunks
 * so non-integer ratios (e.g. 44.1kHz -> 16kHz) never produce boundary clicks or drift.
 */
class Pcm16kResampler {
  private readonly inputSampleRate: number;
  private readonly targetRate = 16_000;
  private readonly ratio: number;
  private readonly needsFilter: boolean;

  // Biquad low-pass coefficients & delay state
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  // Fractional resampling phase state across chunks
  private phase = 0;
  private prevSample = 0;
  private hasPrev = false;

  constructor(inputSampleRate: number) {
    this.inputSampleRate = inputSampleRate;
    this.ratio = inputSampleRate / this.targetRate;
    this.needsFilter = inputSampleRate > this.targetRate;

    if (this.needsFilter) {
      // 2nd-order Butterworth low-pass at 7200 Hz (Q = 1 / sqrt(2))
      const cutoff = 7_200;
      const omega = (2 * Math.PI * cutoff) / inputSampleRate;
      const cosW = Math.cos(omega);
      const sinW = Math.sin(omega);
      const alpha = sinW / Math.SQRT2;
      const a0 = 1 + alpha;
      this.b0 = (1 - cosW) / 2 / a0;
      this.b1 = (1 - cosW) / a0;
      this.b2 = (1 - cosW) / 2 / a0;
      this.a1 = (-2 * cosW) / a0;
      this.a2 = (1 - alpha) / a0;
    } else {
      this.b0 = 1;
      this.b1 = 0;
      this.b2 = 0;
      this.a1 = 0;
      this.a2 = 0;
    }
  }

  public process(input: Float32Array): Int16Array {
    const n = input.length;
    if (n === 0) return new Int16Array(0);

    if (this.inputSampleRate === this.targetRate) {
      const out = new Int16Array(n);
      for (let i = 0; i < n; i += 1) {
        const s = Math.max(-1, Math.min(1, input[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    }

    const filtered = this.needsFilter ? new Float32Array(n) : input;
    if (this.needsFilter) {
      const { b0, b1, b2, a1, a2 } = this;
      let { x1, x2, y1, y2 } = this;
      for (let i = 0; i < n; i += 1) {
        const x0 = input[i];
        const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        filtered[i] = y0;
        x2 = x1;
        x1 = x0;
        y2 = y1;
        y1 = y0;
      }
      this.x1 = x1;
      this.x2 = x2;
      this.y1 = y1;
      this.y2 = y2;
    }

    if (!this.hasPrev) {
      this.prevSample = filtered[0];
      this.hasPrev = true;
    }

    const maxOut = Math.ceil((n + 1) / this.ratio) + 2;
    const temp = new Int16Array(maxOut);
    let outIdx = 0;
    let pos = this.phase;

    while (pos < n - 1) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = idx < 0 ? this.prevSample : filtered[idx];
      const s1 = filtered[idx + 1];
      const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      temp[outIdx] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      outIdx += 1;
      pos += this.ratio;
    }

    this.phase = pos - n;
    this.prevSample = filtered[n - 1];

    return temp.subarray(0, outIdx);
  }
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
  shouldSuppressEcho?: () => boolean;
  onPcmChunk: (base64Pcm16k: string, mimeType: string) => void;
  onLevel?: (rmsLevel: number) => void;
  signal?: AbortSignal;
}): Promise<LiveAudioCaptureHandle> {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx || params.signal?.aborted) {
    return { stop: () => {}, mode: 'script-processor' };
  }

  const ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  if (params.signal?.aborted) {
    void ctx.close().catch(() => {});
    return { stop: () => {}, mode: 'worklet' };
  }

  const resampler = new Pcm16kResampler(ctx.sampleRate);
  const source = ctx.createMediaStreamSource(params.stream);
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;

  let stopped = false;

  const emitChunk = (channelData: Float32Array, precomputedRms?: number) => {
    if (stopped || params.signal?.aborted) return;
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

    const pcm16 = resampler.process(channelData);
    if (pcm16.length === 0) return;

    // Soft echo-gate while the AI is speaking in open-mic mode:
    // send clean zeroed PCM silence instead of dropping packets so Gemini's
    // server VAD receives a steady 16kHz clock without stutter or false barge-in.
    if (params.shouldSuppressEcho?.() && rms < 0.045) {
      const silentBytes = new Uint8Array(pcm16.byteLength);
      params.onPcmChunk(bytesToBase64(silentBytes), 'audio/pcm;rate=16000');
      return;
    }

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

      if (stopped || params.signal?.aborted) {
        try {
          source.disconnect();
          silentGain.disconnect();
        } catch {
          // ignore
        }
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
        if (stopped || params.signal?.aborted || !event.data?.samples) return;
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
      if (stopped || params.signal?.aborted) {
        void ctx.close().catch(() => {});
        return { stop: () => {}, mode: 'worklet' };
      }
      // Fall through cleanly to ScriptProcessorNode
    }
  }

  if (stopped || params.signal?.aborted) {
    void ctx.close().catch(() => {});
    return { stop: () => {}, mode: 'script-processor' };
  }

  // Fallback path: ScriptProcessorNode with smaller 2048-sample buffer
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  processor.onaudioprocess = (event) => {
    if (stopped || params.signal?.aborted) return;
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
 * control, native hardware-rate resampling (never forcing 24kHz AudioContext),
 * Safari/iOS suspended-state protection (no unbounded activeSources leak),
 * 70ms jitter lead-in, and click-free 12ms gain-ramped barge-in (`interrupt()`).
 */
export class LiveAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private turnGain: GainNode | null = null;
  private volume = 1;
  private muted = false;
  private nextStartTime = 0;
  private turnEpoch = 0;
  private turnActive = false;
  private underrunShiftSec = 0;
  private turnStartAudioTime = 0;
  private turnAudioDurationSec = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private cleanupTimers = new Set<number>();
  private speakingEndTimer: number | null = null;
  private isSpeakingEmitted = false;
  private turnCompletePending = false;
  private onSpeakingChange?: (speaking: boolean) => void;
  private onSuspendedChange?: (suspended: boolean) => void;
  private onInterrupt?: (interruptedEpoch: number) => void;
  private onTurnAudioFinished?: (completedEpoch: number) => void;
  private handleStateChange: (() => void) | null = null;

  constructor(options?: {
    audioContext?: AudioContext | null;
    onSpeakingChange?: (speaking: boolean) => void;
    onSuspendedChange?: (suspended: boolean) => void;
    onInterrupt?: (interruptedEpoch: number) => void;
    onTurnAudioFinished?: (completedEpoch: number) => void;
  }) {
    this.onSpeakingChange = options?.onSpeakingChange;
    this.onSuspendedChange = options?.onSuspendedChange;
    this.onInterrupt = options?.onInterrupt;
    this.onTurnAudioFinished = options?.onTurnAudioFinished;
    if (options?.audioContext && options.audioContext.state !== 'closed') {
      this.attachContext(options.audioContext);
    }
  }

  private attachContext(ctx: AudioContext): void {
    this.ctx = ctx;
    this.gainNode = ctx.createGain();
    this.gainNode.gain.value = this.muted ? 0 : this.volume;
    this.gainNode.connect(ctx.destination);
    this.handleStateChange = () => {
      if (!this.ctx) return;
      this.onSuspendedChange?.(this.ctx.state === 'suspended');
    };
    ctx.addEventListener('statechange', this.handleStateChange);
    this.onSuspendedChange?.(ctx.state === 'suspended');
  }

  private applyGain(): void {
    if (this.gainNode && this.ctx && this.ctx.state !== 'closed') {
      const target = this.muted ? 0 : this.volume;
      this.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state === 'closed') {
      this.ctx = null;
      this.gainNode = null;
      this.turnGain = null;
      this.handleStateChange = null;
    }
    if (!this.ctx) {
      const AudioCtx = getAudioContextConstructor();
      if (!AudioCtx) return null;
      // Native hardware sample rate: Web Audio natively resamples 24kHz AudioBuffers
      this.attachContext(new AudioCtx());
    }
    return this.ctx;
  }

  private ensureTurnGain(ctx: AudioContext): GainNode {
    if (!this.turnGain) {
      this.turnGain = ctx.createGain();
      this.turnGain.gain.value = 1;
      this.turnGain.connect(this.gainNode ?? ctx.destination);
    }
    return this.turnGain;
  }

  public isSuspended(): boolean {
    return this.ctx?.state === 'suspended';
  }

  public getTurnEpoch(): number {
    return this.turnEpoch;
  }

  private clearSpeakingEndTimer(): void {
    if (this.speakingEndTimer !== null) {
      window.clearTimeout(this.speakingEndTimer);
      this.speakingEndTimer = null;
    }
  }

  private emitSpeaking(speaking: boolean): void {
    if (this.isSpeakingEmitted === speaking) return;
    this.isSpeakingEmitted = speaking;
    this.onSpeakingChange?.(speaking);
  }

  private finalizeCompletedTurn(): void {
    const completedEpoch = this.turnEpoch;
    this.turnCompletePending = false;
    this.turnActive = false;
    this.underrunShiftSec = 0;
    this.turnStartAudioTime = 0;
    this.turnAudioDurationSec = 0;
    this.turnEpoch += 1;
    this.onTurnAudioFinished?.(completedEpoch);
  }

  public markTurnComplete(): number {
    const completedEpoch = this.turnEpoch;
    if (this.activeSources.size === 0) {
      this.clearSpeakingEndTimer();
      this.emitSpeaking(false);
      this.finalizeCompletedTurn();
      return completedEpoch;
    }
    // Keep turnEpoch stable while queued Web Audio chunks are still playing
    this.turnCompletePending = true;
    return completedEpoch;
  }

  public getPlaybackClock(): {
    state: AudioContextState;
    currentTime: number;
    queueTailTime: number;
    outputLatencySec: number;
    turnEpoch: number;
    underrunShiftSec: number;
    turnStartAudioTime: number;
    turnAudioDurationSec: number;
  } {
    if (!this.ctx) {
      return {
        state: 'closed',
        currentTime: 0,
        queueTailTime: 0,
        outputLatencySec: 0,
        turnEpoch: this.turnEpoch,
        underrunShiftSec: this.underrunShiftSec,
        turnStartAudioTime: this.turnStartAudioTime,
        turnAudioDurationSec: this.turnAudioDurationSec,
      };
    }
    const ctxWithLatency = this.ctx as AudioContext & {
      baseLatency?: number;
      outputLatency?: number;
    };
    const baseLatency =
      typeof ctxWithLatency.baseLatency === 'number' &&
      Number.isFinite(ctxWithLatency.baseLatency)
        ? Math.max(0, ctxWithLatency.baseLatency)
        : 0;
    const outputLatency =
      typeof ctxWithLatency.outputLatency === 'number' &&
      Number.isFinite(ctxWithLatency.outputLatency)
        ? Math.max(0, ctxWithLatency.outputLatency)
        : 0;
    return {
      state: this.ctx.state,
      currentTime: this.ctx.currentTime,
      queueTailTime: this.nextStartTime,
      outputLatencySec: baseLatency + outputLatency,
      turnEpoch: this.turnEpoch,
      underrunShiftSec: this.underrunShiftSec,
      turnStartAudioTime: this.turnStartAudioTime,
      turnAudioDurationSec: this.turnAudioDurationSec,
    };
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    this.applyGain();
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    this.applyGain();
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const suspended = ctx.state === 'suspended';
    this.onSuspendedChange?.(suspended);
    return !suspended;
  }

  public enqueuePcm(base64Data: string, mimeType?: string): void {
    const ctx = this.ensureContext();
    if (!ctx || !base64Data) return;

    // Never stack AudioBufferSourceNodes while AudioContext is suspended (Safari/iOS autoplay):
    // ctx.currentTime stays frozen at 0, onended never fires, and activeSources would leak.
    if (ctx.state === 'suspended') {
      this.onSuspendedChange?.(true);
      void ctx.resume().catch(() => {});
      return;
    }
    if (ctx.state !== 'running') return;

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
    source.connect(this.ensureTurnGain(ctx));

    // Initial 120ms pre-roll absorbs WebSocket burst jitter at turn start;
    // mid-turn underruns recover tightly in 18ms to avoid audible 70ms gaps.
    const now = ctx.currentTime;
    const leadMargin = this.turnActive ? 0.018 : 0.12;
    const minStartAt = now + leadMargin;
    if (this.turnActive && this.nextStartTime > 0 && minStartAt > this.nextStartTime) {
      this.underrunShiftSec += minStartAt - this.nextStartTime;
    }
    const startAt = Math.max(minStartAt, this.nextStartTime);
    if (!this.turnActive) {
      this.turnStartAudioTime = startAt;
      this.turnAudioDurationSec = 0;
    } else if (this.turnStartAudioTime <= 0) {
      this.turnStartAudioTime = startAt;
    }
    this.turnActive = true;
    this.turnCompletePending = false;
    this.turnAudioDurationSec += buffer.duration;
    this.nextStartTime = startAt + buffer.duration;

    this.clearSpeakingEndTimer();
    this.activeSources.add(source);
    this.emitSpeaking(true);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        if (this.turnCompletePending) {
          this.clearSpeakingEndTimer();
          this.emitSpeaking(false);
          this.finalizeCompletedTurn();
          return;
        }
        // Short 160ms grace window prevents speaking flicker on brief network jitter
        this.clearSpeakingEndTimer();
        this.speakingEndTimer = window.setTimeout(() => {
          this.speakingEndTimer = null;
          if (this.activeSources.size === 0) {
            this.emitSpeaking(false);
            if (this.turnCompletePending) {
              this.finalizeCompletedTurn();
            }
          }
        }, 160);
      }
    };

    source.start(startAt);
  }

  public interrupt(): void {
    this.clearSpeakingEndTimer();
    const sourcesToStop = Array.from(this.activeSources);
    const interruptedEpoch = this.turnEpoch;
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.turnActive = false;
    this.turnCompletePending = false;
    this.underrunShiftSec = 0;
    this.turnStartAudioTime = 0;
    this.turnAudioDurationSec = 0;
    this.turnEpoch += 1;
    this.emitSpeaking(false);
    this.onInterrupt?.(interruptedEpoch);

    const fadingGain = this.turnGain;
    this.turnGain = null;

    if (sourcesToStop.length === 0) {
      if (fadingGain) {
        try {
          fadingGain.disconnect();
        } catch {
          // ignore
        }
      }
      return;
    }

    const ctx = this.ctx;
    if (ctx && fadingGain && ctx.state === 'running') {
      // Smooth 12ms gain ramp down on detached turnGain avoids audible clicks/pops
      // without attenuating newly arriving chunks on the next turn.
      const now = ctx.currentTime;
      const rampSec = 0.012;
      try {
        fadingGain.gain.cancelScheduledValues(now);
        fadingGain.gain.setValueAtTime(fadingGain.gain.value, now);
        fadingGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);
      } catch {
        // ignore ramp errors
      }
      for (const source of sourcesToStop) {
        source.onended = null;
        try {
          source.stop(now + rampSec + 0.002);
        } catch {
          try {
            source.stop();
          } catch {
            // ignore
          }
        }
      }
      const timerId = window.setTimeout(() => {
        this.cleanupTimers.delete(timerId);
        for (const source of sourcesToStop) {
          try {
            source.disconnect();
          } catch {
            // ignore
          }
        }
        try {
          fadingGain.disconnect();
        } catch {
          // ignore
        }
      }, 30);
      this.cleanupTimers.add(timerId);
      return;
    }

    for (const source of sourcesToStop) {
      source.onended = null;
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    if (fadingGain) {
      try {
        fadingGain.disconnect();
      } catch {
        // ignore
      }
    }
  }

  public close(): void {
    this.clearSpeakingEndTimer();
    for (const timerId of this.cleanupTimers) {
      window.clearTimeout(timerId);
    }
    this.cleanupTimers.clear();
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.turnActive = false;
    this.turnCompletePending = false;
    this.underrunShiftSec = 0;
    this.turnStartAudioTime = 0;
    this.turnAudioDurationSec = 0;
    this.emitSpeaking(false);

    if (this.turnGain) {
      try {
        this.turnGain.disconnect();
      } catch {
        // ignore
      }
      this.turnGain = null;
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.gainNode = null;
    }
    if (this.ctx) {
      if (this.handleStateChange) {
        this.ctx.removeEventListener('statechange', this.handleStateChange);
        this.handleStateChange = null;
      }
      if (this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
      this.ctx = null;
    }
  }
}
