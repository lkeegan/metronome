import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Tells the service worker which files make up this build, and its version. */
function serviceWorkerManifest(): Plugin {
  let outDir = "";
  return {
    name: "service-worker-manifest",
    apply: "build",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map((path) => path.slice(outDir.length + 1).replaceAll("\\", "/"))
        .sort();
      const hash = createHash("sha256");
      for (const file of files) hash.update(readFileSync(join(outDir, file)));
      const build = {
        version: hash.digest("hex").slice(0, 12),
        files: files
          .filter((file) => file !== "sw.js")
          .map((file) => (file === "index.html" ? "./" : file)),
      };
      const fill = (file: string, placeholder: string, value: string) => {
        const path = join(outDir, file);
        const source = readFileSync(path, "utf8");
        if (!source.includes(placeholder)) {
          throw new Error(`No ${placeholder} placeholder in ${file}`);
        }
        writeFileSync(path, source.replaceAll(placeholder, () => value));
      };
      fill("sw.js", "__BUILD__", JSON.stringify(build));
      fill("index.html", "__VERSION__", build.version);
    },
  };
}

export default defineConfig({
  // Relative asset URLs, so the site works under https://<user>.github.io/<repo>/
  base: "./",
  plugins: [serviceWorkerManifest()],
  build: {
    rolldownOptions: {
      input: { index: "index.html", sw: "src/sw.ts" },
      output: {
        // Not hashed, as its own contents depend on the hash of the build
        entryFileNames: ({ name }) =>
          name === "sw" ? "sw.js" : "assets/[name]-[hash].js",
      },
    },
  },
});
