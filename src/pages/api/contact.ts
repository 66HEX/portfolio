import { methodNotAllowed } from "$lib/http";
import { portfolio } from "$portfolio/config";
import { getSecret } from "astro:env/server";
import { contactFormSchema } from "$lib/validation/contact";
import { groupContactValidationIssues, TURNSTILE_ACTION } from "$lib/features/contact/shared";
import { sendContactEmail } from "$lib/features/contact/server/email";
import { extractWebsiteField } from "$lib/features/contact/server/honeypot";
import { resolveIp } from "$lib/features/contact/server/ip";
import { hasRecentSubmission } from "$lib/features/contact/server/rate-limit";
import { verifyTurnstileToken } from "$lib/features/contact/server/turnstile";
import type { APIRoute } from "astro";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const { request } = context;
  if (!portfolio.sections.includes("contact")) {
    return Response.json({ success: false, message: "Contact form is disabled." }, { status: 404 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, message: "Invalid request payload." }, { status: 400 });
  }

  const websiteField = extractWebsiteField(body);
  if (websiteField.length > 0) {
    return Response.json({ success: true }, { status: 200 });
  }

  const parsed = contactFormSchema.safeParse(body);
  if (!parsed.success) {
    const validation = groupContactValidationIssues(parsed.error.issues);
    const firstFieldError = Object.values(validation.fieldErrors)[0];

    return Response.json(
      {
        success: false,
        message: firstFieldError ?? validation.formErrors[0] ?? "Invalid contact form values.",
        errors: validation.formErrors,
        fieldErrors: validation.fieldErrors,
      },
      { status: 400 },
    );
  }

  const { name, email, subject, message, turnstileToken } = parsed.data;

  const ip = resolveIp(request.headers, () => context.clientAddress);
  if (hasRecentSubmission(ip)) {
    return Response.json(
      {
        success: false,
        message: "You're sending messages too quickly. Please wait a moment and try again.",
      },
      { status: 429 },
    );
  }

  const resendApiKey = getSecret("RESEND_API_KEY")?.trim();
  const contactToEmail = getSecret("CONTACT_TO_EMAIL")?.trim();
  const contactFromEmail = getSecret("CONTACT_FROM_EMAIL")?.trim() || "Portfolio Contact <onboarding@resend.dev>";
  const turnstileSecretKey = getSecret("TURNSTILE_SECRET_KEY")?.trim();

  if (!resendApiKey) {
    return Response.json({ success: false, message: "Email service is not configured." }, { status: 503 });
  }

  if (!contactToEmail) {
    return Response.json({ success: false, message: "Contact inbox is not configured." }, { status: 503 });
  }

  if (!turnstileSecretKey) {
    return Response.json({ success: false, message: "Spam protection is not configured." }, { status: 503 });
  }

  const turnstileVerification = await verifyTurnstileToken(fetch, turnstileSecretKey, turnstileToken, ip);
  if (!turnstileVerification.success || turnstileVerification.action !== TURNSTILE_ACTION) {
    console.error("Turnstile rejected contact request:", turnstileVerification.errorCodes);
    return Response.json(
      {
        success: false,
        message: "Please complete the anti-bot verification and try again.",
      },
      { status: 400 },
    );
  }

  const emailSent = await sendContactEmail(fetch, {
    resendApiKey,
    contactFromEmail,
    contactToEmail,
    name,
    email,
    subject,
    message,
  });

  if (!emailSent) {
    return Response.json({ success: false, message: "Failed to send email." }, { status: 502 });
  }

  return Response.json({ success: true }, { status: 200 });
};

export const ALL = methodNotAllowed("POST");
