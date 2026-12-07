import { useEffect, useState } from "preact/hooks";
import { haptics } from "../utils/haptics.ts";
import { decryptText, EncryptedPayload } from "../utils/crypto.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import {
  DEFAULT_NOTE_STYLE,
  type NoteStyleConfig,
  parseNoteStyle,
} from "../utils/note-styles.ts";

interface NoteCardProps {
  code: string;
  content: string;
  openedLabel: string;
  unbranded?: boolean;
  noteStyle?: NoteStyleConfig;
  lang?: Locale;
}

function tryParseEncrypted(raw: string): EncryptedPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed && parsed.isEncrypted && parsed.ciphertext && parsed.iv &&
      parsed.salt
    ) {
      return parsed as EncryptedPayload;
    }
  } catch {
    // Plaintext string
  }
  return null;
}

export default function NoteCard({
  code,
  content: initialContent,
  openedLabel,
  unbranded = false,
  noteStyle,
  lang,
}: NoteCardProps) {
  const isSpanish = getClientLocale(lang) === "es";
  const style = parseNoteStyle(noteStyle ?? DEFAULT_NOTE_STYLE);
  const [copied, setCopied] = useState(false);
  const [encryptedPayload] = useState<EncryptedPayload | null>(() =>
    tryParseEncrypted(initialContent)
  );
  const [decryptedText, setDecryptedText] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState("");
  const [decryptError, setDecryptError] = useState<string | null>(null);

  useEffect(() => {
    if (!encryptedPayload) {
      setDecryptedText(initialContent);
      return;
    }

    // Check if key is in URL hash: #key=... or #...
    const hash = globalThis.location?.hash?.replace(/^#/, "") || "";
    const keyMatch = hash.match(/key=([^&]+)/) || [null, hash];
    const key = keyMatch[1]?.trim();

    if (key) {
      decryptText(encryptedPayload, key)
        .then((text) => {
          setDecryptedText(text);
        })
        .catch(() => {
          setDecryptError(
            isSpanish
              ? "Esa clave no corresponde a esta nota"
              : "That key does not match this note",
          );
        });
    }
  }, [encryptedPayload, initialContent]);

  const handleManualDecrypt = async (e: Event) => {
    e.preventDefault();
    if (!encryptedPayload || !manualKey.trim()) return;

    try {
      setDecryptError(null);
      const text = await decryptText(encryptedPayload, manualKey.trim());
      setDecryptedText(text);
      haptics.success();
    } catch {
      setDecryptError(
        isSpanish
          ? "Clave incorrecta. No se pudo descifrar."
          : "Incorrect passkey. Could not decrypt.",
      );
      haptics.error();
    }
  };

  const displayText = decryptedText || "";
  const charCount = displayText.trim().length;
  const isShort = charCount <= 60;
  const isMedium = charCount > 60 && charCount <= 200;

  const handleCopy = async () => {
    if (!displayText) return;
    try {
      await navigator.clipboard.writeText(displayText);
      setCopied(true);
      haptics.success();
      setTimeout(() => setCopied(false), 2500);
    } catch {
      haptics.error();
    }
  };

  const headerClass = style.header === "ticket"
    ? "border-b-2 border-dashed border-[#1e1714] bg-[#ffe28a] px-4 py-3 flex items-center justify-between gap-3"
    : style.header === "minimal"
    ? "border-b border-[#1e1714]/12 bg-[#fffef7] px-5 py-2.5 flex items-center justify-between gap-3"
    : "border-b-3 border-[#1e1714] bg-[#fbf1e4] px-4 py-3 flex items-center justify-between gap-3";

  const headerIcon = encryptedPayload
    ? (decryptedText ? "🔓" : "🔒")
    : style.header === "ticket"
    ? "🎟️"
    : style.header === "minimal"
    ? null
    : "💌";

  const renderNoteText = () => {
    if (style.text === "letter") {
      return (
        <div
          class="w-full max-w-[44ch] text-left text-lg sm:text-[1.35rem] leading-[1.7] text-[#1e1714] whitespace-pre-wrap break-words py-2"
          style={{
            fontFamily:
              'Georgia, "Iowan Old Style", "Palatino Linotype", serif',
          }}
        >
          {displayText}
        </div>
      );
    }
    if (style.text === "typewriter") {
      return (
        <pre class="w-full whitespace-pre-wrap break-words font-mono text-sm sm:text-base leading-relaxed text-[#1e1714] text-left pl-3.5 border-l-2 border-[#1e1714]/25 py-1">
          {displayText}
        </pre>
      );
    }
    if (isShort) {
      return (
        <p class="text-3xl sm:text-5xl font-black leading-tight text-center break-words text-[#1e1714] tracking-tight py-4">
          {displayText}
        </p>
      );
    }
    if (isMedium) {
      return (
        <p class="text-xl sm:text-2xl font-black leading-snug break-words text-[#1e1714] text-left py-2">
          {displayText}
        </p>
      );
    }
    return (
      <pre class="w-full whitespace-pre-wrap break-words font-mono text-base sm:text-lg leading-relaxed text-[#1e1714] text-left">
        {displayText}
      </pre>
    );
  };

  return (
    <>
      <article class="w-full max-w-lg animate-fade-in space-y-4">
        {/* Main Message Card */}
        <section
          data-note-header={style.header}
          data-note-text={style.text}
          class="border-4 border-[#1e1714] bg-[#fffef7] rounded-3xl shadow-chunky overflow-hidden transition-all"
        >
          {/* Modular Card Header Strip */}
          <div class={headerClass}>
            <div
              class={`inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide ${
                style.header === "minimal" ? "text-[#6e6058]" : "text-[#1e1714]"
              }`}
            >
              {headerIcon && <span>{headerIcon}</span>}
              <span>
                {encryptedPayload
                  ? decryptedText
                    ? (isSpanish ? "Nota privada" : "Private note")
                    : (isSpanish ? "Nota con clave" : "Locked note")
                  : (isSpanish ? "Nota" : "Note")}
              </span>
            </div>
            {decryptedText
              ? (
                <button
                  type="button"
                  onClick={handleCopy}
                  class={`min-h-[34px] px-3 py-1 rounded-xl border font-bold text-xs transition-colors flex items-center gap-1.5 shadow-[0_1px_0_rgba(30,23,20,0.08)] active:translate-y-px whitespace-nowrap ${
                    copied
                      ? "border-emerald-700/40 bg-emerald-100 text-emerald-950"
                      : "border-[#1e1714]/25 hover:border-[#1e1714]/60 bg-[#fffef7] text-[#1e1714] hover:bg-[#fef3c7]"
                  }`}
                  title={isSpanish
                    ? "Copiar mensaje al portapapeles"
                    : "Copy message to clipboard"}
                >
                  <span>{copied ? "✓" : "📋"}</span>
                  <span>
                    {copied
                      ? (isSpanish ? "¡Copiado!" : "Copied!")
                      : (isSpanish ? "Copiar" : "Copy")}
                  </span>
                </button>
              )
              : (
                <span class="text-xs font-mono text-[#6e6058] font-bold">
                  #{code}
                </span>
              )}
          </div>

          {/* Dynamic Text Body or Passkey Prompt */}
          <div class="p-6 sm:p-8 bg-[#fffef7] min-h-[180px] flex items-center justify-center">
            {encryptedPayload && !decryptedText
              ? (
                <form
                  onSubmit={handleManualDecrypt}
                  class="w-full max-w-sm space-y-3 text-center"
                >
                  <div class="text-4xl mb-1">🔒</div>
                  <h1 class="font-black text-[#1e1714] text-lg">
                    {isSpanish ? "Nota con clave" : "Locked note"}
                  </h1>
                  <p class="text-xs font-semibold text-[#6e6058]">
                    {isSpanish
                      ? "Ingresa la clave para leerla."
                      : "Enter the passkey to read."}
                  </p>
                  <input
                    type="text"
                    value={manualKey}
                    onInput={(e) =>
                      setManualKey((e.target as HTMLInputElement).value)}
                    placeholder={isSpanish
                      ? "Ingresa la clave o pega el #key"
                      : "Enter passkey or paste #key"}
                    class="w-full text-center font-mono text-base sm:text-sm px-3.5 py-2.5 bg-[#fffef7] rounded-2xl border-2 border-[#1e1714] focus:outline-none focus:shadow-[0_2px_0_#1e1714,0_0_0_3px_rgba(255,190,11,0.35)] transition-[box-shadow]"
                  />
                  {decryptError && (
                    <p class="text-xs font-bold text-amber-800 animate-shake">
                      {decryptError}
                    </p>
                  )}
                  <button
                    type="submit"
                    class="qr-pitch-cta"
                  >
                    {isSpanish ? "Abrir nota" : "Unlock note"}
                  </button>
                </form>
              )
              : renderNoteText()}
          </div>
        </section>

        {/* Quiet Metadata Line */}
        <footer class="text-center pt-0.5">
          <p class="text-xs font-mono font-bold text-[#6e6058]">
            {isSpanish ? "Abierta" : "Opened"} {openedLabel} · #{code}
          </p>
        </footer>
      </article>

      {/* Subtle QRBuddy corner mark */}
      {!unbranded && (
        <a
          href={isSpanish
            ? "/es?utm_source=text_card&utm_medium=note"
            : "/?utm_source=text_card&utm_medium=note"}
          class="fixed bottom-4 right-4 sm:bottom-5 sm:right-6 z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-[#1e1714]/25 bg-[#fffef7]/85 backdrop-blur-sm text-[11px] font-black text-[#4a3f39] hover:text-[#1e1714] hover:border-[#1e1714]/60 hover:bg-[#fffef7] transition-all opacity-80 hover:opacity-100"
          aria-label="QRBuddy.app"
        >
          <svg
            width="13"
            height="13"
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
          <span>QRBuddy</span>
        </a>
      )}
    </>
  );
}
