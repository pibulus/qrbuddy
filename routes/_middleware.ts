import { FreshContext } from "$fresh/server.ts";
import { getSupabaseUrl } from "../utils/api.ts";

const SCRIPT_ORIGINS =
  "https://cloud.umami.is https://hits.madebypablo.app https://fleetcount.pibulus.deno.net https://static.cloudflareinsights.com";

const R2_ORIGIN =
  "https://c5a72aa2df2ddaa73fe129888a3d3402.r2.cloudflarestorage.com";

const GOOD_BOT_RE =
  /googlebot|google-inspectiontool|storebot-google|bingbot|msnbot|applebot(?!-extended)|duckduckbot|kagi|teclis|marginalia|qwant|mojeek|seznam|naver|yeti|brave|yandexbot|facebookexternalhit|facebot|meta-externalfetcher|twitterbot|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|pinterest|redditbot|bluesky|cardyb|mastodon|pleroma|misskey|signal|embedly|iframely|oembed|skypeuripreview|snapchat|bingpreview|vkshare|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claude-searchbot|claude-user|duckassistbot|mistralai-user|indexnow|chrome-lighthouse|pagespeed|playwright|curl|square|stripe/i;

const BAD_BOT_RE =
  /gptbot|claudebot|anthropic-ai|claude-web|ccbot|bytespider|google-extended|applebot-extended|meta-externalagent|facebookbot|amazonbot|amzn-searchbot|diffbot|omgili|cohere-ai|cohere-training-data-crawler|mistralai-training|youbot|ai2bot|imagesiftbot|webzio|timpibot|kangaroo bot|pangubot|img2dataset|kimibot|awariobot|awariosmartbot|awariorssbot|velenpublicwebcrawler|turnitinbot|magpie-crawler|ahrefsbot|ahrefssiteaudit|semrushbot|mj12bot|dotbot|blexbot|dataforseobot|serpstatbot|barkrowler|seekportbot|zoominfobot|mauibot|megaindex|petalbot|baiduspider|sogou|yisouspider|rogerbot|seobilitybot|httrack|webcopier|sitesnagger|teleport|webzip|webstripper|scrapy|zgrab|masscan|nuclei|nikto|sqlmap|wpscan|dirbuster|gobuster|feroxbuster|ffuf|acunetix|nessus|openvas|nmap|censys|shodan|l9explore|l9tcpid/i;

const PROBE_PATH_RE =
  /^\/(?:wp-admin|wp-login|wp-content|wp-includes|xmlrpc\.php|wp-json|wordpress|phpmyadmin|pma|adminer|cgi-bin|boaform|vendor\/phpunit|actuator|solr|telescope|elfinder|fckeditor|\.(?:env|git|svn|hg|aws|ssh|htaccess|htpasswd|ds_store))|\.(?:php|phtml|asp|aspx|jsp|jspx|cgi|sql|bak|old|orig|swp)$/i;

export function buildCsp(pathname = ""): string {
  const supabase = getSupabaseUrl() ?? "https://*.supabase.co";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${SCRIPT_ORIGINS}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    `media-src 'self' blob: ${R2_ORIGIN}`,
    `connect-src 'self' data: blob: ${supabase} ${R2_ORIGIN} https://cloud.umami.is https://gateway.umami.is https://hits.madebypablo.app https://vault.talktype.app https://fleetcount.pibulus.deno.net https://cloudflareinsights.com`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ];
  if (pathname !== "/r") {
    directives.push("form-action 'self'");
  }
  directives.push("frame-ancestors 'none'");
  return directives.join("; ");
}

const NOINDEX_PATH_RE =
  /^\/(?:r|q|edit|boom|api|f|bucket|note|v1|demo|version\.json)(?:\/|$)/;

export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  "/gs1": "/for/gs1",
  "/inspect": "/for/inspect",
  "/lockers": "/for/lockers",
  "/menus": "/for/menus",
  "/music": "/for/music",
  "/vcard": "/for/vcard",
  "/weddings": "/for/weddings",
  "/wifi": "/for/wifi",
  "/batch": "/?tool=batch",
  "/stats": "/?library=1",
  "/why": "/compare",
  "/for/restaurants": "/for/menus",
  "/es/por-que": "/es/comparar",
  "/es/restaurantes": "/es/menus",
};

export async function handler(req: Request, ctx: FreshContext) {
  let pathname = "";
  let search = "";
  let host = "";
  try {
    const u = new URL(req.url);
    pathname = u.pathname;
    search = u.search;
    host = (req.headers.get("host") ?? u.host).toLowerCase();
  } catch {
    // Ignore malformed URLs
  }

  const isLocal = host.startsWith("127.0.0.1") || host.startsWith("localhost");
  if (!isLocal && req.headers.get("x-forwarded-proto") === "http") {
    const targetHost = host.startsWith("www.") ? host.slice(4) : host;
    return new Response(null, {
      status: 301,
      headers: {
        Location: `https://${targetHost}${pathname}${search}`,
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      },
    });
  }

  if (pathname && PROBE_PATH_RE.test(pathname)) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  if (
    pathname !== "/robots.txt" &&
    pathname !== "/sitemap.xml" &&
    pathname !== "/llms.txt" &&
    !pathname.startsWith("/.well-known/") &&
    !pathname.startsWith("/r") &&
    !pathname.includes("/webhook")
  ) {
    const ua = req.headers.get("user-agent") ?? "";
    if (ua && !GOOD_BOT_RE.test(ua) && BAD_BOT_RE.test(ua)) {
      return new Response("Forbidden", {
        status: 403,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store, max-age=0",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
  }

  const normalizedPath = pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
  const redirectTarget = (req.method === "GET" || req.method === "HEAD")
    ? LEGACY_REDIRECTS[normalizedPath]
    : undefined;

  const resp = redirectTarget
    ? new Response(null, {
      status: 301,
      headers: { Location: redirectTarget },
    })
    : await ctx.next();

  resp.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  resp.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  resp.headers.set("X-Frame-Options", "DENY");
  resp.headers.set("X-Content-Type-Options", "nosniff");
  resp.headers.set(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  );
  resp.headers.set("Content-Security-Policy", buildCsp(normalizedPath));

  if (resp.status >= 400) {
    resp.headers.set("Cache-Control", "no-store, max-age=0");
    resp.headers.set("CDN-Cache-Control", "no-store");
  }

  if (pathname && NOINDEX_PATH_RE.test(pathname)) {
    resp.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return resp;
}
