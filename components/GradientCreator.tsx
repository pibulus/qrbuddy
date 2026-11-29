import type { ColorStop, QRStyle } from "../types/qr-types.ts";
import { resolveQRStyle } from "../utils/qr-design.ts";
import { contrastRatio, relativeLuminance } from "../utils/qr-styles.ts";

export const DEFAULT_BG_COLOR = "#FFFEF7";

/** Eight bright, joyful inks for 1-tap custom picks — never clamped into dark brown mud. */
export const QUICK_PICK_COLORS = [
  { name: "Ink", es: "Tinta", color: "#1E1714" },
  { name: "Berry", es: "Fresa", color: "#FF2E93" },
  { name: "Pink", es: "Fucsia", color: "#EC4899" },
  { name: "Coral", es: "Coral", color: "#F97316" },
  { name: "Violet", es: "Violeta", color: "#7C3AED" },
  { name: "Cobalt", es: "Azul", color: "#2563EB" },
  { name: "Ocean", es: "Océano", color: "#0891B2" },
  { name: "Forest", es: "Bosque", color: "#059669" },
] as const;

/** Five calm light paper grounds (+ any custom picker background). */
export const GROUND_SWATCHES = [
  { name: "White Paper", es: "Blanco", color: "#FFFEF7" },
  { name: "Warm Cream", es: "Crema", color: "#FFF8F0" },
  { name: "Blush", es: "Rosa", color: "#FFE4EC" },
  { name: "Peach", es: "Durazno", color: "#FFEDD5" },
  { name: "Mint", es: "Menta", color: "#DCFCE7" },
] as const;

export interface HsvColor {
  h: number;
  s: number;
  v: number;
}

export function normalizeHexInput(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toUpperCase();
    return `#${expanded}`;
  }
  return null;
}

export function hexToHsv(hex: string): HsvColor {
  const norm = normalizeHexInput(hex) ?? "#F97316";
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d > 0) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }

  const s = max === 0 ? 0 : d / max;
  return { h: ((h % 360) + 360) % 360, s, v: max };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  const toByte = (n: number) =>
    Math.max(0, Math.min(255, Math.round((n + m) * 255)))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toByte(r1)}${toByte(g1)}${toByte(b1)}`;
}

/** Keeps print press, center shape, transparentBg and module geometry intact across color edits. */
export function preserveStyleLook(
  initialStyle?: QRStyle | null,
): Partial<QRStyle> {
  const look: Partial<QRStyle> = {};
  if (!initialStyle) return look;
  if (initialStyle.centerShape) look.centerShape = initialStyle.centerShape;
  if (initialStyle.renderMode) look.renderMode = initialStyle.renderMode;
  if (initialStyle.artImage) look.artImage = initialStyle.artImage;
  if (initialStyle.artSample) look.artSample = initialStyle.artSample;
  if (initialStyle.halftoneTone) look.halftoneTone = initialStyle.halftoneTone;
  if (initialStyle.halftoneShape) {
    look.halftoneShape = initialStyle.halftoneShape;
  }
  if (initialStyle.halftoneDetail) {
    look.halftoneDetail = initialStyle.halftoneDetail;
  }
  if (initialStyle.foilDepth) look.foilDepth = initialStyle.foilDepth;
  if (initialStyle.print) look.print = initialStyle.print;
  if (initialStyle.risoInk) look.risoInk = initialStyle.risoInk;
  if (initialStyle.risoStock) look.risoStock = initialStyle.risoStock;
  if (initialStyle.risoRegister) look.risoRegister = initialStyle.risoRegister;
  if (initialStyle.transparentBg !== undefined) {
    look.transparentBg = initialStyle.transparentBg;
  }
  return look;
}

/** Seeds an editable 2-color or solid custom QRStyle from any preset. */
export function seedCustomFromPreset(
  styleKey: string,
  existingCustom?: QRStyle | null,
): QRStyle {
  const base = resolveQRStyle(styleKey, existingCustom);
  const look = preserveStyleLook(existingCustom ?? base);
  const bg = base.background.color ??
    base.background.gradient?.colorStops?.[0]?.color ??
    DEFAULT_BG_COLOR;
  const stops = base.dots.gradient?.colorStops;
  const dotShape = base.dots.shape;
  const eyeShape = base.cornersSquare?.shape;
  const innerShape = base.cornersDot?.shape;

  if (stops && stops.length >= 2) {
    const c1 = stops[0].color;
    const c2 = stops[stops.length - 1].color;
    return {
      ...look,
      renderMode: "classic",
      dots: {
        ...(dotShape ? { shape: dotShape } : {}),
        type: "gradient",
        gradient: {
          type: "linear",
          rotation: Math.PI * 0.75,
          colorStops: [
            { offset: 0, color: c1 },
            { offset: 1, color: c2 },
          ],
        },
      },
      background: { color: bg },
      cornersSquare: {
        ...(eyeShape ? { shape: eyeShape } : {}),
        color: c1,
      },
      cornersDot: {
        ...(innerShape ? { shape: innerShape } : {}),
        color: c2,
      },
    };
  }

  const solid = base.dots.color ?? "#1E1714";
  return {
    ...look,
    renderMode: "classic",
    dots: {
      ...(dotShape ? { shape: dotShape } : {}),
      color: solid,
    },
    background: { color: bg },
    cornersSquare: {
      ...(eyeShape ? { shape: eyeShape } : {}),
      color: solid,
    },
    cornersDot: {
      ...(innerShape ? { shape: innerShape } : {}),
      color: solid,
    },
  };
}

/** Optional 1-tap repair when a user picks an unreadable custom ink/ground combo. */
export function autoFixPaletteContrast(
  stops: readonly ColorStop[],
  bg: string,
): { stops: ColorStop[]; bgColor: string } {
  const normBg = normalizeHexInput(bg) ?? DEFAULT_BG_COLOR;
  const nextBg = relativeLuminance(normBg) < 0.65 ? DEFAULT_BG_COLOR : normBg;
  const fixedStops = stops.map((stop) => {
    const c = normalizeHexInput(stop.color) ?? "#F97316";
    if (contrastRatio(c, nextBg) >= 2.2 && relativeLuminance(c) <= 0.40) {
      return { ...stop, color: c };
    }
    const hsv = hexToHsv(c);
    const sat = hsv.s < 0.12 ? hsv.s : Math.max(hsv.s, 0.72);
    let val = Math.min(hsv.v, 0.85);
    let candidate = c;
    for (let i = 0; i < 24; i++) {
      candidate = hsvToHex(hsv.h, sat, val);
      if (
        contrastRatio(candidate, nextBg) >= 2.5 &&
        relativeLuminance(candidate) <= 0.36
      ) {
        break;
      }
      val = Math.max(0.15, val - 0.03);
    }
    return { ...stop, color: candidate };
  });
  return { stops: fixedStops, bgColor: nextBg };
}
