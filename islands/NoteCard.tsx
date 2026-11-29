import { useEffect, useState } from "preact/hooks";
import { haptics } from "../utils/haptics.ts";
import { decryptText, EncryptedPayload } from "../utils/crypto.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import {
  getShareFooterPillCopy,
  SHARE_FOOTER_PILL_CLASS,
} from "./FileSlideshow.tsx";

interface NoteCardProps {
  code: string;
  content: string;
  openedLabel: string;
  unbranded?: boolean;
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
  lang,
}: NoteCardProps) {
  const isSpanish = getClientLocale(lang) === "es";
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

  return (
    <article class="w-full max-w-lg animate-fade-in space-y-4">
      {/* Main Message Card */}
      <section class="border-4 border-[#1e1714] bg-[#fffef7] rounded-3xl shadow-chunky overflow-hidden transition-all">
        {/* Unified Card Header Strip */}
        <div class="border-b-3 border-[#1e1714] bg-[#fbf1e4] px-4 py-3 flex items-center justify-between gap-3">
          <div class="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#1e1714]">
            <span>
              {encryptedPayload ? (decryptedText ? "🔓" : "🔒") : "💌"}
            </span>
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
                class={`min-h-[36px] px-3 py-1 rounded-xl border-2 border-[#1e1714] font-black text-xs transition-all flex items-center gap-1.5 shadow-[0_1.5px_0_#1e1714] active:translate-y-0.5 whitespace-nowrap ${
                  copied
                    ? "bg-emerald-200 text-emerald-950"
                    : "bg-[#fffef7] text-[#1e1714] hover:bg-amber-200"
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
            : isShort
            ? (
              <p class="text-3xl sm:text-5xl font-black leading-tight text-center break-words text-[#1e1714] tracking-tight py-4">
                {displayText}
              </p>
            )
            : isMedium
            ? (
              <p class="text-xl sm:text-2xl font-black leading-snug break-words text-[#1e1714] text-left py-2">
                {displayText}
              </p>
            )
            : (
              <pre class="w-full whitespace-pre-wrap break-words font-mono text-base sm:text-lg leading-relaxed text-[#1e1714] text-left">
              {displayText}
              </pre>
            )}
        </div>
      </section>

      {/* Centered Footer */}
      <footer class="text-center space-y-3 pt-1">
        <p class="text-xs font-mono font-bold text-[#6e6058]">
          {isSpanish ? "Abierta" : "Opened"} {openedLabel} · #{code}
        </p>
        {!unbranded && (
          <div>
            <a
              href={isSpanish
                ? "/es?utm_source=text_card&utm_medium=note"
                : "/?utm_source=text_card&utm_medium=note"}
              class={SHARE_FOOTER_PILL_CLASS}
            >
              {getShareFooterPillCopy(lang)}
            </a>
          </div>
        )}
      </footer>
    </article>
  );
}
