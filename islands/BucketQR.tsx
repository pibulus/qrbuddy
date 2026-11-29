import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { useBucketStatus } from "../hooks/useBucketStatus.ts";
import { useLockerUnlock } from "../hooks/useLockerUnlock.ts";
import { fetchWithTimeout, getAuthHeaders } from "../utils/api.ts";
import { apiRequestFormDataWithProgress } from "../utils/api-request.ts";
import {
  formatFileSize,
  MAX_FILE_SIZE,
  SUPPORTER_MAX_FILE_SIZE,
  validateFile,
} from "../utils/file-validation.ts";
import { haptics } from "../utils/haptics.ts";
import { resolveQRStyle } from "../utils/qr-design.ts";
import { buildQrSvgString, toSvgDataUrl } from "../utils/qr-vector-svg.ts";
import { uploadViaR2 } from "../utils/r2-upload.ts";
import { getSupporterPass } from "../utils/supporter-pass.ts";
import { getOwnerToken, removeOwnerToken } from "../utils/token-vault.ts";
import type { BucketContentMetadata } from "../types/bucket-types.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import BucketContentDisplay from "../components/bucket-qr/BucketContentDisplay.tsx";
import PasswordUnlock from "../components/bucket-qr/PasswordUnlock.tsx";
import { addToast } from "./ToastManager.tsx";

// Repeated chunky-CTA button idioms — used 3x, 3x, and 2x below.
const BTN_PRIMARY_UPLOAD = "qr-pitch-cta";
const BTN_PRIMARY_DOWNLOAD = "qr-pitch-cta";
const BTN_SECONDARY =
  "w-full min-h-[48px] py-2.5 bg-[#fffef7] text-[#1e1714] font-black rounded-2xl border-2 border-[#1e1714] shadow-chunky hover:bg-amber-50 transition disabled:opacity-50";

interface BucketQRProps {
  bucketUrl: string;
  bucketCode: string;
  style: string;
  isEmpty: boolean;
  contentType: string | null;
  contentMetadata: BucketContentMetadata | null;
  isPasswordProtected: boolean;
  isReusable: boolean;
  deleteOnDownload: boolean;
  apiUrl: string;
  lang?: Locale;
}

// Known English validation messages -> Spanish. Server-sent errors pass
// through untouched; only client-side throws are mapped here.
function localizeValidationError(message: string, isSpanish: boolean): string {
  if (!isSpanish) return message;
  const tooLarge = message.match(/^File too large \(max (\d+)MB\)$/);
  if (tooLarge) return `Archivo demasiado grande (máx. ${tooLarge[1]} MB)`;
  if (message === "Filename contains invalid characters.") {
    return "El nombre del archivo tiene caracteres no válidos.";
  }
  const blockedExt = message.match(/^File type '(\.[^']+)' is not allowed/);
  if (blockedExt) {
    return `El tipo de archivo '${
      blockedExt[1]
    }' no está permitido por seguridad. Los archivos ejecutables están bloqueados.`;
  }
  if (message === "This file type is not allowed for security reasons.") {
    return "Este tipo de archivo no está permitido por seguridad.";
  }
  return message;
}

export default function BucketQR({
  bucketUrl,
  bucketCode,
  style,
  isEmpty: initialIsEmpty,
  contentType: initialContentType,
  contentMetadata: initialContentMetadata,
  isPasswordProtected,
  isReusable,
  deleteOnDownload,
  apiUrl,
  lang,
}: BucketQRProps) {
  const isSpanish = getClientLocale(lang) === "es";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    isEmpty,
    setIsEmpty,
    contentType,
    setContentType,
    contentMetadata,
    setContentMetadata,
    refreshBucketStatus,
  } = useBucketStatus(bucketCode, apiUrl, {
    isEmpty: initialIsEmpty,
    contentType: initialContentType,
    contentMetadata: initialContentMetadata,
  });

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState("");
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [showShareQr, setShowShareQr] = useState(false);

  // Revoke the preview object URL when it's replaced or on unmount.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Shared PIN/password unlock state — used by upload, download, and preview.
  const {
    showPasswordInput,
    setShowPasswordInput,
    useManualPassword,
    manualPassword,
    setManualPassword,
    pinDigits,
    handleKeypadPress,
    pinValue,
    unlockPassword,
    hasUnlockInput,
    toggleManualPassword,
    resetUnlock,
  } = useLockerUnlock();

  const uploadStatusText = uploadProgress >= 99
    ? (isSpanish ? "Procesando..." : "Processing...")
    : (isSpanish ? "Subiendo..." : "Uploading...");
  const bucketFileKindKey = contentMetadata?.mimetype?.startsWith("image/")
    ? "image"
    : contentMetadata?.mimetype?.startsWith("audio/")
    ? "audio"
    : contentMetadata?.mimetype?.startsWith("video/")
    ? "video"
    : contentMetadata?.mimetype?.includes("pdf")
    ? "pdf"
    : "file";
  const FILE_KIND_LABELS = {
    image: { en: "Image", es: "Imagen" },
    audio: { en: "Audio", es: "Audio" },
    video: { en: "Video", es: "Video" },
    pdf: { en: "PDF", es: "PDF" },
    file: { en: "File", es: "Archivo" },
  } as const;
  const bucketFileKind = FILE_KIND_LABELS[bucketFileKindKey][
    isSpanish ? "es" : "en"
  ];
  const previewLabel = isSpanish
    ? `👁️ Vista previa: ${bucketFileKind.toLowerCase()}`
    : `👁️ Preview ${bucketFileKind}`;
  const bucketFileGlyph = contentMetadata?.mimetype?.startsWith("image/")
    ? "🖼️"
    : contentMetadata?.mimetype?.startsWith("audio/")
    ? "🎵"
    : contentMetadata?.mimetype?.startsWith("video/")
    ? "🎬"
    : contentMetadata?.mimetype?.includes("pdf")
    ? "📕"
    : contentMetadata?.mimetype?.includes("zip") ||
        contentMetadata?.mimetype?.includes("archive")
    ? "📦"
    : "📄";
  const bucketFileSizeLabel = typeof contentMetadata?.size === "number"
    ? formatFileSize(contentMetadata.size)
    : null;
  const isMediaFile = Boolean(
    contentMetadata?.mimetype?.startsWith("image/") ||
      contentMetadata?.mimetype?.startsWith("audio/") ||
      contentMetadata?.mimetype?.startsWith("video/"),
  );
  // Preview is only offered when downloading is non-destructive: open
  // (keep-file) lockers. Ping-pong and one-shot lockers would consume the
  // content just to show it. PIN-locked buckets redact metadata, so the
  // media check happens against the response Content-Type instead.
  const canPreview = contentType === "file" && isReusable &&
    !deleteOnDownload && !isEmpty &&
    (isMediaFile || (isPasswordProtected && !contentMetadata));

  // Share-locker QR: zero-DOM vector geometry, same source as every other surface.
  const lockerQrSvg = useMemo(() => {
    const s = resolveQRStyle(style);
    return toSvgDataUrl(buildQrSvgString({
      data: bucketUrl,
      size: 500,
      errorCorrectionLevel: "Q",
      c1: s.dots.color ?? s.dots.gradient?.colorStops[0]?.color,
      c2: s.dots.color ?? s.dots.gradient?.colorStops.at(-1)?.color,
      bg: s.background.color ?? s.background.gradient?.colorStops[0]?.color,
      dotsGradient: s.dots.gradient,
      backgroundGradient: s.background.gradient,
      eyeGradient: s.cornersSquare?.gradient ?? s.dots.gradient,
      eyeColor: s.cornersSquare?.color ?? s.dots.color,
      dotShape: s.dots.shape,
      cornerSquareShape: s.cornersSquare?.shape,
    }));
  }, [bucketUrl, style]);

  // Hide owner_token from URL if present
  useEffect(() => {
    if (typeof globalThis.window !== "undefined") {
      const url = new URL(globalThis.window.location.href);
      if (url.searchParams.has("owner_token")) {
        url.searchParams.delete("owner_token");
        globalThis.window.history.replaceState({}, "", url.toString());
      }
    }
  }, []);

  // Handle file upload
  const handleUpload = async (file?: File, text?: string, link?: string) => {
    try {
      setIsUploading(true);
      setUploadProgress(0);
      setError("");
      haptics.medium();

      // The creator has an owner token in local storage. Scanned locker guests
      // can still upload to an empty locker without that token.
      const ownerToken = await getOwnerToken("bucket", bucketCode);
      const uploadUrl = new URL(`${apiUrl}/upload-to-bucket`);
      uploadUrl.searchParams.set("bucket_code", bucketCode);
      if (ownerToken) {
        uploadUrl.searchParams.set("owner_token", ownerToken);
      }

      if (isPasswordProtected && !ownerToken && !hasUnlockInput) {
        setShowPasswordInput(true);
        throw new Error(
          isSpanish
            ? "Ingresa el PIN del casillero antes de subir."
            : "Enter the locker PIN before uploading.",
        );
      }

      const authHeaders = getAuthHeaders();
      let response: Response | undefined;

      if (file) {
        // QRBuddy Passport lifts the size ceiling (R2-backed big files).
        const pass = getSupporterPass();
        const validation = validateFile(
          file,
          pass ? SUPPORTER_MAX_FILE_SIZE : MAX_FILE_SIZE,
        );
        if (!validation.valid) {
          if (
            !pass && file.size > MAX_FILE_SIZE &&
            file.size <= SUPPORTER_MAX_FILE_SIZE
          ) {
            throw new Error(
              isSpanish
                ? "Archivo de más de 50 MB: QRBuddy Passport habilita archivos de hasta 500 MB."
                : "File over 50 MB — QRBuddy Passport unlocks 500 MB file drops.",
            );
          }
          throw new Error(
            localizeValidationError(validation.error ?? "", isSpanish),
          );
        }

        if (pass && file.size > MAX_FILE_SIZE) {
          // Presigned browser→R2 upload with real progress.
          await uploadViaR2(
            {
              kind: "bucket",
              bucket_code: bucketCode,
              owner_token: ownerToken ?? undefined,
              password: isPasswordProtected && !ownerToken
                ? unlockPassword
                : undefined,
            },
            file,
            setUploadProgress,
          );
        } else {
          // Upload file
          const formData = new FormData();
          formData.append("file", file);
          if (isPasswordProtected && !ownerToken) {
            formData.append("password", unlockPassword);
          }
          await apiRequestFormDataWithProgress(
            uploadUrl.toString(),
            formData,
            setUploadProgress,
            isSpanish ? "Error al subir" : "Upload failed",
          );
        }
      } else if (text || link) {
        // Upload text or link — small JSON body, safe to bound (unlike the
        // file paths above, which hand off to uploadViaR2/apiRequestFormDataWithProgress
        // and can legitimately run long on a slow connection).
        response = await fetchWithTimeout(uploadUrl.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: JSON.stringify({
            type: text ? "text" : "link",
            content: text || link,
            ...(isPasswordProtected && !ownerToken
              ? { password: unlockPassword }
              : {}),
          }),
        });
      } else {
        throw new Error(
          isSpanish
            ? "No se seleccionó contenido para subir."
            : "No content selected for upload.",
        );
      }

      if (response && !response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData?.error || (isSpanish ? "Error al subir" : "Upload failed"),
        );
      }

      // Success! Update state
      setIsEmpty(false);
      setContentType(file ? "file" : text ? "text" : "link");
      if (file) {
        setContentMetadata({
          filename: file.name,
          size: file.size,
          mimetype: file.type,
        });
      }

      await refreshBucketStatus({ preserveLocalMetadata: true });

      haptics.success();
      setIsUploading(false);
      setUploadProgress(0);
      resetUnlock();
    } catch (err) {
      console.error("Upload error:", err);
      await refreshBucketStatus();
      setError(err instanceof Error ? err.message : String(err));
      setIsUploading(false);
      setUploadProgress(0);
      haptics.error();
    }
  };

  // Handle file input
  const handleFileInput = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      handleUpload(input.files[0]).finally(() => {
        input.value = "";
      });
    }
  };

  // Handle download
  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      setError("");
      haptics.medium();

      if (isPasswordProtected) {
        if (useManualPassword) {
          if (!manualPassword.trim()) {
            setError(
              isSpanish
                ? "Ingresa la contraseña para abrir este casillero."
                : "Enter the password to unlock this bucket.",
            );
            setIsDownloading(false);
            haptics.error();
            return;
          }
        } else if (pinValue.length !== 4) {
          setError(
            isSpanish
              ? "Ingresa el PIN de 4 dígitos."
              : "Enter the 4-digit PIN.",
          );
          setIsDownloading(false);
          haptics.error();
          return;
        }
      }

      const downloadUrl = `${apiUrl}/download-from-bucket`;

      const authHeaders = getAuthHeaders();

      // Use POST with password in body for security (not in URL).
      // Deliberately NOT fetchWithTimeout: for small (non-R2) files this
      // response IS the file body, same reasoning as routes/api/download-file.ts —
      // an 8s cap would kill a real download mid-transfer on a slow connection.
      const response = await fetch(downloadUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          bucket_code: bucketCode,
          password: isPasswordProtected ? unlockPassword : undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.error ||
            (isSpanish ? "Error al descargar" : "Download failed"),
        );
      }

      if (contentType === "file") {
        const responseMime = response.headers.get("Content-Type") ?? "";
        if (responseMime.includes("application/json")) {
          // R2-backed big file: the function answers with a short-lived
          // presigned URL — the browser downloads straight from R2.
          const presignedDownload = await response.json();
          const a = document.createElement("a");
          a.href = presignedDownload.download_url;
          a.download = contentMetadata?.filename || "download";
          a.click();
        } else {
          // Download file
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = contentMetadata?.filename || "download";
          a.click();
          URL.revokeObjectURL(url);
        }
      } else {
        // Show text/link content
        const downloadedContent = await response.json();
        // Copy content to clipboard instead of using alert
        try {
          await navigator.clipboard.writeText(downloadedContent.content);
          haptics.success();
          addToast(isSpanish ? "Contenido copiado" : "Content copied");
        } catch {
          // Fallback: show a preview of the content if clipboard fails
          addToast(
            (isSpanish ? "Contenido: " : "Content: ") +
              downloadedContent.content.substring(0, 50) +
              (downloadedContent.content.length > 50 ? "..." : ""),
            4000,
          );
        }
      }

      // Update state based on server response
      const isEmptied = response.headers.get("X-Bucket-Emptied") === "true";

      if (isEmptied) {
        setIsEmpty(true);
        setContentType(null);
        setContentMetadata(null);
        if (!isReusable) {
          removeOwnerToken("bucket", bucketCode);
        }
      }

      await refreshBucketStatus({ preserveLocalMetadata: !isEmptied });

      haptics.success();
      setIsDownloading(false);
      resetUnlock();
    } catch (err) {
      console.error("Download error:", err);
      await refreshBucketStatus();
      setError(err instanceof Error ? err.message : String(err));
      setIsDownloading(false);
      haptics.error();
    }
  };

  // Fetch the file once and show it inline. Only wired up for open
  // (keep-file) lockers, where a download doesn't consume anything.
  const handlePreview = async () => {
    if (isPreviewLoading || !canPreview) return;

    setError("");

    if (isPasswordProtected && !hasUnlockInput) {
      setError(
        useManualPassword
          ? (isSpanish
            ? "Ingresa la contraseña para abrir este casillero."
            : "Enter the password to unlock this locker.")
          : (isSpanish
            ? "Ingresa el PIN de 4 dígitos."
            : "Enter the 4-digit PIN."),
      );
      haptics.error();
      return;
    }

    try {
      setIsPreviewLoading(true);
      haptics.light();

      // Same as handleDownload: this can return the raw file body, not just
      // control-plane JSON — no blanket timeout, see comment there.
      const response = await fetch(`${apiUrl}/download-from-bucket`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          bucket_code: bucketCode,
          password: isPasswordProtected ? unlockPassword : undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.error ||
            (isSpanish ? "Error en la vista previa" : "Preview failed"),
        );
      }

      let mime = response.headers.get("Content-Type") ?? "";
      let blob: Blob;
      if (mime.includes("application/json")) {
        // R2-backed big file: fetch the bytes from the presigned URL
        // (R2 CORS allows GET from our origins).
        const presignedPreview = await response.json();
        // Real file bytes off R2 — no timeout, same reasoning as above.
        const fileResponse = await fetch(presignedPreview.download_url);
        if (!fileResponse.ok) {
          throw new Error(
            isSpanish ? "Error en la vista previa" : "Preview failed",
          );
        }
        mime = fileResponse.headers.get("Content-Type") ?? "";
        blob = await fileResponse.blob();
      } else {
        blob = await response.blob();
      }

      if (/^(image|video|audio)\//.test(mime)) {
        setPreviewMime(mime);
        setPreviewUrl(URL.createObjectURL(blob));
      } else {
        // Not previewable (e.g. PDF behind a PIN) — hand it over as a
        // download instead of failing.
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = contentMetadata?.filename || "download";
        a.click();
        URL.revokeObjectURL(url);
      }
      haptics.success();
    } catch (err) {
      console.error("Preview error:", err);
      setError(err instanceof Error ? err.message : String(err));
      haptics.error();
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleCopyUrl = async () => {
    haptics.light();
    try {
      await navigator.clipboard.writeText(bucketUrl);
      addToast(isSpanish ? "Enlace copiado" : "Link copied");
    } catch (err) {
      console.error("Failed to copy URL:", err);
      addToast(
        isSpanish ? "No se pudo copiar el enlace" : "Could not copy the link",
        3000,
      );
    }
  };

  const modeLabel = !isReusable
    ? (isSpanish ? "1 uso" : "1-time")
    : deleteOnDownload
    ? (isSpanish ? "Relevo" : "Relay")
    : (isSpanish ? "Conservar" : "Keep files");
  const retentionLine = !isReusable
    ? (isSpanish
      ? "Se autodestruye tras 1 descarga."
      : "Self-destructs after 1 download.")
    : deleteOnDownload
    ? (isSpanish
      ? "Se vacía tras descargar y espera el siguiente archivo."
      : "Clears after download, ready for the next drop.")
    : (isSpanish
      ? "Conserva los archivos hasta reemplazarlos."
      : "Files stay until replaced.");

  return (
    <div class="space-y-4">
      {/* Status Badge */}
      <div class="text-center">
        <span
          class={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-2 border-[#1e1714] text-xs font-black uppercase tracking-wide shadow-chunky ${
            isEmpty
              ? "bg-emerald-200 text-[#1e1714]"
              : "bg-amber-200 text-[#1e1714]"
          }`}
        >
          {isEmpty
            ? (isSpanish ? "🪣 Listo para subir" : "🪣 Ready for upload")
            : (isSpanish ? "💥 Archivo listo" : "💥 File ready")} · {modeLabel}
        </span>
      </div>

      {!isEmpty && (
        <BucketContentDisplay
          contentType={contentType}
          contentMetadata={contentMetadata}
          style={style}
          isPasswordProtected={isPasswordProtected}
          hasUnlockInput={hasUnlockInput}
          previewUrl={previewUrl}
          previewMime={previewMime}
          bucketFileGlyph={bucketFileGlyph}
          bucketFileKind={bucketFileKind}
          bucketFileSizeLabel={bucketFileSizeLabel}
          lang={lang}
        />
      )}

      {/* Action Button */}
      {isEmpty
        ? (
          <div class="bg-[#fbf1e4] border-3 border-[#1e1714] rounded-3xl p-5 shadow-chunky space-y-3.5 text-center">
            <p class="text-sm font-bold text-[#4a3f39]">
              {isSpanish
                ? "Sube cualquier archivo para compartirlo aquí."
                : "Drop any file here to share through this link."}
            </p>
            {isPasswordProtected && !showPasswordInput && (
              <button
                type="button"
                onClick={() => setShowPasswordInput(true)}
                class={BTN_PRIMARY_UPLOAD}
              >
                {isSpanish
                  ? "🔒 Desbloquear para subir"
                  : "🔒 Unlock to Upload"}
              </button>
            )}

            {isPasswordProtected && showPasswordInput && (
              <div class="space-y-4">
                <PasswordUnlock
                  pinDigits={pinDigits}
                  onKeypadPress={handleKeypadPress}
                  useManualPassword={useManualPassword}
                  manualPassword={manualPassword}
                  onManualPasswordChange={setManualPassword}
                  onToggleMode={toggleManualPassword}
                  onCancel={resetUnlock}
                  lang={lang}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading || !hasUnlockInput}
                  class={BTN_PRIMARY_UPLOAD}
                >
                  {isUploading
                    ? (isSpanish ? "Subiendo..." : "Uploading...")
                    : (isSpanish ? "📤 Subir archivo" : "📤 Upload File")}
                </button>
              </div>
            )}

            {!isPasswordProtected && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                class={BTN_PRIMARY_UPLOAD}
              >
                {isUploading
                  ? (isSpanish ? "Subiendo..." : "Uploading...")
                  : (isSpanish ? "📤 Subir archivo" : "📤 Upload File")}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              class="hidden"
              onChange={handleFileInput}
            />

            {isUploading && (
              <div class="bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl p-3 shadow-[0_2px_0_#1e1714]">
                <div class="h-3 bg-[#efe9dc] rounded-full overflow-hidden">
                  <div
                    class="h-full bg-[#ffbe0b] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p class="text-center text-xs font-bold text-[#574c44] mt-2">
                  {uploadStatusText} {uploadProgress}%
                </p>
              </div>
            )}
          </div>
        )
        : (
          <div class="space-y-2.5">
            {isPasswordProtected && !showPasswordInput && (
              <button
                type="button"
                onClick={() => setShowPasswordInput(true)}
                class={BTN_PRIMARY_DOWNLOAD}
              >
                {isSpanish
                  ? "🔒 Desbloquear para descargar"
                  : "🔒 Unlock to Download"}
              </button>
            )}

            {isPasswordProtected && showPasswordInput && (
              <div class="space-y-3.5">
                <PasswordUnlock
                  pinDigits={pinDigits}
                  onKeypadPress={handleKeypadPress}
                  useManualPassword={useManualPassword}
                  manualPassword={manualPassword}
                  onManualPasswordChange={setManualPassword}
                  onToggleMode={toggleManualPassword}
                  onCancel={resetUnlock}
                  lang={lang}
                />

                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isDownloading ||
                    (useManualPassword
                      ? !manualPassword.trim()
                      : pinValue.length !== 4)}
                  aria-describedby={(!isReusable || deleteOnDownload)
                    ? "download-empty-warning"
                    : undefined}
                  class={BTN_PRIMARY_DOWNLOAD}
                >
                  {isDownloading
                    ? (isSpanish ? "Descargando..." : "Downloading...")
                    : (!isReusable || deleteOnDownload)
                    ? (isSpanish
                      ? "💥 Descargar y vaciar"
                      : "💥 Download & Empty")
                    : (isSpanish ? "⬇️ Descargar archivo" : "⬇️ Download File")}
                </button>

                {canPreview && !previewUrl && (
                  <button
                    type="button"
                    onClick={handlePreview}
                    disabled={isPreviewLoading ||
                      (useManualPassword
                        ? !manualPassword.trim()
                        : pinValue.length !== 4)}
                    class={BTN_SECONDARY}
                  >
                    {isPreviewLoading
                      ? (isSpanish
                        ? "Cargando vista previa..."
                        : "Loading preview...")
                      : previewLabel}
                  </button>
                )}
              </div>
            )}

            {!isPasswordProtected && (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isDownloading}
                  aria-describedby={(!isReusable || deleteOnDownload)
                    ? "download-empty-warning"
                    : undefined}
                  class={BTN_PRIMARY_DOWNLOAD}
                >
                  {isDownloading
                    ? (isSpanish ? "Descargando..." : "Downloading...")
                    : (!isReusable || deleteOnDownload)
                    ? (isSpanish
                      ? "💥 Descargar y vaciar"
                      : "💥 Download & Empty")
                    : (isSpanish ? "⬇️ Descargar archivo" : "⬇️ Download File")}
                </button>

                {canPreview && !previewUrl && (
                  <button
                    type="button"
                    onClick={handlePreview}
                    disabled={isPreviewLoading}
                    class={BTN_SECONDARY}
                  >
                    {isPreviewLoading
                      ? (isSpanish
                        ? "Cargando vista previa..."
                        : "Loading preview...")
                      : previewLabel}
                  </button>
                )}
              </>
            )}
          </div>
        )}

      <p
        id={(!isEmpty && (!isReusable || deleteOnDownload))
          ? "download-empty-warning"
          : undefined}
        class="text-center text-xs font-semibold text-[#5c4f47]"
      >
        {retentionLine}
      </p>

      <section class="bg-[#fbf1e4] border-2 border-[#1e1714] rounded-2xl p-3 shadow-chunky space-y-3">
        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            class="flex-1 min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-100 text-[#1e1714] text-xs font-black transition whitespace-nowrap"
          >
            {isSpanish ? "Copiar enlace del buzón" : "Copy locker link"}
          </button>
          <button
            type="button"
            aria-expanded={showShareQr}
            onClick={() => {
              setShowShareQr((prev) => !prev);
              haptics.light();
            }}
            class="min-h-[42px] px-3.5 py-2 rounded-xl border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-100 text-[#1e1714] text-xs font-black transition whitespace-nowrap shrink-0"
          >
            {showShareQr ? "QR ▴" : "QR ▾"}
          </button>
        </div>
        {showShareQr && (
          <div
            class="bg-[#fffef7] rounded-2xl border-2 border-[#1e1714] shadow-chunky cursor-pointer hover:scale-[1.02] transition-all duration-300 mx-auto w-full max-w-[180px] overflow-hidden animate-slide-down"
            role="button"
            tabIndex={0}
            aria-label={isSpanish
              ? "Copiar enlace del casillero al portapapeles"
              : "Copy bucket URL to clipboard"}
            onClick={handleCopyUrl}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleCopyUrl();
              }
            }}
            title={isSpanish
              ? "Clic para copiar el enlace"
              : "Click to copy URL"}
          >
            <img
              src={lockerQrSvg}
              alt={isSpanish ? "Código QR del casillero" : "Locker QR code"}
              class="block w-full h-auto"
            />
          </div>
        )}
      </section>

      {/* Error Message */}
      {error && (
        <div class="bg-amber-50 border-3 border-amber-400 rounded-xl p-4 text-center">
          <p class="text-amber-800 font-semibold">{error}</p>
        </div>
      )}
    </div>
  );
}
