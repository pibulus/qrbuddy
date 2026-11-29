import { getClientLocale, type Locale } from "../../utils/i18n.ts";

interface PasswordUnlockProps {
  pinDigits: string[];
  onKeypadPress: (key: string) => void;
  useManualPassword: boolean;
  manualPassword: string;
  onManualPasswordChange: (value: string) => void;
  onToggleMode: () => void;
  onCancel: () => void;
  lang?: Locale;
}

/** PIN keypad or manual-password field for unlocking a locked locker, plus
 * the "use keyboard instead"/"cancel" footer. Shared by the upload and
 * download action panels in BucketQR. */
export default function PasswordUnlock({
  pinDigits,
  onKeypadPress,
  useManualPassword,
  manualPassword,
  onManualPasswordChange,
  onToggleMode,
  onCancel,
  lang,
}: PasswordUnlockProps) {
  const isSpanish = getClientLocale(lang) === "es";
  return (
    <div class="space-y-4">
      {!useManualPassword && (
        <div class="space-y-3">
          <p class="sr-only" role="status" aria-live="polite">
            {isSpanish
              ? `${
                pinDigits.filter(Boolean).length
              } de ${pinDigits.length} dígitos ingresados`
              : `${
                pinDigits.filter(Boolean).length
              } of ${pinDigits.length} digits entered`}
          </p>
          <div class="flex justify-center gap-3" aria-hidden="true">
            {pinDigits.map((digit, index) => (
              <div
                key={`pin-${index}`}
                class="w-12 h-13 bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl flex items-center justify-center text-2xl font-black text-[#1e1714] shadow-[0_2px_0_#1e1714]"
              >
                {digit ? "•" : ""}
              </div>
            ))}
          </div>
          <div
            class="grid grid-cols-3 gap-2"
            role="group"
            aria-label={isSpanish ? "Teclado de PIN" : "PIN keypad"}
          >
            {[
              "1",
              "2",
              "3",
              "4",
              "5",
              "6",
              "7",
              "8",
              "9",
              "clear",
              "0",
              "back",
            ].map(
              (key) => (
                <button
                  key={`keypad-${key}`}
                  type="button"
                  class={`min-h-[46px] rounded-2xl text-base font-black border-2 transition active:translate-y-px ${
                    key === "clear" || key === "back"
                      ? "border-[#1e1714]/30 bg-[#fbf1e4] text-[#4a3f39] hover:border-[#1e1714]"
                      : "border-[#1e1714] bg-[#fffef7] text-[#1e1714] shadow-[0_2px_0_#1e1714] hover:bg-amber-100"
                  }`}
                  onClick={() => onKeypadPress(String(key))}
                  aria-label={key === "back"
                    ? (isSpanish ? "Borrar último dígito" : "Delete last digit")
                    : undefined}
                >
                  {key === "clear"
                    ? (isSpanish ? "Borrar" : "Clear")
                    : key === "back"
                    ? "⌫"
                    : key}
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {useManualPassword && (
        <input
          type="password"
          value={manualPassword}
          onInput={(e) =>
            onManualPasswordChange((e.target as HTMLInputElement).value)}
          placeholder={isSpanish ? "Ingresa la contraseña" : "Enter password"}
          aria-label={isSpanish
            ? "Contraseña del casillero"
            : "Locker password"}
          class="w-full px-4 py-2.5 bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl text-base font-bold text-[#1e1714] focus:outline-none focus:shadow-[0_2px_0_#1e1714,0_0_0_3px_rgba(255,190,11,0.35)] transition-[box-shadow]"
        />
      )}

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="min-h-[40px] rounded-xl border-2 border-[#1e1714]/25 bg-[#fffef7] text-xs font-black text-[#4a3f39] hover:border-[#1e1714] hover:text-[#1e1714] transition-colors"
          onClick={onToggleMode}
        >
          {useManualPassword
            ? (isSpanish ? "Usar teclado PIN" : "Use keypad")
            : (isSpanish ? "Usar teclado" : "Use keyboard")}
        </button>
        <button
          type="button"
          class="min-h-[40px] rounded-xl border-2 border-[#1e1714]/25 bg-[#fffef7] text-xs font-black text-[#4a3f39] hover:border-[#1e1714] hover:text-[#1e1714] transition-colors"
          onClick={onCancel}
        >
          {isSpanish ? "Cancelar" : "Cancel"}
        </button>
      </div>
    </div>
  );
}
