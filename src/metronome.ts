export const MIN_BPM = 30;
export const MAX_BPM = 300;

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

const TICK_MS = 25;
const LOOKAHEAD_S = 0.1;
// Browsers throttle timers in background tabs to about one per second,
// so schedule further ahead when the page is hidden.
const HIDDEN_LOOKAHEAD_S = 1.5;

/** A sharp burst of noise with a short woody resonance, like a mechanical metronome */
function createClick(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.03), rate);
  const samples = buffer.getChannelData(0);
  // One-pole low-pass at 2.5 kHz, to take the hiss out of the noise
  const smoothing = 1 - Math.exp((-2 * Math.PI * 2500) / rate);
  let noise = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    noise += smoothing * (Math.random() * 2 - 1 - noise);
    const snap = noise * Math.exp(-t / 0.0015);
    const knock = Math.sin(2 * Math.PI * 500 * t) * Math.exp(-t / 0.004);
    const sample = snap + 0.5 * knock;
    samples[i] = sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  // Same loudness every time, regardless of the random noise
  for (let i = 0; i < samples.length; i++) samples[i]! *= 0.9 / peak;
  return buffer;
}

/**
 * JS timers are too imprecise to play clicks directly. Instead a coarse timer
 * schedules upcoming clicks ahead of time on the sample-accurate audio clock.
 */
export class Metronome {
  bpm = 120;
  private context: AudioContext | undefined;
  private timer: number | undefined;
  private sound: AudioBuffer | undefined;
  private nextBeat = 0;
  /** Times of scheduled beats that have not yet been reported by takeBeat() */
  private pending: number[] = [];

  constructor() {
    document.addEventListener("visibilitychange", () => this.schedule());
  }

  get running(): boolean {
    return this.context !== undefined;
  }

  start(): void {
    if (this.context) return;
    this.context = new AudioContext();
    void this.context.resume();
    this.nextBeat = this.context.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  stop(): void {
    window.clearInterval(this.timer);
    // Closing the context also silences any clicks already scheduled
    void this.context?.close();
    this.context = undefined;
    this.pending = [];
  }

  /** Returns true if a beat has sounded since the last call. */
  takeBeat(): boolean {
    const now = this.context?.currentTime ?? 0;
    const remaining = this.pending.filter((time) => time > now);
    const beat = remaining.length < this.pending.length;
    this.pending = remaining;
    return beat;
  }

  private schedule(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    // After a long stall (e.g. device sleep) skip missed beats
    if (this.nextBeat < now) this.nextBeat = now;
    const horizon = now + (document.hidden ? HIDDEN_LOOKAHEAD_S : LOOKAHEAD_S);
    while (this.nextBeat < horizon) {
      this.click(this.context, this.nextBeat);
      this.pending.push(this.nextBeat);
      this.nextBeat += 60 / this.bpm;
    }
  }

  private click(context: AudioContext, time: number): void {
    const source = context.createBufferSource();
    source.buffer = this.sound ??= createClick(context);
    source.connect(context.destination);
    source.start(time);
  }
}
