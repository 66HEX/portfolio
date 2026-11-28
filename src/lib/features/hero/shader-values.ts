export function clampNumber(value: number, min: number, max: number, step: number): number {
  const finite = Number.isFinite(value) ? value : min;
  const rounded = Math.round((finite - min) / step) * step + min;
  return Math.min(max, Math.max(min, rounded));
}
function normalizeColor(value: string, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(normalized) ? normalized : fallback;
}

export type ShaderFontSource = {
  url: string;
  weight?: string;
  style?: string;
  stretch?: string;
  featureSettings?: string;
  variationSettings?: string;
};
export function normalizeTextFont(source: unknown): ShaderFontSource {
  if (typeof source === "string") return { url: source.trim() };
  if (!source || typeof source !== "object" || !("url" in source) || typeof source.url !== "string")
    throw new Error("Provide a font URL.");
  const result: ShaderFontSource = { url: source.url.trim() };
  for (const key of ["weight", "style", "stretch", "featureSettings", "variationSettings"] as const) {
    const value = (source as ShaderFontSource)[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > 512) throw new Error("Invalid font " + key + ".");
    result[key] = value;
  }
  return result;
}

export type LogoSideLight = {
  color: string | null;
  intensity: number;
  bandIntensity: number;
  bandWidth: number;
  bandHeight: number;
  rimIntensity: number;
  glowIntensity: number;
  glowSpread: number;
};

export const DEFAULT_LOGO_SIDE_LIGHT: LogoSideLight = {
  color: null,
  intensity: 1,
  bandIntensity: 0.19,
  bandWidth: 0.008,
  bandHeight: 0.157,
  rimIntensity: 1.65,
  glowIntensity: 0.56,
  glowSpread: 0.1,
};

export type ShaderValues = {
  logoSideLight: LogoSideLight;
  svgSource: string;
  fontUrl: string | ShaderFontSource;
  scale: number;
  offsetX: number;
  offsetY: number;
  panX: number;
  panY: number;
  logoScale: number;
  legendScale: number;
  letterSpacing: number;
  backgroundColor: string;
  keyColor: string;
  logoColor: string;
  legendColor: string;
  roughness: number;
  lightAngle: number;
  lightElevation: number;
  lightIntensity: number;
  lightSize: number;
  lightColor: string;
  environmentRotation: number;
  environmentIntensity: number;
  exposure: number;
};

export type ShaderBackend = "webgpu" | "webgl";
export type ShaderKeyPress = {
  keyId: string;
  column: number;
  row: number;
  source: "pointer";
};

export const DEFAULT_VALUES: ShaderValues = {
  logoSideLight: DEFAULT_LOGO_SIDE_LIGHT,
  svgSource: "",
  fontUrl: "",
  scale: 1.25,
  offsetX: 0.08,
  offsetY: 0,
  panX: 0,
  panY: 0,
  logoScale: 0.95,
  legendScale: 1,
  letterSpacing: 0,
  backgroundColor: "#202A2D",
  keyColor: "#273438",
  logoColor: "#ACB7AE",
  legendColor: "#ACB7AE",
  roughness: 0.55,
  lightAngle: -150.255119,
  lightElevation: 51.123345,
  lightIntensity: 1,
  lightSize: 1,
  lightColor: "#FFFFFF",
  environmentRotation: 0,
  environmentIntensity: 1,
  exposure: 1,
};
export function normalizeValues(candidate: Partial<ShaderValues>): ShaderValues {
  const logoColor = normalizeColor(candidate.logoColor ?? DEFAULT_VALUES.logoColor, DEFAULT_VALUES.logoColor);
  const sideLight = candidate.logoSideLight ?? DEFAULT_LOGO_SIDE_LIGHT;
  return {
    logoSideLight: {
      color: sideLight.color ? normalizeColor(sideLight.color, logoColor) : null,
      intensity: clampNumber(sideLight.intensity ?? DEFAULT_LOGO_SIDE_LIGHT.intensity, 0, 4, 0.01),
      bandIntensity: clampNumber(sideLight.bandIntensity ?? DEFAULT_LOGO_SIDE_LIGHT.bandIntensity, 0, 4, 0.01),
      bandWidth: clampNumber(sideLight.bandWidth ?? DEFAULT_LOGO_SIDE_LIGHT.bandWidth, 0.001, 0.1, 0.001),
      bandHeight: clampNumber(sideLight.bandHeight ?? DEFAULT_LOGO_SIDE_LIGHT.bandHeight, 0.02, 0.24, 0.001),
      rimIntensity: clampNumber(sideLight.rimIntensity ?? DEFAULT_LOGO_SIDE_LIGHT.rimIntensity, 0, 4, 0.01),
      glowIntensity: clampNumber(sideLight.glowIntensity ?? DEFAULT_LOGO_SIDE_LIGHT.glowIntensity, 0, 4, 0.01),
      glowSpread: clampNumber(sideLight.glowSpread ?? DEFAULT_LOGO_SIDE_LIGHT.glowSpread, 0.001, 1, 0.001),
    },
    svgSource:
      typeof candidate.svgSource === "string" && candidate.svgSource.trim()
        ? candidate.svgSource.trim()
        : DEFAULT_VALUES.svgSource,
    fontUrl: normalizeTextFont(candidate.fontUrl ?? DEFAULT_VALUES.fontUrl),
    scale: clampNumber(candidate.scale ?? DEFAULT_VALUES.scale, 0.1, 1.8, 0.01),
    offsetX: clampNumber(candidate.offsetX ?? DEFAULT_VALUES.offsetX, -0.3, 0.3, 0.01),
    offsetY: clampNumber(candidate.offsetY ?? DEFAULT_VALUES.offsetY, -0.5, 0.5, 0.01),
    panX: clampNumber(candidate.panX ?? DEFAULT_VALUES.panX, -14, 26, 0.01),
    panY: clampNumber(candidate.panY ?? DEFAULT_VALUES.panY, -8, 20, 0.01),
    logoScale: clampNumber(candidate.logoScale ?? DEFAULT_VALUES.logoScale, 0.3, 1.15, 0.01),
    legendScale: clampNumber(candidate.legendScale ?? DEFAULT_VALUES.legendScale, 0.5, 1.6, 0.01),
    letterSpacing: clampNumber(candidate.letterSpacing ?? DEFAULT_VALUES.letterSpacing, -0.1, 0.5, 0.005),
    backgroundColor: normalizeColor(candidate.backgroundColor ?? DEFAULT_VALUES.backgroundColor, "#202A2D"),
    keyColor: normalizeColor(candidate.keyColor ?? DEFAULT_VALUES.keyColor, "#273438"),
    logoColor,
    legendColor: normalizeColor(candidate.legendColor ?? DEFAULT_VALUES.legendColor, "#ACB7AE"),
    roughness: clampNumber(candidate.roughness ?? DEFAULT_VALUES.roughness, 0.3, 0.85, 0.01),
    lightAngle: clampNumber(candidate.lightAngle ?? DEFAULT_VALUES.lightAngle, -180, 180, 1),
    lightElevation: clampNumber(candidate.lightElevation ?? DEFAULT_VALUES.lightElevation, 10, 85, 1),
    lightIntensity: clampNumber(candidate.lightIntensity ?? DEFAULT_VALUES.lightIntensity, 0, 3, 0.01),
    lightSize: clampNumber(candidate.lightSize ?? DEFAULT_VALUES.lightSize, 0.25, 3, 0.01),
    lightColor: normalizeColor(candidate.lightColor ?? DEFAULT_VALUES.lightColor, "#FFFFFF"),
    environmentRotation: clampNumber(candidate.environmentRotation ?? DEFAULT_VALUES.environmentRotation, -180, 180, 1),
    environmentIntensity: clampNumber(
      candidate.environmentIntensity ?? DEFAULT_VALUES.environmentIntensity,
      0,
      3,
      0.01,
    ),
    exposure: clampNumber(candidate.exposure ?? DEFAULT_VALUES.exposure, 0, 2, 0.01),
  };
}

export type Settings = {
  values: ShaderValues;
  paused: boolean;
  interactive: boolean;
  maxDpr: number;
  resolutionScale: number;
};
export type Viewport = { width: number; height: number; dpr: number; visible: boolean; reducedMotion: boolean };
export type WorkerCommand =
  | {
      type: "init";
      canvas: OffscreenCanvas;
      settings: Settings;
      viewport: Viewport;
      baseUrl: string;
      preference: ShaderBackend;
    }
  | { type: "settings"; settings: Settings }
  | { type: "viewport"; viewport: Viewport }
  | { type: "press"; column: number; row: number }
  | { type: "release" }
  | { type: "reset" };
export type WorkerReply =
  | { type: "ready"; backend: ShaderBackend }
  | { type: "lost"; backend: ShaderBackend; reason: string }
  | { type: "error"; reason: string; retryWebGL?: boolean };
