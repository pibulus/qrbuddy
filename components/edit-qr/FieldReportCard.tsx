import { useSignal } from "@preact/signals";
import { useEffect, useState } from "preact/hooks";
import { QRData } from "../../hooks/useQRData.ts";
import { getClientLocale, type Locale } from "../../utils/i18n.ts";
import { haptics } from "../../utils/haptics.ts";
import { getOrCreatePassport } from "../../utils/passport.ts";
import { getSupporterPass } from "../../utils/supporter-pass.ts";
import {
  openPricingModal,
  pricingModalOpen,
} from "../../islands/PricingModal.tsx";
import QRCanvas from "../../islands/QRCanvas.tsx";
import { addToast } from "../../islands/ToastManager.tsx";
import { getHistory, getSavedItemByShortCode } from "../../utils/history.ts";
import { loadDesignPreferences } from "../../utils/design-preferences.ts";
import type { QR_STYLES } from "../../utils/qr-styles.ts";
import type { QRStyle } from "../../types/qr-types.ts";
import { deriveQRStatus, type QRStatusLabel } from "./QRStatusCard.tsx";

interface AnalyticsDashboardProps {
  analytics: QRData["analytics"];
  totalVisits?: number;
  shortCode?: string;
  qrData?: QRData;
  lang?: Locale;
}

const STATUS_LABELS_ES: Record<QRStatusLabel, string> = {
  "Active ✓": "Activo ✓",
  Paused: "En pausa",
  Exhausted: "Agotado",
  Expired: "Vencido",
};

export interface FormattedVisitTime {
  relative: string;
  localDateTime: string | null;
}

export interface DayActivityBar {
  index: number;
  count: number;
  dayInitial: string;
  dayShort: string;
  dateShort: string;
  heightPx: number;
}

const DAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_SHORTS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_INITIALS_ES = ["D", "L", "M", "M", "J", "V", "S"];
const DAY_SHORTS_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function dateLocaleTag(locale: Locale): string | undefined {
  return locale === "es" ? "es-MX" : undefined;
}

function formatHour12(hour24: number): string {
  const normalized = ((Math.floor(hour24) % 24) + 24) % 24;
  const suffix = normalized >= 12 ? "pm" : "am";
  const twelve = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${twelve}${suffix}`;
}

export function findPeakHourWindow(hours?: number[]): string | null {
  if (!hours || hours.length === 0) return null;
  const normalized = Array.from(
    { length: 24 },
    (_, i) => Math.max(0, Number(hours[i] ?? 0)),
  );
  const total = normalized.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return null;

  let bestStart = 0;
  let bestSum = -1;
  for (let h = 0; h < 24; h++) {
    const windowSum = normalized[h] + normalized[(h + 1) % 24];
    if (windowSum > bestSum) {
      bestSum = windowSum;
      bestStart = h;
    }
  }

  return `${formatHour12(bestStart)}–${formatHour12((bestStart + 2) % 24)}`;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCsvRow(cells: Array<string | number>): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildAnalyticsCsv(
  shortCode: string,
  analytics: NonNullable<QRData["analytics"]>,
  nowMs = Date.now(),
): string {
  const code = shortCode.trim() || "qr";
  const use30d = Array.isArray(analytics.sparkline_30d) &&
    analytics.sparkline_30d.length > 0;
  const series = use30d
    ? analytics.sparkline_30d!
    : (analytics.sparkline ?? []);
  const length = use30d ? series.length : Math.max(7, series.length);
  const normalizedSeries = Array.from(
    { length },
    (_, i) => Math.max(0, Number(series[i] ?? 0)),
  );

  const rows: string[] = [
    formatCsvRow(["short_code", "category", "label", "value"]),
  ];

  normalizedSeries.forEach((count, index) => {
    const daysAgo = length - 1 - index;
    const isoDate = new Date(nowMs - daysAgo * 86_400_000)
      .toISOString()
      .slice(0, 10);
    rows.push(formatCsvRow([code, "daily", isoDate, count]));
  });

  if (typeof analytics.total_30d === "number") {
    rows.push(
      formatCsvRow([code, "summary", "total_30d", analytics.total_30d]),
    );
  }
  if (typeof analytics.total_90d === "number") {
    rows.push(
      formatCsvRow([code, "summary", "total_90d", analytics.total_90d]),
    );
  }
  const peakWindow = findPeakHourWindow(analytics.hours);
  if (peakWindow) {
    rows.push(formatCsvRow([code, "summary", "peak_rush_hour", peakWindow]));
  }

  const devices = analytics.devices ?? {
    ios: 0,
    android: 0,
    desktop: 0,
    other: 0,
  };
  rows.push(formatCsvRow([code, "device", "ios", devices.ios ?? 0]));
  rows.push(formatCsvRow([code, "device", "android", devices.android ?? 0]));
  rows.push(formatCsvRow([code, "device", "desktop", devices.desktop ?? 0]));
  rows.push(formatCsvRow([code, "device", "other", devices.other ?? 0]));

  for (const city of analytics.top_cities ?? []) {
    rows.push(formatCsvRow([code, "city", city.name, city.count]));
  }
  for (const country of analytics.top_countries ?? []) {
    rows.push(formatCsvRow([code, "country", country.code, country.count]));
  }
  if (analytics.browsers) {
    for (const [browser, count] of Object.entries(analytics.browsers)) {
      rows.push(formatCsvRow([code, "browser", browser, count]));
    }
  }

  return rows.join("\r\n");
}

export function formatRelativeVisit(
  isoString: string | null | undefined,
  nowMs = Date.now(),
  locale: Locale = "en",
): FormattedVisitTime {
  const es = locale === "es";
  const none = es ? "Sin registros" : "None recorded";
  if (!isoString) {
    return { relative: none, localDateTime: null };
  }
  const date = new Date(isoString);
  const timeMs = date.getTime();
  if (!Number.isFinite(timeMs)) {
    return { relative: none, localDateTime: null };
  }

  const diffMs = Math.max(0, nowMs - timeMs);
  const diffMinutes = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  let relative: string;
  if (diffMinutes < 1) {
    relative = es ? "Justo ahora" : "Just now";
  } else if (diffMinutes < 60) {
    relative = es
      ? `hace ${diffMinutes} min`
      : `${diffMinutes} ${diffMinutes === 1 ? "min" : "mins"} ago`;
  } else if (diffHours < 24) {
    relative = es
      ? `hace ${diffHours} ${diffHours === 1 ? "hora" : "horas"}`
      : `${diffHours} ${diffHours === 1 ? "hour" : "hours"} ago`;
  } else if (diffDays < 30) {
    relative = es
      ? `hace ${diffDays} ${diffDays === 1 ? "día" : "días"}`
      : `${diffDays} ${diffDays === 1 ? "day" : "days"} ago`;
  } else {
    const months = Math.max(1, Math.floor(diffDays / 30));
    relative = es
      ? `hace ${months} ${months === 1 ? "mes" : "meses"}`
      : `${months} ${months === 1 ? "month" : "months"} ago`;
  }

  const localDate = date.toLocaleDateString(dateLocaleTag(locale), {
    month: "short",
    day: "numeric",
  });
  const localTime = date.toLocaleTimeString(dateLocaleTag(locale) ?? [], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return {
    relative,
    localDateTime: `${localDate} · ${localTime}`,
  };
}

function buildActivityBars(
  series: number[] | undefined,
  days: number,
  nowMs: number,
  locale: Locale = "en",
): DayActivityBar[] {
  const normalized = Array.from(
    { length: days },
    (_, i) => Math.max(0, Number(series?.[i] ?? 0) || 0),
  );
  const peak = Math.max(1, ...normalized);

  return normalized.map((count, index) => {
    const daysAgo = (days - 1) - index;
    const dayDate = new Date(nowMs - daysAgo * 86_400_000);
    const dow = dayDate.getDay();
    const dateShort = dayDate.toLocaleDateString(dateLocaleTag(locale), {
      month: "short",
      day: "numeric",
    });
    const heightPx = count === 0
      ? 6
      : Math.max(12, Math.round((count / peak) * 56));

    return {
      index,
      count,
      dayInitial: (locale === "es" ? DAY_INITIALS_ES : DAY_INITIALS)[dow],
      dayShort: (locale === "es" ? DAY_SHORTS_ES : DAY_SHORTS)[dow],
      dateShort,
      heightPx,
    };
  });
}

export function buildSevenDayActivity(
  sparkline: number[] | undefined,
  nowMs = Date.now(),
  locale: Locale = "en",
): DayActivityBar[] {
  return buildActivityBars(sparkline, 7, nowMs, locale);
}

function buildThirtyDayActivity(
  sparkline30d: number[] | undefined,
  fallback7d: number[] | undefined,
  nowMs = Date.now(),
  locale: Locale = "en",
): DayActivityBar[] {
  const source = Array.isArray(sparkline30d) && sparkline30d.length === 30
    ? sparkline30d
    : [
      ...new Array(23).fill(0),
      ...Array.from(
        { length: 7 },
        (_, i) => Number(fallback7d?.[i] ?? 0) || 0,
      ),
    ];
  return buildActivityBars(source, 30, nowMs, locale);
}

function checkHasPassport(): boolean {
  if (typeof localStorage === "undefined") return false;
  return getSupporterPass() !== null || getOrCreatePassport().tier !== "free";
}

function formatBrowserSplit(
  browsers?: Record<string, number>,
  es = false,
): string {
  if (!browsers) return "Safari · Chrome · Firefox";
  const labelMap: Record<string, string> = {
    safari: "Safari",
    chrome: "Chrome",
    firefox: "Firefox",
    edge: "Edge",
    other: es ? "Otros" : "Other",
  };
  const active = Object.entries(browsers)
    .map(([key, count]) => ({
      label: labelMap[key.toLowerCase()] ?? key,
      count: Math.max(0, Number(count) || 0),
    }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  if (active.length === 0) {
    return "Safari · Chrome · Firefox";
  }
  return active
    .slice(0, 3)
    .map((entry) => `${entry.label} (${entry.count})`)
    .join(" · ");
}

export default function AnalyticsDashboard(
  {
    analytics,
    totalVisits: _totalVisits,
    shortCode = "qr",
    qrData,
    lang,
  }: AnalyticsDashboardProps,
) {
  const isSpanish = getClientLocale(lang) === "es";
  const [hasPass, setHasPass] = useState(false);
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const [cardFace, setCardFace] = useState<"stats" | "qr">("stats");
  const [savedLabel, setSavedLabel] = useState("");
  const isModalOpen = pricingModalOpen.value;

  const baseUrl = typeof globalThis !== "undefined" &&
      globalThis.location
    ? `${globalThis.location.protocol}//${globalThis.location.host}`
    : "https://qrbuddy.app";
  const codeForRedirect = qrData?.short_code ?? shortCode;
  const redirectUrl = `${baseUrl}/r?code=${codeForRedirect}`;

  const qrUrl = useSignal(redirectUrl);
  const qrStyle = useSignal<keyof typeof QR_STYLES | "custom">("sunset");
  const triggerDownload = useSignal(false);
  const customStyle = useSignal<QRStyle | null>(null);
  const logoUrl = useSignal("");
  const frameConfig = useSignal<{ enabled: boolean; caption: string } | null>(
    null,
  );

  useEffect(() => {
    qrUrl.value = redirectUrl;
  }, [redirectUrl]);

  useEffect(() => {
    const syncPass = () => setHasPass(checkHasPassport());
    syncPass();
    globalThis.addEventListener("qrb-passport-changed", syncPass);
    globalThis.addEventListener("qrb-passport-synced", syncPass);
    return () => {
      globalThis.removeEventListener("qrb-passport-changed", syncPass);
      globalThis.removeEventListener("qrb-passport-synced", syncPass);
    };
  }, [isModalOpen]);

  useEffect(() => {
    if (!qrData) return;
    const syncLabel = () => {
      const savedEntry = getSavedItemByShortCode(qrData.short_code);
      const serverLabel = typeof qrData.title === "string" &&
          qrData.title.trim() &&
          qrData.title.trim() !== qrData.destination_url.trim()
        ? qrData.title.trim()
        : "";
      const label = (typeof savedEntry?.metadata?.label === "string" &&
          savedEntry.metadata.label.trim()
        ? savedEntry.metadata.label.trim()
        : "") ||
        serverLabel ||
        (typeof savedEntry?.metadata?.title === "string" &&
            savedEntry.metadata.title.trim() &&
            savedEntry.metadata.title.trim() !== qrData.destination_url.trim()
          ? savedEntry.metadata.title.trim()
          : "");
      setSavedLabel(label);
    };
    syncLabel();
    globalThis.addEventListener?.("history-updated", syncLabel);
    return () => globalThis.removeEventListener?.("history-updated", syncLabel);
  }, [qrData?.short_code, qrData?.destination_url, qrData?.title]);

  useEffect(() => {
    if (!qrData) return;
    const saved = getHistory().find((item) =>
      item.metadata?.shortCode === qrData.short_code ||
      item.content.includes(`code=${qrData.short_code}`)
    )?.metadata?.design;
    const prefs = saved ? null : loadDesignPreferences();
    const design = saved ?? (prefs
      ? {
        style: prefs.style,
        customStyle: prefs.customStyle,
        logoUrl: prefs.logoUrl,
        frameConfig: prefs.frameConfig,
      }
      : null);
    if (!design) return;
    qrStyle.value = design.style as keyof typeof QR_STYLES | "custom";
    customStyle.value = design.customStyle ?? null;
    logoUrl.value = design.logoUrl ?? "";
    frameConfig.value = design.frameConfig?.enabled
      ? {
        enabled: true,
        caption: design.frameConfig.caption ?? "",
      }
      : null;
  }, [qrData?.short_code]);

  if (!analytics) return null;

  const derivedStatus = qrData ? deriveQRStatus(qrData) : null;
  const statusText = derivedStatus
    ? (isSpanish
      ? STATUS_LABELS_ES[derivedStatus.status]
      : derivedStatus.status)
    : null;

  const copyRedirectLink = async () => {
    try {
      await navigator.clipboard.writeText(redirectUrl);
      haptics.success();
      addToast(isSpanish ? "Copiado" : "Copied", 2000);
    } catch {
      haptics.error();
      addToast(
        isSpanish
          ? "No se pudo acceder al portapapeles"
          : "Couldn't reach the clipboard",
        3000,
      );
    }
  };

  const renderCardHeader = () => (
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0 flex-1">
        {derivedStatus?.isActive
          ? (
            <span
              class="w-2.5 h-2.5 rounded-full bg-[#34d399] border-2 border-[#1e1714] shrink-0"
              role="img"
              aria-label={statusText ?? "Active"}
              title={statusText ?? "Active"}
            />
          )
          : statusText
          ? (
            <span class="inline-flex items-center px-2 py-0.5 rounded-full border-2 border-[#1e1714] bg-amber-200 text-[10px] font-black shrink-0">
              {statusText}
            </span>
          )
          : null}
        <h2 class="text-base sm:text-lg font-black text-[#1e1714] tracking-tight truncate">
          {savedLabel || (qrData ? `/r?code=${codeForRedirect}` : (
            isSpanish ? "Analíticas" : "Analytics"
          ))}
        </h2>
      </div>

      {qrData && (
        <div
          class="inline-flex items-center rounded-full bg-[#efe9dc] p-0.5 border-2 border-[#1e1714] shrink-0"
          role="group"
          aria-label={isSpanish ? "Vista de tarjeta" : "Card view"}
        >
          <button
            type="button"
            aria-pressed={cardFace === "stats"}
            onClick={() => {
              haptics.light();
              setCardFace("stats");
            }}
            class={`min-h-[32px] px-2.5 rounded-full text-xs font-black transition-all ${
              cardFace === "stats"
                ? "bg-[#1e1714] text-[#fffef7]"
                : "text-[#4a3f39] hover:text-[#1e1714]"
            }`}
          >
            {isSpanish ? "Datos" : "Stats"}
          </button>
          <button
            type="button"
            aria-pressed={cardFace === "qr"}
            onClick={() => {
              haptics.light();
              setCardFace("qr");
            }}
            class={`min-h-[32px] px-2.5 rounded-full text-xs font-black transition-all ${
              cardFace === "qr"
                ? "bg-[#1e1714] text-[#fffef7]"
                : "text-[#4a3f39] hover:text-[#1e1714]"
            }`}
          >
            QR ↻
          </button>
        </div>
      )}
    </div>
  );

  const renderQrFace = () => (
    <div class="pt-1 pb-1 flex flex-col items-center gap-2.5">
      <div class="w-full max-w-[192px] pb-2.5">
        <QRCanvas
          url={qrUrl}
          style={qrStyle}
          customStyle={customStyle}
          logoUrl={logoUrl}
          triggerDownload={triggerDownload}
          frameConfig={frameConfig}
          listenForExportEvents
          lang={lang}
        />
      </div>
      <div class="w-full flex items-center gap-1.5">
        <input
          id="qr-redirect-url"
          type="text"
          value={redirectUrl}
          aria-label={isSpanish
            ? "URL pública de redirección"
            : "Public Redirect URL"}
          readOnly
          class="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 border-2 border-[#1e1714]/25 bg-[#fbf1e4] rounded-full text-base sm:text-xs font-mono text-[#1e1714] focus:border-[#1e1714] focus:outline-none"
        />
        <button
          type="button"
          onClick={copyRedirectLink}
          class="min-h-[40px] px-3.5 py-1.5 bg-[#ffbe0b] hover:bg-[#ffd04a] text-[#1e1714] rounded-full border-2 border-[#1e1714] font-black text-xs shadow-[0_2px_0_#1e1714] active:translate-y-px shrink-0 whitespace-nowrap"
        >
          {isSpanish ? "Copiar" : "Copy"}
        </button>
      </div>
    </div>
  );

  if (analytics.available === false) {
    return (
      <section
        class="bg-[#fffef7] border-4 border-[#1e1714] rounded-3xl p-4 sm:p-5 space-y-3 shadow-chunky"
        role="status"
        aria-label={isSpanish ? "Estado de analíticas" : "Analytics status"}
      >
        {renderCardHeader()}
        {qrData && cardFace === "qr"
          ? renderQrFace()
          : (
            <p class="text-sm font-bold text-[#4a3f39]">
              {isSpanish
                ? "Las estadísticas no están disponibles por ahora. Recarga para reintentar; los ajustes del QR siguen funcionando."
                : "Stats are temporarily unavailable. Reload to retry; your QR settings still work."}
            </p>
          )}
      </section>
    );
  }

  const bars7 = buildSevenDayActivity(
    analytics.sparkline,
    Date.now(),
    isSpanish ? "es" : "en",
  );
  const bars30 = buildThirtyDayActivity(
    analytics.sparkline_30d,
    analytics.sparkline,
    Date.now(),
    isSpanish ? "es" : "en",
  );
  const activeBars = windowDays === 30 && hasPass ? bars30 : bars7;
  const weekTotal = bars7.reduce((sum, b) => sum + b.count, 0);
  const monthTotal = typeof analytics.total_30d === "number"
    ? analytics.total_30d
    : bars30.reduce((sum, b) => sum + b.count, 0);
  const activeTotal = windowDays === 30 && hasPass ? monthTotal : weekTotal;
  const lastVisit = formatRelativeVisit(
    analytics.last_scan,
    Date.now(),
    isSpanish ? "es" : "en",
  );
  const visitWord = (count: number) =>
    isSpanish
      ? (count === 1 ? "visita" : "visitas")
      : (count === 1 ? "visit" : "visits");
  const summaryText = bars7
    .map((b) =>
      `${b.dayShort} (${b.dateShort}): ${b.count} ${visitWord(b.count)}`
    )
    .join(", ");

  const peakWindow = findPeakHourWindow(analytics.hours);
  const hours24 = Array.from(
    { length: 24 },
    (_, i) => Math.max(0, Number(analytics.hours?.[i] ?? 0)),
  );
  const maxHourCount = Math.max(1, ...hours24);
  const topCities = analytics.top_cities ?? [];
  const topCountries = analytics.top_countries ?? [];
  const browserSummary = formatBrowserSplit(analytics.browsers, isSpanish);

  const handleSelect30Days = () => {
    haptics.light();
    if (!hasPass) {
      openPricingModal();
      return;
    }
    setWindowDays(30);
  };

  const handleExportCsv = () => {
    const csv = buildAnalyticsCsv(shortCode, analytics);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qrbuddy-${shortCode}-stats.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    haptics.success();
  };

  return (
    <section
      class="bg-[#fffef7] border-4 border-[#1e1714] rounded-3xl p-3.5 sm:p-5 space-y-2.5 shadow-chunky"
      aria-label={qrData && cardFace === "qr"
        ? (isSpanish ? "Código QR y enlace" : "QR Code & Link")
        : windowDays === 30 && hasPass
        ? (isSpanish ? "Analíticas de 30 días" : "30-Day Analytics")
        : (isSpanish ? "Analíticas de 7 días" : "7-Day Analytics")}
    >
      {renderCardHeader()}

      {qrData && cardFace === "qr" ? renderQrFace() : (
        <>
          {/* Screen-reader full breakdown */}
          <p class="sr-only">
            {isSpanish
              ? `Total de los últimos ${
                windowDays === 30 && hasPass ? "30" : "7"
              } días: ${activeTotal} visitas registradas. Desglose diario: ${summaryText}. Última visita registrada: ${lastVisit.relative}${
                lastVisit.localDateTime ? ` (${lastVisit.localDateTime})` : ""
              }.`
              : `Last ${
                windowDays === 30 && hasPass ? "30" : "7"
              } days total: ${activeTotal} recorded visits. Daily breakdown: ${summaryText}. Last recorded visit: ${lastVisit.relative}${
                lastVisit.localDateTime ? ` (${lastVisit.localDateTime})` : ""
              }.`}
          </p>

          {/* Compact 4-Col KPI Strip */}
          <div class="grid grid-cols-4 gap-1.5 sm:gap-2">
            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-xl px-2 py-1.5 min-w-0">
              <span class="text-[10px] font-black uppercase tracking-wider text-[#574c44] block leading-none">
                {isSpanish ? "Total" : "Total"}
              </span>
              <p class="mt-1 text-sm sm:text-base font-black font-mono text-[#1e1714] leading-tight truncate">
                {qrData ? qrData.scan_count : activeTotal}
              </p>
            </div>

            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-xl px-2 py-1.5 min-w-0">
              <span class="text-[10px] font-black uppercase tracking-wider text-[#574c44] block leading-none">
                {windowDays === 30 && hasPass ? "30d" : "7d"}
              </span>
              <p class="mt-1 text-sm sm:text-base font-black font-mono text-[#1e1714] leading-tight truncate">
                {activeTotal}
              </p>
            </div>

            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-xl px-2 py-1.5 min-w-0">
              <span class="text-[10px] font-black uppercase tracking-wider text-[#574c44] block leading-none">
                {isSpanish ? "Rest." : "Left"}
              </span>
              <p class="mt-1 text-sm sm:text-base font-black font-mono text-[#1e1714] leading-tight truncate">
                {derivedStatus ? derivedStatus.scansRemaining : "∞"}
              </p>
            </div>

            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-xl px-2 py-1.5 min-w-0">
              <span class="text-[10px] font-black uppercase tracking-wider text-[#574c44] block leading-none">
                {isSpanish ? "Último" : "Last"}
              </span>
              <p class="mt-1 text-xs sm:text-sm font-black text-[#1e1714] leading-tight truncate">
                {analytics.last_scan ? lastVisit.relative : "—"}
              </p>
            </div>
          </div>

          {/* Compact Activity Chart */}
          <div class="bg-[#fbf1e4] rounded-2xl p-2.5 sm:p-3 border-2 border-[#1e1714] flex flex-col justify-between min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
              <p class="text-xs text-[#1e1714] font-black uppercase tracking-wider">
                {windowDays === 30 && hasPass
                  ? (isSpanish ? "Actividad 30d" : "30-Day Activity")
                  : (isSpanish ? "Actividad 7d" : "7-Day Activity")}
              </p>

              <div class="flex items-center gap-1.5 shrink-0">
                <div
                  class="inline-flex items-center rounded-full bg-[#fffef7] p-0.5 border-2 border-[#1e1714]"
                  role="group"
                  aria-label={isSpanish
                    ? "Rango de analíticas"
                    : "Analytics range"}
                >
                  <button
                    type="button"
                    aria-label={isSpanish ? "7 días" : "7 Days"}
                    aria-pressed={windowDays === 7 || !hasPass}
                    onClick={() => {
                      haptics.light();
                      setWindowDays(7);
                    }}
                    class={`min-h-[28px] px-2.5 rounded-full text-[11px] font-black transition-all ${
                      windowDays === 7 || !hasPass
                        ? "bg-[#1e1714] text-[#fffef7]"
                        : "text-[#4a3f39] hover:bg-amber-100"
                    }`}
                  >
                    7d
                  </button>
                  <button
                    type="button"
                    aria-label={isSpanish ? "30 días" : "30 Days"}
                    aria-pressed={windowDays === 30 && hasPass}
                    onClick={handleSelect30Days}
                    class={`min-h-[28px] px-2.5 rounded-full text-[11px] font-black transition-all ${
                      windowDays === 30 && hasPass
                        ? "bg-[#1e1714] text-[#fffef7]"
                        : "text-[#4a3f39] hover:bg-amber-100"
                    }`}
                  >
                    30d{!hasPass ? " 🛂" : ""}
                  </button>
                </div>

                {hasPass && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    class="min-h-[32px] inline-flex items-center justify-center gap-1 px-2.5 rounded-full border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-200 text-[11px] font-black text-[#1e1714] shadow-[0_1.5px_0_#1e1714] transition-all active:scale-95 whitespace-nowrap"
                  >
                    ↓ CSV
                  </button>
                )}
              </div>
            </div>

            {windowDays === 30 && hasPass
              ? (
                <div
                  class="flex items-end justify-between gap-[2px] pt-2 pb-0.5 h-16"
                  role="group"
                  aria-label={isSpanish
                    ? `Últimos 30 días: ${monthTotal} visitas registradas`
                    : `Last 30 days: ${monthTotal} recorded visits`}
                >
                  {activeBars.map((bar) => (
                    <div
                      key={bar.index}
                      tabIndex={0}
                      role="img"
                      title={`${bar.dateShort}: ${bar.count}`}
                      aria-label={isSpanish
                        ? `${bar.dayShort} ${bar.dateShort}: ${bar.count} ${
                          bar.count === 1
                            ? "visita registrada"
                            : "visitas registradas"
                        }`
                        : `${bar.dayShort} ${bar.dateShort}: ${bar.count} recorded ${
                          bar.count === 1 ? "visit" : "visits"
                        }`}
                      class="group flex-1 h-12 flex items-end justify-center focus:outline-none"
                    >
                      <div
                        class={`w-full rounded-t-sm border border-[#1e1714]/70 transition-all ${
                          bar.count > 0
                            ? "bg-qr-pop group-hover:bg-amber-300 group-focus-visible:bg-amber-300"
                            : "bg-[#1e1714]/10"
                        }`}
                        style={{
                          height: `${
                            Math.min(
                              44,
                              Math.max(5, Math.round(bar.heightPx * 0.78)),
                            )
                          }px`,
                        }}
                      />
                    </div>
                  ))}
                </div>
              )
              : (
                <div
                  class="flex items-end justify-between gap-1.5 pt-2 pb-0.5"
                  role="group"
                  aria-label={isSpanish
                    ? `Últimos 7 días: ${weekTotal} visitas registradas`
                    : `Last 7 days: ${weekTotal} recorded visits`}
                >
                  {bars7.map((bar) => (
                    <div
                      key={bar.index}
                      tabIndex={0}
                      role="img"
                      aria-label={isSpanish
                        ? `${bar.dayShort} ${bar.dateShort}: ${bar.count} ${
                          bar.count === 1
                            ? "visita registrada"
                            : "visitas registradas"
                        }`
                        : `${bar.dayShort} ${bar.dateShort}: ${bar.count} recorded ${
                          bar.count === 1 ? "visit" : "visits"
                        }`}
                      class="group relative flex-1 flex flex-col items-center gap-1 focus:outline-none min-w-0"
                    >
                      <span class="px-1 py-0.5 rounded text-[10px] font-mono font-black leading-none border border-transparent text-[#4a3f39] group-hover:bg-amber-200 group-hover:text-[#1e1714] group-hover:border-[#1e1714] group-focus-visible:bg-amber-200 group-focus-visible:text-[#1e1714] group-focus-visible:border-[#1e1714] transition-all">
                        {bar.count}
                      </span>

                      <div class="w-full h-9 flex items-end justify-center">
                        <div
                          class={`w-full max-w-[26px] rounded-t-lg border-2 border-[#1e1714] transition-all ${
                            bar.count > 0
                              ? "bg-qr-pop group-hover:bg-amber-300 group-focus-visible:bg-amber-300"
                              : "bg-[#1e1714]/10"
                          }`}
                          style={{
                            height: `${
                              Math.min(
                                34,
                                Math.max(5, Math.round(bar.heightPx * 0.6)),
                              )
                            }px`,
                          }}
                        />
                      </div>

                      <span
                        class="text-[11px] font-black text-[#1e1714] leading-none"
                        title={`${bar.dayShort}, ${bar.dateShort}`}
                      >
                        {bar.dayInitial}
                      </span>
                    </div>
                  ))}
                </div>
              )}
          </div>

          {/* 1-Row Device Footprint + Copy /r Link Strip */}
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <span class="bg-[#fbf1e4] border-2 border-[#1e1714] px-2.5 py-1 rounded-full text-[11px] font-black text-[#1e1714] truncate max-w-full">
              📱 iOS {analytics.devices?.ios ?? 0} · Android{" "}
              {analytics.devices?.android ?? 0} · {isSpanish ? "PC" : "Desktop"}
              {" "}
              {analytics.devices?.desktop ?? 0}
              {(analytics.devices?.other ?? 0) > 0
                ? ` · +${analytics.devices?.other}`
                : ""}
            </span>

            {qrData && (
              <button
                type="button"
                onClick={copyRedirectLink}
                class="min-h-[32px] px-2.5 rounded-full border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-200 text-[11px] font-black text-[#1e1714] shadow-[0_1.5px_0_#1e1714] active:translate-y-px whitespace-nowrap transition-all shrink-0"
              >
                {isSpanish ? "🔗 Copiar /r" : "🔗 Copy /r"}
              </button>
            )}
          </div>

          {/* Passport Field Report (or 1-line Unlock Strip) */}
          {hasPass
            ? (
              <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-3 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border-2 border-[#1e1714] bg-amber-200 text-[11px] font-black uppercase tracking-wide text-[#1e1714]">
                    🛂 {isSpanish
                      ? "REPORTE DE CAMPO DEL PASAPORTE"
                      : "PASSPORT FIELD REPORT"}
                  </span>
                  {typeof analytics.total_90d === "number" && (
                    <span class="text-xs font-black text-[#4a3f39]">
                      {isSpanish ? "90 días:" : "90d:"}{" "}
                      <span class="font-mono">{analytics.total_90d}</span>
                    </span>
                  )}
                </div>

                {/* Top Cities & Countries */}
                <div class="space-y-1">
                  <p class="text-[11px] font-black uppercase tracking-wider text-[#1e1714]">
                    {isSpanish
                      ? "🌍 Ciudades y países top"
                      : "🌍 Top Cities & Countries"}
                  </p>
                  {topCities.length === 0 && topCountries.length === 0
                    ? (
                      <p class="text-xs font-bold text-[#574c44]">
                        {isSpanish
                          ? "Reuniendo sellos de ciudades conforme llegan los escaneos…"
                          : "Collecting city stamps as scans arrive…"}
                      </p>
                    )
                    : (
                      <div class="flex flex-wrap gap-1.5">
                        {topCities.map((city) => (
                          <span
                            key={`city-${city.name}`}
                            class="bg-[#fffef7] border-2 border-[#1e1714] px-2.5 py-0.5 rounded-full text-xs font-black text-[#1e1714]"
                          >
                            📍 {city.name} · {city.count}
                          </span>
                        ))}
                        {topCountries.map((country) => (
                          <span
                            key={`country-${country.code}`}
                            class="bg-amber-100 border-2 border-[#1e1714] px-2.5 py-0.5 rounded-full text-xs font-black text-[#1e1714]"
                          >
                            🏳️ {country.code} · {country.count}
                          </span>
                        ))}
                      </div>
                    )}
                </div>

                {/* Peak Rush Hour & Browser Split */}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-xl p-2.5 space-y-1.5 min-w-0">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[11px] font-black uppercase tracking-wider text-[#4a3f39]">
                        {isSpanish ? "⏰ Hora pico" : "⏰ Peak Rush Hour"}
                      </span>
                      <span class="text-xs font-black text-[#1e1714]">
                        {peakWindow ?? "—"}
                      </span>
                    </div>
                    <div
                      class="flex items-end gap-[2px] h-5"
                      aria-label={isSpanish
                        ? "Distribución de escaneos en 24 horas"
                        : "24-hour scan distribution"}
                    >
                      {hours24.map((count, h) => (
                        <span
                          key={h}
                          title={`${formatHour12(h)}: ${count}`}
                          class={`flex-1 rounded-sm ${
                            count > 0 ? "bg-qr-pop" : "bg-[#1e1714]/15"
                          }`}
                          style={{
                            height: `${
                              count > 0
                                ? Math.max(
                                  20,
                                  Math.round((count / maxHourCount) * 100),
                                )
                                : 12
                            }%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-xl p-2.5 flex flex-col justify-between min-w-0">
                    <span class="text-[11px] font-black uppercase tracking-wider text-[#4a3f39]">
                      {isSpanish ? "🌐 Navegadores" : "🌐 Browser Split"}
                    </span>
                    <p class="mt-1 text-xs font-black text-[#1e1714] break-words">
                      {browserSummary}
                    </p>
                  </div>
                </div>
              </div>
            )
            : (
              <button
                type="button"
                onClick={() => {
                  haptics.light();
                  openPricingModal();
                }}
                class="w-full min-h-[40px] px-3.5 py-2 rounded-2xl border-2 border-[#1e1714] bg-amber-100 hover:bg-amber-200 text-[#1e1714] text-xs font-black text-left sm:text-center leading-snug shadow-[0_2px_0_#1e1714] transition-all active:translate-y-px"
              >
                {isSpanish
                  ? "🛂 Desbloquea historial de 90 días, ciudades top, hora pico y CSV con el Pasaporte →"
                  : "🛂 Unlock 30/90-day history, top cities, rush hour & CSV export →"}
              </button>
            )}
        </>
      )}
    </section>
  );
}
