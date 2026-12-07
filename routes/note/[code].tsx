import { Handlers, PageProps } from "$fresh/server.ts";
import { Head } from "$fresh/runtime.ts";
import {
  fetchWithTimeout,
  getApiUrl,
  getAuthHeaders,
} from "../../utils/api.ts";
import NoteCard from "../../islands/NoteCard.tsx";
import { type Locale, resolveRequestLocale } from "../../utils/i18n.ts";
import {
  type NoteStyleConfig,
  parseNoteStyle,
} from "../../utils/note-styles.ts";

interface NotePageData {
  code: string;
  content: string;
  openedLabel: string;
  unbranded: boolean;
  noteStyle: NoteStyleConfig;
  lang: Locale;
}

export const handler: Handlers<NotePageData> = {
  async GET(req, ctx) {
    const { code } = ctx.params;
    const apiUrl = getApiUrl();
    const lang = resolveRequestLocale(req);

    try {
      const response = await fetchWithTimeout(
        `${apiUrl}/download-from-bucket`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
          body: JSON.stringify({ bucket_code: code }),
        },
      );

      if (!response.ok) {
        return new Response(null, {
          status: 302,
          headers: { Location: "/boom" },
        });
      }

      const bucketResponse = await response.json() as {
        content_type?: string;
        content?: string;
        metadata?: { created_at?: string; [key: string]: unknown };
        unbranded?: boolean;
      };

      if (
        bucketResponse.content_type !== "text" ||
        typeof bucketResponse.content !== "string"
      ) {
        return new Response(null, {
          status: 302,
          headers: { Location: `/bucket/${code}` },
        });
      }

      const reqUrl = new URL(req.url);
      const storedStyle = bucketResponse.metadata?.note_style as
        | { header?: string; text?: string }
        | undefined;
      const noteStyle = parseNoteStyle({
        h: reqUrl.searchParams.get("h") ?? storedStyle?.header,
        t: reqUrl.searchParams.get("t") ?? storedStyle?.text,
      });

      return ctx.render({
        code,
        content: bucketResponse.content,
        openedLabel: new Date().toLocaleDateString(
          lang === "es" ? "es-MX" : "en-AU",
          {
            day: "2-digit",
            month: "short",
            year: "numeric",
          },
        ),
        unbranded: bucketResponse.unbranded === true,
        noteStyle,
        lang,
      });
    } catch (error) {
      console.error("Note page failed:", error);
      return new Response(null, {
        status: 302,
        headers: { Location: "/boom" },
      });
    }
  },
};

export default function NotePage({ data }: PageProps<NotePageData>) {
  const isSpanish = data.lang === "es";
  const preview = data.content.length > 120
    ? `${data.content.slice(0, 117)}...`
    : data.content;

  return (
    <>
      <Head>
        <title>{isSpanish ? "Mensaje" : "Message"} | QRBuddy</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta
          name="description"
          content={preview ||
            (isSpanish
              ? "Una tarjeta de texto de QRBuddy."
              : "A QRBuddy text card.")}
        />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </Head>

      <main class="relative min-h-[100dvh] w-full overflow-x-hidden bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1 text-[#1e1714] flex items-center justify-center px-5 py-10 sm:p-8">
        <NoteCard
          code={data.code}
          content={data.content}
          openedLabel={data.openedLabel}
          unbranded={data.unbranded}
          noteStyle={data.noteStyle}
          lang={data.lang}
        />
      </main>
    </>
  );
}
