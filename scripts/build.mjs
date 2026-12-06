import { build, context } from "esbuild";
import { cp, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, "dist");
const watch = process.argv.includes("--watch");

const targets = [
  { entry: "src/content/index.js", outfile: "dist/content.js" },
  { entry: "src/background/index.js", outfile: "dist/background.js" },
];

const options = (target) => ({
  entryPoints: [path.join(root, target.entry)],
  outfile: path.join(root, target.outfile),
  bundle: true,
  format: "iife",
  target: "chrome120",
  sourcemap: true,
  logLevel: "info",
});

async function copyManifest() {
  await mkdir(outdir, { recursive: true });
  await cp(path.join(root, "public/manifest.json"), path.join(outdir, "manifest.json"));
}

if (watch) {
  await copyManifest();
  const contexts = await Promise.all(targets.map((t) => context(options(t))));
  await Promise.all(contexts.map((c) => c.watch()));

  // Перекладываем манифест при его изменении
  const manifestPath = path.join(root, "public/manifest.json");
  let lastMtime = (await stat(manifestPath)).mtimeMs;
  setInterval(async () => {
    try {
      const mtime = (await stat(manifestPath)).mtimeMs;
      if (mtime !== lastMtime) {
        lastMtime = mtime;
        await copyManifest();
        console.log("[build] manifest.json обновлён");
      }
    } catch {
      /* файл временно недоступен */
    }
  }, 500);

  console.log("[build] watch mode: dist/ пересобирается при изменениях");
} else {
  await rm(outdir, { recursive: true, force: true });
  await copyManifest();
  await Promise.all(targets.map((t) => build(options(t))));
  console.log("[build] готово → dist/");
}