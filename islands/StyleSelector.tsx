import { Signal, useSignal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { seedCustomFromPreset } from "../components/GradientCreator.tsx";
import type { QRStyle } from "../types/qr-types.ts";
import { haptics } from "../utils/haptics.ts";
import { getHistory } from "../utils/history.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import { sounds } from "../utils/sounds.ts";

interface StyleSelectorProps {
  style?: Signal<string>;
  customStyle?: Signal<QRStyle | null>;
  isHidden?: Signal<boolean>;
  lang?: Locale;
  variant?: "theme" | "saved";
}

export const STYLE_DISPLAY = {
  sunset: {
    name: "Sunset",
    nameEs: "Atardecer",
    colors: ["#F97316", "#FF69B4", "#9370DB"],
  },
  blush: {
    name: "Rose",
    nameEs: "Rosa",
    colors: ["#F43F5E", "#EC4899", "#DB2777"],
  },
  pool: {
    name: "Ocean",
    nameEs: "Océano",
    colors: ["#0EA5E9", "#0891B2", "#0D9488"],
  },
  matcha: {
    name: "Forest",
    nameEs: "Bosque",
    colors: ["#15803D", "#059669", "#0F766E"],
  },
  grape: {
    name: "Lavender",
    nameEs: "Lavanda",
    colors: ["#6366F1", "#8B5CF6", "#EC4899"],
  },
  noir: {
    name: "Classic",
    nameEs: "Clásico",
    colors: ["#1E1714", "#FFFEF7"],
  },
};

const LEGACY_STYLE_DISPLAY: Record<
  string,
  { name: string; nameEs: string; colors: string[] }
> = {
  vapor: {
    name: "Vaporwave",
    nameEs: "Vaporwave",
    colors: ["#6D28D9", "#9333EA", "#DB2777"],
  },
  brutalist: {
    name: "Brutal",
    nameEs: "Brutal",
    colors: ["#1e1714", "#FFE94A"],
  },
  candy: {
    name: "Candy",
    nameEs: "Dulce",
    colors: ["#FF2E93", "#7C3AED", "#0891B2"],
  },
  terminal: {
    name: "Matrix",
    nameEs: "Matrix",
    colors: ["#00FF41", "#0A0A0A"],
  },
};

const ARCHETYPE_KEYS = Object.keys(
  STYLE_DISPLAY,
) as (keyof typeof STYLE_DISPLAY)[];

/** Top-right theme pill (6 lush presets + link to inline custom colors) and top-left Saved codes trigger. */
export default function StyleSelector(
  { style, customStyle, isHidden, lang, variant = "theme" }: StyleSelectorProps,
) {
  const isSpanish = getClientLocale(lang) === "es";
  const isOpen = useSignal(false);
  const savedCount = useSignal(0);
  const isVaultOpen = useSignal(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (variant !== "saved") return;
    const syncCount = () => {
      savedCount.value = getHistory().length;
    };
    const syncVisibility = (event: Event) => {
      const open = Boolean(
        (event as CustomEvent<{ open?: boolean }>).detail?.open,
      );
      isVaultOpen.value = open;
    };
    syncCount();
    const g = globalThis as typeof globalThis & {
      __qrbHydrated?: boolean;
      __qrbEarlyAction?: { kind: "tab" | "vault"; tab?: string } | null;
    };
    g.__qrbHydrated = true;
    if (g.__qrbEarlyAction?.kind === "vault") {
      g.__qrbEarlyAction = null;
      isVaultOpen.value = true;
      globalThis.dispatchEvent(new CustomEvent("qrb-open-vault"));
    }
    globalThis.addEventListener("history-updated", syncCount);
    globalThis.addEventListener("qrb-vault-visibility", syncVisibility);
    return () => {
      globalThis.removeEventListener("history-updated", syncCount);
      globalThis.removeEventListener("qrb-vault-visibility", syncVisibility);
    };
  }, [variant]);

  useEffect(() => {
    if (!isOpen.value || variant === "saved") return;
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") isOpen.value = false;
        return;
      }
      if (!rootRef.current?.contains(event.target as Node)) {
        isOpen.value = false;
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [isOpen.value, variant]);

  if (isHidden?.value) return null;

  if (variant === "saved") {
    return (
      <div ref={rootRef} class="relative">
        <button
          type="button"
          data-qrb-open-vault="1"
          onClick={() => {
            isVaultOpen.value = true;
            haptics.light();
            globalThis.dispatchEvent(new CustomEvent("qrb-open-vault"));
          }}
          aria-expanded={isVaultOpen.value}
          aria-haspopup="dialog"
          aria-label={isSpanish
            ? `Códigos guardados${
              savedCount.value > 0 ? ` (${savedCount.value})` : ""
            }`
            : `Saved codes${
              savedCount.value > 0 ? ` (${savedCount.value})` : ""
            }`}
          class="relative inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 min-h-[44px] bg-[#fffef7] border-2 border-[#1e1714] rounded-full text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] transition-[transform,box-shadow] duration-[70ms] hover:-translate-y-px hover:shadow-[0_3px_0_#1e1714] active:translate-y-[2px] active:shadow-none"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="shrink-0"
          >
            <path d="M12 3a9 9 0 1 1-6.36 2.64M3 3v5h5M12 7v5l3 2" />
          </svg>
          <span class="hidden sm:inline whitespace-nowrap">
            {isSpanish ? "Guardados" : "Saved"}
          </span>
          {savedCount.value > 0 && (
            <span class="px-1.5 py-0.5 rounded-full bg-[#f7ecdc] border border-[#1e1714]/40 text-[10px] font-black leading-none tabular-nums max-[379px]:absolute max-[379px]:-top-1.5 max-[379px]:-right-1.5 max-[379px]:bg-[#fffef7] max-[379px]:border-2 max-[379px]:border-[#1e1714]">
              {savedCount.value > 99 ? "99+" : savedCount.value}
            </span>
          )}
        </button>
      </div>
    );
  }

  const styleValue = style?.value ?? "sunset";

  const customStops = customStyle?.value?.dots &&
      "gradient" in customStyle.value.dots &&
      customStyle.value.dots.gradient?.colorStops
    ? customStyle.value.dots.gradient.colorStops.map((s) => s.color)
    : customStyle?.value?.dots?.color
    ? [customStyle.value.dots.color, customStyle.value.dots.color]
    : ["#F97316", "#FF69B4"];

  const currentStyleInfo = styleValue === "custom"
    ? { name: "Custom", nameEs: "Propio", colors: customStops }
    : STYLE_DISPLAY[styleValue as keyof typeof STYLE_DISPLAY] ??
      LEGACY_STYLE_DISPLAY[styleValue] ??
      STYLE_DISPLAY.sunset;

  const currentStyleName = isSpanish
    ? (currentStyleInfo.nameEs ?? currentStyleInfo.name)
    : currentStyleInfo.name;

  const gradientFor = (colors: readonly string[], key?: string) => {
    if (
      (key === "noir" || key === "terminal" || key === "brutalist") &&
      colors.length === 2
    ) {
      return `linear-gradient(135deg, ${colors[0]} 0%, ${colors[0]} 52%, ${
        colors[1]
      } 52%, ${colors[1]} 100%)`;
    }
    return `linear-gradient(135deg, ${colors.join(", ")})`;
  };

  const pick = (key: keyof typeof STYLE_DISPLAY) => {
    if (style) style.value = key;
    if (customStyle?.value?.risoInk && customStyle.value.risoInk !== "auto") {
      customStyle.value = { ...customStyle.value, risoInk: "auto" };
    }
    sounds.gradientShimmer(ARCHETYPE_KEYS.indexOf(key));
    haptics.light();
    isOpen.value = false;
  };

  return (
    <div ref={rootRef} class="relative">
      <button
        type="button"
        onClick={() => {
          isOpen.value = !isOpen.value;
          haptics.light();
        }}
        aria-expanded={isOpen.value}
        aria-haspopup="menu"
        aria-label={isSpanish
          ? `Tema: ${currentStyleName}`
          : `Theme: ${currentStyleName}`}
        class="inline-flex items-center gap-2 px-3 min-h-[44px] bg-[#fffef7] border-2 border-[#1e1714] rounded-full text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] transition-[transform,box-shadow] duration-[70ms] hover:-translate-y-px hover:shadow-[0_3px_0_#1e1714] active:translate-y-[2px] active:shadow-none"
      >
        <span
          class="w-4 h-4 rounded-full border-2 border-[#1e1714] shrink-0"
          style={{
            background: gradientFor(currentStyleInfo.colors, styleValue),
          }}
        />
        <span class="hidden sm:inline whitespace-nowrap">
          {currentStyleName}
        </span>
        <span aria-hidden="true" class="text-[10px] opacity-60">▾</span>
      </button>

      {isOpen.value && (
        <div
          role="menu"
          aria-label={isSpanish ? "Temas" : "Themes"}
          class="absolute right-0 top-[calc(100%+8px)] w-[252px] p-2 rounded-2xl border-2 border-[#1e1714] bg-[#fbf1e4] shadow-[0_6px_0_#1e1714] z-[60] animate-pop-in"
        >
          <div class="grid grid-cols-3 gap-1.5">
            {ARCHETYPE_KEYS.map((key) => {
              const info = STYLE_DISPLAY[key as keyof typeof STYLE_DISPLAY];
              const active = styleValue === key;
              const name = isSpanish ? (info.nameEs ?? info.name) : info.name;
              return (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  aria-current={active ? "true" : undefined}
                  onClick={() => pick(key)}
                  class={`min-h-[64px] rounded-xl border-2 px-1 py-1.5 flex flex-col items-center gap-1 text-[10px] font-black ${
                    active
                      ? "border-[#1e1714] bg-[#fffef7] shadow-[0_2px_0_#1e1714]"
                      : "border-[#1e1714]/20 bg-[#fffef7]/60 hover:border-[#1e1714]"
                  }`}
                >
                  <span
                    class="w-6 h-6 rounded-full border-2 border-[#1e1714]"
                    style={{ background: gradientFor(info.colors, key) }}
                  />
                  <span class="truncate w-full text-center">{name}</span>
                </button>
              );
            })}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                isOpen.value = false;
                if (customStyle && style && style.value !== "custom") {
                  customStyle.value = seedCustomFromPreset(
                    style.value,
                    customStyle.value,
                  );
                  style.value = "custom";
                }
                sounds.click();
                globalThis.dispatchEvent(new CustomEvent("qr-edit-label"));
              }}
              class={`col-span-3 min-h-[42px] rounded-xl border-2 px-3 flex items-center justify-center gap-1.5 text-xs font-black transition-all ${
                styleValue === "custom"
                  ? "border-[#1e1714] bg-[#ffbe0b] text-[#1e1714] shadow-[0_2px_0_#1e1714]"
                  : "border-[#1e1714] bg-[#fffef7] text-[#1e1714] shadow-[0_1.5px_0_#1e1714] hover:bg-[#ffbe0b]"
              }`}
            >
              <span class="truncate">
                {isSpanish ? "Colores propios…" : "Custom colors…"}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
