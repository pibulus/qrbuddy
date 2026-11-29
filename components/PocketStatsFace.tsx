import { useCallback, useEffect, useState } from "preact/hooks";
import { getApiUrl } from "../utils/api.ts";
import { apiRequest } from "../utils/api-request.ts";
import { haptics } from "../utils/haptics.ts";
import type { QRData } from "../hooks/useQRData.ts";
import {
  extractOwnerTokenFromEditUrl,
  extractShortCodeFromRedirectUrl,
} from "../hooks/useDynamicQR.ts";
import { getSavedItemByShortCode } from "../utils/history.ts";
import { getOwnerToken } from "../utils/token-vault.ts";
import {
  buildSevenDayActivity,
  findPeakHourWindow,
  formatRelativeVisit,
} from "./edit-qr/FieldReportCard.tsx";
import { getClientLocale, type Locale } from "../utils/i18n.ts";

export interface PocketStatsFaceProps {
  url: string;
  editUrl: string;
  isDynamic: boolean;
  isFlipped: boolean;
  onFlipBack: () => void;
  onActivateEditable: () => void;
  lang?: Locale;
}

const SAMPLE_BARS_PCT = [26, 40, 32, 58, 72, 96, 64] as const;
const SAMPLE_DAYS_EN = ["S", "M", "T", "W", "T", "F", "S"] as const;
const SAMPLE_DAYS_ES = ["D", "L", "M", "M", "J", "V", "S"] as const;

export default function PocketStatsFace({
  url,
  editUrl,
  isDynamic,
  isFlipped,
  onFlipBack,
  onActivateEditable,
  lang,
}: PocketStatsFaceProps) {
  const locale = getClientLocale(lang);
  const isSpanish = locale === "es";

  const [resolvedToken, setResolvedToken] = useState<string | null>(() =>
    extractOwnerTokenFromEditUrl(editUrl)
  );
  const [qrDataByToken, setQrDataByToken] = useState<Record<string, QRData>>(
    {},
  );
  const [loading, setLoading] = useState(false);

  const shortCodeFromUrl = extractShortCodeFromRedirectUrl(url);

  useEffect(() => {
    let active = true;
    const direct = extractOwnerTokenFromEditUrl(editUrl);
    if (direct) {
      setResolvedToken(direct);
      return () => {
        active = false;
      };
    }
    if (!shortCodeFromUrl) {
      setResolvedToken(null);
      return () => {
        active = false;
      };
    }
    void (async () => {
      const stored = (await getOwnerToken("qr", shortCodeFromUrl)) ??
        (await getOwnerToken("dynamic", shortCodeFromUrl));
      if (active) {
        setResolvedToken(stored);
      }
    })();
    return () => {
      active = false;
    };
  }, [editUrl, shortCodeFromUrl]);

  const activeToken = extractOwnerTokenFromEditUrl(editUrl) ?? resolvedToken;
  const qrData = activeToken ? (qrDataByToken[activeToken] ?? null) : null;
  const isLive = Boolean(editUrl || activeToken);

  const fetchLiveStats = useCallback(async (token: string) => {
    setLoading(true);
    try {
      const result = await apiRequest<{ data: QRData }>(
        `${getApiUrl()}/get-dynamic-qr?token=${encodeURIComponent(token)}`,
        {},
        isSpanish ? "No se pudo cargar estadísticas" : "Failed to load stats",
      );
      if (result?.data) {
        setQrDataByToken((prev) => ({ ...prev, [token]: result.data }));
      }
    } catch {
      // Keep any cached metrics visible on transient offline / retryable error.
    } finally {
      setLoading(false);
    }
  }, [isSpanish]);

  useEffect(() => {
    if (!isFlipped || !activeToken) return;
    void fetchLiveStats(activeToken);
  }, [isFlipped, activeToken, fetchLiveStats]);

  const effectiveCode = shortCodeFromUrl || qrData?.short_code || "qr";
  const savedItem = effectiveCode !== "qr"
    ? getSavedItemByShortCode(effectiveCode)
    : null;
  const savedLabel = (typeof savedItem?.metadata?.label === "string" &&
    savedItem.metadata.label.trim()) ||
    (typeof qrData?.title === "string" &&
      qrData.title.trim() &&
      qrData.title.trim() !== qrData.destination_url.trim() &&
      qrData.title.trim()) ||
    "";

  const dayLabels = isSpanish ? SAMPLE_DAYS_ES : SAMPLE_DAYS_EN;
  const liveBars7 = buildSevenDayActivity(
    qrData?.analytics?.sparkline,
    Date.now(),
    locale,
  );
  const weekTotal = liveBars7.reduce((sum, b) => sum + b.count, 0);
  const maxLiveCount = Math.max(1, ...liveBars7.map((b) => b.count));
  const lastVisit = formatRelativeVisit(
    qrData?.analytics?.last_scan,
    Date.now(),
    locale,
  );
  const peakWindow = findPeakHourWindow(qrData?.analytics?.hours);
  const topCity = qrData?.analytics?.top_cities?.[0]?.name ?? "";
  const iosCount = qrData?.analytics?.devices?.ios ?? 0;
  const androidCount = qrData?.analytics?.devices?.android ?? 0;

  const baseEditHref = editUrl ||
    (activeToken ? `/edit?token=${encodeURIComponent(activeToken)}` : "/edit");
  const localizedEditUrl = isSpanish && !/[?&]lang=/.test(baseEditHref)
    ? `${baseEditHref}${baseEditHref.includes("?") ? "&" : "?"}lang=es`
    : baseEditHref;

  const isMintingOrArmed = isDynamic && !editUrl;
  const hasRealUrl = Boolean(url.trim()) &&
    !/^(?:WIFI:|BEGIN:VCARD|BEGIN:VEVENT|SMSTO:|mailto:|tel:)/i.test(
      url.trim(),
    );

  return (
    <div class="w-full h-full bg-[#fbf1e4] border-4 border-[#1e1714] rounded-chunky p-3 min-[380px]:p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 shadow-chunky-hover text-[#1e1714] overflow-hidden">
      {/* Row 1: Header */}
      <div class="flex items-center justify-between gap-1.5 min-w-0 shrink-0">
        {isLive
          ? (
            <span
              class={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border-2 border-[#1e1714] text-[10px] sm:text-[11px] font-black truncate max-w-[56%] ${
                qrData && !qrData.is_active ? "bg-amber-200" : "bg-[#9ef0c8]"
              }`}
            >
              <span aria-hidden="true">●</span>
              <span class="truncate">{savedLabel || effectiveCode}</span>
            </span>
          )
          : (
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full border-2 border-[#1e1714] bg-amber-200 text-[10px] sm:text-[11px] font-black uppercase tracking-wide whitespace-nowrap">
              {isSpanish ? "Vista previa" : "Preview · Static"}
            </span>
          )}

        <div class="flex items-center gap-1 shrink-0">
          {isLive && activeToken && (
            <button
              type="button"
              onClick={() => {
                haptics.light();
                void fetchLiveStats(activeToken);
              }}
              aria-label={isSpanish
                ? "Actualizar estadísticas"
                : "Refresh stats"}
              title={isSpanish ? "Actualizar" : "Refresh"}
              class="min-h-[32px] w-8 inline-flex items-center justify-center rounded-full bg-[#fffef7] hover:bg-amber-100 border-2 border-[#1e1714] shadow-[0_1.5px_0_#1e1714] text-xs font-black transition-colors"
            >
              <span class={loading ? "animate-spin inline-block" : ""}>↻</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              haptics.light();
              onFlipBack();
            }}
            aria-label={isSpanish ? "Volver al código QR" : "Flip back to QR"}
            class="min-h-[32px] px-2.5 rounded-full bg-[#fffef7] hover:bg-amber-100 border-2 border-[#1e1714] shadow-[0_1.5px_0_#1e1714] text-xs font-black whitespace-nowrap transition-colors"
          >
            ↻ QR
          </button>
        </div>
      </div>

      {/* Row 2: Compact 3-Col KPI Strip */}
      <div class="grid grid-cols-3 gap-1.5 shrink-0">
        <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-xl px-1.5 py-1 text-center min-w-0">
          <span class="text-[9px] sm:text-[10px] font-black uppercase text-[#574c44] block leading-none">
            {isSpanish ? "Escaneos" : "Scans"}
          </span>
          <span class="font-mono text-xs sm:text-sm font-black text-[#1e1714] mt-0.5 block leading-tight truncate">
            {isLive ? (qrData ? qrData.scan_count : "…") : "148"}
          </span>
        </div>

        <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-xl px-1.5 py-1 text-center min-w-0">
          <span class="text-[9px] sm:text-[10px] font-black uppercase text-[#574c44] block leading-none">
            {isSpanish ? "7 días" : "7 Days"}
          </span>
          <span class="font-mono text-xs sm:text-sm font-black text-[#1e1714] mt-0.5 block leading-tight truncate">
            {isLive ? (qrData ? weekTotal : "…") : "+42"}
          </span>
        </div>

        <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-xl px-1.5 py-1 text-center min-w-0">
          <span class="text-[9px] sm:text-[10px] font-black uppercase text-[#574c44] block leading-none">
            {isLive
              ? (isSpanish ? "Último" : "Last")
              : (isSpanish ? "Pico" : "Rush")}
          </span>
          <span class="font-mono text-xs sm:text-sm font-black text-[#1e1714] mt-0.5 block leading-tight truncate">
            {isLive
              ? (qrData
                ? (qrData.analytics?.last_scan ? lastVisit.relative : "—")
                : "…")
              : "7–9pm"}
          </span>
        </div>
      </div>

      {/* Row 3: 7-Day Activity Spark Bars */}
      <div class="flex-1 min-h-[64px] bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl px-2.5 py-2 flex flex-col justify-between min-w-0">
        <div class="flex items-center justify-between gap-1 text-[10px] font-black text-[#574c44]">
          <span class="uppercase tracking-wider text-[#1e1714] truncate">
            {isLive && qrData && qrData.scan_count === 0
              ? (isSpanish ? "Escanea para probar" : "Scan the QR to test live")
              : (isSpanish ? "Actividad 7d" : "7-Day Activity")}
          </span>
          <span class="shrink-0 whitespace-nowrap">
            {isSpanish ? "Sin cookies" : "No cookies · No IPs"}
          </span>
        </div>

        <div
          class="flex-1 min-h-[36px] flex items-end justify-between gap-1.5 pt-1"
          aria-hidden="true"
        >
          {isLive
            ? liveBars7.map((bar) => {
              const pct = bar.count === 0
                ? 14
                : Math.max(24, Math.round((bar.count / maxLiveCount) * 100));
              const isPeak = bar.count > 0 && bar.count === maxLiveCount;
              return (
                <div
                  key={bar.index}
                  class="flex-1 h-full flex flex-col items-center justify-end gap-0.5 min-w-0"
                >
                  <div class="w-full flex-1 flex items-end justify-center">
                    <div
                      class={`w-full max-w-[22px] rounded-t-md border-2 border-[#1e1714] ${
                        bar.count === 0
                          ? "bg-[#1e1714]/15"
                          : isPeak
                          ? "bg-[var(--qr-theme-accent,#ff6b9d)]"
                          : "bg-[#ffbe0b]"
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span class="text-[9px] font-black text-[#574c44] leading-none">
                    {bar.dayInitial}
                  </span>
                </div>
              );
            })
            : SAMPLE_BARS_PCT.map((pct, i) => (
              <div
                key={i}
                class="flex-1 h-full flex flex-col items-center justify-end gap-0.5 min-w-0"
              >
                <div class="w-full flex-1 flex items-end justify-center">
                  <div
                    class={`w-full max-w-[22px] rounded-t-md border-2 border-[#1e1714] ${
                      i === 5
                        ? "bg-[var(--qr-theme-accent,#ff6b9d)]"
                        : "bg-[#ffbe0b]"
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span class="text-[9px] font-black text-[#574c44] leading-none">
                  {dayLabels[i]}
                </span>
              </div>
            ))}
        </div>
      </div>

      {/* Row 4: 1-Line Footprint Strip */}
      <div class="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-black text-[#4a3f39] shrink-0 min-w-0">
        <span class="truncate">
          {isLive
            ? `📱 iOS ${iosCount} · Android ${androidCount}`
            : "📱 68% iOS · 27% Android"}
        </span>
        <span class="shrink-0 whitespace-nowrap">
          {isLive
            ? (topCity
              ? `📍 ${topCity}`
              : peakWindow
              ? `⏰ ${peakWindow}`
              : isSpanish
              ? "🔒 Sin IPs"
              : "🔒 No IPs")
            : (isSpanish ? "📍 CDMX" : "📍 Melbourne")}
        </span>
      </div>

      {/* Row 5: Payoff CTA */}
      {isLive
        ? (
          <a
            href={localizedEditUrl}
            class="w-full min-h-[36px] sm:min-h-[40px] px-3 rounded-full bg-[#1e1714] hover:bg-[#342823] text-[#fffef7] border-2 border-[#1e1714] inline-flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-black whitespace-nowrap shrink-0 transition-colors"
          >
            {isSpanish
              ? "Editar link y detalles ↗"
              : "Edit link & full stats ↗"}
          </a>
        )
        : (
          <button
            type="button"
            data-activate-editable-stats
            onClick={() => {
              haptics.medium();
              onActivateEditable();
            }}
            class="w-full min-h-[36px] sm:min-h-[40px] px-3 rounded-full bg-[#ffbe0b] hover:bg-[#ffd04a] border-2 border-[#1e1714] shadow-[0_2px_0_#1e1714] active:translate-y-[1px] text-xs sm:text-[13px] font-black text-[#1e1714] whitespace-nowrap truncate shrink-0 transition-colors"
          >
            {isMintingOrArmed && hasRealUrl
              ? (isSpanish ? "Activando…" : "Activating…")
              : (isSpanish
                ? "Rastrear escaneos gratis →"
                : "Track scans free →")}
          </button>
        )}
    </div>
  );
}
