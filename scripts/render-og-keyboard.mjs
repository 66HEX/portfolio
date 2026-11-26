/**
 * Capture the existing homepage shader with an OG-specific camera and soft mask.
 * Start `pnpm dev`, then run:
 * node scripts/render-og-keyboard.mjs [absolute path to playwright/index.mjs]
 * The original Blender asset and its render script are kept as an alternative.
 */
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "@playwright/test");
const origin = process.env.OG_CAPTURE_ORIGIN ?? "http://localhost:4321";

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-unsafe-webgpu"] });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
  });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  const backgroundColor = await page.evaluate(async () => {
    // The dev server resolves this entry's Svelte and Pixi imports, including
    // any optimized dependencies used by the currently running Astro version.
    const entry = new URL("/scripts/render-og-keyboard.client.ts", location.href);
    /** @type {typeof import("./render-og-keyboard.client.ts")} */
    const { mountCapture } = await import(entry.href);
    return mountCapture();
  });
  await page.waitForFunction(
    () => {
      const state = document.getElementById("og-keyboard-capture")?.dataset;
      return state?.ready || state?.error;
    },
    undefined,
    { timeout: 60000 },
  );
  const error = await page.locator("#og-keyboard-capture").getAttribute("data-error");
  if (error) throw new Error(error);
  const capture = await page.locator("#og-keyboard-capture canvas").screenshot();

  // A broad elliptical falloff follows the key rather than revealing the image
  // behind a vertical curtain. The top/bottom tapers only close the canvas edges.
  /** @param {number} start @param {number} end @param {number} value */
  const smooth = (start, end, value) => {
    const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const width = 1200,
    height = 630;
  const mask = new Float64Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x - 1070) / 510;
      const dy = (y - 240) / 310;
      const radius = Math.hypot(dx, dy);
      const bloom = Math.exp(-2 * radius ** 2.5);
      // A second soft field keeps neighboring key legends out of the title area
      // without reintroducing a straight vertical boundary.
      const titleDistance = Math.hypot((x - 420) / 330, (y - 490) / 180);
      const titleClearance = 1 - Math.exp(-(titleDistance ** 4));
      const alpha = bloom * titleClearance * smooth(0, 180, y) * (1 - smooth(420, 630, y));
      mask[y * width + x] = alpha;
    }
  }
  const background = [1, 3, 5].map((start) => Number.parseInt(backgroundColor.slice(start, start + 2), 16));
  const source = await sharp(capture).removeAlpha().raw().toBuffer();
  await mkdir(new URL("../src/lib/seo/assets/", import.meta.url), { recursive: true });

  // Composite in floating point before the ONLY quantization step. Rounding an
  // alpha mask first creates bands that survive even in lossless PNGs.
  for (const { filename, opacity } of [
    { filename: "keyboard-studio.png", opacity: 1 },
    { filename: "keyboard-studio-article.png", opacity: 0.65 },
  ]) {
    const pixels = Buffer.alloc(width * height * 3);
    let seed = 0x6a09e667;
    for (let pixel = 0; pixel < width * height; pixel++) {
      // Deterministic stochastic rounding: less than one code value of error,
      // shared across RGB to avoid colored speckles. No decorative grain.
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const threshold = (seed >>> 0) / 4294967296;
      const alpha = mask[pixel] * opacity;
      for (let channel = 0; channel < 3; channel++) {
        const index = pixel * 3 + channel;
        const value = background[channel] + (source[index] - background[channel]) * alpha;
        pixels[index] = Math.max(0, Math.min(255, Math.floor(value + threshold)));
      }
    }
    const destination = new URL(`../src/lib/seo/assets/${filename}`, import.meta.url);
    await sharp(pixels, { raw: { width, height, channels: 3 } })
      .png()
      .toFile(destination.pathname);
    console.log(`Rendered ${destination.pathname}`);
  }
} finally {
  await browser.close();
}
