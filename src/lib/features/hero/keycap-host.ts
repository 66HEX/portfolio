import { pickKey } from "./keyboard-layout";
import {
  DEFAULT_VALUES,
  normalizeValues,
  type Settings,
  type ShaderBackend,
  type ShaderKeyPress,
  type ShaderValues,
  type Viewport,
  type WorkerCommand,
  type WorkerReply,
} from "./shader-values";

type Callbacks = {
  onKeyPress(event: ShaderKeyPress): void;
  onReady(backend: ShaderBackend): void;
  onRendererChange(backend: ShaderBackend, reason: string): void;
  onError(error: Error): void;
};

export function mountShader(root: HTMLElement, initial: Settings, callbacks: Callbacks) {
  if (typeof Worker === "undefined" || !HTMLCanvasElement.prototype.transferControlToOffscreen) {
    throw new Error("This browser cannot render the hero in an OffscreenCanvas worker.");
  }
  const settings = { ...initial, values: normalizeValues(initial.values) };
  const listeners = new AbortController();
  const { signal } = listeners;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let worker: Worker | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let ready = false;
  let heldPointer: number | undefined;
  let intersecting = true;
  let recoveryAttempts = 0;
  let lastReady = 0;

  function viewport(): Viewport {
    return {
      width: root.clientWidth,
      height: root.clientHeight,
      dpr: window.devicePixelRatio || 1,
      visible: !document.hidden && intersecting,
      reducedMotion: motion.matches,
    };
  }
  function send(message: WorkerCommand) {
    worker?.postMessage(message);
  }
  function stopWorker() {
    ready = false;
    heldPointer = undefined;
    worker?.terminate();
    worker = undefined;
    canvas?.remove();
    canvas = undefined;
  }
  function destroy() {
    listeners.abort();
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    stopWorker();
  }
  function fail(error: unknown) {
    destroy();
    callbacks.onError(error instanceof Error ? error : new Error(String(error)));
  }
  function start(preference: ShaderBackend, fallbackReason?: string) {
    stopWorker();
    try {
      canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%";
      const offscreen = canvas.transferControlToOffscreen();
      const current = new Worker(new URL("./keycap.worker.ts", import.meta.url), {
        type: "module",
        name: "hero-keycap",
      });
      worker = current;
      current.onerror = (event) => {
        if (worker === current) fail(new Error(event.message || "The hero worker failed."));
      };
      current.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (worker !== current) return;
        switch (data.type) {
          case "ready":
            ready = true;
            lastReady = performance.now();
            if (data.backend === "webgl")
              callbacks.onRendererChange("webgl", fallbackReason ?? "WebGPU was unavailable.");
            callbacks.onReady(data.backend);
            break;
          case "error":
            if (data.retryWebGL && preference === "webgpu") start("webgl", data.reason);
            else fail(new Error(data.reason));
            break;
          case "lost":
            if (lastReady && performance.now() - lastReady > 30_000) recoveryAttempts = 0;
            lastReady = 0;
            if (++recoveryAttempts > 2) fail(new Error(data.reason));
            else start(data.backend === "webgpu" && recoveryAttempts === 1 ? "webgpu" : "webgl", data.reason);
            break;
        }
      };
      const init: WorkerCommand = {
        type: "init",
        canvas: offscreen,
        settings,
        viewport: viewport(),
        baseUrl: document.baseURI,
        preference,
      };
      current.postMessage(init, [offscreen]);
      root.append(canvas);
    } catch (error) {
      fail(error);
    }
  }

  function resize() {
    if (signal.aborted) return;
    if (worker) send({ type: "viewport", viewport: viewport() });
    else if (root.clientWidth && root.clientHeight) start("webgpu");
  }
  function release() {
    if (heldPointer === undefined) return;
    const pointerId = heldPointer;
    heldPointer = undefined;
    if (canvas?.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    send({ type: "release" });
  }
  function pointerUp(event: PointerEvent) {
    if (event.pointerId === heldPointer) release();
  }

  root.addEventListener(
    "pointerdown",
    (event) => {
      if (
        !ready ||
        !canvas ||
        !settings.interactive ||
        settings.paused ||
        heldPointer !== undefined ||
        event.button !== 0 ||
        !event.isPrimary
      )
        return;
      const key = pickKey(event, canvas.getBoundingClientRect(), settings.values);
      if (!key) return;
      heldPointer = event.pointerId;
      if (event.isTrusted) canvas.setPointerCapture(event.pointerId);
      send({ type: "press", column: key.column, row: key.row });
      // Audio must be unlocked during the original pointer event.
      callbacks.onKeyPress({ keyId: key.id, column: key.column, row: key.row, source: "pointer" });
    },
    { signal },
  );
  root.addEventListener("lostpointercapture", pointerUp, { signal });
  window.addEventListener("pointerup", pointerUp, { signal });
  window.addEventListener("pointercancel", pointerUp, { signal });
  window.addEventListener("blur", release, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) release();
      resize();
    },
    { signal },
  );
  motion.addEventListener("change", resize, { signal });
  function watchDpr() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      "change",
      () => {
        watchDpr();
        resize();
      },
      { once: true, signal },
    );
  }
  watchDpr();
  const intersectionObserver = new IntersectionObserver(
    ([entry]) => {
      intersecting = entry?.isIntersecting ?? false;
      resize();
    },
    { rootMargin: "100px" },
  );
  const resizeObserver = new ResizeObserver(resize);
  intersectionObserver.observe(root);
  resizeObserver.observe(root);
  resize();

  function configure() {
    send({ type: "settings", settings });
  }
  function setPaused(paused: boolean) {
    settings.paused = paused;
    if (paused) release();
    configure();
  }
  return {
    update(values: ShaderValues) {
      settings.values = normalizeValues(values);
      configure();
    },
    setPaused,
    setInteractive(interactive: boolean) {
      settings.interactive = interactive;
      if (!interactive) release();
      configure();
    },
    setQuality(maxDpr: number, resolutionScale: number) {
      settings.maxDpr = maxDpr;
      settings.resolutionScale = resolutionScale;
      configure();
    },
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    reset() {
      release();
      const { svgSource, fontUrl } = settings.values;
      settings.values = normalizeValues({ ...DEFAULT_VALUES, svgSource, fontUrl });
      configure();
      send({ type: "reset" });
    },
    resize,
    destroy,
  };
}
