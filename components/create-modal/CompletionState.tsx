import type { Signal } from "@preact/signals";
import { getClientLocale, type Locale } from "../../utils/i18n.ts";
import { QR_STYLES } from "../../utils/qr-styles.ts";
import QRCanvas from "../../islands/QRCanvas.tsx";

export type CompletionKind = "share-file" | "collect-files" | "text-card";

interface CompletionStateProps {
  completionKind: CompletionKind;
  bucketUrl: string;
  url: Signal<string>;
  qrStyle: Signal<string>;
  logoUrl: Signal<string>;
  completionDownload: Signal<boolean>;
  onCopy: () => void;
  onShare: () => void;
  onEditDesign: () => void;
  lang?: Locale;
}

/** CreateModal's "ready to share" screen — shown once a locker/file-page/
 * text-card link exists. Renders the finished QR plus copy/share/open/edit
 * actions. Pure props in, callbacks out; no local state of its own. */
export default function CompletionState({
  completionKind,
  bucketUrl,
  url,
  qrStyle,
  logoUrl,
  completionDownload,
  onCopy,
  onShare,
  onEditDesign: _onEditDesign,
  lang,
}: CompletionStateProps) {
  const isSpanish = getClientLocale(lang) === "es";
  const isFilePage = completionKind === "share-file";
  const isTextCard = completionKind === "text-card";
  const title = isTextCard
    ? (isSpanish ? "Nota lista" : "Text card ready")
    : isFilePage
    ? (isSpanish ? "Página de descarga lista" : "Download page ready")
    : (isSpanish ? "Buzón listo para compartir" : "Locker ready to share");
  const statusLabel = isTextCard
    ? (isSpanish ? "Nota" : "Text card")
    : isFilePage
    ? (isSpanish ? "Página de archivo" : "File page")
    : (isSpanish ? "Buzón de archivos" : "File locker");
  const completionQrStyle = qrStyle as Signal<
    keyof typeof QR_STYLES | "custom"
  >;
  const canNativeShare = typeof navigator !== "undefined" &&
    Boolean(navigator.share);

  return (
    <div class="space-y-5 animate-slide-down">
      <section class="rounded-3xl border-3 border-[#1e1714] bg-qr-cream p-4 sm:p-5 shadow-chunky space-y-4">
        <div class="flex items-center gap-3">
          <span class="w-11 h-11 rounded-2xl border-2 border-[#1e1714] bg-[#fffef7] flex items-center justify-center text-xl shrink-0 shadow-[2px_2px_0_#1e1714]">
            {isTextCard ? "💌" : isFilePage ? "📄" : "🪣"}
          </span>
          <div class="min-w-0">
            <p class="text-xs uppercase tracking-wide text-[#574c44] font-black">
              {statusLabel}
            </p>
            <h3 class="text-xl sm:text-2xl font-black text-[#1e1714] leading-tight">
              {title}
            </h3>
          </div>
        </div>

        <div class="mx-auto w-full max-w-[220px] pb-3">
          <QRCanvas
            url={url}
            style={completionQrStyle}
            triggerDownload={completionDownload}
            logoUrl={logoUrl}
          />
        </div>

        <div class="rounded-xl border-2 border-[#1e1714] bg-[#fffef7] px-3 py-2 text-center">
          <p class="text-xs font-mono font-bold text-[#1e1714] break-all">
            {bucketUrl}
          </p>
        </div>

        <div
          class={`grid gap-2.5 ${
            canNativeShare ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          <a
            href={bucketUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="min-h-[48px] rounded-xl border-2 border-[#1e1714] bg-[#ffbe0b] hover:bg-[#ffd04a] px-3 py-2.5 font-black text-sm text-[#1e1714] shadow-[0_2px_0_#1e1714] flex items-center justify-center whitespace-nowrap transition-all"
          >
            {isSpanish ? "Abrir ↗" : "Open ↗"}
          </a>
          <button
            type="button"
            onClick={onCopy}
            class="min-h-[48px] rounded-xl border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-50 px-3 py-2.5 font-black text-sm text-[#1e1714] shadow-[0_2px_0_#1e1714] flex items-center justify-center whitespace-nowrap transition-all"
          >
            {isSpanish ? "Copiar link" : "Copy link"}
          </button>
          {canNativeShare && (
            <button
              type="button"
              onClick={onShare}
              class="min-h-[48px] rounded-xl border-2 border-[#1e1714] bg-[#f7ecdc] hover:bg-amber-100 px-3 py-2.5 font-black text-sm text-[#1e1714] shadow-[0_2px_0_#1e1714] flex items-center justify-center whitespace-nowrap transition-all"
            >
              {isSpanish ? "Compartir" : "Share"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
