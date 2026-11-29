import { useSignal } from "@preact/signals";
import { AboutModal } from "./AboutModal.tsx";
import { PricingModal } from "./PricingModal.tsx";
import FooterDock from "./FooterDock.tsx";
import PageTopBar from "../components/PageTopBar.tsx";
import { ExploreDirectory } from "./VerticalStudio.tsx";
import { buildQrSvgString, toSvgDataUrl } from "../utils/qr-vector-svg.ts";
import { getQRThemeStyleVars } from "../utils/qr-styles.ts";

export interface PrintGuideFaqItem {
  q: string;
  a: string;
}

export const PRINT_GUIDE_FAQS: {
  en: PrintGuideFaqItem[];
  es: PrintGuideFaqItem[];
} = {
  en: [
    {
      q: "What is the formula for calculating minimum QR code print size?",
      a: "Distance divided by 10 is a starting estimate, not a guaranteed minimum. At 0.5 meters it suggests 5 cm. Use a larger code for dense content or dim light, then test a printed sample with the intended phones.",
    },
    {
      q: "Why do 'free' QR codes stop working after printing?",
      a: "A static QR image has no expiry of its own, but its destination can disappear. Editable QRs depend on a redirect service and its limits or expiry. Check the provider's terms before printing.",
    },
    {
      q: "Should QR codes be printed from SVG vector files or PNG?",
      a: "SVG scales without pixelation and is useful for print layouts. PNG also works when it has enough pixels for the final print size. Test the actual printed output before a large run.",
    },
  ],
  es: [
    {
      q: "¿Cuál es la fórmula para calcular el tamaño de impresión de un código QR?",
      a: "Dividir la distancia entre 10 da una estimación inicial, no un mínimo garantizado. A 0.5 metros sugiere 5 cm. Usa un código mayor para contenido denso o poca luz y prueba una muestra impresa con los teléfonos previstos.",
    },
    {
      q: "¿Por qué los códigos QR 'gratuitos' dejan de funcionar después de imprimirlos?",
      a: "La imagen de un QR estático no vence por sí sola, pero su destino puede desaparecer. Los QR editables dependen del servicio de redirección y de sus límites o vencimiento. Revisa las condiciones antes de imprimir.",
    },
    {
      q: "¿Debo imprimir en archivo vectorial SVG o en PNG?",
      a: "SVG permite cambiar el tamaño sin pixelación y es útil para diseños impresos. PNG también sirve si tiene suficientes píxeles para el tamaño final. Prueba la impresión antes de una tirada grande.",
    },
  ],
};

interface QrPrintGuideProps {
  isSpanish?: boolean;
}

interface ScenarioPreset {
  label: string;
  distanceMeters: number;
  context: string;
}

export default function QrPrintGuideIsland(
  { isSpanish = false }: QrPrintGuideProps,
) {
  const distance = useSignal<number>(1.0); // meters
  const unit = useSignal<"metric" | "imperial">("metric");
  const selectedPreset = useSignal<string>("poster");
  const locale = isSpanish ? "es" : "en";
  const faqs = PRINT_GUIDE_FAQS[locale];

  const presets: ScenarioPreset[] = isSpanish
    ? [
      {
        label: "Menú de Mesa / Portavasos",
        distanceMeters: 0.5,
        context: "Mesas de restaurante, cafeterías, tarjetas",
      },
      {
        label: "Póster en Pared / Mostrador",
        distanceMeters: 1.2,
        context: "Entradas de tiendas, pizarrones, mostradores",
      },
      {
        label: "Calcomanía en Vitrina / Puerta",
        distanceMeters: 2.5,
        context: "Vitrinas exteriores, puertas de vidrio, viniles",
      },
      {
        label: "Lona Exterior / Espectacular",
        distanceMeters: 8.0,
        context: "Vallas publicitarias, muros y lonas grandes",
      },
    ]
    : [
      {
        label: "Table Menu / Coaster",
        distanceMeters: 0.5,
        context: "Restaurant tables, coffee bars, cards",
      },
      {
        label: "Wall Poster / Counter Stand",
        distanceMeters: 1.2,
        context: "Store entrances, notice boards, checkouts",
      },
      {
        label: "Window Vinyl / Storefront",
        distanceMeters: 2.5,
        context: "Street-facing glass doors and pedestrian signage",
      },
      {
        label: "Outdoor Banner / Billboard",
        distanceMeters: 8.0,
        context: "Event backdrops, transit signs, highway murals",
      },
    ];

  // Standard optical scan ratio formula: Size = Distance / 10
  // For safety with complex dense URLs, recommended size = Distance / 8
  const minWidthCm = (distance.value * 10).toFixed(1);
  const safeWidthCm = (distance.value * 12.5).toFixed(1);
  const minWidthInches = (parseFloat(minWidthCm) / 2.54).toFixed(1);
  const safeWidthInches = (parseFloat(safeWidthCm) / 2.54).toFixed(1);
  const quietZoneMm = (parseFloat(minWidthCm) * 1.5).toFixed(1);
  const specimenSvgDataUrl = toSvgDataUrl(
    buildQrSvgString({
      data: isSpanish
        ? "https://qrbuddy.app/demo/menu?lang=es"
        : "https://qrbuddy.app/demo/menu",
      palette: "matcha",
      caption: isSpanish ? "VER MENÚ" : "VIEW MENU",
    }),
  );

  const applyPreset = (preset: ScenarioPreset, key: string) => {
    selectedPreset.value = key;
    distance.value = preset.distanceMeters;
  };

  return (
    <div
      style={getQRThemeStyleVars("matcha")}
      class="min-h-[100dvh] w-full overflow-x-hidden flex flex-col items-center justify-start px-5 sm:px-6 pb-4 pt-5 sm:pt-10 bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1 relative text-[#1e1714] font-sans selection:bg-[#fde68a] selection:text-[#1e1714]"
    >
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#1e1714] focus:text-[#fffef7] focus:rounded"
      >
        {isSpanish ? "Saltar al contenido principal" : "Skip to main content"}
      </a>

      <main
        id="main-content"
        class="w-full max-w-[600px] space-y-7 sm:space-y-9"
      >
        <PageTopBar lang={locale} />

        {/* Header Hero */}
        <header class="text-center space-y-2.5 px-1 animate-fade-in">
          <div class="flex justify-center">
            <span class="qr-section-eyebrow">
              <span class="qr-section-pip" aria-hidden="true" />
              <span>
                {isSpanish
                  ? "Manual de Campo e Imprenta"
                  : "Pre-Press & Print Field Manual"}
              </span>
            </span>
          </div>
          <h1 class="text-3xl sm:text-5xl font-black text-[#1e1714] tracking-tight leading-[1.12] text-balance">
            {isSpanish
              ? "Cómo Imprimir Códigos QR y Mantenerlos Activos"
              : "How to Print QR Codes That Actually Scan"}
          </h1>
          <p class="text-base sm:text-lg font-bold text-[#343331] max-w-[48ch] mx-auto leading-relaxed text-balance">
            {isSpanish
              ? "Calcula el tamaño mínimo según la distancia y revisa el destino antes de mandar a imprenta."
              : "Size every print by viewing distance and verify contrast, vector format, and link permanence before press."}
          </p>
        </header>

        {/* INTERACTIVE CALCULATOR CARD */}
        <section class="bg-[#fffef7] border-3 border-[#1e1714] rounded-3xl p-5 sm:p-6 shadow-chunky space-y-5">
          <div class="flex items-start justify-between border-b-2 border-[#1e1714] pb-4 flex-wrap gap-3">
            <div class="space-y-0.5">
              <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] text-balance">
                {isSpanish
                  ? "Calculadora de Tamaño Óptico"
                  : "Optical Print Size Calculator"}
              </h2>
              <p class="text-xs font-medium text-[#57524b]">
                {isSpanish
                  ? "Tamaño mínimo y recomendado según la distancia de escaneo."
                  : "Minimum and safe widths based on real scanning distance."}
              </p>
            </div>

            {/* Unit Switcher */}
            <div class="flex border-2 border-[#1e1714] rounded-xl overflow-hidden shadow-[0_2px_0_#1e1714] shrink-0">
              <button
                type="button"
                onClick={() => (unit.value = "metric")}
                class={`px-3 min-h-[36px] text-xs font-black transition-colors ${
                  unit.value === "metric"
                    ? "bg-[#1e1714] text-[#fffef7]"
                    : "bg-[#fffef7] text-[#1e1714] hover:bg-[#fbf1e4]"
                }`}
              >
                {isSpanish ? "Métrico (cm)" : "Metric (cm)"}
              </button>
              <button
                type="button"
                onClick={() => (unit.value = "imperial")}
                class={`px-3 min-h-[36px] text-xs font-black transition-colors ${
                  unit.value === "imperial"
                    ? "bg-[#1e1714] text-[#fffef7]"
                    : "bg-[#fffef7] text-[#1e1714] hover:bg-[#fbf1e4]"
                }`}
              >
                {isSpanish ? "Pulgadas (in)" : "Inches (in)"}
              </button>
            </div>
          </div>

          {/* Preset Buttons */}
          <div class="space-y-2">
            <label class="text-xs font-black uppercase text-[#57524b] tracking-wider">
              {isSpanish ? "Escenario común" : "Common scenario"}
            </label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {presets.map((p, idx) => {
                const key = `preset-${idx}`;
                const isSelected = selectedPreset.value === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(p, key)}
                    class={`text-left p-3.5 rounded-2xl border-2 border-[#1e1714] transition-all space-y-1 shadow-[0_2px_0_#1e1714] ${
                      isSelected
                        ? "bg-[#f8de7e] -translate-y-px"
                        : "bg-[#fbf1e4] hover:bg-[#fffef7]"
                    }`}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-black text-sm text-[#1e1714]">
                        {p.label}
                      </span>
                      <span class="font-mono text-[11px] font-black text-[#4a3f39] shrink-0">
                        {p.distanceMeters}m
                      </span>
                    </div>
                    <div class="text-xs text-[#4a3f39] leading-snug">
                      {p.context}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Distance Slider */}
          <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-4 space-y-2">
            <div class="flex flex-wrap justify-between items-center gap-2 text-sm font-black">
              <span>
                {isSpanish ? "Distancia manual:" : "Scanning distance:"}
              </span>
              <span class="bg-[#f8de7e] border-2 border-[#1e1714] px-2.5 py-0.5 rounded-lg text-[#1e1714] font-black text-xs sm:text-sm">
                {distance.value} {isSpanish ? "metros" : "m"}{" "}
                ({(distance.value * 3.28).toFixed(1)} ft)
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="15.0"
              step="0.1"
              value={distance.value}
              aria-label={isSpanish
                ? "Ajustar distancia de escaneo en metros"
                : "Adjust scanning distance in meters"}
              onInput={(e) => {
                selectedPreset.value = "custom";
                distance.value = parseFloat(
                  (e.target as HTMLInputElement).value,
                );
              }}
              class="w-full accent-[#1e1714] cursor-pointer"
            />
            <div class="flex justify-between text-[11px] font-bold text-[#57524b]">
              <span>
                {isSpanish ? "0.2m (Cerca)" : "0.2m (Hand-held)"}
              </span>
              <span>{isSpanish ? "2.5m (Vitrina)" : "2.5m (Window)"}</span>
              <span>
                {isSpanish ? "15m (Lona)" : "15m (Billboard)"}
              </span>
            </div>
          </div>

          {/* Results Display */}
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-3.5 text-center space-y-1">
              <div class="text-[11px] font-black uppercase text-[#4a3f39]">
                {isSpanish ? "Mínimo Absoluto" : "Minimum Size"}
              </div>
              <div class="text-2xl font-black text-[#1e1714]">
                {unit.value === "metric"
                  ? `${minWidthCm} cm`
                  : `${minWidthInches}″`}
              </div>
              <div class="text-[11px] text-[#57524b] font-medium">
                {isSpanish
                  ? "Regla 10:1 (distancia ÷ 10)"
                  : "10:1 baseline (dist ÷ 10)"}
              </div>
            </div>

            <div class="bg-[#fdf3c7] border-2 border-[#1e1714] rounded-2xl p-3.5 shadow-[0_2px_0_#1e1714] text-center space-y-1">
              <div class="text-[11px] font-black uppercase text-[#1e1714]">
                {isSpanish ? "Tamaño Seguro" : "Recommended Safe"}
              </div>
              <div class="text-2xl font-black text-[#1e1714]">
                {unit.value === "metric"
                  ? `${safeWidthCm} cm`
                  : `${safeWidthInches}″`}
              </div>
              <div class="text-[11px] text-[#4a3f39] font-semibold">
                {isSpanish
                  ? "Para URLs largas y poca luz"
                  : "Dim bars & dense links"}
              </div>
            </div>

            <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-3.5 text-center space-y-1">
              <div class="text-[11px] font-black uppercase text-[#4a3f39]">
                {isSpanish ? "Zona Silenciosa" : "Quiet Margin"}
              </div>
              <div class="text-2xl font-black text-[#1e1714]">
                {unit.value === "metric"
                  ? `≥ ${quietZoneMm} mm`
                  : `≥ ${(parseFloat(quietZoneMm) / 25.4).toFixed(2)}″`}
              </div>
              <div class="text-[11px] text-[#57524b] font-medium">
                {isSpanish
                  ? "Margen limpio de 4 módulos"
                  : "Clean 4-module border"}
              </div>
            </div>
          </div>

          {/* Live Scannable Print Proof Specimen */}
          <div class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-5">
            <div class="relative shrink-0 bg-[#fffef7] border-2 border-dashed border-[#1e1714]/45 rounded-2xl p-3 flex flex-col items-center">
              <img
                src={specimenSvgDataUrl}
                alt={isSpanish
                  ? "Muestra de código QR vectorial listo para imprenta"
                  : "Print-ready vector QR code specimen"}
                width={156}
                height={180}
                class="w-36 sm:w-40 h-auto rounded-xl shadow-[2px_2px_0_#1e1714]"
              />
              <span class="mt-2 px-2.5 py-0.5 rounded-full bg-[#9ef0c8] border border-[#1e1714] font-mono text-[11px] font-black text-[#1e1714] whitespace-nowrap">
                {unit.value === "metric"
                  ? `${safeWidthCm} × ${safeWidthCm} cm`
                  : `${safeWidthInches}″ × ${safeWidthInches}″`}
              </span>
            </div>

            <div class="space-y-2 text-center sm:text-left flex-1">
              <div class="flex justify-center sm:justify-start">
                <span class="qr-section-eyebrow">
                  <span class="qr-section-pip" aria-hidden="true" />
                  <span>
                    {isSpanish
                      ? "Muestra Vectorial Escaneable"
                      : "Live Vector Specimen"}
                  </span>
                </span>
              </div>
              <h3 class="text-base sm:text-lg font-black text-[#1e1714] leading-snug text-balance">
                {isSpanish
                  ? `A ${distance.value}m, imprime a ${
                    unit.value === "metric"
                      ? `${safeWidthCm} cm`
                      : `${safeWidthInches}″`
                  } con ≥ ${quietZoneMm} mm de margen.`
                  : `At ${distance.value}m distance, print at ${
                    unit.value === "metric"
                      ? `${safeWidthCm} cm`
                      : `${safeWidthInches}″`
                  } with ≥ ${quietZoneMm} mm margin.`}
              </h3>
              <p class="text-xs font-medium text-[#4a3f39] leading-relaxed">
                {isSpanish
                  ? "Escanea la muestra con la cámara o abre el demo del menú para probar la página real y sus estadísticas."
                  : "Point a phone camera at this specimen or open the live menu demo to inspect both sides."}
              </p>
              <div class="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <a
                  href={isSpanish ? "/demo/menu?lang=es" : "/demo/menu"}
                  class="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full border-2 border-[#1e1714] bg-[#f8de7e] text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] hover:-translate-y-px transition-transform"
                >
                  {isSpanish ? "Ver menú demo ↗" : "Open menu demo ↗"}
                </a>
                <a
                  href={isSpanish ? "/es/menus" : "/for/menus"}
                  class="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full border-2 border-[#1e1714] bg-[#fffef7] text-xs font-black text-[#1e1714] hover:bg-[#fffef7]/80 transition-colors"
                >
                  {isSpanish ? "Crear QR de menú →" : "Create menu QR →"}
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: STATIC VS REDIRECT NOTE */}
        <section class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-3xl p-5 sm:p-6 shadow-chunky space-y-4">
          <div class="space-y-1.5">
            <span class="qr-section-eyebrow">
              <span class="qr-section-pip" aria-hidden="true" />
              <span>
                {isSpanish
                  ? "Estáticos vs. Redirecciones"
                  : "Static vs. Redirects"}
              </span>
            </span>
            <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] tracking-tight text-balance">
              {isSpanish
                ? "Por Qué un QR Impreso Deja de Funcionar"
                : "Why a Printed QR Can Stop Working"}
            </h2>
            <p class="text-xs sm:text-sm font-medium text-[#4a3f39] leading-relaxed">
              {isSpanish
                ? "Un QR estático graba el destino directo en los cuadritos y nunca depende de un servidor intermedio. Un QR editable sí pasa por un servicio de redirección."
                : "A static QR encodes its destination directly into the squares and never relies on a redirect server. An editable QR routes through whoever hosts that short link."}
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl p-4 space-y-1.5">
              <div class="font-black text-sm text-[#1e1714]">
                {isSpanish ? "Antes de imprimir" : "Check Before Printing"}
              </div>
              <ul class="text-xs text-[#4a3f39] space-y-1 list-disc list-inside">
                <li>
                  {isSpanish
                    ? "Si escanea a un link corto ajeno, revisa vigencia y límites."
                    : "Scan the proof first to confirm if it goes direct or via a shortener."}
                </li>
                <li>
                  {isSpanish
                    ? "Para enlaces fijos (Wi-Fi, carta estable), usa siempre estático."
                    : "Use Static QRs for permanent URLs, Wi-Fi cards, and vCards."}
                </li>
              </ul>
            </div>

            <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl p-4 space-y-1.5">
              <div class="font-black text-sm text-[#1e1714]">
                {isSpanish ? "En QRBuddy" : "How QRBuddy Handles Both"}
              </div>
              <ul class="text-xs text-[#4a3f39] space-y-1 list-disc list-inside">
                <li>
                  {isSpanish
                    ? "Estáticos locales gratis y sin caducidad; 5 editables incluidos."
                    : "Unlimited free Static QRs locally + 5 permanent free editable links."}
                </li>
                <li>
                  {isSpanish
                    ? "Pasaporte (~$32 USD/año): 100 editables, 500 MB y sin cobro automático."
                    : "Optional ~$32/yr Passport expands to 100 links with zero auto-renew."}
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* SECTION 3: 5 GOLDEN RULES OF QR PRINTING */}
        <section class="bg-[#fffef7] border-3 border-[#1e1714] rounded-3xl p-5 sm:p-6 shadow-chunky space-y-4">
          <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] tracking-tight text-balance">
            {isSpanish
              ? "Las 5 Reglas de Oro para Imprenta"
              : "The 5 Rules of Clean QR Printing"}
          </h2>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="border-2 border-[#1e1714] rounded-2xl p-4 bg-[#fbf1e4] space-y-1.5">
              <div class="font-black text-sm text-[#1e1714] flex items-center gap-2">
                <span class="bg-[#1e1714] text-[#fffef7] w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0">
                  1
                </span>
                <span>
                  {isSpanish
                    ? "Tinta Oscura en Fondo Claro"
                    : "Dark Ink on Light Paper"}
                </span>
              </div>
              <p class="text-xs text-[#4a3f39] leading-relaxed">
                {isSpanish
                  ? "Evita códigos claros sobre papel blanco o negros sobre madera oscura."
                  : "Phone cameras need crisp luminance contrast. Avoid pale ink on white or dark-on-dark wood."}
              </p>
            </div>

            <div class="border-2 border-[#1e1714] rounded-2xl p-4 bg-[#fbf1e4] space-y-1.5">
              <div class="font-black text-sm text-[#1e1714] flex items-center gap-2">
                <span class="bg-[#1e1714] text-[#fffef7] w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0">
                  2
                </span>
                <span>
                  {isSpanish
                    ? "Respeta la Zona Silenciosa"
                    : "Keep a 4-Module Quiet Margin"}
                </span>
              </div>
              <p class="text-xs text-[#4a3f39] leading-relaxed">
                {isSpanish
                  ? "Deja un margen limpio de al menos 4 módulos alrededor; sin él fallan las esquinas."
                  : "Leave a clean empty border equal to 4 dots around every side so corner targets lock fast."}
              </p>
            </div>

            <div class="border-2 border-[#1e1714] rounded-2xl p-4 bg-[#fbf1e4] space-y-1.5">
              <div class="font-black text-sm text-[#1e1714] flex items-center gap-2">
                <span class="bg-[#1e1714] text-[#fffef7] w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0">
                  3
                </span>
                <span>
                  {isSpanish
                    ? "Exporta en SVG para Imprimir"
                    : "Export Vector SVG for Press"}
                </span>
              </div>
              <p class="text-xs text-[#4a3f39] leading-relaxed">
                {isSpanish
                  ? "SVG escala sin pixelación en carteles o folletos; usa PNG de 3000px cuando pidan mapa de bits."
                  : "SVG scales cleanly from coasters to banners without blur; use 3000px PNG for raster layouts."}
              </p>
            </div>

            <div class="border-2 border-[#1e1714] rounded-2xl p-4 bg-[#fbf1e4] space-y-1.5">
              <div class="font-black text-sm text-[#1e1714] flex items-center gap-2">
                <span class="bg-[#1e1714] text-[#fffef7] w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0">
                  4
                </span>
                <span>
                  {isSpanish
                    ? "Cuida el Margen del Logo"
                    : "Leave Room Around Logos"}
                </span>
              </div>
              <p class="text-xs text-[#4a3f39] leading-relaxed">
                {isSpanish
                  ? "QRBuddy usa corrección nivel Q (y H con logotipo), pero un logo gigante reduce el margen."
                  : "QRBuddy raises Reed-Solomon recovery to Level H with a center logo, so small emblems stay reliable."}
              </p>
            </div>
          </div>

          <div class="border-2 border-[#1e1714] rounded-2xl p-4 bg-[#fbf1e4] space-y-1.5">
            <div class="font-black text-sm text-[#1e1714] flex items-center gap-2">
              <span class="bg-[#1e1714] text-[#fffef7] w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0">
                5
              </span>
              <span>
                {isSpanish
                  ? "Prueba Física en Papel Real"
                  : "Run a Live Paper Proof First"}
              </span>
            </div>
            <p class="text-xs text-[#4a3f39] leading-relaxed">
              {isSpanish
                ? "Antes de encargar 10,000 copias, imprime una prueba en tamaño final y escanéala con iPhone y Android a la distancia prevista."
                : "Before ordering 10,000 copies, print one proof at 100% scale and test with both iPhone and Android under real room light."}
            </p>
          </div>
        </section>

        {/* PRINT FAQ (matches structured FAQPage JSON-LD) */}
        <section class="bg-[#fffef7] border-3 border-[#1e1714] rounded-2xl p-5 sm:p-6 shadow-chunky space-y-3.5">
          <h2 class="text-lg sm:text-xl font-black text-[#1e1714] text-balance">
            {isSpanish ? "Preguntas Frecuentes de Impresión" : "Printing FAQ"}
          </h2>
          <div class="space-y-2.5 text-xs sm:text-sm">
            {faqs.map((item) => (
              <details
                key={item.q}
                class="group border-2 border-[#1e1714]/20 rounded-xl p-3.5 bg-[#fbf1e4]/60 open:bg-[#fffef7] open:border-[#1e1714] transition-colors"
              >
                <summary class="font-bold cursor-pointer text-[#1e1714] flex items-center justify-between gap-3 list-none select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1e1714] rounded-md">
                  <span>{item.q}</span>
                  <span
                    aria-hidden="true"
                    class="text-[#6f6158] group-open:rotate-180 transition-transform text-xs shrink-0"
                  >
                    ▾
                  </span>
                </summary>
                <p class="mt-2 text-[#4a3f39] leading-relaxed pl-0.5">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* BOTTOM CTA */}
        <section class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-3xl p-5 sm:p-6 shadow-chunky text-center space-y-3">
          <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] text-balance">
            {isSpanish
              ? "Genera Códigos QR Listos para Imprenta"
              : "Make Print-Ready Vector & Static QR Codes"}
          </h2>
          <p class="text-xs sm:text-sm font-medium text-[#4a3f39] max-w-[44ch] mx-auto text-balance">
            {isSpanish
              ? "Exporta SVG vectorial gratis o crea 5 enlaces editables sin suscripciones mensuales."
              : "Export Vector SVG free forever or start with 5 editable redirects without monthly fees."}
          </p>
          <div class="pt-1">
            <a
              href={isSpanish ? "/es" : "/"}
              class="qr-pitch-cta !w-auto px-6"
            >
              {isSpanish ? "Abrir Estudio QR →" : "Open QR Studio →"}
            </a>
          </div>
        </section>

        <ExploreDirectory
          lang={locale}
          currentPath={isSpanish ? "/es/guia/impresion" : "/guide/printing"}
        />
      </main>

      <FooterDock lang={locale} />

      {/* Modals */}
      <PricingModal lang={locale} />
      <AboutModal lang={locale} />
    </div>
  );
}
