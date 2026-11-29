import { Handlers, PageProps } from "$fresh/server.ts";
import { Head } from "$fresh/runtime.ts";
import {
  fetchWithTimeout,
  getAuthHeaders,
  getSupabaseUrl,
} from "../../utils/api.ts";
import { type Locale, resolveRequestLocale } from "../../utils/i18n.ts";

function metadataUnavailable(retryAfter = "5", lang: Locale = "en") {
  return new Response(
    lang === "es"
      ? "QRBuddy no pudo cargar este enlace por ahora. Intentar de nuevo en un momento."
      : "QRBuddy couldn't load this share right now. Please try again shortly.",
    {
      status: 503,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": retryAfter,
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}

interface FileData {
  fileId: string;
  shareUrl?: string;
  fileName: string;
  fileSize: number;
  maxDownloads: number;
  downloadCount: number;
  remainingDownloads: number;
  isExpired: boolean;
  expiresAt?: string | null;
  mimeType?: string;
  theme?: string;
  unbranded?: boolean;
  lang?: Locale;
  files?: Array<{
    id: string;
    path: string;
    name: string;
    size: number;
    type: string;
  }>;
}

export const handler: Handlers = {
  async GET(req, ctx) {
    const { code } = ctx.params;
    const requestLang = resolveRequestLocale(req);

    if (!code) {
      return new Response(null, {
        status: 302,
        headers: { Location: "/boom" },
      });
    }

    if (code === "demo") {
      return new Response(null, {
        status: 302,
        headers: { Location: "/demo/drop" },
      });
    }

    const supabaseUrl = getSupabaseUrl();

    if (!supabaseUrl) {
      console.error("Supabase not configured");
      return metadataUnavailable("5", requestLang);
    }

    // Fetch file metadata without downloading yet
    try {
      // `code` is a raw URL path segment (Fresh decodes it before ctx.params
      // sees it) — an attacker can put `&`, `#`, or `=` in it. Unencoded, that
      // pollutes or truncates this query string. r.tsx already does this for
      // its own `code` param; this route didn't.
      const metadataUrl = `${supabaseUrl}/functions/v1/get-file-metadata?id=${
        encodeURIComponent(code)
      }`;
      const authHeaders = getAuthHeaders();

      const response = await fetchWithTimeout(metadataUrl, {
        headers: authHeaders,
      });

      if (!response.ok) {
        if (response.status === 404) {
          return new Response(null, {
            status: 302,
            headers: { Location: "/boom", "Cache-Control": "no-store" },
          });
        }
        if (response.status === 429 || response.status >= 500) {
          return metadataUnavailable(
            response.headers.get("Retry-After") ?? "5",
            requestLang,
          );
        }
        // Invalid or unavailable share metadata
        return new Response(null, {
          status: 302,
          headers: { Location: "/boom", "Cache-Control": "no-store" },
        });
      }

      const fileData: FileData = await response.json();
      const requestUrl = new URL(req.url);
      const baseOrigin = Deno.env.get("APP_URL") ||
        (Deno.env.get("DENO_DEPLOYMENT_ID")
          ? "https://qrbuddy.app"
          : requestUrl.origin);
      fileData.shareUrl =
        `${baseOrigin}${requestUrl.pathname}${requestUrl.search}`;
      fileData.unbranded = Boolean(fileData.unbranded);
      // ?lang= wins, then the share's own language, then /es path and
      // Accept-Language.
      fileData.lang = resolveRequestLocale(
        req,
        new URL(req.url).searchParams.has("lang") ? undefined : fileData.lang,
      );

      // If already expired/exploded, redirect to boom
      if (fileData.isExpired || fileData.remainingDownloads <= 0) {
        return new Response(null, {
          status: 302,
          headers: { Location: "/boom", "Cache-Control": "no-store" },
        });
      }

      const page = await ctx.render(fileData);
      page.headers.set("Cache-Control", "no-store, max-age=0");
      return page;
    } catch (error) {
      console.error("File metadata error:", error);
      return metadataUnavailable("5", requestLang);
    }
  },
};

import FileSlideshow from "../../islands/FileSlideshow.tsx";
import ErrorBoundary from "../../islands/ErrorBoundary.tsx";
import { PricingModal } from "../../islands/PricingModal.tsx";
import ToastManager from "../../islands/ToastManager.tsx";

export default function FilePage({ data }: PageProps<FileData>) {
  const isAllAudio = Boolean(
    data.files && data.files.length > 1 &&
      data.files.every((f) => f.type.startsWith("audio/")),
  );
  const isAllImages = Boolean(
    data.files && data.files.length > 1 &&
      data.files.every((f) => f.type.startsWith("image/")),
  );
  const titleEmoji = isAllAudio
    ? "🎵 "
    : isAllImages
    ? "🖼️ "
    : data.mimeType?.startsWith("audio/")
    ? "🎵 "
    : data.mimeType?.startsWith("image/")
    ? "🖼️ "
    : "";

  const pageTitle = `${titleEmoji}${data.fileName} | QRBuddy`;
  const isSpanish = data.lang === "es";
  const left = data.remainingDownloads;

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta
          name="description"
          content={isSpanish
            ? (isAllAudio
              ? `Escuchar ${data.fileName} en QRBuddy.`
              : isAllImages
              ? `Ver ${data.fileName} en QRBuddy.`
              : `Descargar ${data.fileName} desde QRBuddy.`)
            : (isAllAudio
              ? `Listen to ${data.fileName} on QRBuddy.`
              : isAllImages
              ? `View ${data.fileName} on QRBuddy.`
              : `Download ${data.fileName} from QRBuddy.`)}
        />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={pageTitle} />
        <meta
          property="og:description"
          content={isSpanish
            ? (left >= 999999
              ? (isAllAudio
                ? "Una playlist mixtape de QRBuddy está lista para reproducir."
                : isAllImages
                ? "Una presentación de fotos de QRBuddy está lista para ver."
                : "Un archivo de QRBuddy está listo para descargar.")
              : `Un enlace limitado de QRBuddy está listo. ${left} ${
                left === 1 ? "uso restante" : "usos restantes"
              }.`)
            : (left >= 999999
              ? (isAllAudio
                ? "A shared QRBuddy mixtape playlist is ready to play."
                : isAllImages
                ? "A shared QRBuddy photo slideshow is ready to view."
                : "A shared QRBuddy file is ready to download.")
              : `A limited QRBuddy share is ready. ${left} use${
                left === 1 ? "" : "s"
              } left.`)}
        />
        <meta property="og:image" content="https://qrbuddy.app/og-card.png" />
        <meta name="twitter:card" content="summary_large_image" />
      </Head>

      {
        /* The file-download path had no crash containment while the homepage
          QR preview had three. A throw here strands someone mid-scan on a
          link that may be one-shot. */
      }
      <ErrorBoundary>
        <FileSlideshow {...data} lang={data.lang} />
      </ErrorBoundary>
      <PricingModal lang={data.lang} />
      <ToastManager />

      <style>
        {`
          /* animate-scale-in has no Tailwind counterpart (tailwind.config.ts
             defines fade-in/pulse-glow only) — kept here, feeds
             FileSlideshow.tsx's image transition. */
          @keyframes scale-in {
            from { opacity: 0; transform: scale(0.95); }
            to { opacity: 1; transform: scale(1); }
          }
          .animate-scale-in { animation: scale-in 0.4s ease-out; }

          /* animate-pulse-glow: deliberate override. Tailwind's global
             pulse-glow glows pink; the gold CTAs that use this class want a
             warm amber halo instead. */
          @keyframes pulse-glow {
            0%, 100% { box-shadow: 0 0 20px rgba(245, 158, 11, 0.32); }
            50% { box-shadow: 0 0 40px rgba(245, 158, 11, 0.6); }
          }
          .animate-pulse-glow { animation: pulse-glow 2s infinite; }
        `}
      </style>
    </>
  );
}
