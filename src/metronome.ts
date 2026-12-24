export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const MAX_BEATS_PER_BAR = 12;

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

const TICK_MS = 25;
const LOOKAHEAD_S = 0.1;
// Browsers throttle timers in background tabs to about one per second,
// so schedule further ahead when the page is hidden.
const HIDDEN_LOOKAHEAD_S = 1.5;

// Frequencies in Hz: the first beat of each bar is higher and brighter
const FIRST_BEAT = { pitch: 1200, cutoff: 6000 };
const OTHER_BEAT = { pitch: 600, cutoff: 2500 };

/** A sharp burst of noise with a short woody resonance, like a mechanical metronome */
function createClick(
  context: AudioContext,
  { pitch, cutoff }: { pitch: number; cutoff: number },
): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.03), rate);
  const samples = buffer.getChannelData(0);
  // One-pole low-pass, to take the hiss out of the noise
  const smoothing = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
  let noise = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    noise += smoothing * (Math.random() * 2 - 1 - noise);
    const snap = noise * Math.exp(-t / 0.0015);
    const knock = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t / 0.004);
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
  beatsPerBar = 4;
  private context: AudioContext | undefined;
  private timer: number | undefined;
  private firstSound: AudioBuffer | undefined;
  private otherSound: AudioBuffer | undefined;
  /** Position in the bar of the last scheduled beat, counting from 1 */
  private beat = 0;
  private nextBeat = 0;
  /** Scheduled beats that have not yet been reported by takeBeat() */
  private pending: { time: number; beat: number }[] = [];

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
    this.beat = 0;
    this.pending = [];
  }

  /** Returns the number of the latest beat to sound since the last call, if any. */
  takeBeat(): number | undefined {
    const now = this.context?.currentTime ?? 0;
    const sounded = this.pending.filter(({ time }) => time <= now);
    this.pending = this.pending.filter(({ time }) => time > now);
    return sounded.at(-1)?.beat;
  }

  private schedule(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    // After a long stall (e.g. device sleep) skip missed beats
    if (this.nextBeat < now) this.nextBeat = now;
    const horizon = now + (document.hidden ? HIDDEN_LOOKAHEAD_S : LOOKAHEAD_S);
    while (this.nextBeat < horizon) {
      this.beat = this.beat >= this.beatsPerBar ? 1 : this.beat + 1;
      this.click(this.context, this.nextBeat, this.beat === 1);
      this.pending.push({ time: this.nextBeat, beat: this.beat });
      this.nextBeat += 60 / this.bpm;
    }
  }

  private click(context: AudioContext, time: number, first: boolean): void {
    const source = context.createBufferSource();
    source.buffer = first
      ? (this.firstSound ??= createClick(context, FIRST_BEAT))
      : (this.otherSound ??= createClick(context, OTHER_BEAT));
    source.connect(context.destination);
    source.start(time);
  }
}
