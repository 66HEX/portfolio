import type { APIRoute } from "astro";

export function methodNotAllowed(allow: string): APIRoute {
  return ({ request }) =>
    new Response(`${request.method} method not allowed`, { status: 405, headers: { Allow: allow } });
}
