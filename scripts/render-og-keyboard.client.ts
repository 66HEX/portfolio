import { mount } from "svelte";
import "pixi.js/unsafe-eval";
import Keyboard from "../src/lib/features/hero/components/KeycapLogo.svelte";
import { portfolio } from "../src/portfolio/config";
import { cssColorToHex } from "../src/lib/utils/color";

export function mountCapture() {
  const styles = getComputedStyle(document.documentElement);
  const colors = {
    backgroundColor: cssColorToHex(styles.getPropertyValue("--background"), "#161619"),
    keyColor: cssColorToHex(styles.getPropertyValue("--card-dark"), "#1c1c1f"),
    logoColor: cssColorToHex(styles.getPropertyValue("--primary"), "#9084ff"),
    legendColor: "#ffffff",
    lightColor: "#ffffff",
  };
  const target = document.createElement("div");
  target.id = "og-keyboard-capture";
  target.style.cssText = "position:fixed;inset:0;width:1200px;height:630px;z-index:2147483647;background:#161619";
  document.body.append(target);
  mount(Keyboard, {
    target,
    props: {
      ...portfolio.hero.shader,
      ...colors,
      scale: 0.8,
      offsetX: 0.26,
      offsetY: 0,
      panX: 0,
      panY: 0,
      interactive: false,
      maxDpr: 1,
      onReady: () => {
        target.dataset.ready = "true";
      },
      onError: (error) => {
        target.dataset.error = error.message;
      },
    },
  });
  return colors.backgroundColor;
}
