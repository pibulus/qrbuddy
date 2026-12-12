// Edge Function: Email Passport
// Emails the caller's own Passport key to an address they type. The key is a
// bearer capability, so this is deliberately narrow: verified key, rate limited,
// never stored, and never logged.

import { serve } from "https://deno.land/std@0.216.0/http/server.ts";
import { createCorsResponse, getCorsHeaders } from "../_shared/cors.ts";
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIP,
} from "../_shared/rate-limit.ts";
import { verifySupporterToken } from "../_shared/license.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAIL = 254;
const MAX_BODY_BYTES = 16 * 1024;
const FROM = "QRBuddy <passport@qrbuddy.app>";

async function readBoundedText(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  const cl = Number(req.headers.get("content-length"));
  if (Number.isFinite(cl) && cl > maxBytes) {
    return { ok: false, status: 413 };
  }
  const reader = req.body?.getReader();
  if (!reader) return { ok: false, status: 400 };
  let total = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

interface PassportBits {
  name?: string;
  phrase?: string;
  link?: string;
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(
    />/g,
    "&gt;",
  ).replace(/"/g, "&quot;");
}

function emailHtml(key: string, bits: PassportBits): string {
  const name = bits.name ? escapeHtml(bits.name) : "";
  const phrase = bits.phrase ? escapeHtml(bits.phrase) : "";
  const canonicalLink = bits.phrase
    ? `https://qrbuddy.app/#phrase=${encodeURIComponent(bits.phrase)}`
    : "https://qrbuddy.app/";
  const link = escapeHtml(canonicalLink);
  return `<!doctype html><html><body style="margin:0;background:#fbf1e4;color:#1e1714;font-family:Inter,system-ui,sans-serif">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px">
    <div style="background:#fffef7;border:2px solid #1e1714;border-radius:24px;padding:28px;box-shadow:0 4px 0 #1e1714">
      <div style="background:linear-gradient(135deg,#fff0f6 0%,#fef3c7 52%,#e0f2fe 100%);border:2px solid #1e1714;border-radius:18px;padding:18px 20px;margin:0 0 20px;box-shadow:0 3px 0 #1e1714">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
          <tr>
            <td style="vertical-align:middle">
              <span style="display:inline-block;width:28px;height:20px;border-radius:5px;background:linear-gradient(135deg,#f7e08a,#cfae3d,#fdf3bd);border:1px solid #8a6a18;vertical-align:middle;margin-right:8px"></span>
              <span style="font-size:11px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:#1e1714;vertical-align:middle">QRBuddy Passport</span>
            </td>
            <td align="right" style="font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#57524b">SoftStack</td>
          </tr>
        </table>
        <h1 style="margin:12px 0 8px;font-size:22px;line-height:1.15;font-weight:900;color:#1e1714">${
    name ? name : "SoftStack Passport"
  }</h1>
        ${
    phrase
      ? `<div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#fffef7;border:1.5px solid #1e1714;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;font-weight:800;letter-spacing:.03em;color:#1e1714">${phrase}</div>`
      : ""
  }
      </div>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.55">One 4-word Passport across every SoftStack app. Open the link on any browser, or paste the key below under <strong>Restore a Passport</strong>.</p>
      <p style="margin:0 0 20px;padding:14px;border:2px solid #1e1714;border-radius:14px;background:#fbf1e4;font-family:ui-monospace,monospace;font-size:12px;word-break:break-all">${
    key.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  }</p>
      <p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;padding:12px 20px;border:2px solid #1e1714;border-radius:999px;background:#ffbe0b;color:#1e1714;font-weight:900;text-decoration:none;box-shadow:0 3px 0 #1e1714">Open QRBuddy Passport</a></p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#57524b">Anyone with this key can use the Passport. Keep the email to yourself.</p>
    </div>
  </div></body></html>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return createCorsResponse(req);
  if (req.method !== "POST") return json(req, { error: "Use POST" }, 405);

  try {
    const limited = await checkRateLimit(getClientIP(req), {
      scope: "email-passport",
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    });
    if (limited.isLimited) {
      return createRateLimitResponse(limited, getCorsHeaders(req));
    }

    const rawBody = await readBoundedText(req, MAX_BODY_BYTES);
    if (!rawBody.ok) {
      return json(
        req,
        { error: rawBody.status === 413 ? "Request too large" : "Invalid JSON body" },
        rawBody.status,
      );
    }

    let body: { email?: unknown; pass?: unknown; passport?: Record<string, unknown> };
    try {
      body = JSON.parse(rawBody.text);
    } catch {
      return json(req, { error: "Invalid JSON body" }, 400);
    }

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const pass = typeof body.pass === "string" ? body.pass.trim() : "";
    if (!email || email.length > MAX_EMAIL || !EMAIL_RE.test(email)) {
      return json(req, { error: "That email address looks off" }, 400);
    }
    if (pass.length < 20 || pass.length > 4096) {
      return json(req, { error: "That key looks off" }, 400);
    }

    const payload = await verifySupporterToken(pass);
    if (!payload) {
      return json(req, { error: "That key does not match" }, 401);
    }

    // Derive identity & restore link strictly from the cryptographically signed JWT payload.
    const verifiedPhrase = clean(payload.phrase, 80);
    const verifiedName = clean(payload.name, 60);
    const clientPhrase = clean(body.passport?.phrase, 80);
    if (
      clientPhrase &&
      verifiedPhrase &&
      clientPhrase.toLowerCase() !== verifiedPhrase.toLowerCase()
    ) {
      return json(req, { error: "Passport phrase does not match key" }, 400);
    }

    const bits: PassportBits = {
      name: verifiedName,
      phrase: verifiedPhrase,
    };

    const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
    if (!apiKey) {
      return json(req, { error: "Email is not set up yet" }, 503);
    }

    const safeLink = verifiedPhrase
      ? `https://qrbuddy.app/#phrase=${encodeURIComponent(verifiedPhrase)}`
      : "https://qrbuddy.app/";

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: [email],
        subject: "Your QRBuddy Passport key",
        html: emailHtml(pass, bits),
        text: `${bits.name ? `${bits.name}\n` : ""}${
          bits.phrase ? `Passkey phrase: ${bits.phrase}\n` : ""
        }\nYour QRBuddy Passport key:\n\n${pass}\n\nOpen: ${safeLink}\nKeep this email private — anyone with the key can use the Passport.`,
      }),
    });

    if (!response.ok) {
      // Never log the address or the key.
      console.error("Resend rejected the email:", response.status);
      return json(req, { error: "The email did not send. Try again." }, 502);
    }

    return json(req, { ok: true });
  } catch (error) {
    console.error("Email passport failed:", error);
    return json(req, { error: "The email did not send. Try again." }, 500);
  }
});
