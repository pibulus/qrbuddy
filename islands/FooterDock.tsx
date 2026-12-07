/**
 * FooterDock — the one bottom bar: a single white capsule (About ·
 * Solutions · pink Supporter inset) with the maker line under it on phones
 * and beside it on desktop. One object, one line — never a pile of pills.
 * No divider line: the dock is the page's bottom edge, not a fence across
 * the canvas.
 */
import { useEffect, useRef } from "preact/hooks";
import { openAboutModal } from "./AboutModal.tsx";
import { openPricingModal } from "./PricingModal.tsx";
import { MAKER_URL } from "../utils/constants.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";

type Lang = Locale;

const COPY = {
  en: {
    made: "Made by Pablo",
    solutions: "Uses",
    about: "About",
    privacy: "Privacy",
    terms: "Terms",
    developers: "API",
    tip: "Tip Jar ☕",
    supporter: "Passport",
    links: [
      { href: "/for/menus", label: "Restaurant Menus" },
      { href: "/for/wifi", label: "Wi-Fi Signs" },
      { href: "/for/vcard", label: "Contact Cards" },
      { href: "/for/weddings", label: "Weddings & Photo Drops" },
      { href: "/for/lockers", label: "File & Audio Drops" },
    ],
  },
  es: {
    made: "Hecho por Pablo",
    solutions: "Usos",
    about: "Qué es",
    privacy: "Privacidad",
    terms: "Términos",
    developers: "API",
    tip: "Propina ☕",
    supporter: "Pasaporte",
    links: [
      { href: "/es/menus", label: "Menús de Restaurante" },
      { href: "/es/wifi", label: "Carteles Wi-Fi" },
      { href: "/es/vcard", label: "Tarjetas de Contacto" },
      { href: "/es/bodas", label: "Bodas y Fotos" },
      { href: "/es/archivos", label: "Archivos y Audio" },
    ],
  },
} as const;

// Items sit flat inside the capsule — the capsule owns border + shadow.
// Padding and type flex with the viewport so the dock stays one line down
// to 320px, in both languages.
const ITEM =
  "inline-flex items-center justify-center gap-1 px-[clamp(7px,2.2vw,14px)] min-h-[44px] rounded-full text-[clamp(12px,3.4vw,14px)] font-bold text-black whitespace-nowrap transition-all hover:bg-amber-100 active:scale-95 select-none";

export default function FooterDock({ lang }: { lang?: Lang }) {
  const locale = getClientLocale(lang);
  const t = COPY[locale];
  const solutionsRef = useRef<HTMLDetailsElement>(null);

  // Light-dismiss for the Solutions pop-up: a tap anywhere else, or Escape,
  // folds it back into the dock.
  useEffect(() => {
    const dismiss = (e: Event) => {
      const el = solutionsRef.current;
      if (!el?.open) return;
      const outside = e instanceof KeyboardEvent
        ? e.key === "Escape"
        : !el.contains(e.target as Node);
      if (outside) el.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);

  return (
    <footer class="w-full mt-auto pt-4 sm:pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div class="flex flex-col items-center justify-center gap-2">
        <nav
          class="inline-flex items-center gap-1 p-1 rounded-full border-2 border-[#1e1714] bg-[#fffef7] shadow-chunky"
          aria-label="Site"
        >
          <button type="button" onClick={() => openAboutModal()} class={ITEM}>
            {t.about}
          </button>

          {/* Solutions pops UP from the dock — native details, light-dismissed */}
          <details ref={solutionsRef} class="relative group">
            <summary
              class={`list-none cursor-pointer group-open:bg-amber-100 ${ITEM}`}
            >
              {t.solutions}
              <span
                class="text-xs transition-transform group-open:rotate-180"
                aria-hidden="true"
              >
                ▴
              </span>
            </summary>
            {
              /* Centering lives on this wrapper so pop-in's transform can't
                knock the panel off-axis mid-animation. */
            }
            <div class="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-50">
              <div class="w-64 max-h-[70dvh] overflow-y-auto scrollbar-none bg-qr-cream border-3 border-black rounded-2xl shadow-chunky-hover p-2 flex flex-col origin-bottom animate-pop-in">
                {t.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    class="px-3 min-h-[40px] flex items-center rounded-xl text-xs sm:text-sm font-bold text-[#4a3f39] hover:bg-white hover:text-black transition-colors"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          </details>

          <button
            type="button"
            onClick={openPricingModal}
            class="inline-flex items-center justify-center gap-1.5 px-[clamp(10px,2.6vw,16px)] min-h-[44px] rounded-full border-2 border-[#1e1714] bg-gradient-to-br from-[#ffe28a] via-[#ffd04a] to-[#ffbe0b] text-[#1e1714] text-[clamp(12px,3.4vw,14px)] font-black whitespace-nowrap shadow-[1.5px_1.5px_0_#1e1714] transition-all hover:brightness-105 hover:-translate-y-px active:translate-y-px active:shadow-none"
          >
            {t.supporter}
          </button>
        </nav>

        <div class="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs font-bold text-[#574c44]">
          <a
            href={MAKER_URL}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center py-1 px-0.5 min-h-[32px] whitespace-nowrap underline decoration-1 decoration-[#1e1714]/30 underline-offset-2 transition-colors hover:text-[#1e1714] hover:decoration-[#1e1714]"
          >
            {t.made} 💖
          </a>
          <span aria-hidden="true" class="opacity-40">·</span>
          <a
            href={locale === "es" ? "/privacy?lang=es" : "/privacy"}
            class="inline-flex py-1 px-1.5 min-h-[32px] items-center justify-center whitespace-nowrap underline decoration-1 decoration-[#1e1714]/30 underline-offset-2 transition-colors hover:text-[#1e1714] hover:decoration-[#1e1714]"
          >
            {t.privacy}
          </a>
          <span aria-hidden="true" class="opacity-40">·</span>
          <a
            href={locale === "es" ? "/es/developers" : "/developers"}
            class="inline-flex py-1 px-1.5 min-h-[32px] items-center justify-center whitespace-nowrap underline decoration-1 decoration-[#1e1714]/30 underline-offset-2 transition-colors hover:text-[#1e1714] hover:decoration-[#1e1714]"
          >
            {t.developers}
          </a>
          <span aria-hidden="true" class="opacity-40">·</span>
          <a
            href={locale === "es" ? "/terms?lang=es" : "/terms"}
            class="inline-flex py-1 px-1.5 min-h-[32px] items-center justify-center whitespace-nowrap underline decoration-1 decoration-[#1e1714]/30 underline-offset-2 transition-colors hover:text-[#1e1714] hover:decoration-[#1e1714]"
          >
            {t.terms}
          </a>
        </div>
      </div>
    </footer>
  );
}
