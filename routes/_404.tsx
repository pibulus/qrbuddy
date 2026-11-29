import { Head } from "$fresh/runtime.ts";
import { UnknownPageProps } from "$fresh/server.ts";

export default function Error404({ url }: UnknownPageProps) {
  const es = url.pathname === "/es" || url.pathname.startsWith("/es/");

  return (
    <>
      <Head>
        <title>
          {es
            ? "404 - Perdido entre píxeles | QRBuddy"
            : "404 - Lost in the pixels | QRBuddy"}
        </title>
      </Head>
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#1e1714] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#fffef7]"
      >
        {es ? "Ir al contenido" : "Skip to content"}
      </a>
      <main
        id="main-content"
        lang={es ? "es" : "en"}
        class="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1"
      >
        <div class="max-w-md w-full text-center">
          <div class="bg-[#fbf1e4] border-4 border-[#1e1714] rounded-3xl p-10 shadow-chunky animate-pop-in">
            <p class="text-xs font-black uppercase tracking-[0.18em] text-[#5e514a] mb-3">
              QRBuddy
            </p>
            <h1 class="text-5xl font-black text-[#1e1714] mb-3">
              404
            </h1>
            <p class="text-[#4a3e38] text-lg mb-6">
              {es
                ? "Este código QR no lleva a ningún lado. Todavía."
                : "This QR code leads nowhere. Yet."}
            </p>
            <a href={es ? "/es" : "/"} class="qr-pitch-cta">
              {es ? "Crea uno que sí" : "Make one that does"}
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
