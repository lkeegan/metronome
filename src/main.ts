import "./style.css";
import { clampBpm, MAX_BPM, Metronome, MIN_BPM } from "./metronome";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

const bpmInput = element<HTMLInputElement>("bpm");
const slider = element<HTMLInputElement>("slider");
const beatsPerBar = element("beats-per-bar");
const toggle = element<HTMLButtonElement>("toggle");
const pulse = element("pulse");
const metronome = new Metronome();

for (const input of [bpmInput, slider]) {
  input.min = String(MIN_BPM);
  input.max = String(MAX_BPM);
}

for (const beats of [2, 3, 4, 5, 6]) {
  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "beats-per-bar";
  radio.checked = beats === metronome.beatsPerBar;
  radio.addEventListener("change", () => (metronome.beatsPerBar = beats));
  const label = document.createElement("label");
  label.append(radio, String(beats));
  beatsPerBar.append(label);
}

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

// Not in development, where it would interfere with live reloading
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Cloudflare caches .js files but not the page, so the page supplies the
  // version to get past any old copy of the service worker
  const { version } = document.documentElement.dataset;
  navigator.serviceWorker
    .register(`./sw.js?v=${version}`, { updateViaCache: "none" })
    .catch((error) => console.error("Offline support unavailable:", error));
}
