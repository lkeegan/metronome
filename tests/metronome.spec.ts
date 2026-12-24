import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    clicks: number[];
    /** Which sound each click used, numbered in order of first use */
    sounds: number[];
    /** Each beat displayed, with its color */
    beats: { text: string; color: string }[];
  }
}

const bpm = (page: Page) => page.getByRole("spinbutton", { name: "BPM" });
const slider = (page: Page) => page.getByRole("slider", { name: "Tempo" });
const beatsPerBar = (page: Page) =>
  page.getByRole("group", { name: "Beats per bar" }).getByRole("radio");
const beatsOption = (page: Page, beats: number) =>
  page.getByRole("radio", { name: String(beats), exact: true });
const clickCount = (page: Page) => page.evaluate(() => window.clicks.length);

test.beforeEach(async ({ page }) => {
  // Record the audio-clock time of every scheduled click
  await page.addInitScript(() => {
    window.clicks = [];
    window.sounds = [];
    const buffers: (AudioBuffer | null)[] = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0) {
      window.clicks.push(when);
      if (!buffers.includes(this.buffer)) buffers.push(this.buffer);
      window.sounds.push(buffers.indexOf(this.buffer));
      start.call(this, when);
    };
  });
  await page.goto("/");
});

async function expectInterval(page: Page, seconds: number) {
  await page.evaluate(() => (window.clicks = []));
  await expect.poll(() => clickCount(page)).toBeGreaterThanOrEqual(5);
  const times = await page.evaluate(() => window.clicks);
  // The first interval may predate a tempo change, so start from the second
  for (let i = 2; i < times.length; i++) {
    expect(times[i]! - times[i - 1]!).toBeCloseTo(seconds, 5);
  }
}

test("defaults to 120 bpm and is silent", async ({ page }) => {
  await expect(page).toHaveTitle("Metronome");
  await expect(bpm(page)).toHaveValue("120");
  await expect(slider(page)).toHaveValue("120");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  expect(await clickCount(page)).toBe(0);
});

test("all tempo controls stay in sync", async ({ page }) => {
  await bpm(page).fill("90");
  await bpm(page).press("Enter");
  await expect(slider(page)).toHaveValue("90");

  await slider(page).fill("150");
  await expect(bpm(page)).toHaveValue("150");

  await page.getByRole("button", { name: "Increase tempo" }).click();
  await expect(bpm(page)).toHaveValue("151");
  await page.getByRole("button", { name: "Decrease tempo" }).click();
  await expect(bpm(page)).toHaveValue("150");
});

for (const [typed, expected] of [
  ["5", "30"],
  ["999", "300"],
  ["", "120"],
] as const) {
  test(`typing "${typed}" gives ${expected} bpm`, async ({ page }) => {
    await bpm(page).fill(typed);
    await bpm(page).blur();
    await expect(bpm(page)).toHaveValue(expected);
  });
}

test("clicks at the chosen tempo, including changes while running", async ({
  page,
}) => {
  await slider(page).fill("240");
  await page.getByRole("button", { name: "Start" }).click();
  await expectInterval(page, 60 / 240);
  await slider(page).fill("300");
  await expectInterval(page, 60 / 300);
});

test("stops and restarts", async ({ page }) => {
  await slider(page).fill("300");
  await page.getByRole("button", { name: "Start" }).click();
  await expect.poll(() => clickCount(page)).toBeGreaterThan(2);

  await page.getByRole("button", { name: "Stop" }).click();
  const stopped = await clickCount(page);
  await page.waitForTimeout(500);
  expect(await clickCount(page)).toBe(stopped);

  await page.getByRole("button", { name: "Start" }).click();
  await expect.poll(() => clickCount(page)).toBeGreaterThan(stopped + 2);
});

test("one of 2 to 6 beats per bar is selected at a time", async ({ page }) => {
  await expect(beatsPerBar(page)).toHaveCount(5);
  await expect(beatsOption(page, 4)).toBeChecked();
  for (const beats of [2, 3, 4, 5, 6]) {
    await beatsOption(page, beats).click();
    await expect(beatsOption(page, beats)).toBeChecked();
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  }
});

test("first beat of each bar has its own sound, color and number", async ({
  page,
}) => {
  await beatsOption(page, 3).click();
  await slider(page).fill("300");
  await page.evaluate(() => {
    window.beats = [];
    const pulse = document.getElementById("pulse")!;
    new MutationObserver(() =>
      window.beats.push({
        text: pulse.textContent,
        color: getComputedStyle(pulse).backgroundColor,
      }),
    ).observe(pulse, { childList: true });
  });
  await page.getByRole("button", { name: "Start" }).click();
  await expect
    .poll(() => page.evaluate(() => window.beats.length))
    .toBeGreaterThanOrEqual(7);

  const { sounds, beats } = await page.evaluate(() => ({
    sounds: window.sounds.slice(0, 7),
    beats: window.beats.slice(0, 7),
  }));
  expect(sounds).toEqual([0, 1, 1, 0, 1, 1, 0]);
  expect(beats.map(({ text }) => text).join("")).toBe("1231231");
  const [first, other] = beats.map(({ color }) => color);
  expect(first).not.toBe(other);
  expect(beats.map(({ color }) => color)).toEqual(
    sounds.map((sound) => (sound === 0 ? first : other)),
  );

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("#pulse")).toBeEmpty();
});

test("beats per bar can be changed while running", async ({ page }) => {
  await slider(page).fill("300");
  await page.getByRole("button", { name: "Start" }).click();
  await expect.poll(() => clickCount(page)).toBeGreaterThan(2);
  await beatsOption(page, 2).click();
  await page.evaluate(() => (window.sounds = []));
  await expect
    .poll(() => page.evaluate(() => window.sounds.length))
    .toBeGreaterThanOrEqual(6);
  const sounds = await page.evaluate(() => window.sounds.slice(0, 6));
  expect([
    [0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0],
  ]).toContainEqual(sounds);
});
