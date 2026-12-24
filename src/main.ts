import "./style.css";
import {
  clampBpm,
  MAX_BEATS_PER_BAR,
  MAX_BPM,
  Metronome,
  MIN_BPM,
} from "./metronome";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

const bpmInput = element<HTMLInputElement>("bpm");
const slider = element<HTMLInputElement>("slider");
const beatsPerBar = element<HTMLSelectElement>("beats-per-bar");
const toggle = element<HTMLButtonElement>("toggle");
const pulse = element("pulse");
const metronome = new Metronome();

for (const input of [bpmInput, slider]) {
  input.min = String(MIN_BPM);
  input.max = String(MAX_BPM);
}

for (let beats = 1; beats <= MAX_BEATS_PER_BAR; beats++) {
  beatsPerBar.add(new Option(String(beats)));
}
beatsPerBar.value = String(metronome.beatsPerBar);

function setBpm(bpm: number): void {
  metronome.bpm = clampBpm(bpm);
  bpmInput.value = slider.value = String(metronome.bpm);
}

function animate(): void {
  if (!metronome.running) return;
  const beat = metronome.takeBeat();
  if (beat !== undefined) {
    pulse.className = beat === 1 ? "first beat" : "beat";
    pulse.textContent = String(beat);
    pulse.animate([{ transform: "scale(1.2)" }, { transform: "scale(1)" }], {
      duration: 180,
      easing: "ease-out",
    });
  }
  requestAnimationFrame(animate);
}

slider.addEventListener("input", () => setBpm(slider.valueAsNumber));
// "change" rather than "input", to avoid clamping a half-typed number
bpmInput.addEventListener("change", () => {
  const value = bpmInput.valueAsNumber;
  setBpm(Number.isNaN(value) ? metronome.bpm : value);
});
element("decrease").addEventListener("click", () => setBpm(metronome.bpm - 1));
element("increase").addEventListener("click", () => setBpm(metronome.bpm + 1));

beatsPerBar.addEventListener("change", () => {
  metronome.beatsPerBar = Number(beatsPerBar.value);
});

toggle.addEventListener("click", () => {
  if (metronome.running) {
    metronome.stop();
    pulse.className = "";
    pulse.textContent = "";
  } else {
    metronome.start();
    requestAnimationFrame(animate);
  }
  toggle.textContent = metronome.running ? "Stop" : "Start";
});

setBpm(metronome.bpm);
