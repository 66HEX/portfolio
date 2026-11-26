import { expect, test } from "@playwright/test";
import { portfolio } from "../../src/portfolio/config";
import { experienceData } from "../../src/portfolio/sections/experience";

test.describe("server-rendered home", () => {
  test.use({ javaScriptEnabled: false });

  test("profile, experience logos and footer links render before hydration", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: portfolio.name })).toBeVisible();
    await expect(page.getByRole("link", { name: "Subscribe via RSS" })).toHaveAttribute("href", "/rss.xml");
    if (portfolio.sections.includes("experience") && experienceData.items.length) {
      const experience = page.getByRole("region", { name: experienceData.title });
      await expect(experience.getByRole("listitem").first().locator("img").first()).toHaveAttribute(
        "src",
        experienceData.items[0].logoSrc,
      );
      await expect(experience.locator("xpath=ancestor::astro-island")).toHaveCount(0);
    }
  });
});

test("hero and contact islands hydrate independently", async ({ page }) => {
  test.skip(!portfolio.sections.includes("contact"), "The contact section is disabled.");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.turnstile = {render: () => "widget", remove() {}, reset() {}}',
    }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const toggle = page.getByRole("button", { name: "Switch to dark mode" });
  await expect(page.locator("astro-island:not([ssr])").filter({ has: toggle })).toHaveCount(1);
  await toggle.click();
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toHaveAttribute("aria-pressed", "true");

  const submit = page.locator('form button[type="submit"]');
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.locator("#contact-name")).toBeFocused();
  await expect(page.locator("#contact-name")).toHaveAttribute("aria-invalid", "true");
});
