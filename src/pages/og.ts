import { homepageContent } from "$lib/homepage";
import { createOgImage } from "$lib/seo/og-image";
import type { APIRoute } from "astro";

export const prerender = true;

export const GET: APIRoute = () =>
  createOgImage({
    title: homepageContent.profile.name,
    description: homepageContent.profile.role,
  });
