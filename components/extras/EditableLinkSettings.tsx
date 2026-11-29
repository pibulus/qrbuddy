import { Signal } from "@preact/signals";
import { useEffect, useState } from "preact/hooks";
import { haptics } from "../../utils/haptics.ts";
import { addToast } from "../../islands/ToastManager.tsx";
import { looksLikeUrl } from "../../utils/url.ts";
import { isPlusLibraryEnabled } from "../../utils/auth.ts";
import { fetchLibraryQuota, LibraryQuota } from "../../utils/library.ts";
import { getOrCreatePassport, QRBuddyPassport } from "../../utils/passport.ts";
import { getClientLocale, type Locale } from "../../utils/i18n.ts";

interface EditableLinkSettingsProps {
  editUrl: Signal<string>;
  /** Optional direct URL signal so users can enter a destination link inline in Behavior. */
  url?: Signal<string>;
  /** The URL currently in the main input — what the editable QR will wrap. */
  pendingUrl: string;
  isCreating?: boolean;
  onCreate?: () => void;
  isSequential?: boolean;
  sequentialUrls?: string[];
  randomSequence?: boolean;
  dailySpins?: number | null;
  lang?: Locale;
}

export default function EditableLinkSettings({
  editUrl,
  url,
  pendingUrl,
  isSequential,
  sequentialUrls,
  randomSequence = false,
  dailySpins = null,
  lang,
}: EditableLinkSettingsProps) {
  const isSpanish = getClientLocale(lang) === "es";
  const [libraryEnabled] = useState(() => isPlusLibraryEnabled());
  const [passport, setPassport] = useState<QRBuddyPassport | null>(null);
  const [quota, setQuota] = useState<LibraryQuota | null>(null);

  useEffect(() => {
    if (!libraryEnabled) return;

    let mounted = true;
    const p = getOrCreatePassport();
    setPassport(p);

    fetchLibraryQuota().then((q) => {
      if (mounted) setQuota(q);
    }).catch(() => {});

    const onPassport = () => {
      if (!mounted) return;
      const updated = getOrCreatePassport();
      setPassport(updated);
      fetchLibraryQuota().then((q) => {
        if (mounted) setQuota(q);
      }).catch(() => {});
    };

    globalThis.addEventListener("qrb-passport-changed", onPassport);
    globalThis.addEventListener("qrb-passport-synced", onPassport);

    return () => {
      mounted = false;
      globalThis.removeEventListener("qrb-passport-changed", onPassport);
      globalThis.removeEventListener("qrb-passport-synced", onPassport);
    };
  }, [libraryEnabled]);

  const hasContent = pendingUrl.trim() !== "";
  const validSeqCount = isSequential && sequentialUrls
    ? sequentialUrls.filter((u) => looksLikeUrl(u)).length
    : 0;
  const hasSequentialRoutes = validSeqCount >= 2;
  // Editable QRs wrap links only — WiFi/vCard/text payloads stay static.
  const hasLink = isSequential
    ? hasSequentialRoutes
    : hasContent && looksLikeUrl(pendingUrl);

  const isOverQuota = libraryEnabled && quota && !quota.can_create;

  return (
    <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl p-3.5 space-y-2.5 animate-slide-down shadow-[2px_2px_0_#1e1714]">
      {!editUrl.value && (
        <div class="space-y-2.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-base shrink-0">✨</span>
              <span class="font-black text-xs text-[#1e1714] truncate">
                {isSequential
                  ? (hasSequentialRoutes
                    ? (randomSequence
                      ? (isSpanish
                        ? `Ruleta con ${validSeqCount} links${
                          dailySpins ? ` (${dailySpins}/día)` : ""
                        }`
                        : `Roulette with ${validSeqCount} links${
                          dailySpins ? ` (${dailySpins}/day)` : ""
                        }`)
                      : (isSpanish
                        ? `Envuelve ${validSeqCount} links rotativos`
                        : `Wraps ${validSeqCount} rotating links`))
                    : (isSpanish
                      ? `Agrega ${
                        validSeqCount === 1
                          ? "un link más"
                          : "al menos dos links"
                      } arriba`
                      : `Add ${
                        validSeqCount === 1 ? "one more" : "at least two"
                      } valid links above`))
                  : hasLink
                  ? (isSpanish
                    ? `Apunta a ${pendingUrl}`
                    : `Wraps ${pendingUrl}`)
                  : (isSpanish ? "Link de destino" : "Destination link")}
              </span>
            </div>

            {libraryEnabled && (
              <button
                type="button"
                onClick={() =>
                  globalThis.dispatchEvent(new CustomEvent("qrb-open-library"))}
                class="px-2.5 py-1 text-[11px] font-black rounded-full border border-[#1e1714] bg-[var(--qr-theme-tint,#fce7f3)] hover:bg-[var(--qr-theme-tint-strong,#fbcfe8)] active:scale-95 transition-transform shrink-0 whitespace-nowrap"
              >
                {passport?.avatarEmoji || "🦎"} {quota
                  ? `${quota.used_count}/${quota.total_allowed}`
                  : (isSpanish ? "Biblioteca" : "Library")} ↗
              </button>
            )}
          </div>

          {!isSequential && !hasLink && url && (
            <input
              type="url"
              value={url.value}
              onInput={(e) => {
                url.value = (e.target as HTMLInputElement).value;
              }}
              placeholder={isSpanish
                ? "https://sitio-destino.com"
                : "https://destination-url.com"}
              aria-label={isSpanish ? "Link de destino" : "Destination URL"}
              class="w-full min-h-[42px] px-3 py-1.5 text-base sm:text-sm font-bold text-[#1e1714] bg-[#fffef7] border-2 border-[#1e1714] rounded-xl focus:border-[#1e1714] focus:shadow-[0_2px_0_#1e1714,0_0_0_3px_rgba(255,190,11,0.35)] focus:outline-none transition-[border-color,box-shadow]"
            />
          )}

          {isOverQuota && (
            <p class="text-xs font-black text-[#4a3f39]">
              {isSpanish
                ? `Límite gratis alcanzado (${quota?.used_count}/${quota?.total_allowed})`
                : `Free limit reached (${quota?.used_count}/${quota?.total_allowed})`}
            </p>
          )}
        </div>
      )}
      {editUrl.value && (
        <div class="space-y-2 animate-slide-down">
          <div class="flex items-center justify-between gap-2">
            <p class="text-xs font-black text-[#1e1714]">
              ✨ {isSpanish ? "¡QR editable activo!" : "Editable QR active!"}
            </p>
            <a
              href={`mailto:?subject=${
                encodeURIComponent(
                  isSpanish
                    ? "Tu link de edición de QRBuddy"
                    : "Your QRBuddy edit link",
                )
              }&body=${
                encodeURIComponent(
                  isSpanish
                    ? `Guarda este link — es tu llave para editar tu QR cuando quieras.\n\n${editUrl.value}`
                    : `Keep this safe — it's the only way to edit your QR later.\n\n${editUrl.value}`,
                )
              }`}
              class="text-[11px] font-bold text-[#1e1714] underline decoration-[#1e1714]/45 underline-offset-2 hover:decoration-[#1e1714]"
              onClick={() => haptics.light()}
            >
              {isSpanish ? "📧 Enviar por correo" : "📧 Email key"}
            </a>
          </div>
          <div class="flex gap-2">
            <input
              type="text"
              value={editUrl.value}
              readOnly
              class="flex-1 min-h-[40px] px-3 py-1.5 bg-[#fffef7] border-2 border-[#1e1714] rounded-xl text-xs font-mono"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(editUrl.value);
                  haptics.success();
                  addToast(
                    isSpanish
                      ? "¡Link de edición copiado! 📋"
                      : "Edit link copied",
                  );
                } catch {
                  haptics.error();
                  addToast(
                    isSpanish
                      ? "No se pudo copiar al portapapeles"
                      : "Couldn't reach the clipboard",
                    3000,
                  );
                }
              }}
              class="min-h-[40px] px-3.5 py-1.5 bg-[var(--qr-theme-cta-bg,#f9a8d4)] hover:bg-[var(--qr-theme-cta-hover,#f472b6)] text-[#1e1714] border-2 border-[#1e1714] rounded-xl font-black text-xs shadow-[2px_2px_0_#1e1714] hover:-translate-y-0.5 transition-transform whitespace-nowrap"
            >
              {isSpanish ? "Copiar" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
