<script lang="ts">
  import { onMount } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "$lib/utils.js";
  import { mountShader } from "../keycap-host";
  import { DEFAULT_LOGO_SIDE_LIGHT } from "../shader-values";
  import type { ShaderBackend, ShaderKeyPress, ShaderValues, ShaderFontSource } from "../shader-values";
  type Props = Omit<HTMLAttributes<HTMLDivElement>, "color"> & {
    /** SVG engraved into both Command keys. Supply inline SVG, a URL or a data URL. */
    svgSource: string;
    /** Font URL or font source object for the keyboard legends, prepared through Godsend's shared text pipeline. */
    fontUrl: string | ShaderFontSource;
    /** Key size relative to the canvas height. @default 1.25 */
    scale?: number;
    /** Position of the logo key as a fraction of the canvas width. @default 0.08 */
    offsetX?: number;
    /** Vertical position of the keyboard within the canvas. Combine with Scene scale to inspect the whole layout. @default 0 */
    offsetY?: number;
    /** Move the camera across the full keyboard in scene units, independently of zoom. Both Command keys and the arrow cluster remain reachable. @default 0 */
    panX?: number;
    /** Move the camera up or down the full keyboard in scene units, independently of zoom. @default 0 */
    panY?: number;
    /** Size of the polished engraving on the center key. @default 0.95 */
    logoScale?: number;
    /** Scale the key letters, modifier labels and function symbols while preserving their individual anchors. Independent of logo and camera scale. @default 1 */
    legendScale?: number;
    /** Extra space between characters, measured in em. Preserves each key legend's anchor and leaves function symbols unchanged. @default 0 */
    letterSpacing?: number;
    /** Recessed plate between keys. Bind to --background. @default "#202A2D" */
    backgroundColor?: string;
    /** Matte molded keycaps. Bind to --card or --muted. @default "#273438" */
    keyColor?: string;
    /** Polished inset logo symbols on both Command keys. Bind to --primary. @default "#ACB7AE" */
    logoColor?: string;
    logoSideLight?: ShaderValues["logoSideLight"];
    /** Letters, modifier labels and function symbols on the other keys. Bind to --primary-foreground. @default "#ACB7AE" */
    legendColor?: string;
    /** Softness of the molded plastic reflections; the engraving retains its polished finish. @default 0.55 */
    roughness?: number;
    /** Horizontal angle of the main softbox in degrees. Rotates its highlights and cast shadows together. @default -150.255119 */
    lightAngle?: number;
    /** Height angle of the main softbox in degrees. Lower angles emphasize grain and cast longer shadows. @default 51.123345 */
    lightElevation?: number;
    /** Brightness of the main softbox, including diffuse light and its reflection. Zero switches it off. @default 1 */
    lightIntensity?: number;
    /** Size of the main softbox. Larger values broaden reflections and soften cast shadows. @default 1 */
    lightSize?: number;
    /** Tint of the main softbox, independent of the key material colors. @default "#FFFFFF" */
    lightColor?: string;
    /** Rotation of the studio fill and the glossy inlay reflection around the keyboard, in degrees. @default 0 */
    environmentRotation?: number;
    /** Strength of ambient fill and studio reflections, including the glossy inlay. Zero removes environment lighting. @default 1 */
    environmentIntensity?: number;
    /** Linear brightness multiplier applied after lighting the scene. @default 1 */
    exposure?: number;
    /** Stops rendering while preserving the current frame. @default false */
    paused?: boolean;
    /** Press a key with a pointer. onKeyPress runs synchronously for actions or audio. @default true */
    interactive?: boolean;
    /** Maximum device-pixel ratio used by the renderer. @default 2 */
    maxDpr?: number;
    /** GPU resolution multiplier that does not affect layout. @default 1 */
    resolutionScale?: number;
    /** Called synchronously on key activation; safe for starting user-initiated audio. */
    onKeyPress?: (event: ShaderKeyPress) => void;
    onReady?: (backend: ShaderBackend) => void;
    onRendererChange?: (backend: ShaderBackend, reason: string) => void;
    onError?: (error: Error) => void;
  };

  let {
    class: className,
    svgSource,
    fontUrl,
    scale = 1.25,
    offsetX = 0.08,
    offsetY = 0,
    panX = 0,
    panY = 0,
    logoScale = 0.95,
    legendScale = 1,
    letterSpacing = 0,
    backgroundColor = "#202A2D",
    keyColor = "#273438",
    logoColor = "#ACB7AE",
    logoSideLight = DEFAULT_LOGO_SIDE_LIGHT,
    legendColor = "#ACB7AE",
    roughness = 0.55,
    lightAngle = -150.255119,
    lightElevation = 51.123345,
    lightIntensity = 1,
    lightSize = 1,
    lightColor = "#FFFFFF",
    environmentRotation = 0,
    environmentIntensity = 1,
    exposure = 1,
    paused = false,
    interactive = true,
    maxDpr = 2,
    resolutionScale = 1,
    onKeyPress,
    onReady,
    onRendererChange,
    onError,
    ...rest
  }: Props = $props();

  let root: HTMLDivElement;

  let controller: ReturnType<typeof mountShader> | undefined;
  function currentValues(): ShaderValues {
    return {
      svgSource: svgSource,
      fontUrl: fontUrl,
      scale: scale,
      offsetX: offsetX,
      offsetY: offsetY,
      panX: panX,
      panY: panY,
      logoScale: logoScale,
      legendScale: legendScale,
      letterSpacing: letterSpacing,
      backgroundColor: backgroundColor,
      keyColor: keyColor,
      logoColor: logoColor,
      logoSideLight,
      legendColor: legendColor,
      roughness: roughness,
      lightAngle: lightAngle,
      lightElevation: lightElevation,
      lightIntensity: lightIntensity,
      lightSize: lightSize,
      lightColor: lightColor,
      environmentRotation: environmentRotation,
      environmentIntensity: environmentIntensity,
      exposure: exposure,
    };
  }

  $effect(() => {
    const nextValues = currentValues();
    controller?.update(nextValues);
  });
  $effect(() => {
    const nextPaused = paused;
    controller?.setPaused(nextPaused);
  });
  $effect(() => {
    const nextInteractive = interactive;
    controller?.setInteractive(nextInteractive);
  });
  $effect(() => {
    const nextMaxDpr = maxDpr;
    const nextResolutionScale = resolutionScale;
    controller?.setQuality(nextMaxDpr, nextResolutionScale);
  });

  export function pause(): void {
    controller?.pause();
  }

  export function resume(): void {
    controller?.resume();
  }

  export function reset(): void {
    controller?.reset();
  }

  export function resize(): void {
    controller?.resize();
  }

  export function destroy(): void {
    controller?.destroy();
    controller = undefined;
  }

  onMount(() => {
    try {
      controller = mountShader(
        root,
        { values: currentValues(), paused, interactive, maxDpr, resolutionScale },
        {
          onKeyPress: (event) => onKeyPress?.(event),
          onReady: (backend) => onReady?.(backend),
          onRendererChange: (backend, reason) => onRendererChange?.(backend, reason),
          onError: (error) => onError?.(error),
        },
      );
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
    return destroy;
  });
</script>

<div bind:this={root} class={cn("relative size-full overflow-hidden", className)} {...rest}></div>
