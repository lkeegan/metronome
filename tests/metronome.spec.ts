import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    clicks: number[];
  }
}

const bpm = (page: Page) => page.getByRole("spinbutton", { name: "BPM" });
const slider = (page: Page) => page.getByRole("slider", { name: "Tempo" });
const clickCount = (page: Page) => page.evaluate(() => window.clicks.length);

test.beforeEach(async ({ page }) => {
  // Record the audio-clock time of every scheduled click
  await page.addInitScript(() => {
    window.clicks = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0) {
      window.clicks.push(when);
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
