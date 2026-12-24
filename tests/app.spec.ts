import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

/**
 * Serves dist/ like the real site, and can "deploy" a new version or go down.
 * As with GitHub Pages, browsers may reuse files for 10 minutes. As with
 * Cloudflare, everything but the page itself is also cached by the server.
 */
class Site {
  title = "Metronome";
  private server: Server | undefined;
  private port = 0;
  private edgeCache = new Map<string, Buffer | string>();

  get url() {
    return `http://localhost:${this.port}/metronome/`;
  }

  async start() {
    this.server = createServer(async (request, response) => {
      const url = request.url!;
      const path =
        url.replace("/metronome/", "").replace(/\?.*/, "") || "index.html";
      try {
        let body = this.edgeCache.get(url) ?? (await readFile(join("dist", path)));
        if (path === "index.html") {
          body = body
            .toString()
            .replace("<title>Metronome<", `<title>${this.title}<`)
            .replace('data-version="', `data-version="${this.title}-`);
        }
        if (path === "sw.js" && !this.edgeCache.has(url)) {
          body = body
            .toString()
            .replace('"version":"', `"version":"${this.title}-`);
        }
        if (path !== "index.html") this.edgeCache.set(url, body);
        response.writeHead(200, {
          "content-type": TYPES[extname(path)] ?? "",
          "cache-control": "max-age=600",
        });
        response.end(body);
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) =>
      this.server!.listen(this.port, resolve),
    );
    this.port = (this.server.address() as AddressInfo).port;
  }

  async stop() {
    const { server } = this;
    this.server = undefined;
    if (!server) return;
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
  }
}

const site = new Site();
test.beforeEach(async ({ page }) => {
  site.title = "Metronome";
  await site.start();
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
});
test.afterEach(() => site.stop());

const cacheNames = (page: Page) => page.evaluate(() => caches.keys());

test("is installable", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  const { errors, data } = await client.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  const manifest = JSON.parse(data!);
  expect(manifest.display).toBe("standalone");
  for (const { src, sizes } of manifest.icons) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, src);
    expect(size).toBe(sizes);
  }
  const { installabilityErrors } = await client.send(
    "Page.getInstallabilityErrors",
  );
  // Playwright's browser contexts are incognito, which can't install apps
  expect(
    installabilityErrors
      .map(({ errorId }) => errorId)
      .filter((id) => id !== "in-incognito"),
  ).toEqual([]);
});

test("works offline", async ({ page }) => {
  await site.stop();
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "BPM" })).toHaveValue("120");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.locator("#pulse")).toHaveText("2");
});

test("loads a new version straight away, and saves it for offline", async ({
  page,
}) => {
  // Now controlled by the service worker
  await page.reload();
  await expect(page).toHaveTitle("Metronome");

  site.title = "Version2";
  await page.goto(site.url);
  await expect(page).toHaveTitle("Version2");

  await expect
    .poll(async () => (await cacheNames(page)).join())
    .toMatch(/^metronome-Version2-\w+$/);
  await site.stop();
  await page.reload();
  await expect(page).toHaveTitle("Version2");
});
