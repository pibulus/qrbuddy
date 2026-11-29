import { Head } from "$fresh/runtime.ts";
import { Handlers, PageProps } from "$fresh/server.ts";
import { type Locale, resolveRequestLocale } from "../utils/i18n.ts";

interface PageData {
  lang: Locale;
}

export const handler: Handlers<PageData> = {
  GET(req, ctx) {
    return ctx.render({ lang: resolveRequestLocale(req) });
  },
};

export default function Boom({ data }: PageProps<PageData>) {
  const es = data.lang === "es";

  return (
    <>
      <Head>
        <title>
          {es ? "Enlace cerrado | QRBuddy" : "Link closed | QRBuddy"}
        </title>
        <meta
          name="description"
          content={es
            ? "Este código QR ya no está disponible."
            : "This QR code is no longer available."}
        />
        <meta name="robots" content="noindex" />
      </Head>

      <main
        lang={data.lang}
        class="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1"
      >
        <div class="max-w-md w-full animate-pop-in">
          <div class="bg-[#fbf1e4] border-4 border-[#1e1714] rounded-3xl p-8 sm:p-10 text-center shadow-chunky space-y-5">
            <span class="inline-flex items-center px-3 py-1 rounded-full border-2 border-[#1e1714] bg-amber-200 text-xs font-black uppercase tracking-wider text-[#1e1714]">
              {es ? "No disponible" : "Unavailable"}
            </span>
            <h1 class="text-3xl sm:text-4xl font-black text-[#1e1714] tracking-tight leading-tight text-balance">
              {es ? "Enlace cerrado" : "Link closed"}
            </h1>
            <p class="text-[#4a3f39] text-sm sm:text-base font-bold leading-snug text-balance">
              {es
                ? "Este QR venció o ya alcanzó su límite de usos."
                : "This QR reached its limit or expired."}
            </p>
            <a href={es ? "/es" : "/"} class="qr-pitch-cta">
              <span>{es ? "Crear un QR" : "Make a QR"}</span>
            </a>
          </div>
          <p class="mt-6 text-center text-xs font-bold text-[#574c44]">
            {es ? "Hecho por Pablo" : "Made by Pablo"} • Melbourne
          </p>
        </div>
      </main>
    </>
  );
}
