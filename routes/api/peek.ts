import { Handlers } from "$fresh/server.ts";

const MAX_REDIRECTS = 5;
const MAX_PEEK_BUCKETS = 4096;
const PEEK_PER_MIN = 30;
const PEEK_PER_DAY = 200;

const ALLOWED_ORIGINS = new Set([
  "https://qrbuddy.app",
  "https://www.qrbuddy.app",
]);

const minBuckets = new Map<string, { count: number; resetAt: number }>();
const dayBuckets = new Map<string, { day: string; count: number }>();

function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}

function isAllowedOrigin(req: Request): boolean {
  const isProd = Boolean(Deno.env.get("DENO_DEPLOYMENT_ID")) ||
    Deno.env.get("ENV") === "production";
  if (!isProd) return true;
  const origin = req.headers.get("origin")?.trim() || "";
  if (origin) return ALLOWED_ORIGINS.has(origin);
  const fetchSite = (req.headers.get("sec-fetch-site") || "").toLowerCase();
  if (fetchSite === "same-origin") return true;
  const referer = req.headers.get("referer")?.trim() || "";
  if (referer) {
    try {
      return ALLOWED_ORIGINS.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
}

function checkPeekRateLimit(ip: string): boolean {
  const now = Date.now();
  if (minBuckets.size > MAX_PEEK_BUCKETS) {
    for (const [k, v] of minBuckets) if (v.resetAt <= now) minBuckets.delete(k);
  }
  const m = minBuckets.get(ip);
  if (!m || m.resetAt <= now) {
    minBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    if (m.count >= PEEK_PER_MIN) return false;
    m.count += 1;
  }

  const day = new Date(now).toISOString().slice(0, 10);
  if (dayBuckets.size > MAX_PEEK_BUCKETS) {
    for (const [k, v] of dayBuckets) if (v.day !== day) dayBuckets.delete(k);
  }
  const d = dayBuckets.get(ip);
  const nextDay = d && d.day === day ? d.count + 1 : 1;
  if (nextDay > PEEK_PER_DAY) return false;
  dayBuckets.set(ip, { day, count: nextDay });
  return true;
}

export function isPrivateHost(hostname: string): boolean {
  const lower = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
  if (
    !lower ||
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".lan") ||
    lower.endsWith(".home") ||
    lower.endsWith(".arpa")
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT / multicast / reserved
  const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const match = lower.match(ipv4Regex);
  if (match) {
    const [, a, b, c, d] = match.map(Number);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  // IPv6 loopback / unspecified / ULA (fc00::/7) / link-local (fe80::/10) /
  // multicast (ff00::/8) / IPv4-mapped & compatible forms
  if (
    lower === "::1" ||
    lower === "::" ||
    lower.includes("::ffff:") ||
    lower.startsWith("0:0:0:0:0:ffff:") ||
    lower.startsWith("64:ff9b:") ||
    /^f[cd][0-9a-f]{2}:/.test(lower) ||
    /^fe[89ab][0-9a-f]:/.test(lower) ||
    /^ff[0-9a-f]{2}:/.test(lower) ||
    lower.startsWith("fc") && lower.includes(":") ||
    lower.startsWith("fd") && lower.includes(":")
  ) {
    return true;
  }

  // Reject single-label hostnames (e.g. Docker container names on CHONK LAN)
  if (!lower.includes(".") && !lower.includes(":")) {
    return true;
  }

  return false;
}

function isIpLiteral(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, "");
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean) || clean.includes(":");
}

export type DnsResolver = (
  hostname: string,
  recordType: "A" | "AAAA",
) => Promise<string[]>;

let dnsResolver: DnsResolver = (hostname, recordType) =>
  Deno.resolveDns(hostname, recordType);

export function setDnsResolverForTest(fn: DnsResolver | null) {
  dnsResolver = fn ?? ((h, t) => Deno.resolveDns(h, t));
}

/**
 * Resolve DNS for every target & redirect hop BEFORE fetching so a public
 * hostname pointing at 127.0.0.1 / 192.168.0.x / 10.x cannot probe CHONK LAN.
 */
async function assertPublicTarget(url: URL): Promise<string | null> {
  if (url.port && url.port !== "80" && url.port !== "443") {
    return "Only standard HTTP/HTTPS ports (80/443) are allowed";
  }
  if (isPrivateHost(url.hostname)) {
    return "Internal or private addresses not allowed";
  }
  if (isIpLiteral(url.hostname)) {
    return null;
  }

  const resolvedIps: string[] = [];
  for (const recordType of ["A", "AAAA"] as const) {
    try {
      const ips = await dnsResolver(url.hostname, recordType);
      for (const ip of ips) resolvedIps.push(ip);
    } catch {
      // One record family may be absent; we verify at least one public IP exists below.
    }
  }
  if (resolvedIps.length === 0) {
    return "Host did not resolve to a public address";
  }
  for (const ip of resolvedIps) {
    if (isPrivateHost(ip)) {
      return "Internal or private addresses not allowed";
    }
  }
  return null;
}

export function buildScreenshotUrl(finalUrl: string): string {
  let cleanUrl = finalUrl;
  try {
    const parsed = new URL(finalUrl);
    parsed.hash = "";
    cleanUrl = parsed.href;
  } catch {
    // Keep original if unparseable
  }
  return `https://s.wordpress.com/mshots/v1/${
    encodeURIComponent(cleanUrl)
  }?w=640&h=400`;
}

export function extractMeta(html: string, finalUrl: string) {
  const ogTitleMatch = html.match(
    /<meta[^>]+(?:property|name)=["']og:title["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:title["']/i,
  ) || html.match(
    /<meta[^>]+(?:property|name)=["']twitter:title["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']twitter:title["']/i,
  );
  const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = ogTitleMatch?.[1] || titleTagMatch?.[1] || "";

  const ogDescMatch = html.match(
    /<meta[^>]+(?:property|name)=["']og:description["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:description["']/i,
  ) || html.match(
    /<meta[^>]+(?:property|name)=["']twitter:description["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']twitter:description["']/i,
  );
  const metaDescMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i,
  );
  const rawDesc = ogDescMatch?.[1] || metaDescMatch?.[1] || "";

  const ogImageMatch = html.match(
    /<meta[^>]+(?:property|name)=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image(?::url)?["']/i,
  );
  const twitterImageMatch = html.match(
    /<meta[^>]+(?:property|name)=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']twitter:image(?::src)?["']/i,
  );
  const touchIconMatch = html.match(
    /<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]+href=["']([^"']+)["']/i,
  ) || html.match(
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*apple-touch-icon[^"']*["']/i,
  );

  const rawImage = ogImageMatch?.[1] || twitterImageMatch?.[1] ||
    touchIconMatch?.[1] || "";

  let image: string | null = null;
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, finalUrl);
      if (
        (resolved.protocol === "http:" || resolved.protocol === "https:") &&
        !isPrivateHost(resolved.hostname)
      ) {
        image = resolved.href;
      }
    } catch {
      // invalid image URL
    }
  }

  const decodeHtml = (str: string) =>
    str
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();

  return {
    title: decodeHtml(rawTitle).slice(0, 150),
    description: decodeHtml(rawDesc).slice(0, 300),
    image,
  };
}

function isRedirectStatus(status: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  );
}

export const handler: Handlers = {
  async GET(req) {
    if (!isAllowedOrigin(req)) {
      return new Response(
        JSON.stringify({ ok: false, error: "Not available from this origin" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }

    if (!checkPeekRateLimit(getClientIp(req))) {
      return new Response(
        JSON.stringify({ ok: false, error: "Too many peek requests" }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      );
    }

    const reqUrl = new URL(req.url);
    const target = reqUrl.searchParams.get("url");

    if (!target || target.length > 2048) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: "Missing or oversized url parameter",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    let parsedTarget: URL;
    try {
      parsedTarget = new URL(target.trim());
      parsedTarget.hash = "";
      if (
        parsedTarget.protocol !== "http:" && parsedTarget.protocol !== "https:"
      ) {
        return new Response(
          JSON.stringify({ ok: false, error: "Only HTTP/HTTPS URLs allowed" }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
    } catch {
      return new Response(
        JSON.stringify({ ok: false, error: "Invalid URL" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const initialBlock = await assertPublicTarget(parsedTarget);
    if (initialBlock) {
      return new Response(
        JSON.stringify({ ok: false, error: initialBlock }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }

    const redirectChain: string[] = [parsedTarget.href];
    let currentUrl = parsedTarget;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);

      let response: Response | null = null;
      try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          response = await fetch(currentUrl.href, {
            signal: controller.signal,
            redirect: "manual",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (compatible; QRBuddyHazmat/1.0; +https://qrbuddy.app)",
              "Accept":
                "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            },
          });

          if (isRedirectStatus(response.status) && hop < MAX_REDIRECTS) {
            const location = response.headers.get("location");
            try {
              await response.body?.cancel();
            } catch {
              // ignore
            }
            if (!location) break;

            let nextUrl: URL;
            try {
              nextUrl = new URL(location, currentUrl.href);
              nextUrl.hash = "";
            } catch {
              return new Response(
                JSON.stringify({
                  ok: false,
                  error: "Invalid redirect location",
                }),
                {
                  status: 400,
                  headers: { "Content-Type": "application/json" },
                },
              );
            }

            if (
              nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:"
            ) {
              return new Response(
                JSON.stringify({
                  ok: false,
                  error: "Redirect to non-HTTP/HTTPS protocol not allowed",
                }),
                {
                  status: 400,
                  headers: { "Content-Type": "application/json" },
                },
              );
            }

            const hopBlock = await assertPublicTarget(nextUrl);
            if (hopBlock) {
              return new Response(
                JSON.stringify({
                  ok: false,
                  error: "Redirect to internal or private address not allowed",
                }),
                {
                  status: 403,
                  headers: { "Content-Type": "application/json" },
                },
              );
            }

            redirectChain.push(nextUrl.href);
            currentUrl = nextUrl;
            continue;
          }

          break;
        }

        if (!response) {
          throw new Error("No response received");
        }

        const finalUrl = currentUrl.href;
        const finalUrlObj = new URL(finalUrl);
        const isRedirected = redirectChain.length > 1 ||
          finalUrlObj.origin !== parsedTarget.origin ||
          finalUrlObj.pathname !== parsedTarget.pathname;
        const isHttps = finalUrlObj.protocol === "https:";
        const statusCode = response.status;

        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("text/html")) {
          try {
            await response.body?.cancel();
          } catch {
            // ignore
          }
          return new Response(
            JSON.stringify({
              ok: true,
              url: parsedTarget.href,
              finalUrl,
              domain: finalUrlObj.hostname,
              isRedirected,
              redirectChain,
              isHttps,
              statusCode,
              title: finalUrlObj.hostname,
              description: contentType
                ? `Resource type: ${contentType.split(";")[0]}`
                : "",
              image: null,
              screenshotUrl: null,
            }),
            {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=300",
              },
            },
          );
        }

        const reader = response.body?.getReader();
        let html = "";
        if (reader) {
          const decoder = new TextDecoder();
          let bytesRead = 0;
          const maxBytes = 64 * 1024;
          while (bytesRead < maxBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            bytesRead += value.length;
            html += decoder.decode(value, { stream: true });
            if (html.includes("</head>")) break;
          }
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
        }

        const meta = extractMeta(html, finalUrl);

        return new Response(
          JSON.stringify({
            ok: true,
            url: parsedTarget.href,
            finalUrl,
            domain: finalUrlObj.hostname,
            isRedirected,
            redirectChain,
            isHttps,
            statusCode,
            title: meta.title || finalUrlObj.hostname,
            description: meta.description,
            image: meta.image,
            screenshotUrl: buildScreenshotUrl(finalUrl),
          }),
          {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300",
            },
          },
        );
      } finally {
        clearTimeout(timeout);
      }
    } catch (_err) {
      const finalUrlObj = currentUrl;
      return new Response(
        JSON.stringify({
          ok: true,
          url: parsedTarget.href,
          finalUrl: finalUrlObj.href,
          domain: finalUrlObj.hostname,
          isRedirected: redirectChain.length > 1,
          redirectChain,
          isHttps: finalUrlObj.protocol === "https:",
          statusCode: 0,
          title: finalUrlObj.hostname,
          description: "Preview unavailable (network timeout or offline)",
          image: null,
          screenshotUrl: buildScreenshotUrl(finalUrlObj.href),
        }),
        {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-cache",
          },
        },
      );
    }
  },
};
