export type NoteHeaderStyle = "ribbon" | "ticket" | "minimal";
export type NoteTextStyle = "poster" | "letter" | "typewriter";

export interface NoteStyleConfig {
  header: NoteHeaderStyle;
  text: NoteTextStyle;
}

export const DEFAULT_NOTE_STYLE: NoteStyleConfig = {
  header: "ribbon",
  text: "poster",
};

export const NOTE_HEADER_STYLES: readonly {
  id: NoteHeaderStyle;
  en: string;
  es: string;
}[] = [
  { id: "ribbon", en: "Classic", es: "Clásico" },
  { id: "ticket", en: "Ticket", es: "Boleto" },
  { id: "minimal", en: "Clean", es: "Limpio" },
];

export const NOTE_TEXT_STYLES: readonly {
  id: NoteTextStyle;
  en: string;
  es: string;
}[] = [
  { id: "poster", en: "Bold", es: "Cartel" },
  { id: "letter", en: "Editorial", es: "Carta" },
  { id: "typewriter", en: "Typewriter", es: "Máquina" },
];

const VALID_HEADERS = new Set<string>(NOTE_HEADER_STYLES.map((s) => s.id));
const VALID_TEXTS = new Set<string>(NOTE_TEXT_STYLES.map((s) => s.id));

export function parseNoteStyle(
  raw?: {
    h?: string | null;
    t?: string | null;
    header?: string | null;
    text?: string | null;
  } | null,
): NoteStyleConfig {
  const headerRaw = (raw?.h ?? raw?.header ?? "").trim().toLowerCase();
  const textRaw = (raw?.t ?? raw?.text ?? "").trim().toLowerCase();
  return {
    header: VALID_HEADERS.has(headerRaw)
      ? (headerRaw as NoteHeaderStyle)
      : DEFAULT_NOTE_STYLE.header,
    text: VALID_TEXTS.has(textRaw)
      ? (textRaw as NoteTextStyle)
      : DEFAULT_NOTE_STYLE.text,
  };
}

/**
 * Appends compact `?h=...&t=...` params to a hosted `/note/<code>` URL only
 * when non-default options are chosen, keeping default QR URLs short.
 */
export function appendNoteStyleParams(
  noteUrl: string,
  style?: NoteStyleConfig | null,
): string {
  const parsed = parseNoteStyle(style);
  const params = new URLSearchParams();
  if (parsed.header !== DEFAULT_NOTE_STYLE.header) {
    params.set("h", parsed.header);
  }
  if (parsed.text !== DEFAULT_NOTE_STYLE.text) {
    params.set("t", parsed.text);
  }
  const qs = params.toString();
  if (!qs) return noteUrl;
  return `${noteUrl}${noteUrl.includes("?") ? "&" : "?"}${qs}`;
}
