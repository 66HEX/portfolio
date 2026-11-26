import { defineMiddleware } from "astro:middleware";

function buildCspHeaderValue(): string {
  const scriptSrc = ["'self'", "'unsafe-inline'", "https://challenges.cloudflare.com"];
  if (import.meta.env.DEV) {
    scriptSrc.push("'unsafe-eval'");
  }

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    `script-src ${scriptSrc.join(" ")}`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://challenges.cloudflare.com https://api.github.com https://api.resend.com",
    "frame-src https://challenges.cloudflare.com",
    "form-action 'self'",
  ];

  if (import.meta.env.PROD) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

const cspHeaderValue = buildCspHeaderValue();

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (response.headers.has("Content-Security-Policy")) return response;

  const secured = new Response(response.body, response);
  secured.headers.set("Content-Security-Policy", cspHeaderValue);
  return secured;
});
