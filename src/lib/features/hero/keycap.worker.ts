import POST_FRAGMENT from "./keycap-post.frag?raw";
import POST_WGSL from "./keycap-post.wgsl?raw";
import WEBGL_FRAGMENT from "./keycap.frag?raw";
import WEBGPU_SOURCE from "./keycap.wgsl?raw";
import "pixi.js/unsafe-eval";
import type { IOptions } from "canvg";
import { DOMParser } from "@xmldom/xmldom";
import { KEYBOARD_LAYOUT } from "./keyboard-layout";
import {
  clampNumber,
  DEFAULT_LOGO_SIDE_LIGHT,
  normalizeTextFont,
  type ShaderFontSource,
  type ShaderValues,
  type ShaderBackend,
  type Settings,
  type Viewport,
  type WorkerCommand,
  type WorkerReply,
} from "./shader-values";
import {
  Application,
  DOMAdapter,
  WebWorkerAdapter,
  Geometry,
  Mesh,
  RendererType,
  Shader,
  BufferImageSource,
  ShaderStage,
  Texture,
  RenderTarget,
  RenderTexture,
  UPDATE_PRIORITY,
} from "pixi.js";

DOMAdapter.set(WebWorkerAdapter);

let viewport: Viewport;
let settings: Settings;
let baseUrl: string;
function reply(message: WorkerReply) {
  self.postMessage(message);
}
const rendererFailureHandlers = new WeakMap<Application, (reason: string) => void>();
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The graphics backend could not be initialized.";
}
function runCleanup(cleanup: Array<() => void>): void {
  for (const dispose of cleanup.splice(0).reverse()) {
    try {
      dispose();
    } catch {
      // Cleanup is best-effort so one failed disposer cannot retain later resources.
    }
  }
}

type TextureLimits = { maxDimension: number; maxPixels: number };
const textureLimitsCache = new WeakMap<Application["renderer"], TextureLimits>();
function rendererTextureLimits(renderer: Application["renderer"]): TextureLimits {
  const cached = textureLimitsCache.get(renderer);
  if (cached) return cached;
  const backend = renderer as unknown as {
    gl?: WebGL2RenderingContext;
    gpu?: { device: { limits: { maxTextureDimension2D: number } } };
  };
  const maximum =
    backend.gpu?.device.limits.maxTextureDimension2D ??
    (backend.gl
      ? Math.min(
          Number(backend.gl.getParameter(backend.gl.MAX_TEXTURE_SIZE)),
          Number(backend.gl.getParameter(backend.gl.MAX_RENDERBUFFER_SIZE)),
        )
      : 4096);
  const limits = { maxDimension: Math.max(1, Math.floor(maximum)), maxPixels: 4_194_304 };
  textureLimitsCache.set(renderer, limits);
  return limits;
}

function fitTextureSize(width: number, height: number, limits: TextureLimits) {
  const w = Math.max(1, Number.isFinite(width) ? width : 1);
  const h = Math.max(1, Number.isFinite(height) ? height : 1);
  const pixels = Math.max(1, Math.floor(limits.maxPixels));
  const dimension = Math.max(1, Math.min(Math.floor(limits.maxDimension), pixels));
  const scale = Math.min(1, dimension / w, dimension / h, Math.sqrt(pixels / w / h));
  return {
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
  };
}

const RENDER_PIXEL_BUDGET = 2396745;

const rendererSizes = new WeakMap<object, { width: number; height: number; resolution: number }>();

function resizeRenderer(app: Application, resolution: number, maxPixels: number) {
  if (viewport.width <= 0 || viewport.height <= 0) {
    rendererSizes.delete(app.renderer);
    app.stop();
    return;
  }
  const limits = rendererTextureLimits(app.renderer);
  const logicalWidth = Math.max(1, viewport.width);
  const logicalHeight = Math.max(1, viewport.height);
  const desired = Math.max(Number.EPSILON, resolution);
  const requestedWidth = Math.max(1, Math.round(logicalWidth * desired));
  const requestedHeight = Math.max(1, Math.round(logicalHeight * desired));
  const physical = fitTextureSize(requestedWidth, requestedHeight, {
    ...limits,
    maxPixels,
  });
  resolution =
    physical.width === requestedWidth && physical.height === requestedHeight
      ? desired
      : Math.min(desired, physical.width / logicalWidth, physical.height / logicalHeight);
  // Pixi rounds logical size times resolution; retain at least one physical texel.
  const width = Math.max(logicalWidth, 1 / resolution);
  const height = Math.max(logicalHeight, 1 / resolution);
  const previous = rendererSizes.get(app.renderer);
  if (previous?.width === width && previous.height === height && previous.resolution === resolution) {
    return { ...previous, changed: false };
  }
  app.renderer.resize(width, height, resolution);
  const texture = app.renderer.view.texture;
  // Pixi omits the source resize event when only resolution changes at the same pixel size.
  if (texture.width !== texture.source.width || texture.height !== texture.source.height) {
    texture.update();
    app.renderer.resize(width, height, resolution);
  }
  const size = { width, height, resolution: app.renderer.resolution };
  rendererSizes.set(app.renderer, size);
  return { ...size, changed: true };
}

function observeRendererLoss(
  app: Application,
  backend: ShaderBackend,
  notify: (backend: ShaderBackend, reason: string) => void,
): () => void {
  let disposed = false;
  let notified = false;
  const canvas = app.canvas;
  const device =
    backend === "webgpu"
      ? (
          app.renderer as unknown as {
            gpu: { device: { lost: Promise<{ message: string }>; destroy(): void } };
          }
        ).gpu.device
      : undefined;
  const lost = (reason: string) => {
    if (disposed || notified) return;
    notified = true;
    app.stop();
    notify(backend, reason);
  };
  const contextLost = (event: Event) => {
    event.preventDefault();
    lost("The WebGL context was lost.");
  };
  canvas.addEventListener("webglcontextlost", contextLost);
  rendererFailureHandlers.set(app, lost);
  void device?.lost.then((info) => lost(info.message || "The WebGPU device was lost."));
  return () => {
    disposed = true;
    rendererFailureHandlers.delete(app);
    canvas.removeEventListener("webglcontextlost", contextLost);
    // Devices belong to this private application, including preview devices.
    device?.destroy();
  };
}
function createRenderLoop(
  app: Application,
  options: {
    visible: () => boolean;
    animated: () => boolean;
    active: () => boolean;
    update: (elapsed: number) => void;
    render: () => void;
  },
) {
  let dirty = false;
  let disposed = false;
  const sync = () => {
    if (disposed) return;
    if (options.visible() && (dirty || (options.animated() && options.active()))) app.start();
    else app.stop();
  };
  const update = () => {
    dirty = false;
    if (options.animated() && options.active()) {
      options.update(Math.min(Math.max(app.ticker.elapsedMS / 1000, 0), 0.1));
    }
  };
  const render = () => options.render();
  app.ticker.remove(app.render, app);
  app.ticker.add(update);
  app.ticker.add(render, undefined, UPDATE_PRIORITY.LOW);
  app.ticker.add(sync, undefined, -10001);
  return {
    sync,
    invalidate() {
      if (disposed) return;
      dirty = true;
      sync();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      app.stop();
      app.ticker.remove(update);
      app.ticker.remove(render);
      app.ticker.remove(sync);
    },
  };
}

function dampValue(value: number, target: number, rate: number, elapsed: number, epsilon = 0.00001): number {
  const next = value + (target - value) * (1 - Math.exp(-rate * elapsed));
  return Math.abs(target - next) <= epsilon ? target : next;
}

function syncRenderMetrics(uniforms: Record<string, unknown>, width: number, height: number, pixelRatio: number): void {
  const logicalWidth = Math.max(1, width);
  const logicalHeight = Math.max(1, height);
  const ratio = Math.max(Number.EPSILON, pixelRatio);
  uniforms["uResolution"] = [logicalWidth, logicalHeight];
  uniforms["uRenderResolution"] = [
    Math.max(1, Math.round(logicalWidth * ratio)),
    Math.max(1, Math.round(logicalHeight * ratio)),
  ];
  uniforms["uPixelRatio"] = ratio;
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function toLinearRgba(value: string): [number, number, number, number] {
  const hex = value.slice(1);
  return [
    srgbToLinear(Number.parseInt(hex.slice(0, 2), 16) / 255),
    srgbToLinear(Number.parseInt(hex.slice(2, 4), 16) / 255),
    srgbToLinear(Number.parseInt(hex.slice(4, 6), 16) / 255),
    1,
  ];
}

function consumeLinearTargetError(gl: WebGL2RenderingContext): number {
  let first: number = gl.NO_ERROR;
  for (let error = gl.getError(); error !== gl.NO_ERROR; error = gl.getError()) {
    if (first === gl.NO_ERROR) first = error;
  }
  return first;
}

function linearOutputAntialias(app: Application, depth: boolean): boolean {
  const renderer = app.renderer;
  if (!("gl" in renderer)) return depth;
  const gl = renderer.gl;
  if (
    renderer.context.webGLVersion !== 2 ||
    !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))
  ) {
    throw new Error("The WebGL backend cannot render the required half-float color target.");
  }
  // Pixi uses four samples for antialiased render textures. Preserve half-float
  // precision and depth on devices whose color/depth formats cannot both do 4x MSAA.
  if (
    !depth ||
    ![gl.RGBA16F, gl.DEPTH24_STENCIL8].every((format) =>
      (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array).includes(4),
    )
  )
    return false;
  const readFramebuffer = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const drawFramebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const renderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;
  const framebuffer = gl.createFramebuffer();
  const color = gl.createRenderbuffer();
  const depthBuffer = gl.createRenderbuffer();
  try {
    if (!framebuffer || !color || !depthBuffer) {
      consumeLinearTargetError(gl);
      return false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    for (const [buffer, format, attachment] of [
      [color, gl.RGBA16F, gl.COLOR_ATTACHMENT0],
      [depthBuffer, gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT],
    ] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, 1, 1);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
    }
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    return consumeLinearTargetError(gl) === gl.NO_ERROR && complete;
  } finally {
    // Restore the exact GL bindings; Pixi's cached state remains unchanged.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFramebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, drawFramebuffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(color);
    gl.deleteRenderbuffer(depthBuffer);
  }
}

function validateLinearTarget(app: Application, target: RenderTarget): void {
  const renderer = app.renderer;
  if (!("gl" in renderer)) return;
  const gl = renderer.gl;
  const system = renderer.renderTarget;
  const previous = system.renderTarget ? system.getBindState() : { target: renderer.view.renderTarget, clear: false };
  const readFramebuffer = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const renderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;
  const check = () => {
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    const error = consumeLinearTargetError(gl);
    if (status !== gl.FRAMEBUFFER_COMPLETE || error !== gl.NO_ERROR) {
      throw new Error(
        "The WebGL half-float color target is unavailable (framebuffer status " + status + ", error " + error + ").",
      );
    }
  };
  try {
    // Binding through Pixi allocates the actual color, depth and MSAA attachments.
    system.bind({ target, clear: false });
    check();
    const gpuTarget = system.getGpuRenderTarget(target);
    if (gpuTarget.msaa) {
      system.adaptor.bindFramebuffer(gpuTarget.resolveTargetFramebuffer);
      check();
    }
  } finally {
    system.bind(previous);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFramebuffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
  }
}

function installLinearOutput(app: Application, depth: boolean): () => void {
  const cleanup: Array<() => void> = [];
  try {
    const antialias = linearOutputAntialias(app, depth);
    const texture = RenderTexture.create({
      width: 1,
      height: 1,
      format: "rgba16float",
      scaleMode: "nearest",
      alphaMode: "premultiplied-alpha",
      antialias,
    });
    cleanup.push(() => texture.destroy(true));
    const target = new RenderTarget({ colorTextures: [texture], depth });
    cleanup.push(() => target.destroy());
    validateLinearTarget(app, target);
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: "float32x2" },
        aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: "float32x2" },
      },
      indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    cleanup.push(() => geometry.destroy(true));
    const shader = Shader.from({
      gl: { vertex: WEBGL_VERTEX, fragment: POST_FRAGMENT },
      gpu: {
        vertex: { source: POST_WGSL, entryPoint: "mainVertex" },
        fragment: { source: POST_WGSL, entryPoint: "mainFragment" },
      },
      resources: { uLinearTexture: texture.source, uLinearSampler: texture.source.style },
    });
    cleanup.push(() => shader.destroy());
    const output = new Mesh({ geometry, shader });
    cleanup.push(() => output.destroy());
    output.blendMode = "none";
    const originalRender = app.render;
    const render = () => {
      const width = Math.max(1, app.screen.width);
      const height = Math.max(1, app.screen.height);
      const resolution = app.renderer.resolution;
      try {
        if (texture.width !== width || texture.height !== height || texture.source.resolution !== resolution) {
          target.resize(width, height, resolution);
          texture.update();
          validateLinearTarget(app, target);
        }
      } catch (error) {
        const fail = rendererFailureHandlers.get(app);
        if (!fail) throw error;
        fail(errorMessage(error));
        return;
      }
      output.width = width;
      output.height = height;
      app.renderer.render({
        container: app.stage,
        target,
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
      app.renderer.render({ container: output, clear: true, clearColor: [0, 0, 0, 0] });
    };
    app.ticker.remove(originalRender, app);
    app.render = render;
    app.ticker.add(render, app, UPDATE_PRIORITY.LOW);
    cleanup.push(() => {
      app.ticker.remove(render, app);
      app.render = originalRender;
      app.ticker.add(originalRender, app, UPDATE_PRIORITY.LOW);
    });
    return () => runCleanup(cleanup);
  } catch (error) {
    runCleanup(cleanup);
    throw error;
  }
}

type TextTypography = {
  fontSize: number;
  fontWeight: number;
  fontStyle: string;
  letterSpacing: number;
  lineHeight: number;
  padding: number;
  textAlign: string;
  verticalAlign: string;
  wrap: string;
  fit: string;
  direction: string;
};
type TextFontLease = { family: string; release(): void };
type TextFontEntry = {
  refs: number;
  controller: AbortController;
  promise: Promise<FontFace>;
  face?: FontFace;
};

const fontCache = new Map<string, TextFontEntry>();
function textAbortError(): Error {
  return new DOMException("Text preparation was cancelled.", "AbortError");
}
function awaitTextTask<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(textAbortError());
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(textAbortError());
    };
    signal.addEventListener("abort", abort, { once: true });
    task.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}

async function readTextFontBytes(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error("The font could not be loaded (HTTP " + response.status + ").");
  const limit = 16 * 1024 * 1024;
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Font files must be at most 16 MiB.");
  }
  if (!response.body) throw new Error("The font response is empty.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > limit) throw new Error("Font files must be at most 16 MiB.");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

async function acquireTextFont(source: ShaderFontSource, signal: AbortSignal): Promise<TextFontLease> {
  if (signal.aborted) throw textAbortError();
  if (!source.url) throw new Error("Provide a font URL.");
  const url = new URL(source.url, baseUrl);
  if (!["http:", "https:", "blob:", "data:"].includes(url.protocol))
    throw new Error("Use an HTTP, blob, or data URL for the font.");
  const key = JSON.stringify({ ...source, url: url.href });
  const cache = fontCache;
  let entry = cache.get(key);
  if (!entry) {
    const controller = new AbortController();
    const next: TextFontEntry = {
      refs: 0,
      controller,
      promise: Promise.resolve(undefined as unknown as FontFace),
    };
    next.promise = (async () => {
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15000);
      try {
        const bytes = await readTextFontBytes(url.href, controller.signal);
        const family = "GodsendText" + crypto.getRandomValues(new Uint32Array(4)).join("x");
        const face = new FontFace(family, bytes, {
          weight: source.weight ?? "1 1000",
          style: source.style ?? "normal",
          stretch: source.stretch ?? "50% 200%",
          featureSettings: source.featureSettings ?? "normal",
          ...(source.variationSettings ? { variationSettings: source.variationSettings } : {}),
        });
        if (source.variationSettings && !("variationSettings" in face))
          throw new Error("This browser does not support custom font variation settings.");
        await awaitTextTask(face.load(), controller.signal);
        if (controller.signal.aborted || next.refs === 0) throw textAbortError();
        WebWorkerAdapter.getFontFaceSet()!.add(face);
        next.face = face;
        return face;
      } catch (error) {
        if (timedOut) throw new Error("The font took longer than 15 seconds to load.", { cause: error });
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    })();
    entry = next;
    cache.set(key, next);
  }
  const retained = entry;
  retained.refs++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (--retained.refs === 0) {
      retained.controller.abort();
      if (retained.face) WebWorkerAdapter.getFontFaceSet()!.delete(retained.face);
      if (cache.get(key) === retained) cache.delete(key);
    }
  };
  try {
    const face = await awaitTextTask(retained.promise, signal);
    if (signal.aborted) throw textAbortError();
    return { family: face.family, release };
  } catch (error) {
    release();
    throw error;
  }
}

function configureTextContext(
  context: OffscreenCanvasRenderingContext2D,
  family: string,
  style: TextTypography,
  size: number,
): void {
  context.font = style.fontStyle + " " + style.fontWeight + " " + size + 'px "' + family + '"';
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fontKerning = "normal";
  context.textRendering = "optimizeLegibility";
  if ("letterSpacing" in context) context.letterSpacing = style.letterSpacing * size + "px";
  else if (style.letterSpacing !== 0) throw new Error("This browser does not support canvas letter spacing.");
}

const textSpacingBounds = new WeakMap<OffscreenCanvasRenderingContext2D, boolean>();
function measureTextInk(context: OffscreenCanvasRenderingContext2D, text: string) {
  const metrics = context.measureText(text);
  let trailing = 0;
  if ("letterSpacing" in context) {
    let includesSpacing = textSpacingBounds.get(context);
    if (includesSpacing === undefined) {
      // Some canvas engines include trailing spacing even in actual ink bounds.
      // Probe a single glyph; its painted width cannot grow with letter spacing.
      const saved = context.letterSpacing;
      context.letterSpacing = "0px";
      const plain = context.measureText("M");
      context.letterSpacing = "1px";
      const spaced = context.measureText("M");
      context.letterSpacing = saved;
      includesSpacing =
        spaced.actualBoundingBoxRight +
          spaced.actualBoundingBoxLeft -
          plain.actualBoundingBoxRight -
          plain.actualBoundingBoxLeft >
        0.5;
      textSpacingBounds.set(context, includesSpacing);
    }
    if (text && includesSpacing) trailing = Number.parseFloat(context.letterSpacing) || 0;
  }
  const left = metrics.actualBoundingBoxLeft;
  return { metrics, left, width: Math.max(0, left + metrics.actualBoundingBoxRight - trailing) };
}

function drawKeyboardIcon(ctx: OffscreenCanvasRenderingContext2D, icon: string, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineWidth = 0.095;
  ctx.strokeStyle = "#fff";
  ctx.fillStyle = "#fff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const line = (...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.stroke();
  };
  const circle = (r: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  const rectangle = (a: number, b: number, w: number, h: number) => {
    ctx.strokeRect(a, b, w, h);
  };
  if (icon.startsWith("brightness-")) {
    circle(icon === "brightness-up" ? 0.22 : 0.16);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = icon === "brightness-up" ? 0.34 : 0.28;
      line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * 0.48, Math.sin(a) * 0.48);
    }
  } else if (icon === "mission-control") {
    rectangle(-0.48, -0.36, 0.96, 0.72);
    rectangle(-0.36, -0.24, 0.34, 0.25);
    rectangle(0.1, -0.24, 0.26, 0.48);
    rectangle(-0.36, 0.12, 0.34, 0.12);
  } else if (icon === "search") {
    ctx.beginPath();
    ctx.arc(-0.1, -0.1, 0.29, 0, Math.PI * 2);
    ctx.stroke();
    line(0.11, 0.11, 0.44, 0.44);
  } else if (icon === "microphone") {
    ctx.beginPath();
    ctx.roundRect(-0.14, -0.47, 0.28, 0.57, 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0.02, 0.28, 0, Math.PI);
    ctx.stroke();
    line(-0.28, -0.12, -0.28, 0.02);
    line(0.28, -0.12, 0.28, 0.02);
    line(0, 0.3, 0, 0.47);
    line(-0.13, 0.47, 0.13, 0.47);
  } else if (icon === "moon") {
    ctx.beginPath();
    ctx.arc(0, 0, 0.44, Math.PI * 0.05, Math.PI * 1.55);
    ctx.bezierCurveTo(-0.25, -0.02, 0.04, 0.25, 0.435, 0.069);
    ctx.stroke();
  } else if (icon === "previous" || icon === "next") {
    ctx.scale(icon === "previous" ? -1 : 1, 1);
    line(0.43, -0.36, 0.43, 0.36);
    ctx.beginPath();
    ctx.moveTo(-0.43, -0.36);
    ctx.lineTo(0.01, 0);
    ctx.lineTo(-0.43, 0.36);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.0, -0.36);
    ctx.lineTo(0.43, 0);
    ctx.lineTo(0.0, 0.36);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === "play-pause") {
    ctx.beginPath();
    ctx.moveTo(-0.45, -0.36);
    ctx.lineTo(0.05, 0);
    ctx.lineTo(-0.45, 0.36);
    ctx.closePath();
    ctx.stroke();
    line(0.22, -0.36, 0.22, 0.36);
    line(0.43, -0.36, 0.43, 0.36);
  } else if (icon === "mute" || icon === "volume-down" || icon === "volume-up") {
    line(-0.48, -0.14, -0.31, -0.14, -0.07, -0.36, -0.07, 0.36, -0.31, 0.14, -0.48, 0.14, -0.48, -0.14);
    if (icon === "mute") {
      line(0.13, -0.17, 0.4, 0.17);
      line(0.13, 0.17, 0.4, -0.17);
    } else {
      ctx.beginPath();
      ctx.arc(-0.11, 0, 0.32, -0.65, 0.65);
      ctx.stroke();
      if (icon === "volume-up") {
        ctx.beginPath();
        ctx.arc(-0.11, 0, 0.56, -0.65, 0.65);
        ctx.stroke();
      }
    }
  } else if (icon === "globe") {
    circle(0.45);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.22, 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    line(-0.45, 0, 0.45, 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.45, 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (icon.startsWith("arrow-")) {
    const angle =
      icon === "arrow-right" ? 0 : icon === "arrow-down" ? Math.PI / 2 : icon === "arrow-left" ? Math.PI : -Math.PI / 2;
    ctx.rotate(angle);
    line(-0.4, 0, 0.4, 0);
    line(0.12, -0.27, 0.4, 0, 0.12, 0.27);
  } else if (icon === "power") {
    ctx.beginPath();
    ctx.arc(0, 0.03, 0.41, -Math.PI * 0.35, Math.PI * 1.35);
    ctx.stroke();
    line(0, -0.46, 0, -0.04);
  }
  ctx.restore();
}
function rasterizeKeyboardLegends(family: string, legendScale: number, letterSpacing: number, limits: TextureLimits) {
  const [x0, z0, x1, z1] = KEYBOARD_LAYOUT.bounds;
  const width = x1 - x0,
    height = z1 - z0;
  const size = fitTextureSize(4096, (4096 * height) / width, {
    ...limits,
    maxDimension: Math.min(limits.maxDimension, 4096),
    maxPixels: 8 * 1024 * 1024,
  });
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas text rendering is unavailable.");
  ctx.setTransform(
    size.width / width,
    0,
    0,
    size.height / height,
    (-x0 * size.width) / width,
    (-z0 * size.height) / height,
  );
  ctx.fillStyle = "#fff";
  const style: TextTypography = {
    fontSize: 0.34,
    fontWeight: 500,
    fontStyle: "normal",
    letterSpacing,
    lineHeight: 1,
    padding: 0,
    textAlign: "center",
    verticalAlign: "middle",
    wrap: "none",
    fit: "none",
    direction: "ltr",
  };
  const draw = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    align: "left" | "center" | "right" = "center",
  ) => {
    configureTextContext(ctx, family, style, fontSize * legendScale);
    const ink = measureTextInk(ctx, text);
    const m = ink.metrics;
    const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) * 0.5;
    const factor = align === "left" ? 0 : align === "right" ? 1 : 0.5;
    ctx.fillText(text, x + ink.left - ink.width * factor, y + dy);
  };
  for (const key of KEYBOARD_LAYOUT.keys) {
    if (key.logo) continue;
    const [x, z] = key.center;
    const [w, h] = key.size;
    const icon = key.legendIcon;
    const modifier = !!key.secondaryLegend && /^[a-z ]+$/i.test(key.secondaryLegend);
    const mainAnchor = key.legendAnchor ?? [0, key.secondaryLegend ? (icon || modifier ? -0.12 : 0.15) : 0];
    const secondaryAnchor = key.secondaryLegendAnchor ?? [0, icon || modifier ? 0.31 : -0.23];
    const mx = x + mainAnchor[0]! * w,
      mz = z + mainAnchor[1]! * h;
    const sx = x + secondaryAnchor[0]! * w,
      sz = z + secondaryAnchor[1]! * h;
    if (icon) drawKeyboardIcon(ctx, icon, mx, mz, Math.min(0.4, h * 0.48) * legendScale);
    else if (key.legend)
      draw(key.legend, mx, mz, key.legend.length > 3 ? 0.22 : Math.min(0.34, h * 0.42), key.legendAlign);
    if (key.secondaryLegend) draw(key.secondaryLegend, sx, sz, Math.min(0.19, h * 0.25), key.secondaryLegendAlign);
  }
  const rgba = ctx.getImageData(0, 0, size.width, size.height).data;
  const coverage = new Uint8Array(size.width * size.height);
  for (let i = 0; i < coverage.length; i++) coverage[i] = rgba[i * 4 + 3]!;
  canvas.width = 1;
  canvas.height = 1;
  return new Texture({
    source: new BufferImageSource({
      resource: coverage,
      width: size.width,
      height: size.height,
      format: "r8unorm",
      scaleMode: "nearest",
      addressMode: "clamp-to-edge",
      alphaMode: "no-premultiply-alpha",
      autoGenerateMipmaps: false,
    }),
  });
}

type SvgSdf = {
  data: Float32Array | Uint16Array;
  width: number;
  height: number;
};

const WEBGL_VERTEX =
  "#version 300 es\nin vec2 aPosition;\nin vec2 aUV;\nout vec2 vUV;\n\nuniform mat3 uProjectionMatrix;\nuniform mat3 uWorldTransformMatrix;\nuniform mat3 uTransformMatrix;\n\nvoid main() {\n\tvUV = aUV;\n\tmat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;\n\tgl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);\n}";

const SDF_SIZE = 512;
const SDF_RASTER_SUPERSAMPLE = 2;
const SDF_PADDING_RATIO = 0.05;
const SDF_WITH_GRADIENT = true;

function createUniformResources() {
  return {
    uTime: { value: 0, type: "f32" },
    uResolution: { value: [1, 1], type: "vec2<f32>" },
    uScale: { value: 1.25, type: "f32" },
    uOffsetX: { value: 0.08, type: "f32" },
    uOffsetY: { value: 0, type: "f32" },
    uCameraX: { value: 0, type: "f32" },
    uCameraY: { value: 0, type: "f32" },
    uLogoScale: { value: 0.95, type: "f32" },
    uFontSize: { value: 1, type: "f32" },
    uLetterSpacing: { value: 0, type: "f32" },
    uBackgroundColor: { value: toLinearRgba("#202A2D"), type: "vec4<f32>" },
    uKeyColor: { value: toLinearRgba("#273438"), type: "vec4<f32>" },
    uLogoColor: { value: toLinearRgba("#ACB7AE"), type: "vec4<f32>" },
    uLegendColor: { value: toLinearRgba("#ACB7AE"), type: "vec4<f32>" },
    uRoughness: { value: 0.55, type: "f32" },
    uLightAngle: { value: -150.255119, type: "f32" },
    uLightElevation: { value: 51.123345, type: "f32" },
    uLightIntensity: { value: 1, type: "f32" },
    uLightSize: { value: 1, type: "f32" },
    uLightColor: { value: toLinearRgba("#FFFFFF"), type: "vec4<f32>" },
    uEnvironmentRotation: { value: 0, type: "f32" },
    uEnvironmentIntensity: { value: 1, type: "f32" },
    uExposure: { value: 1, type: "f32" },
    uPressedKey: { value: [999, 999], type: "vec2<f32>" },
    uPress: { value: 0, type: "f32" },
    uSideLightColor: { value: toLinearRgba("#ACB7AE"), type: "vec4<f32>" },
    uSideLightIntensity: { value: DEFAULT_LOGO_SIDE_LIGHT.intensity, type: "f32" },
    uSideLightBandIntensity: { value: DEFAULT_LOGO_SIDE_LIGHT.bandIntensity, type: "f32" },
    uSideLightBandWidth: { value: DEFAULT_LOGO_SIDE_LIGHT.bandWidth, type: "f32" },
    uSideLightBandHeight: { value: DEFAULT_LOGO_SIDE_LIGHT.bandHeight, type: "f32" },
    uSideLightRimIntensity: { value: DEFAULT_LOGO_SIDE_LIGHT.rimIntensity, type: "f32" },
    uSideLightGlowIntensity: { value: DEFAULT_LOGO_SIDE_LIGHT.glowIntensity, type: "f32" },
    uSideLightGlowSpread: { value: DEFAULT_LOGO_SIDE_LIGHT.glowSpread, type: "f32" },
    uBacklight: { value: 1, type: "f32" },
    uRenderResolution: { value: [1, 1], type: "vec2<f32>" },
    uPixelRatio: { value: 1, type: "f32" },
  };
}

function applyValues(uniforms: Record<string, unknown>, values: ShaderValues): void {
  uniforms["uScale"] = values.scale;
  uniforms["uOffsetX"] = values.offsetX;
  uniforms["uOffsetY"] = values.offsetY;
  uniforms["uCameraX"] = values.panX;
  uniforms["uCameraY"] = values.panY;
  uniforms["uLogoScale"] = values.logoScale;
  uniforms["uFontSize"] = values.legendScale;
  uniforms["uLetterSpacing"] = values.letterSpacing;
  uniforms["uBackgroundColor"] = toLinearRgba(values.backgroundColor);
  uniforms["uKeyColor"] = toLinearRgba(values.keyColor);
  uniforms["uLogoColor"] = toLinearRgba(values.logoColor);
  const sideLight = values.logoSideLight;
  uniforms["uSideLightColor"] = toLinearRgba(sideLight.color ?? values.logoColor);
  uniforms["uSideLightIntensity"] = sideLight.intensity;
  uniforms["uSideLightBandIntensity"] = sideLight.bandIntensity;
  uniforms["uSideLightBandWidth"] = sideLight.bandWidth;
  uniforms["uSideLightBandHeight"] = sideLight.bandHeight;
  uniforms["uSideLightRimIntensity"] = sideLight.rimIntensity;
  uniforms["uSideLightGlowIntensity"] = sideLight.glowIntensity;
  uniforms["uSideLightGlowSpread"] = sideLight.glowSpread;
  uniforms["uLegendColor"] = toLinearRgba(values.legendColor);
  uniforms["uRoughness"] = values.roughness;
  uniforms["uLightAngle"] = values.lightAngle;
  uniforms["uLightElevation"] = values.lightElevation;
  uniforms["uLightIntensity"] = values.lightIntensity;
  uniforms["uLightSize"] = values.lightSize;
  uniforms["uLightColor"] = toLinearRgba(values.lightColor);
  uniforms["uEnvironmentRotation"] = values.environmentRotation;
  uniforms["uEnvironmentIntensity"] = values.environmentIntensity;
  uniforms["uExposure"] = values.exposure;
}

// Bake light scattered from the filled silhouette. The halo spans twice the
// width of the SDF in UV space so its tails reach zero before the texture edge.
function rasterizeLogoGlow(mask: OffscreenCanvas, size: number) {
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("A 2D canvas is required to prepare the logo glow.");
  context.globalCompositeOperation = "lighter";
  context.shadowOffsetX = size;
  // Leave the source off-canvas and accumulate only its two blurred shadows.
  for (const [radius, opacity] of [[0.06, 0.42], [0.15, 0.58]] as const) {
    context.shadowBlur = radius * size;
    context.shadowColor = `rgba(255, 255, 255, ${opacity})`;
    context.drawImage(mask, -0.75 * size, 0.25 * size, size / 2, size / 2);
  }
  return context.getImageData(0, 0, size, size).data;
}

async function buildSvgSdf(source: string, signal: AbortSignal): Promise<SvgSdf> {
  const size = SDF_SIZE * SDF_RASTER_SUPERSAMPLE;
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("A 2D canvas is required to prepare the SVG mask.");
  // canvg's raf dependency looks up the worker scope through the global alias.
  Object.assign(globalThis, { global: globalThis });
  const { Canvg, presets } = await import("canvg");
  // Inline and data URLs do not need a network request (including under connect-src 'self').
  let input = source;
  if (/^data:/i.test(source)) {
    const comma = source.indexOf(",");
    const payload = decodeURIComponent(source.slice(comma + 1));
    input = /;base64$/i.test(source.slice(0, comma))
      ? new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)))
      : payload;
  } else if (!source.startsWith("<")) {
    input = new URL(source, baseUrl).href;
  }
  const svg = await Canvg.from(context, input.trim(), {
    // The offscreen preset returns native canvases. Its declaration omits canvg's non-null 2D context overload.
    ...(presets.offscreen({ DOMParser }) as IOptions),
    fetch: (url, init) => fetch(url, { ...init, signal }),
  });
  const padding = size * SDF_PADDING_RATIO;
  svg.resize(size - 2 * padding, size - 2 * padding, true);
  await svg.render({ ignoreDimensions: true, offsetX: padding, offsetY: padding });
  const pixels = context.getImageData(0, 0, size, size).data;
  const coverage = new Float32Array(size * size);
  for (let pixel = 3, index = 0; pixel < pixels.length; pixel += 4, index++) {
    coverage[index] = pixels[pixel]! / 255;
  }
  const glow = rasterizeLogoGlow(canvas, SDF_SIZE);
  canvas.width = 0;
  canvas.height = 0;

  const data = await buildSdfField(coverage, glow, size, SDF_SIZE, SDF_WITH_GRADIENT, signal);
  return { data, width: SDF_SIZE, height: SDF_SIZE };
}
async function buildSdfField(
  coverage: Float32Array,
  glow: Uint8ClampedArray,
  sourceSize: number,
  targetSize: number,
  withGradient: boolean,
  signal?: AbortSignal,
): Promise<Float32Array | Uint16Array> {
  type Segment = { ax: number; ay: number; bx: number; by: number };
  type Node = {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    start: number;
    end: number;
    left: number;
    right: number;
  };
  const segments: Segment[] = [];
  const ratio = targetSize / sourceSize;
  const alpha = (x: number, y: number) =>
    x < 0 || y < 0 || x >= sourceSize || y >= sourceSize ? 0 : coverage[y * sourceSize + x]!;
  let lastYield = performance.now();
  const pause = async () => {
    if (performance.now() - lastYield >= 16) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
    if (signal?.aborted) throw new DOMException("SVG preparation was cancelled.", "AbortError");
  };
  const crossings = new Float64Array(8);
  const edges = new Int32Array(4);
  for (let y = -1; y < sourceSize; y++) {
    if ((y & 63) === 0) await pause();
    for (let x = -1; x < sourceSize; x++) {
      const a = alpha(x, y),
        b = alpha(x + 1, y),
        c = alpha(x + 1, y + 1),
        d = alpha(x, y + 1);
      let count = 0;
      if (a > 0.5 !== b > 0.5) {
        crossings[0] = x + 0.5 + (0.5 - a) / (b - a);
        crossings[1] = y + 0.5;
        edges[count++] = 0;
      }
      if (b > 0.5 !== c > 0.5) {
        crossings[2] = x + 1.5;
        crossings[3] = y + 0.5 + (0.5 - b) / (c - b);
        edges[count++] = 1;
      }
      if (d > 0.5 !== c > 0.5) {
        crossings[4] = x + 0.5 + (0.5 - d) / (c - d);
        crossings[5] = y + 1.5;
        edges[count++] = 2;
      }
      if (a > 0.5 !== d > 0.5) {
        crossings[6] = x + 0.5;
        crossings[7] = y + 0.5 + (0.5 - a) / (d - a);
        edges[count++] = 3;
      }
      if (!count) continue;
      const add = (first: number, second: number) => {
        const ax = crossings[first * 2]! * ratio,
          ay = crossings[first * 2 + 1]! * ratio;
        const bx = crossings[second * 2]! * ratio,
          by = crossings[second * 2 + 1]! * ratio;
        if (ax !== bx || ay !== by) segments.push({ ax, ay, bx, by });
      };
      if (count === 2) add(edges[0]!, edges[1]!);
      else if ((a - 0.5) * (c - 0.5) - (b - 0.5) * (d - 0.5) >= 0) {
        add(0, 1);
        add(2, 3);
      } else {
        add(0, 3);
        add(1, 2);
      }
    }
  }
  const distances = new Float32Array(targetSize * targetSize);
  if (!segments.length) {
    throw new Error("The SVG has no filled silhouette. Use visible paths with opaque fills or strokes.");
  }
  // Remove redundant raster segments within 0.05 final texels. This bounds
  // geometric error while making exact nearest-contour queries much cheaper.
  const connections = new Map<string, number[]>();
  const key = (x: number, y: number) => x + "," + y;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]!;
    for (const point of [key(s.ax, s.ay), key(s.bx, s.by)]) {
      const connected = connections.get(point);
      if (connected) connected.push(i);
      else connections.set(point, [i]);
    }
  }
  const visited = new Uint8Array(segments.length),
    simplified: Segment[] = [];
  for (let seed = 0; seed < segments.length; seed++) {
    if (visited[seed]) continue;
    const first = segments[seed]!;
    const points = [first.ax, first.ay, first.bx, first.by];
    visited[seed] = 1;
    let x = first.bx,
      y = first.by;
    while (true) {
      const connected = connections.get(key(x, y))!;
      if (connected.length !== 2) break;
      const next = connected.find((index) => !visited[index]);
      if (next === undefined) break;
      visited[next] = 1;
      const s = segments[next]!;
      if (x === s.ax && y === s.ay) {
        x = s.bx;
        y = s.by;
      } else {
        x = s.ax;
        y = s.ay;
      }
      points.push(x, y);
    }
    const count = points.length / 2,
      keep = new Uint8Array(count),
      pending = [0, count - 1];
    keep[0] = 1;
    keep[count - 1] = 1;
    while (pending.length) {
      const end = pending.pop()!,
        start = pending.pop()!;
      const ax = points[start * 2]!,
        ay = points[start * 2 + 1]!;
      const dx = points[end * 2]! - ax,
        dy = points[end * 2 + 1]! - ay,
        length = dx * dx + dy * dy;
      let maximum = 0.05 * 0.05,
        selected = -1;
      for (let i = start + 1; i < end; i++) {
        const px = points[i * 2]! - ax,
          py = points[i * 2 + 1]! - ay;
        const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
        const distance = (px - t * dx) ** 2 + (py - t * dy) ** 2;
        if (distance > maximum) {
          maximum = distance;
          selected = i;
        }
      }
      if (selected >= 0) {
        keep[selected] = 1;
        pending.push(start, selected, selected, end);
      }
    }
    // Tiny closed contours must not collapse to a point or doubled segment.
    if (
      points[0] === points[points.length - 2] &&
      points[1] === points[points.length - 1] &&
      keep.reduce((sum, value) => sum + value, 0) < 4
    )
      keep.fill(1);
    let previous = 0;
    for (let i = 1; i < count; i++)
      if (keep[i]) {
        simplified.push({
          ax: points[previous * 2]!,
          ay: points[previous * 2 + 1]!,
          bx: points[i * 2]!,
          by: points[i * 2 + 1]!,
        });
        previous = i;
      }
  }
  segments.length = 0;
  for (const segment of simplified) segments.push(segment);
  connections.clear();
  const nodes: Node[] = [];
  function build(start: number, end: number): number {
    const node: Node = {
      x0: Infinity,
      y0: Infinity,
      x1: -Infinity,
      y1: -Infinity,
      start,
      end,
      left: -1,
      right: -1,
    };
    const index = nodes.push(node) - 1;
    for (let i = start; i < end; i++) {
      const s = segments[i]!;
      node.x0 = Math.min(node.x0, s.ax, s.bx);
      node.y0 = Math.min(node.y0, s.ay, s.by);
      node.x1 = Math.max(node.x1, s.ax, s.bx);
      node.y1 = Math.max(node.y1, s.ay, s.by);
    }
    if (end - start > 8) {
      const horizontal = node.x1 - node.x0 >= node.y1 - node.y0;
      const sorted = segments
        .slice(start, end)
        .sort((a, b) => (horizontal ? a.ax + a.bx - b.ax - b.bx : a.ay + a.by - b.ay - b.by));
      for (let i = 0; i < sorted.length; i++) segments[start + i] = sorted[i]!;
      const middle = (start + end) >>> 1;
      node.left = build(start, middle);
      node.right = build(middle, end);
    }
    return index;
  }
  build(0, segments.length);
  const stack = new Int32Array(64);
  function boxDistance(node: Node, x: number, y: number) {
    const dx = Math.max(node.x0 - x, 0, x - node.x1),
      dy = Math.max(node.y0 - y, 0, y - node.y1);
    return dx * dx + dy * dy;
  }
  function segmentDistance(s: Segment, x: number, y: number) {
    const dx = s.bx - s.ax,
      dy = s.by - s.ay;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy)));
    const px = x - s.ax - t * dx,
      py = y - s.ay - t * dy;
    return px * px + py * py;
  }
  let nearest = 0;
  for (let y = 0; y < targetSize; y++) {
    if ((y & 15) === 0) await pause();
    const sy = (y + 0.5) / ratio - 0.5,
      iy = Math.floor(sy),
      fy = sy - iy;
    for (let x = 0; x < targetSize; x++) {
      const px = x + 0.5,
        py = y + 0.5;
      let best = segmentDistance(segments[nearest]!, px, py);
      let depth = 1;
      stack[0] = 0;
      while (depth) {
        const node = nodes[stack[--depth]!]!;
        if (boxDistance(node, px, py) > best) continue;
        if (node.left < 0) {
          for (let i = node.start; i < node.end; i++) {
            const candidate = segmentDistance(segments[i]!, px, py);
            if (candidate < best) {
              best = candidate;
              nearest = i;
            }
          }
        } else {
          const left = boxDistance(nodes[node.left]!, px, py),
            right = boxDistance(nodes[node.right]!, px, py);
          if (left < right) {
            if (right <= best) stack[depth++] = node.right;
            if (left <= best) stack[depth++] = node.left;
          } else {
            if (left <= best) stack[depth++] = node.left;
            if (right <= best) stack[depth++] = node.right;
          }
        }
      }
      const sx = px / ratio - 0.5,
        ix = Math.floor(sx),
        fx = sx - ix;
      const coverageAtPoint =
        (alpha(ix, iy) * (1 - fx) + alpha(ix + 1, iy) * fx) * (1 - fy) +
        (alpha(ix, iy + 1) * (1 - fx) + alpha(ix + 1, iy + 1) * fx) * fy;
      distances[y * targetSize + x] = (Math.sqrt(best) / targetSize) * (coverageAtPoint > 0.5 ? -1 : 1);
    }
  }
  if (!withGradient) return distances;
  const packed = new Uint16Array(distances.length * 4);
  const bits = new Uint32Array(1),
    value = new Float32Array(bits.buffer);
  function half(number: number) {
    value[0] = number;
    const word = bits[0]!,
      sign = (word >>> 16) & 0x8000,
      exponent = ((word >>> 23) & 255) - 112;
    let mantissa = word & 0x7fffff;
    if (exponent <= 0) {
      if (exponent < -10) return sign;
      mantissa = (mantissa | 0x800000) >>> (1 - exponent);
      return sign | ((mantissa + 0xfff + ((mantissa >>> 13) & 1)) >>> 13);
    }
    return sign | ((exponent << 10) + ((mantissa + 0xfff + ((mantissa >>> 13) & 1)) >>> 13));
  }
  // Filter only the shading frame. The distance channel retains the contour.
  // Precompute both derivative scales so tangent filtering never repeats them.
  const gradients = new Float32Array(distances.length * 4);
  const outer = Math.max(2, Math.round(targetSize * 0.005));
  const inner = Math.max(1, Math.round(outer * 0.5));
  const at = (x: number, y: number) =>
    distances[Math.max(0, Math.min(targetSize - 1, y)) * targetSize + Math.max(0, Math.min(targetSize - 1, x))]!;
  let gx = 0,
    gy = 0;
  function sobel(x: number, y: number, radius: number) {
    const bl = at(x - radius, y - radius),
      l = at(x - radius, y),
      tl = at(x - radius, y + radius);
    const b = at(x, y - radius),
      t = at(x, y + radius);
    const br = at(x + radius, y - radius),
      r = at(x + radius, y),
      tr = at(x + radius, y + radius);
    gx = ((tr + 2 * r + br - tl - 2 * l - bl) * targetSize) / (8 * radius);
    gy = ((tl + 2 * t + tr - bl - 2 * b - br) * targetSize) / (8 * radius);
  }
  for (let y = 0; y < targetSize; y++) {
    if ((y & 31) === 0) await pause();
    for (let x = 0; x < targetSize; x++) {
      const index = y * targetSize + x,
        offset = index * 4;
      if (distances[index]! > 0.04) continue;
      sobel(x, y, inner);
      const ix = gx,
        iy = gy;
      sobel(x, y, outer);
      gradients[offset] = ix * 0.35 + gx * 0.65;
      gradients[offset + 1] = iy * 0.35 + gy * 0.65;
      gradients[offset + 2] = ((at(x + outer, y) - at(x - outer, y)) * targetSize) / (2 * outer);
      gradients[offset + 3] = ((at(x, y + outer) - at(x, y - outer)) * targetSize) / (2 * outer);
    }
  }
  function central(x: number, y: number) {
    const px = Math.max(0, Math.min(targetSize - 1, x)),
      py = Math.max(0, Math.min(targetSize - 1, y));
    const ix = Math.floor(px),
      iy = Math.floor(py),
      fx = px - ix,
      fy = py - iy;
    const a = (iy * targetSize + ix) * 4 + 2;
    const b = (iy * targetSize + Math.min(targetSize - 1, ix + 1)) * 4 + 2;
    const c = (Math.min(targetSize - 1, iy + 1) * targetSize + ix) * 4 + 2;
    const d = (Math.min(targetSize - 1, iy + 1) * targetSize + Math.min(targetSize - 1, ix + 1)) * 4 + 2;
    gx =
      (gradients[a]! * (1 - fx) + gradients[b]! * fx) * (1 - fy) + (gradients[c]! * (1 - fx) + gradients[d]! * fx) * fy;
    gy =
      (gradients[a + 1]! * (1 - fx) + gradients[b + 1]! * fx) * (1 - fy) +
      (gradients[c + 1]! * (1 - fx) + gradients[d + 1]! * fx) * fy;
  }
  function smooth(low: number, high: number, value: number) {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
  }
  const offsets = [-15.5, -11.5, -7.5, -3.5, 3.5, 7.5, 11.5, 15.5];
  for (let y = 0; y < targetSize; y++) {
    if ((y & 15) === 0) await pause();
    for (let x = 0; x < targetSize; x++) {
      const index = y * targetSize + x,
        offset = index * 4;
      const featureX = gradients[offset]!,
        featureY = gradients[offset + 1]!,
        magnitude = Math.sqrt(featureX * featureX + featureY * featureY);
      let normalX = featureX,
        normalY = featureY;
      if (magnitude > 0.0001) {
        const rx = featureX / magnitude,
          ry = featureY / magnitude;
        let sumX = featureX,
          sumY = featureY,
          sum = 1;
        for (const step of offsets) {
          central(x - ry * step, y + rx * step);
          const length = Math.sqrt(gx * gx + gy * gy);
          if (length < 0.0001) continue;
          const weight =
            smooth(0.94, 0.985, (gx * rx + gy * ry) / length) * smooth(0.2, 0.55, length) * (1 - Math.abs(step) / 22);
          sumX += gx * weight;
          sumY += gy * weight;
          sum += weight;
        }
        const blend = smooth(0.55, 0.9, magnitude);
        normalX += (sumX / sum - normalX) * blend;
        normalY += (sumY / sum - normalY) * blend;
      }
      packed[offset] = half(distances[index]!);
      packed[offset + 1] = half(normalX);
      packed[offset + 2] = half(normalY);
      packed[offset + 3] = half(glow[offset + 3]! / 255);
    }
  }
  return packed;
}

async function mountScene(canvas: OffscreenCanvas, preference: ShaderBackend) {
  let { values, paused, interactive, maxDpr, resolutionScale } = settings;
  let sourceToken = 0;
  let sourceAbort = new AbortController();
  const rendererResolution = () =>
    Math.min(viewport.dpr, clampNumber(maxDpr, 1, 3, 0.1)) * clampNumber(resolutionScale, 0.25, 1, 0.05);
  const initialSdf = await buildSvgSdf(values.svgSource, sourceAbort.signal);
  const app = new Application();
  const cleanup: Array<() => void> = [() => app.destroy(false, { children: true })];
  try {
    await app.init({
      preference,
      canvas,
      preferWebGLVersion: 2,
      powerPreference: "high-performance",
      autoStart: false,
      autoDensity: false,
      antialias: true,
      backgroundAlpha: 0,
      width: 1,
      height: 1,
      resolution: 1,
    });

    cleanup.push(installLinearOutput(app, false));
    const backend =
      app.renderer.type === RendererType.WEBGPU
        ? ("webgpu" as const)
        : app.renderer.type === RendererType.WEBGL
          ? ("webgl" as const)
          : undefined;
    if (!backend || (preference === "webgl" && backend !== "webgl")) {
      throw new Error("PixiJS initialized an unexpected renderer: " + app.renderer.type + ".");
    }

    if ("gl" in app.renderer) app.renderer.gl.pixelStorei(app.renderer.gl.UNPACK_ALIGNMENT, 1);

    let legendsTexture: Texture | undefined;
    let legendsFont: TextFontLease | undefined;
    let legendRequest: AbortController | undefined;
    let legendKey = "";
    let bindLegends = () => {};
    let legendDisposed = false;

    cleanup.push(() => {
      legendDisposed = true;
      legendRequest?.abort();
      legendsTexture?.destroy(true);
      legendsFont?.release();
    });
    const prepareLegends = async () => {
      const font = normalizeTextFont(values.fontUrl);
      const legendScale = values.legendScale;
      const letterSpacing = values.letterSpacing;
      const key = JSON.stringify([font, legendScale, letterSpacing]);
      if (key === legendKey && !legendRequest) return;
      legendRequest?.abort();
      const request = new AbortController();
      legendRequest = request;
      let lease: TextFontLease | undefined;
      let texture: Texture | undefined;
      try {
        lease = await acquireTextFont(font, request.signal);
        if (request.signal.aborted || legendDisposed) throw textAbortError();
        texture = rasterizeKeyboardLegends(
          lease.family,
          legendScale,
          letterSpacing,
          rendererTextureLimits(app.renderer),
        );
        if (request.signal.aborted || legendDisposed) throw textAbortError();
        const oldTexture = legendsTexture,
          oldFont = legendsFont;
        legendsTexture = texture;
        legendsFont = lease;
        texture = undefined;
        lease = undefined;
        legendKey = key;
        bindLegends();
        oldTexture?.destroy(true);
        oldFont?.release();
      } finally {
        texture?.destroy(true);
        lease?.release();
        if (legendRequest === request) legendRequest = undefined;
      }
    };
    await prepareLegends();
    if (!legendsTexture) throw textAbortError();
    const sdfSource = new BufferImageSource({
      resource: initialSdf.data,
      width: initialSdf.width,
      height: initialSdf.height,
      format: "rgba16float",
      alphaMode: "no-premultiply-alpha",
      scaleMode: "nearest",
      addressMode: "clamp-to-edge",
      autoGenerateMipmaps: false,
    });
    const sdfTexture = new Texture({ source: sdfSource });
    cleanup.push(() => sdfTexture.destroy(true));
    const geometry = new Geometry({
      attributes: {
        aPosition: [0, 0, 1, 0, 1, 1, 0, 1],
        aUV: [0, 0, 1, 0, 1, 1, 0, 1],
      },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    cleanup.push(() => geometry.destroy(true));
    const shader = Shader.from({
      gl: { vertex: WEBGL_VERTEX, fragment: WEBGL_FRAGMENT },
      gpu: {
        vertex: { source: WEBGPU_SOURCE, entryPoint: "mainVertex" },
        fragment: { source: WEBGPU_SOURCE, entryPoint: "mainFragment" },
        gpuLayout: [
          [
            {
              binding: 0,
              visibility: ShaderStage.VERTEX | ShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
          ],
          [
            {
              binding: 0,
              visibility: ShaderStage.VERTEX | ShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
          ],
          [
            {
              binding: 0,
              visibility: ShaderStage.VERTEX | ShaderStage.FRAGMENT,
              buffer: { type: "uniform" },
            },
            {
              binding: 1,
              visibility: ShaderStage.VERTEX | ShaderStage.FRAGMENT,
              texture: {
                sampleType: "unfilterable-float",
                viewDimension: "2d",
                multisampled: false,
              },
            },
            {
              binding: 2,
              visibility: ShaderStage.FRAGMENT,
              texture: { sampleType: "float", viewDimension: "2d", multisampled: false },
            },
          ],
        ],
      },
      resources: {
        keycapLogoUniforms: createUniformResources(),
        uSdf: sdfTexture.source,
        uLegends: legendsTexture.source,
      },
    });
    bindLegends = () => {
      if (legendsTexture) shader.resources["uLegends"] = legendsTexture.source;
    };
    cleanup.push(() => shader.destroy());
    const mesh = new Mesh({ geometry, shader });
    mesh.blendMode = "normal";
    const uniformGroup = shader.resources["keycapLogoUniforms"] as {
      uniforms: Record<string, unknown>;
    };
    applyValues(uniformGroup.uniforms, values);
    const renderFrame = () => app.render();
    app.stage.addChild(mesh);
    cleanup.push(() => app.stage.removeChild(mesh));
    let invalidate = () => renderFrame();
    const resize = () => {
      const size = resizeRenderer(app, rendererResolution(), RENDER_PIXEL_BUDGET);
      if (!size?.changed) return;
      const { width, height } = size;
      mesh.width = width;
      mesh.height = height;
      syncRenderMetrics(uniformGroup.uniforms, width, height, app.renderer.resolution);

      invalidate();
    };

    resize();
    let pressedColumn = 999;
    let pressedRow = 999;
    let keyPress = 0;
    let keyTarget = 0;
    let backlight = 1;
    let backlightTarget = 1;

    const writeKeyUniforms = () => {
      uniformGroup.uniforms["uPressedKey"] = [pressedColumn, pressedRow];
      uniformGroup.uniforms["uPress"] = keyPress;
      uniformGroup.uniforms["uBacklight"] = backlight;
    };
    const releaseKey = () => {
      keyTarget = 0;
      backlightTarget = 1;
      if (viewport.reducedMotion) backlight = 1;
      if (viewport.reducedMotion || paused || !interactive) keyPress = 0;
      writeKeyUniforms();
      invalidate();
    };
    const pressKey = (column: number, row: number) => {
      if (!interactive || paused) return;
      if (column !== pressedColumn || row !== pressedRow) keyPress = 0;
      pressedColumn = column;
      pressedRow = row;
      keyTarget = 1;
      backlight = backlightTarget = 0;
      if (viewport.reducedMotion) keyPress = 1;
      writeKeyUniforms();
      invalidate();
    };
    const settleKeys = () => {
      keyPress = keyTarget;
      backlight = backlightTarget;
      writeKeyUniforms();
      invalidate();
    };
    const resetKeys = () => {
      releaseKey();
      keyPress = 0;
      backlight = 1;
      writeKeyUniforms();
    };
    const syncKeys = () => {
      if (!interactive || paused) resetKeys();
    };
    const updateKeys = (elapsed: number) => {
      keyPress = dampValue(keyPress, keyTarget, keyTarget ? 38 : 22, elapsed);
      backlight = dampValue(backlight, backlightTarget, 8, elapsed, 0.005);
      writeKeyUniforms();
    };
    const loop = createRenderLoop(app, {
      visible: () => viewport.visible && viewport.width > 0 && viewport.height > 0,
      animated: () => !paused && !viewport.reducedMotion,
      active: () => keyPress !== keyTarget || backlight !== backlightTarget,
      update: (elapsed) => {
        uniformGroup.uniforms["uTime"] = (uniformGroup.uniforms["uTime"] as number) + elapsed;

        updateKeys(elapsed);
      },
      render: renderFrame,
    });
    invalidate = loop.invalidate;
    // Present the initial frame on the worker ticker, even when nothing is animating.
    loop.invalidate();
    cleanup.push(() => loop.destroy());

    cleanup.push(observeRendererLoss(app, backend, (backend, reason) => reply({ type: "lost", backend, reason })));
    const updateSource = async (source: string) => {
      const token = ++sourceToken;
      sourceAbort.abort();
      sourceAbort = new AbortController();
      try {
        const sdf = await buildSvgSdf(source, sourceAbort.signal);
        if (token !== sourceToken) return;
        (sdfSource.resource as Float32Array | Uint16Array).set(sdf.data);
        sdfSource.emit("update", sdfSource);
        loop.invalidate();
      } catch (error) {
        if (token !== sourceToken) return;
        reply({ type: "error", reason: errorMessage(error) });
      }
    };

    return {
      backend,
      pressKey,
      releaseKey,
      viewportChanged(previous: Viewport) {
        resize();
        if (!viewport.visible && previous.visible) resetKeys();
        if (viewport.reducedMotion && !previous.reducedMotion) settleKeys();
        loop.sync();
      },
      configure(next: Settings) {
        const previous = values;
        values = next.values;
        if (
          Object.keys(values).some((key) => values[key as keyof ShaderValues] !== previous[key as keyof ShaderValues])
        ) {
          applyValues(uniformGroup.uniforms, values);
          if (previous.svgSource !== values.svgSource) void updateSource(values.svgSource);
          if (
            JSON.stringify([previous.fontUrl, previous.legendScale, previous.letterSpacing]) !==
            JSON.stringify([values.fontUrl, values.legendScale, values.letterSpacing])
          ) {
            void prepareLegends()
              .then(loop.invalidate)
              .catch((error: unknown) => {
                if (!(error instanceof Error && error.name === "AbortError"))
                  reply({ type: "error", reason: errorMessage(error) });
              });
          }
          loop.invalidate();
        }
        if (interactive !== next.interactive || paused !== next.paused) {
          interactive = next.interactive;
          paused = next.paused;
          syncKeys();
          loop.sync();
        }
        if (maxDpr !== next.maxDpr || resolutionScale !== next.resolutionScale) {
          maxDpr = next.maxDpr;
          resolutionScale = next.resolutionScale;
          resize();
        }
      },
      reset() {
        uniformGroup.uniforms["uTime"] = 0;
        resetKeys();
        loop.invalidate();
      },
    };
  } catch (error) {
    runCleanup(cleanup);
    reply({ type: "error", reason: errorMessage(error), retryWebGL: preference === "webgpu" });
  }
}

let scene: Awaited<ReturnType<typeof mountScene>>;
self.onmessage = async ({ data }: MessageEvent<WorkerCommand>) => {
  try {
    switch (data.type) {
      case "init": {
        settings = data.settings;
        viewport = data.viewport;
        baseUrl = data.baseUrl;
        scene = await mountScene(data.canvas, data.preference);
        if (scene) {
          scene.configure(settings);
          scene.viewportChanged(data.viewport);
          reply({ type: "ready", backend: scene.backend });
        }
        break;
      }
      case "settings":
        settings = data.settings;
        scene?.configure(settings);
        break;
      case "viewport": {
        const previous = viewport;
        viewport = data.viewport;
        scene?.viewportChanged(previous);
        break;
      }
      case "press":
        scene?.pressKey(data.column, data.row);
        break;
      case "release":
        scene?.releaseKey();
        break;
      case "reset":
        scene?.reset();
        break;
    }
  } catch (error) {
    reply({ type: "error", reason: errorMessage(error) });
  }
};
