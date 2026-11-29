import { TEXT_CARD_THEMES } from "../../utils/bucket-qr-themes.ts";
import type { BucketContentMetadata } from "../../types/bucket-types.ts";
import { getClientLocale, type Locale } from "../../utils/i18n.ts";

interface BucketContentDisplayProps {
  contentType: string | null;
  contentMetadata: BucketContentMetadata | null;
  style: string;
  isPasswordProtected: boolean;
  hasUnlockInput: boolean;
  previewUrl: string | null;
  previewMime: string;
  bucketFileGlyph: string;
  bucketFileKind: string;
  bucketFileSizeLabel: string | null;
  lang?: Locale;
}

/** What's currently sitting in a non-empty locker: text card, title/desc
 * metadata, and file/media preview. Rendered only when the bucket has
 * content — the isEmpty gate lives in the parent. */
export default function BucketContentDisplay({
  contentType,
  contentMetadata,
  style,
  isPasswordProtected,
  hasUnlockInput,
  previewUrl,
  previewMime,
  bucketFileGlyph,
  bucketFileKind,
  bucketFileSizeLabel,
  lang,
}: BucketContentDisplayProps) {
  const isSpanish = getClientLocale(lang) === "es";
  return (
    <>
      {/* Metadata Display (Title, Desc, Creator) */}
      {contentMetadata &&
        (contentMetadata.title || contentMetadata.description ||
          contentMetadata.creator) &&
        (
          <div class="text-center space-y-1.5 animate-slide-down">
            {typeof contentMetadata.title === "string" &&
              contentMetadata.title && (
              <h2 class="text-xl sm:text-2xl font-black text-[#1e1714] leading-tight">
                {contentMetadata.title}
              </h2>
            )}
            {typeof contentMetadata.creator === "string" &&
              contentMetadata.creator && (
              <p class="text-xs font-black text-[#6e6058] uppercase tracking-wide">
                {isSpanish ? "Por" : "By"} {contentMetadata.creator}
              </p>
            )}
            {typeof contentMetadata.description === "string" &&
              contentMetadata.description && (
              <p class="text-sm sm:text-base text-[#4a3f39] max-w-md mx-auto leading-relaxed">
                {contentMetadata.description}
              </p>
            )}
          </div>
        )}

      {/* Media Preview */}
      <div class="space-y-4">
        {/* Text Preview */}
        {contentType === "text" && contentMetadata?.content && (
          <div
            class={`border-3 border-[#1e1714] rounded-3xl p-5 shadow-chunky relative overflow-hidden ${
              TEXT_CARD_THEMES[style]?.card ?? "bg-[#fffef7]"
            }`}
          >
            <div
              class={`absolute top-0 left-0 w-full h-2 ${
                TEXT_CARD_THEMES[style]?.bar ?? "bg-[#efe9dc]"
              }`}
            />
            <div
              class={`font-mono text-lg md:text-xl whitespace-pre-wrap break-words leading-relaxed ${
                TEXT_CARD_THEMES[style]?.text ?? "text-[#4a3f39]"
              }`}
            >
              {(!isPasswordProtected ||
                  (isPasswordProtected && hasUnlockInput))
                ? (
                  contentMetadata.content
                )
                : (
                  <div class="text-center py-8 opacity-50">
                    <span class="text-4xl block mb-2">🔒</span>
                    {isSpanish ? "Mensaje oculto" : "Hidden Message"}
                  </div>
                )}
            </div>
          </div>
        )}

        {/* File Preview (Image/Audio/Video) */}
        {contentType === "file" && (
          <div class="space-y-4">
            {/* If metadata is redacted (null), show generic locked state */}
            {!contentMetadata && !previewUrl && (
              <div class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-3xl p-6 text-center shadow-chunky space-y-2">
                <span class="text-4xl block">🔒</span>
                <h2 class="text-lg font-black text-[#1e1714]">
                  {isSpanish ? "Archivo protegido" : "Protected file"}
                </h2>
                <p class="text-xs font-bold text-[#574c44]">
                  {isSpanish
                    ? "Ingresa la clave para ver y descargar."
                    : "Enter the code to view and download."}
                </p>
              </div>
            )}

            {/* Inline media preview (open lockers only — non-destructive) */}
            {previewUrl && (
              <div class="bg-[#fffef7] border-3 border-[#1e1714] rounded-3xl p-3 shadow-chunky animate-scale-in">
                {previewMime.startsWith("image/") && (
                  <img
                    src={previewUrl}
                    alt={contentMetadata?.filename ??
                      (isSpanish ? "Imagen compartida" : "Shared image")}
                    class="w-full max-h-[70vh] object-contain rounded-2xl"
                  />
                )}
                {previewMime.startsWith("video/") && (
                  <video
                    controls
                    src={previewUrl}
                    class="w-full max-h-[70vh] rounded-2xl bg-black"
                  />
                )}
                {previewMime.startsWith("audio/") && (
                  <div class="p-3 text-center space-y-2.5">
                    <span class="text-4xl block">🎵</span>
                    <audio controls src={previewUrl} class="w-full" />
                  </div>
                )}
                {contentMetadata?.filename && (
                  <p class="text-xs font-bold text-[#5c4f47] text-center mt-2 truncate">
                    {contentMetadata.filename}
                  </p>
                )}
              </div>
            )}

            {/* File Info Card - shows file details without destructive preview */}
            {contentMetadata && !previewUrl && (
              <div class="bg-[#fffef7] border-3 border-[#1e1714] rounded-3xl p-5 shadow-chunky text-center space-y-1.5">
                <span class="text-4xl block mb-1">{bucketFileGlyph}</span>
                <p class="font-black text-base sm:text-lg text-[#1e1714] break-words">
                  {contentMetadata.filename}
                </p>
                <p class="text-xs font-bold text-[#5c4f47]">
                  {bucketFileKind}
                  {bucketFileSizeLabel ? ` · ${bucketFileSizeLabel}` : ""}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
