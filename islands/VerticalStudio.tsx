import { useSignal } from "@preact/signals";
import { useEffect, useState } from "preact/hooks";
import QRCanvas from "./QRCanvas.tsx";
import SmartInput from "./SmartInput.tsx";
import StyleSelector from "./StyleSelector.tsx";
import EasterEggs from "./EasterEggs.tsx";
import ErrorBoundary from "./ErrorBoundary.tsx";
import ToastManager from "./ToastManager.tsx";
import { AboutModal } from "./AboutModal.tsx";
import { PricingLink, PricingModal } from "./PricingModal.tsx";
import FooterDock from "./FooterDock.tsx";
import { StageGlyph } from "../components/smart-input/SmartInputToolbar.tsx";
import { getQRThemeStyleVars, QR_STYLES } from "../utils/qr-styles.ts";
import type { QRStyle } from "../types/qr-types.ts";
import WiFiForm from "../components/templates/WiFiForm.tsx";
import VCardForm from "../components/templates/VCardForm.tsx";
import {
  buildGs1DigitalLink,
  computeGs1CheckDigit,
  validateAndNormalizeGtin,
} from "../utils/gs1-digital-link.ts";
import { UNLIMITED_SCANS } from "../utils/constants.ts";
import { getClientLocale } from "../utils/i18n.ts";

export interface ValueCard {
  icon?: string;
  title: string;
  desc: string;
  tag?: string;
}

export interface ComparisonItem {
  feature: string;
  free: string;
  supporter: string;
}

export interface FAQItem {
  q: string;
  a: string;
}

export interface NavPill {
  href: string;
  label: string;
  active?: boolean;
}

export type ToolPreset = "wifi" | "vcard" | "gs1" | "inspect";

export interface VerticalStudioProps {
  badge: string;
  title: string;
  titleHighlight?: string;
  tagline: string;
  subtagline?: string;
  defaultStyle: keyof typeof QR_STYLES;
  defaultUrl?: string;
  defaultCaption?: string;
  toolPreset?: ToolPreset;
  navPills?: NavPill[];
  valueCards: ValueCard[];
  comparisonTitle: string;
  comparisonSubtitle: string;
  comparisonItems: ComparisonItem[];
  comparisonColumns?: {
    feature?: string;
    col1?: string;
    col2?: string;
  };
  /** When true, places QRBuddy (col2) in the center highlighted column. */
  qrbuddyFirst?: boolean;
  faqItems: FAQItem[];
  ctaLabel?: string;
  lang?: "en" | "es";
  homeUrl?: string;
  homeLabel?: string;
  featuresTitle?: string;
  faqTitle?: string;
  /** Route path (e.g. "/for/menus") so the footer directory skips self-links. */
  currentPath?: string;
}

export const EXPLORE_LINKS = {
  en: [
    { href: "/for/menus", label: "Restaurant Menus" },
    { href: "/for/wifi", label: "Wi-Fi Cards" },
    { href: "/for/vcard", label: "Contact vCards" },
    { href: "/for/weddings", label: "Weddings & Photos" },
    { href: "/for/music", label: "Music Mixtapes" },
    { href: "/for/lockers", label: "File Drops" },
    { href: "/for/inspect", label: "Safe QR Scanner" },
    { href: "/guide/printing", label: "Print Size Guide" },
    { href: "/compare", label: "Compare Plans" },
    { href: "/for/gs1", label: "GS1 2027 Barcodes" },
  ],
  es: [
    { href: "/es/menus", label: "Menús de Restaurante" },
    { href: "/es/wifi", label: "Tarjetas Wi-Fi" },
    { href: "/es/vcard", label: "Tarjetas vCard" },
    { href: "/es/bodas", label: "Bodas y Fotos" },
    { href: "/es/musica", label: "Mixtapes de Música" },
    { href: "/es/archivos", label: "Envío de Archivos" },
    { href: "/es/escanear", label: "Escáner Seguro de QR" },
    { href: "/es/guia/impresion", label: "Guía de Impresión" },
    { href: "/es/comparar", label: "Comparativa" },
    { href: "/es/gs1", label: "Códigos GS1 2027" },
  ],
} as const;

export function ExploreDirectory({
  lang,
  currentPath,
}: {
  lang: "en" | "es";
  currentPath?: string;
}) {
  const isSpanish = lang === "es";
  const links = EXPLORE_LINKS[lang].filter((item) => item.href !== currentPath);

  return (
    <nav
      aria-label={isSpanish ? "Más herramientas QR" : "More QR tools"}
      class="pt-1 pb-2 border-t border-[#1e1714]/15 space-y-2 text-center"
    >
      <p class="pt-4 text-[11px] font-black uppercase tracking-wider text-[#6f6158]">
        {isSpanish ? "Más herramientas y guías" : "More QR studios & guides"}
      </p>
      <div class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs">
        {links.map((link, idx) => (
          <span key={link.href} class="inline-flex items-center gap-2">
            {idx > 0 && (
              <span aria-hidden="true" class="text-[#878580] select-none">
                ·
              </span>
            )}
            <a
              href={link.href}
              class="py-1 font-bold text-[#343331] underline decoration-[#1e1714]/25 underline-offset-4 hover:text-[#1e1714] hover:decoration-[#1e1714] transition-colors"
            >
              {link.label}
            </a>
          </span>
        ))}
      </div>
    </nav>
  );
}

const INPUT_CLASS =
  "w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm font-bold text-[#1e1714] bg-[#fffef7] border-2 border-[#1e1714]/25 rounded-xl focus:outline-none focus:border-[#1e1714] focus:shadow-[0_2px_0_#1e1714,0_0_0_3px_rgba(255,190,11,0.35)] transition-[border-color,box-shadow] placeholder:text-[#878580] placeholder:font-medium";

function stripEmoji(text: string): string {
  return text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function splitHeadline(
  title: string,
  explicitHighlight?: string,
): { lead: string; pill: string | null } {
  if (explicitHighlight) {
    return { lead: title, pill: explicitHighlight };
  }
  const sentenceBreak = title.indexOf(". ");
  if (sentenceBreak > 0 && sentenceBreak < title.length - 3) {
    return {
      lead: title.slice(0, sentenceBreak + 1),
      pill: title.slice(sentenceBreak + 2),
    };
  }
  return { lead: title, pill: null };
}

export default function VerticalStudio({
  badge,
  title,
  titleHighlight,
  tagline,
  subtagline: _subtagline,
  defaultStyle,
  defaultUrl = "",
  defaultCaption = "SCAN ME",
  toolPreset,
  navPills,
  valueCards,
  comparisonTitle,
  comparisonSubtitle,
  comparisonItems,
  comparisonColumns,
  qrbuddyFirst = false,
  faqItems,
  ctaLabel,
  lang,
  homeUrl = "/",
  homeLabel = "Back to QRBuddy Studio",
  featuresTitle,
  faqTitle,
  currentPath,
}: VerticalStudioProps) {
  const locale = getClientLocale(lang);
  const isSpanish = locale === "es";
  const resolvedFeaturesTitle = featuresTitle ??
    (isSpanish ? "Hecho para Imprenta y Uso Diario" : "Built to Scan and Last");
  const resolvedFaqTitle = faqTitle ??
    (isSpanish ? "Preguntas Frecuentes" : "Frequently Asked Questions");

  // GS1 quick-builder state (Wi-Fi and vCard reuse the canonical forms)
  const [gs1Domain, setGs1Domain] = useState("https://qrbuddy.app/demo/gs1");
  const [gs1Gtin, setGs1Gtin] = useState("09312345678907");
  const [gs1Lot, setGs1Lot] = useState("BATCH-04");
  const [gs1Expiry, setGs1Expiry] = useState("271231");
  const [gs1Serial, setGs1Serial] = useState("");

  // Street-Safe Airlock inline link unmasker state (toolPreset === "inspect")
  const [peekInput, setPeekInput] = useState("https://qrbuddy.app/why");
  const [peekLoading, setPeekLoading] = useState(false);
  const [peekError, setPeekError] = useState<string | null>(null);
  const [peekResult, setPeekResult] = useState<
    {
      url: string;
      finalUrl: string;
      domain: string;
      isRedirected: boolean;
      redirectChain?: string[];
      isHttps?: boolean;
      title: string;
      description: string;
    } | null
  >(null);

  const runInlinePeek = async (rawTarget?: string) => {
    const candidate = (rawTarget ?? peekInput).trim();
    if (!candidate) return;
    const normalized = /^https?:\/\//i.test(candidate)
      ? candidate
      : `https://${candidate}`;
    setPeekLoading(true);
    setPeekError(null);
    try {
      const res = await fetch(
        `/api/peek?url=${encodeURIComponent(normalized)}`,
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data && data.ok) {
        setPeekResult(data);
      } else {
        setPeekResult(null);
        setPeekError(
          data?.error ||
            (isSpanish
              ? "No se pudo inspeccionar este enlace (destino privado o inalcanzable)."
              : "Could not inspect this link (private or unreachable destination)."),
        );
      }
    } catch {
      setPeekResult(null);
      setPeekError(
        isSpanish
          ? "Error de conexión al inspeccionar el enlace."
          : "Could not reach that link. Try again.",
      );
    } finally {
      setPeekLoading(false);
    }
  };

  const computeInitialPayload = (): string => {
    if (toolPreset === "gs1") {
      return buildGs1DigitalLink({
        domain: gs1Domain,
        gtin: gs1Gtin,
        lot: gs1Lot,
        expiry: gs1Expiry,
        serial: gs1Serial,
      });
    }
    return defaultUrl;
  };

  const url = useSignal(computeInitialPayload());
  const style = useSignal<keyof typeof QR_STYLES | "custom">(defaultStyle);
  const customStyle = useSignal<QRStyle | null>(null);
  const triggerDownload = useSignal(false);
  const isDestructible = useSignal(false);
  const isDynamic = useSignal(false);
  const editUrl = useSignal("");
  const logoUrl = useSignal("");
  const maxDownloads = useSignal(UNLIMITED_SCANS);
  const isBucket = useSignal(false);
  const bucketUrl = useSignal("");
  const isModalOpen = useSignal(false);
  const frameConfig = useSignal<{ enabled: boolean; caption: string } | null>({
    enabled: true,
    caption: defaultCaption,
  });
  const pngSize = useSignal<1000 | 2000 | 3000>(1000);
  const isStagingUpload = useSignal(false);

  useEffect(() => {
    if (!toolPreset && defaultUrl && !url.value) {
      url.value = defaultUrl;
    }
  }, [defaultUrl, toolPreset]);

  // Sync GS1 Digital Link builder changes into the live QR signal
  useEffect(() => {
    if (toolPreset !== "gs1") return;
    if (editUrl.value) {
      editUrl.value = "";
      isDynamic.value = false;
    }
    url.value = buildGs1DigitalLink({
      domain: gs1Domain,
      gtin: gs1Gtin,
      lot: gs1Lot,
      expiry: gs1Expiry,
      serial: gs1Serial,
    });
  }, [toolPreset, gs1Domain, gs1Gtin, gs1Lot, gs1Expiry, gs1Serial]);

  const gtinValidation = toolPreset === "gs1"
    ? validateAndNormalizeGtin(gs1Gtin)
    : null;

  const isInspectMode = toolPreset === "inspect";
  const isPresetBuilder = toolPreset === "wifi" ||
    toolPreset === "vcard" ||
    toolPreset === "gs1";

  const cleanBadge = stripEmoji(badge);
  const cleanCtaLabel = ctaLabel ? stripEmoji(ctaLabel) : undefined;
  const col1Heading = stripEmoji(
    comparisonColumns?.col1 ?? (isSpanish ? "Estudio Gratis" : "Free Studio"),
  );
  const col2Heading = stripEmoji(
    comparisonColumns?.col2 ??
      (isSpanish ? "Pasaporte QRBuddy" : "QRBuddy Passport"),
  );

  const { lead, pill } = splitHeadline(title, titleHighlight);

  return (
    <div
      style={getQRThemeStyleVars(style.value, customStyle.value)}
      class="min-h-[100dvh] w-full overflow-x-hidden flex flex-col items-center justify-start px-5 sm:px-6 pt-5 sm:pt-10 pb-2 bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1 relative selection:bg-[#fde68a] selection:text-[#1e1714]"
    >
      {/* Skip to main content link for accessibility */}
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#1e1714] focus:text-[#fffef7] focus:rounded"
      >
        {isSpanish ? "Saltar al contenido principal" : "Skip to main content"}
      </a>

      <ToastManager />

      <EasterEggs url={url} style={style} />

      <main
        id="main-content"
        class="w-full max-w-[600px] space-y-7 sm:space-y-9"
      >
        {/* Brand Navigation Bar */}
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 shrink-0">
            <a
              href={homeUrl}
              class="inline-flex items-center gap-2 px-3 min-h-[38px] bg-[#fffef7] border-2 border-[#1e1714] rounded-full text-xs font-black text-[#1e1714] shadow-chunky hover:-translate-y-0.5 transition-transform shrink-0"
              title={homeLabel}
            >
              {/* 4-Tile Gradient QRBuddy Mark */}
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                class="shrink-0"
              >
                <rect
                  x="2"
                  y="2"
                  width="8.5"
                  height="8.5"
                  rx="2.5"
                  fill="#ff8a7a"
                  stroke="#1e1714"
                  stroke-width="2"
                />
                <rect
                  x="4.8"
                  y="4.8"
                  width="2.9"
                  height="2.9"
                  rx="0.8"
                  fill="#fffef7"
                  stroke="#1e1714"
                  stroke-width="1.3"
                />
                <rect
                  x="13.5"
                  y="2"
                  width="8.5"
                  height="8.5"
                  rx="2.5"
                  fill="#ff6b9d"
                  stroke="#1e1714"
                  stroke-width="2"
                />
                <rect
                  x="16.3"
                  y="4.8"
                  width="2.9"
                  height="2.9"
                  rx="0.8"
                  fill="#fffef7"
                  stroke="#1e1714"
                  stroke-width="1.3"
                />
                <rect
                  x="2"
                  y="13.5"
                  width="8.5"
                  height="8.5"
                  rx="2.5"
                  fill="#e066ff"
                  stroke="#1e1714"
                  stroke-width="2"
                />
                <rect
                  x="4.8"
                  y="16.3"
                  width="2.9"
                  height="2.9"
                  rx="0.8"
                  fill="#fffef7"
                  stroke="#1e1714"
                  stroke-width="1.3"
                />
                <rect
                  x="13.5"
                  y="13.5"
                  width="8.5"
                  height="8.5"
                  rx="2.5"
                  fill="#b86bff"
                  stroke="#1e1714"
                  stroke-width="2"
                />
              </svg>
              <span class="font-black tracking-tight text-sm">QRBuddy</span>
              <span class="text-[#57524b] font-bold hidden sm:inline">
                · {isSpanish ? "Estudio" : "Studio"}
              </span>
            </a>
            <StyleSelector
              variant="saved"
              isHidden={isModalOpen}
              lang={locale}
            />
          </div>

          {!isInspectMode && (
            <div
              class="shrink-0"
              aria-label={isSpanish ? "Selector de estilo" : "Style selector"}
            >
              <StyleSelector
                style={style}
                customStyle={customStyle}
                isHidden={isModalOpen}
                lang={locale}
              />
            </div>
          )}
        </div>

        {/* Hero Header */}
        <header class="text-center space-y-2.5 px-1 animate-fade-in">
          <div class="flex justify-center">
            <span class="qr-section-eyebrow">
              <span class="qr-section-pip" aria-hidden="true" />
              <span>{cleanBadge}</span>
            </span>
          </div>
          <h1 class="text-3xl sm:text-5xl font-black text-[#1e1714] tracking-tight leading-[1.12] text-balance">
            <span class="block">{lead}</span>
            {pill && (
              <span class="block mt-1">
                <span class="qr-marker">{pill}</span>
              </span>
            )}
          </h1>
          <p class="text-base sm:text-lg font-bold text-[#343331] max-w-[48ch] mx-auto leading-relaxed text-balance">
            {tagline}
          </p>

          {navPills && navPills.length > 0 && (
            <nav
              aria-label={isSpanish
                ? "Comparativas por plataforma"
                : "Competitor comparisons"}
              class="pt-1.5 flex flex-wrap items-center justify-center gap-1.5"
            >
              {navPills.map((pillItem) => (
                <a
                  key={pillItem.href}
                  href={pillItem.href}
                  aria-current={pillItem.active ? "page" : undefined}
                  class={`px-3 min-h-[36px] inline-flex items-center rounded-full border-2 border-[#1e1714] text-xs font-black transition-all ${
                    pillItem.active
                      ? "bg-[#f8de7e] text-[#1e1714] shadow-chunky"
                      : "bg-[#fffef7] text-[#343331] hover:bg-[#fbf1e4]"
                  }`}
                >
                  {pillItem.label}
                </a>
              ))}
            </nav>
          )}
        </header>

        {/* Interactive Tool Stage (aligned single spine per mode) */}
        {isInspectMode && (
          <section
            aria-label={isSpanish
              ? "Escáner seguro de QR y enlaces"
              : "Safe QR scanner and link checker"}
            class="max-w-[440px] mx-auto w-full animate-slide-up"
          >
            <div class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-2xl p-4 sm:p-5 shadow-chunky space-y-3.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="qr-section-eyebrow">
                  <span class="qr-section-pip" aria-hidden="true" />
                  <span>
                    {isSpanish ? "Escáner Seguro" : "Safe QR Scanner"}
                  </span>
                </span>
                <span class="text-[11px] font-bold text-[#57524b]">
                  {isSpanish
                    ? "Nada se abre solo · Gratis"
                    : "Nothing auto-opens · Free"}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  globalThis.dispatchEvent(
                    new CustomEvent("qrb-open-inspector"),
                  )}
                class="qr-pitch-cta !px-3 sm:!px-5 !text-sm sm:!text-base"
              >
                <StageGlyph kind="magnifier" size={18} />
                <span>
                  {isSpanish
                    ? "Escanear QR o Captura"
                    : "Scan QR or Drop Image"}
                </span>
              </button>

              <div class="space-y-2 pt-1">
                <label class="block text-xs font-black text-[#1e1714]">
                  {isSpanish
                    ? "O pega un link corto (bit.ly, tinyurl):"
                    : "Or paste a shortlink (bit.ly, tinyurl):"}
                </label>
                <div class="flex gap-2">
                  <input
                    type="url"
                    value={peekInput}
                    onInput={(e) =>
                      setPeekInput((e.target as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void runInlinePeek();
                      }
                    }}
                    placeholder="https://bit.ly/..."
                    class={INPUT_CLASS}
                    aria-label={isSpanish
                      ? "URL o link corto para revisar"
                      : "URL or shortlink to unmask"}
                  />
                  <button
                    type="button"
                    disabled={peekLoading}
                    onClick={() => void runInlinePeek()}
                    class="min-h-[44px] px-3 sm:px-4 rounded-xl border-2 border-[#1e1714] bg-amber-200 hover:bg-amber-300 font-black text-xs sm:text-sm text-[#1e1714] shadow-[0_2px_0_#1e1714] shrink-0 transition-transform active:translate-y-px disabled:opacity-50"
                  >
                    {peekLoading
                      ? (isSpanish ? "Revisando…" : "Checking…")
                      : (isSpanish ? "Ver destino" : "Reveal Link")}
                  </button>
                </div>

                <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span class="text-[11px] font-bold text-[#6f6158]">
                    {isSpanish ? "Ejemplo:" : "Sample:"}
                  </span>
                  {[
                    {
                      label: isSpanish
                        ? "Redirección (/why)"
                        : "Redirect (/why)",
                      target: "https://qrbuddy.app/why",
                    },
                    {
                      label: isSpanish ? "Menú (/menus)" : "Menu (/menus)",
                      target: "https://qrbuddy.app/menus",
                    },
                  ].map((sample) => (
                    <button
                      key={sample.target}
                      type="button"
                      onClick={() => {
                        setPeekInput(sample.target);
                        void runInlinePeek(sample.target);
                      }}
                      class="px-2.5 py-1 rounded-full border border-[#1e1714]/40 bg-[#fffef7] hover:bg-amber-100 text-[11px] font-black text-[#1e1714] transition-colors"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              {peekError && (
                <div class="rounded-xl border-2 border-[#1e1714] bg-amber-100 p-3 text-xs font-bold text-[#1e1714]">
                  {peekError}
                </div>
              )}

              {peekResult && (
                <div class="rounded-xl border-2 border-[#1e1714] bg-[#fffef7] p-3 space-y-2 shadow-[0_2px_0_#1e1714]">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-mono text-xs font-black text-[#1e1714] truncate">
                      {peekResult.domain}
                    </span>
                    <div class="flex items-center gap-1.5 shrink-0">
                      {peekResult.isRedirected && (
                        <span class="px-2 py-0.5 rounded-full bg-amber-200 border border-[#1e1714] text-[10px] font-black text-[#1e1714]">
                          {isSpanish ? "Redirigido" : "Redirected"}
                        </span>
                      )}
                      <span class="px-2 py-0.5 rounded-full bg-emerald-100 border border-[#1e1714] text-[10px] font-black text-[#1e1714]">
                        {peekResult.isHttps !== false ? "HTTPS" : "HTTP"}
                      </span>
                    </div>
                  </div>
                  <p class="text-xs font-black text-[#1e1714] leading-snug">
                    {peekResult.title || peekResult.finalUrl}
                  </p>
                  {peekResult.description &&
                    peekResult.description !== peekResult.title && (
                    <p class="text-[11px] font-medium text-[#57524b] leading-snug line-clamp-2">
                      {peekResult.description}
                    </p>
                  )}
                  {peekResult.redirectChain &&
                    peekResult.redirectChain.length > 1 && (
                    <p class="font-mono text-[11px] font-bold text-[#6f6158] break-all">
                      {peekResult.redirectChain.join(" → ")}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {isPresetBuilder && (
          <div class="max-w-[400px] mx-auto w-full space-y-5">
            <div class="flex justify-center animate-slide-up">
              <div class="w-full max-w-[336px] sm:max-w-[360px]">
                <ErrorBoundary>
                  <QRCanvas
                    url={url}
                    style={style}
                    customStyle={customStyle}
                    triggerDownload={triggerDownload}
                    isDestructible={isDestructible}
                    isDynamic={isDynamic}
                    editUrl={editUrl}
                    isBucket={isBucket}
                    logoUrl={logoUrl}
                    maxDownloads={maxDownloads}
                    frameConfig={frameConfig}
                    pngSize={pngSize}
                    listenForExportEvents
                    isStagingUpload={isStagingUpload}
                    lang={locale}
                  />
                </ErrorBoundary>
              </div>
            </div>

            {toolPreset === "wifi" && <WiFiForm url={url} lang={locale} />}
            {toolPreset === "vcard" && <VCardForm url={url} lang={locale} />}

            {toolPreset === "gs1" && (
              <div class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-2xl p-4 sm:p-5 shadow-chunky space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="qr-section-eyebrow uppercase tracking-wider text-xs">
                    <span class="qr-section-pip" aria-hidden="true" />
                    <span>
                      {isSpanish
                        ? "Constructor GS1 Digital Link"
                        : "GS1 Digital Link"}
                    </span>
                  </span>
                  {gtinValidation && (
                    <span
                      class={`px-2.5 py-0.5 rounded-full text-[11px] font-black border border-[#1e1714] shrink-0 whitespace-nowrap ${
                        gtinValidation.valid
                          ? "bg-emerald-200 text-[#1e1714]"
                          : "bg-amber-200 text-[#1e1714]"
                      }`}
                    >
                      {gtinValidation.valid
                        ? (isSpanish ? "Mod-10 válido" : "Mod-10 valid")
                        : (isSpanish ? "Revisar dígito" : "Check digit")}
                    </span>
                  )}
                </div>

                <div class="grid sm:grid-cols-2 gap-2.5">
                  <label class="block space-y-1">
                    <span class="text-xs font-black text-[#1e1714]">
                      {isSpanish ? "Dominio de Marca" : "Brand Resolver Domain"}
                    </span>
                    <input
                      type="url"
                      value={gs1Domain}
                      onInput={(e) =>
                        setGs1Domain((e.target as HTMLInputElement).value)}
                      placeholder="https://solbotanicals.co"
                      class={INPUT_CLASS}
                    />
                  </label>

                  <label class="block space-y-1">
                    <span class="text-xs font-black text-[#1e1714]">
                      GTIN / EAN / UPC (01)
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={gs1Gtin}
                      onInput={(e) =>
                        setGs1Gtin((e.target as HTMLInputElement).value)}
                      placeholder="09312345678907"
                      class={INPUT_CLASS}
                    />
                  </label>
                </div>

                {gtinValidation && !gtinValidation.valid && (
                  <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-100 border border-[#1e1714]/30 text-xs font-bold text-[#1e1714]">
                    <span>{gtinValidation.error}</span>
                    {gtinValidation.expectedCheckDigit !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          const digits = gs1Gtin.replace(/\D/g, "");
                          const fixed = digits.slice(0, -1) +
                            String(computeGs1CheckDigit(digits.slice(0, -1)));
                          setGs1Gtin(fixed);
                        }}
                        class="px-2.5 py-1 rounded-lg bg-[#1e1714] text-[#fffef7] font-black shrink-0 hover:bg-[#343331]"
                      >
                        {isSpanish
                          ? `Usar ${gtinValidation.expectedCheckDigit}`
                          : `Fix to ${gtinValidation.expectedCheckDigit}`}
                      </button>
                    )}
                  </div>
                )}

                <div class="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5 min-[420px]:gap-2">
                  <label class="block space-y-1">
                    <span class="text-[11px] font-black text-[#1e1714]">
                      {isSpanish ? "Lote (10)" : "Lot (10)"}
                    </span>
                    <input
                      type="text"
                      value={gs1Lot}
                      onInput={(e) =>
                        setGs1Lot((e.target as HTMLInputElement).value)}
                      placeholder="BATCH-01"
                      class={INPUT_CLASS}
                    />
                  </label>

                  <label class="block space-y-1">
                    <span class="text-[11px] font-black text-[#1e1714]">
                      {isSpanish ? "Caducidad (17)" : "Expiry (17)"}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={gs1Expiry}
                      onInput={(e) =>
                        setGs1Expiry((e.target as HTMLInputElement).value)}
                      placeholder="271231"
                      class={INPUT_CLASS}
                    />
                  </label>

                  <label class="block space-y-1">
                    <span class="text-[11px] font-black text-[#1e1714]">
                      {isSpanish ? "Serie (21)" : "Serial (21)"}
                    </span>
                    <input
                      type="text"
                      value={gs1Serial}
                      onInput={(e) =>
                        setGs1Serial((e.target as HTMLInputElement).value)}
                      placeholder="SN-001"
                      class={INPUT_CLASS}
                    />
                  </label>
                </div>

                <div class="px-3 py-2 rounded-xl bg-[#fffef7] border border-[#1e1714]/20 font-mono text-[11px] text-[#343331] break-all">
                  {url.value}
                </div>
              </div>
            )}

            <SmartInput
              url={url}
              isDestructible={isDestructible}
              isDynamic={isDynamic}
              editUrl={editUrl}
              maxDownloads={maxDownloads}
              isBucket={isBucket}
              bucketUrl={bucketUrl}
              logoUrl={logoUrl}
              qrStyle={style}
              customStyle={customStyle}
              pngSize={pngSize}
              frameConfig={frameConfig}
              isStagingUpload={isStagingUpload}
              onModalStateChange={(isOpen) => (isModalOpen.value = isOpen)}
              chromeMode="design-only"
              lang={locale}
            />
          </div>
        )}

        {!isInspectMode && !isPresetBuilder && (
          <div class="max-w-[336px] sm:max-w-[360px] mx-auto w-full space-y-5">
            <div class="flex justify-center animate-slide-up">
              <div class="w-full">
                <ErrorBoundary>
                  <QRCanvas
                    url={url}
                    style={style}
                    customStyle={customStyle}
                    triggerDownload={triggerDownload}
                    isDestructible={isDestructible}
                    isDynamic={isDynamic}
                    editUrl={editUrl}
                    isBucket={isBucket}
                    enableStatsFlip
                    logoUrl={logoUrl}
                    maxDownloads={maxDownloads}
                    frameConfig={frameConfig}
                    pngSize={pngSize}
                    listenForExportEvents
                    isStagingUpload={isStagingUpload}
                    lang={locale}
                  />
                </ErrorBoundary>
              </div>
            </div>

            <SmartInput
              url={url}
              isDestructible={isDestructible}
              isDynamic={isDynamic}
              editUrl={editUrl}
              maxDownloads={maxDownloads}
              isBucket={isBucket}
              bucketUrl={bucketUrl}
              logoUrl={logoUrl}
              qrStyle={style}
              customStyle={customStyle}
              pngSize={pngSize}
              frameConfig={frameConfig}
              isStagingUpload={isStagingUpload}
              onModalStateChange={(isOpen) => (isModalOpen.value = isOpen)}
              chromeMode="full"
              lang={locale}
            />
          </div>
        )}

        {/* Feature Grid (uniform warm cream Soft Neo Toybrut cards) */}
        <section class="space-y-3.5 pt-2">
          <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] text-center text-balance">
            {resolvedFeaturesTitle}
          </h2>
          <div
            class={`grid gap-3.5 ${
              valueCards.length === 4 ? "sm:grid-cols-2" : "sm:grid-cols-3"
            }`}
          >
            {valueCards.map((card) => (
              <div
                key={card.title}
                class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-4 sm:p-5 shadow-[0_2px_0_#1e1714] space-y-1.5 flex flex-col justify-start"
              >
                <h3 class="flex items-start gap-2 text-base font-black text-[#1e1714] leading-snug text-balance">
                  <span class="qr-section-pip mt-[7px]" aria-hidden="true" />
                  <span>{card.title}</span>
                </h3>
                <p class="text-xs sm:text-sm font-medium text-[#4a3f39] leading-relaxed">
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Comparison Table + Inline Passport Footer */}
        <section class="space-y-3">
          <div class="text-center space-y-1">
            <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] tracking-tight text-balance">
              {comparisonTitle}
            </h2>
            <p class="text-xs sm:text-sm text-[#57524b] font-bold text-balance">
              {comparisonSubtitle}
            </p>
          </div>

          <div class="border-3 border-[#1e1714] rounded-3xl shadow-chunky overflow-hidden bg-[#fffef7]">
            <table class="w-full table-fixed text-left border-collapse text-[11px] min-[380px]:text-xs sm:text-sm">
              <thead>
                <tr class="border-b-3 border-[#1e1714] text-[#1e1714] font-black">
                  <th class="py-3 px-2.5 sm:py-3.5 sm:px-4 bg-[#fbf1e4] border-r-2 border-[#1e1714] w-[32%] break-words">
                    {comparisonColumns?.feature ??
                      (isSpanish ? "Capacidad" : "What Matters")}
                  </th>
                  {qrbuddyFirst
                    ? (
                      <>
                        <th class="py-3 px-2.5 sm:py-3.5 sm:px-4 bg-[#f8de7e] text-[#1e1714] border-r-2 border-[#1e1714] w-[34%] break-words">
                          {col2Heading}
                        </th>
                        <th class="py-3 px-2.5 sm:py-3.5 sm:px-4 bg-[#fbf1e4] text-[#1e1714] w-[34%] break-words">
                          {col1Heading}
                        </th>
                      </>
                    )
                    : (
                      <>
                        <th class="py-3 px-2.5 sm:py-3.5 sm:px-4 bg-[#fbf1e4] text-[#1e1714] border-r-2 border-[#1e1714] w-[34%] break-words">
                          {col1Heading}
                        </th>
                        <th class="py-3 px-2.5 sm:py-3.5 sm:px-4 bg-[#f8de7e] text-[#1e1714] w-[34%] break-words">
                          {col2Heading}
                        </th>
                      </>
                    )}
                </tr>
              </thead>
              <tbody class="divide-y-2 divide-[#1e1714]">
                {comparisonItems.map((item) => (
                  <tr key={item.feature}>
                    <td class="py-2.5 px-2.5 sm:py-3 sm:px-4 font-black text-[#1e1714] bg-[#fffef7] border-r-2 border-[#1e1714] break-words align-top sm:align-middle">
                      {item.feature}
                    </td>
                    {qrbuddyFirst
                      ? (
                        <>
                          <td class="py-2.5 px-2.5 sm:py-3 sm:px-4 font-bold sm:font-black text-[#1e1714] bg-[#fdf3c7] border-r-2 border-[#1e1714] break-words align-top sm:align-middle">
                            {item.supporter}
                          </td>
                          <td class="py-2.5 px-2.5 sm:py-3 sm:px-4 font-medium sm:font-bold text-[#343331] bg-[#fffef7] break-words align-top sm:align-middle">
                            {item.free}
                          </td>
                        </>
                      )
                      : (
                        <>
                          <td class="py-2.5 px-2.5 sm:py-3 sm:px-4 font-medium sm:font-bold text-[#343331] bg-[#fffef7] border-r-2 border-[#1e1714] break-words align-top sm:align-middle">
                            {item.free}
                          </td>
                          <td class="py-2.5 px-2.5 sm:py-3 sm:px-4 font-bold sm:font-black text-[#1e1714] bg-[#fdf3c7] break-words align-top sm:align-middle">
                            {item.supporter}
                          </td>
                        </>
                      )}
                  </tr>
                ))}
              </tbody>
            </table>

            {!isInspectMode && (
              <div class="border-t-3 border-[#1e1714] bg-[#fbf1e4] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row items-center justify-between gap-3">
                <p class="text-xs font-bold text-[#4a3f39] text-center sm:text-left text-balance">
                  {isSpanish
                    ? "Pago único por 365 días · Sin renovación automática"
                    : "One-time 365-day pass · Never auto-renews"}
                </p>
                <PricingLink
                  label={cleanCtaLabel ??
                    (isSpanish ? "Pasaporte QRBuddy →" : "QRBuddy Passport →")}
                  class="inline-flex items-center justify-center px-4 min-h-[44px] rounded-full border-2 border-[#1e1714] bg-[#ffbe0b] hover:bg-[#ffd04a] active:translate-y-px text-[#1e1714] text-xs sm:text-sm font-black shadow-[0_2px_0_#1e1714] whitespace-nowrap shrink-0 transition-[transform,background-color,box-shadow]"
                />
              </div>
            )}
          </div>
        </section>

        {/* FAQ Accordion */}
        <section class="bg-[#fffef7] border-3 border-[#1e1714] rounded-2xl p-5 sm:p-6 shadow-chunky space-y-3.5">
          <h2 class="text-lg sm:text-xl font-black text-[#1e1714] text-balance">
            {resolvedFaqTitle}
          </h2>
          <div class="space-y-2.5 text-xs sm:text-sm">
            {faqItems.map((faq) => (
              <details
                key={faq.q}
                class="group border-2 border-[#1e1714]/20 rounded-xl p-3.5 bg-[#fbf1e4]/60 open:bg-[#fffef7] open:border-[#1e1714] transition-colors"
              >
                <summary class="font-bold cursor-pointer text-[#1e1714] flex items-center justify-between gap-3 list-none select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1e1714] rounded-md">
                  <span>{faq.q}</span>
                  <span
                    aria-hidden="true"
                    class="text-[#6f6158] group-open:rotate-180 transition-transform text-xs shrink-0"
                  >
                    ▾
                  </span>
                </summary>
                <p class="mt-2 text-[#4a3f39] leading-relaxed pl-0.5">
                  {faq.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        <ExploreDirectory lang={locale} currentPath={currentPath} />
      </main>

      {isInspectMode && (
        <SmartInput
          url={url}
          isDestructible={isDestructible}
          isDynamic={isDynamic}
          editUrl={editUrl}
          maxDownloads={maxDownloads}
          isBucket={isBucket}
          bucketUrl={bucketUrl}
          logoUrl={logoUrl}
          qrStyle={style}
          customStyle={customStyle}
          pngSize={pngSize}
          frameConfig={frameConfig}
          isStagingUpload={isStagingUpload}
          onModalStateChange={(isOpen) => (isModalOpen.value = isOpen)}
          chromeMode="headless"
          lang={locale}
        />
      )}

      <FooterDock lang={locale} />

      {/* Modals */}
      <PricingModal lang={locale} />
      <AboutModal lang={locale} />
    </div>
  );
}
