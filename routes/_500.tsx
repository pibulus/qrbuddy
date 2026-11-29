import { Head } from "$fresh/runtime.ts";
import { ErrorPageProps } from "$fresh/server.ts";

// Fresh had no _500.tsx — any unhandled throw in a handler or render (a
// non-JSON edge-fn response, a null field, a rendering bug) fell through to
// Fresh's default stack-trace page. That page is public and mid-scan, so it
// leaked internals to strangers and gave them nothing to do but leave.
// This never re-throws — it's the last line, not another thing to fail.
export default function Error500({ error, url }: ErrorPageProps) {
  console.error("[ROUTE:_500] unhandled:", error);
  const es = url.pathname === "/es" || url.pathname.startsWith("/es/");

  return (
    <>
      <Head>
        <title>
          {es ? "Algo reventó | QRBuddy" : "Something popped | QRBuddy"}
        </title>
        <meta name="robots" content="noindex" />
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
              500 · QRBuddy
            </p>
            <h1 class="text-3xl font-black text-[#1e1714] mb-3">
              {es ? "Algo reventó" : "Something popped"}
            </h1>
            <p class="text-[#4a3e38] text-lg mb-6">
              {es
                ? "Falló de este lado, no el código QR. Prueba de nuevo en un momento."
                : "That's on this end, not the QR code. Try again in a moment."}
            </p>
            <a href={es ? "/es" : "/"} class="qr-pitch-cta">
              {es ? "Volver a QRBuddy" : "Back to QRBuddy"}
            </a>
          </div>
        </div>
      </main>
    </>
  );
}
