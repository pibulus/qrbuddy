import { useEffect, useRef, useState } from "preact/hooks";
import { formatFileSize } from "../utils/file-validation.ts";
import { prettyName } from "../utils/image-prep.ts";
import { getApiUrl, getAuthHeaders } from "../utils/api.ts";
import { safeZipEntryNames } from "../utils/zip-names.ts";
import OwnerStrip, { type ShareItem } from "../components/OwnerStrip.tsx";
import ShareActions from "./ShareActions.tsx";
import { addToast } from "./ToastManager.tsx";
import { haptics } from "../utils/haptics.ts";
import { sounds } from "../utils/sounds.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import { getQRThemeStyleVars } from "../utils/qr-styles.ts";
import { getSupporterPass } from "../utils/supporter-pass.ts";
import { getOwnerToken } from "../utils/token-vault.ts";
import {
  canSpinToday,
  type DailySpinStatus,
  parseRouletteParams,
  pickRouletteIndex,
  recordDailySpin,
} from "../utils/roulette-lock.ts";

const SLIDE_MS = 4500;

export const SHARE_FOOTER_PILL_CLASS =
  "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-2 border-black bg-qr-cream text-black text-xs font-black shadow-chunky hover:scale-105 active:scale-95 transition-all";

export function getShareFooterPillCopy(lang?: Locale): string {
  return getClientLocale(lang) === "es"
    ? "⚡ Hecho con QRBuddy · Haz el tuyo gratis →"
    : "⚡ Made with QRBuddy · Make yours free →";
}

interface FileSlideshowProps {
  files?: Array<{
    id: string;
    path: string;
    name: string;
    size: number;
    type: string;
  }>;
  fileId: string;
  shareUrl?: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
  maxDownloads: number;
  remainingDownloads: number;
  expiresAt?: string | null;
  theme?: string;
  unbranded?: boolean;
  lang?: Locale;
}

// Theme styles keyed to the real QR styles (utils/qr-styles.ts) — the
// uploader sends the live picker style as `theme`.
export function getThemeStylesFor(theme = "sunset"): string {
  switch (theme) {
    case "noir":
      return "bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#020617] text-white";
    case "terminal":
      return "bg-[#0A0A0A] text-[#00FF41]";
    case "brutalist":
      return "bg-[#FFFF00] text-black";
    case "candy":
      return "bg-gradient-to-br from-[#FFFDF9] via-[#FFF0F7] to-[#F3E8FF] text-black";
    case "blush":
      return "bg-gradient-to-br from-[#FFFDF9] via-[#FFF5F7] to-[#FFE4E9] text-black";
    case "matcha":
      return "bg-gradient-to-br from-[#FFFDF9] via-[#F2FBF7] to-[#DCFCE7] text-black";
    case "pool":
      return "bg-gradient-to-br from-[#FFFDF9] via-[#F0FDFA] to-[#E0F2FE] text-black";
    case "vapor":
      return "bg-gradient-to-br from-[#FFFDFB] via-[#FAF5FF] to-[#FCE7F3] text-black";
    case "grape":
      return "bg-gradient-to-br from-[#FFFDFB] via-[#FBF1E4] to-[#EDE9FE] text-black";
    case "sunset":
    default:
      return "bg-gradient-to-br from-[#FFFCF5] via-[#FFF8EC] to-[#FFEFD2] text-black";
  }
}

export function getCardStylesFor(theme = "sunset"): string {
  switch (theme) {
    case "noir":
      return "bg-[#1E293B] border-4 border-white/80 shadow-chunky text-white";
    case "terminal":
      return "bg-[#0D1512] border-4 border-[#00FF41] shadow-[4px_4px_0px_rgba(0,255,65,0.35)] text-[#00FF41]";
    case "brutalist":
      return "bg-white border-4 border-black shadow-chunky text-black";
    case "sunset":
    case "candy":
    case "blush":
    case "matcha":
    case "pool":
    case "vapor":
    case "grape":
    default:
      return "bg-qr-cream border-4 border-black shadow-chunky text-black";
  }
}

function formatShortExpiry(
  value?: string | null,
  isSpanish = false,
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(isSpanish ? "es-MX" : "en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export default function FileSlideshow({
  files: initialFiles,
  fileId,
  shareUrl: initialShareUrl,
  fileName: initialFileName,
  fileSize,
  mimeType,
  maxDownloads,
  remainingDownloads,
  expiresAt,
  theme: initialTheme = "sunset",
  unbranded: initialUnbranded = false,
  lang,
}: FileSlideshowProps) {
  const isUnlimited = maxDownloads >= 999999;
  const isSpanish = getClientLocale(lang) === "es";
  const shortExpiry = formatShortExpiry(expiresAt, isSpanish);
  const resolvedShareUrl = initialShareUrl ||
    (typeof globalThis.location !== "undefined"
      ? globalThis.location.href
      : "");

  // The owner can rename, re-theme and add/remove from the strip below —
  // the page updates in place, no reload.
  const [files, setFiles] = useState<ShareItem[] | undefined>(initialFiles);
  const [fileName, setFileName] = useState(initialFileName);
  const [theme, setTheme] = useState(initialTheme);
  const [unbranded, setUnbranded] = useState(Boolean(initialUnbranded));

  useEffect(() => {
    if (initialUnbranded) {
      setUnbranded(true);
    }
  }, [initialUnbranded]);

  useEffect(() => {
    let cancelled = false;
    if (getSupporterPass()) {
      getOwnerToken("file", fileId).then((token) => {
        if (!cancelled && token) {
          setUnbranded(true);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  // Slideshow State
  const [currentIndex, setCurrentIndex] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const activeImgRef = useRef<HTMLImageElement | null>(null);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [isExploding, setIsExploding] = useState(false);
  const [lastDownloadStarted, setLastDownloadStarted] = useState(false);
  const [trackSelected, setTrackSelected] = useState(false);
  const [mediaErrorKey, setMediaErrorKey] = useState<string | null>(null);
  const [imageLoadedUrl, setImageLoadedUrl] = useState<string | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const [rouletteLanded, setRouletteLanded] = useState(false);
  const [rouletteMode, setRouletteMode] = useState(false);
  const [dailySpinLimit, setDailySpinLimit] = useState<number | null>(null);
  const [spinStatus, setSpinStatus] = useState<DailySpinStatus | null>(null);
  const spinTimerRef = useRef<number | null>(null);

  const hasMultipleFiles = files && files.length > 1;
  const isAllAudio = Boolean(
    hasMultipleFiles && files!.every((f) => f.type.startsWith("audio/")),
  );
  const isAllImages = Boolean(
    hasMultipleFiles && files!.every((f) => f.type.startsWith("image/")),
  );
  let ownerKind: "playlist" | "slideshow" | "file" = "file";
  if (files?.length && files.every((f) => f.type.startsWith("audio/"))) {
    ownerKind = "playlist";
  } else if (
    files?.length && files.every((f) => f.type.startsWith("image/"))
  ) {
    ownerKind = "slideshow";
  }
  const currentFile = files?.[currentIndex] ?? null;

  // A photo slideshow plays itself; any hand on the wheel stops it.
  const [isPlaying, setIsPlaying] = useState(isAllImages && isUnlimited);
  const wasAllImages = useRef(isAllImages);

  useEffect(() => {
    if (!wasAllImages.current && isAllImages && isUnlimited) {
      setIsPlaying(true);
    }
    wasAllImages.current = isAllImages;
  }, [isAllImages, isUnlimited]);

  // The share's own name. Legacy or untitled multi-shares get a clean noun instead
  // of repeating raw counts or filenames three times down the page.
  const legacyMulti = /^(.*) \+ (\d+) more$/.exec(fileName);
  const hasCustomTitle = Boolean(!legacyMulti && fileName.trim() !== "");
  const shareTitle = hasCustomTitle
    ? fileName
    : isAllAudio
    ? "Mixtape"
    : isAllImages
    ? (isSpanish ? "Galería de Fotos" : "Photo Gallery")
    : `${files?.length ?? 1} ${isSpanish ? "archivos" : "files"}`;

  // Determine what to show
  const displayFileName = currentFile ? currentFile.name : fileName;
  const displayFileSize = currentFile ? currentFile.size : fileSize;
  const displayMimeType = currentFile ? currentFile.type : mimeType;

  const fileSizeLabel = formatFileSize(displayFileSize);

  // Download URL logic
  const getDownloadUrl = (path?: string, format?: "zip") => {
    let url = `/api/download-file?id=${fileId}`;
    if (path) {
      url += `&path=${encodeURIComponent(path)}`;
    }
    if (format) {
      url += `&download=${format}`;
    }
    return url;
  };

  const currentDownloadUrl = hasMultipleFiles
    ? getDownloadUrl(currentFile!.path)
    : getDownloadUrl();
  const zipDownloadUrl = getDownloadUrl(undefined, "zip");
  const primaryDownloadUrl = hasMultipleFiles && !isUnlimited
    ? zipDownloadUrl
    : currentDownloadUrl;
  const defaultZipBaseName = isAllAudio
    ? "playlist"
    : isAllImages
    ? "slideshow"
    : "files";
  const primaryDownloadName = hasMultipleFiles && !isUnlimited
    ? `${fileName || defaultZipBaseName}.zip`
    : displayFileName;

  // Helper to determine media type
  const isImage = displayMimeType?.startsWith("image/");
  const isAudio = displayMimeType?.startsWith("audio/");
  const isVideo = displayMimeType?.startsWith("video/");
  const showPreview = isUnlimited && (isImage || isAudio || isVideo);
  const isPdf = Boolean(displayMimeType?.includes("pdf"));
  const fileKindLabel = isSpanish
    ? (isImage
      ? "Imagen"
      : isVideo
      ? "Video"
      : isAudio
      ? "Audio"
      : isPdf
      ? "PDF"
      : "Archivo")
    : (isImage
      ? "Image"
      : isVideo
      ? "Video"
      : isAudio
      ? "Audio"
      : isPdf
      ? "PDF"
      : "File");
  const fileGlyph = isImage
    ? "🖼️"
    : isVideo
    ? "🎬"
    : isAudio
    ? "🎵"
    : displayMimeType?.includes("pdf")
    ? "📕"
    : "📦";

  // Theme styles keyed to the real QR styles (utils/qr-styles.ts) — the
  // uploader sends the live picker style as `theme`.
  const isDarkTheme = theme === "noir" || theme === "terminal";
  const isTerminal = theme === "terminal";
  const getThemeStyles = () => getThemeStylesFor(theme);
  const getCardStyles = () => getCardStylesFor(theme);

  useEffect(() => {
    const el = activeImgRef.current;
    if (
      el &&
      el.complete &&
      el.naturalWidth > 0 &&
      imageLoadedUrl !== currentDownloadUrl
    ) {
      setImageLoadedUrl(currentDownloadUrl);
    }
  }, [currentDownloadUrl]);

  // Navigation Handlers
  const nextSlide = () => {
    if (!hasMultipleFiles) return;
    setCurrentIndex((prev) => (prev + 1) % files!.length);
  };

  const handleTrackEnded = () => {
    if (isAudio && (!hasMultipleFiles || currentIndex >= files!.length - 1)) {
      engagement.current.completed = true;
      return;
    }
    if (hasMultipleFiles) setCurrentIndex((index) => index + 1);
  };

  const prevSlide = () => {
    if (!hasMultipleFiles) return;
    setCurrentIndex((prev) => (prev - 1 + files!.length) % files!.length);
  };

  const isDailySpinLocked = Boolean(
    dailySpinLimit !== null && spinStatus && !spinStatus.allowed,
  );

  const spinRoulette = (avoidIdx?: number | null) => {
    if (!files || files.length < 2 || isSpinning) return;
    const status = canSpinToday(`share_${fileId}`, dailySpinLimit);
    setSpinStatus(status);
    if (!status.allowed) {
      if (
        status.lockedIndex !== null &&
        status.lockedIndex >= 0 &&
        status.lockedIndex < files.length
      ) {
        setCurrentIndex(status.lockedIndex);
      }
      setIsPlaying(false);
      haptics.light();
      return;
    }

    setIsPlaying(false);
    setIsSpinning(true);
    setMediaErrorKey(null);
    const targetIdx = pickRouletteIndex(
      files.length,
      avoidIdx !== undefined ? avoidIdx : currentIndex,
    );

    const totalSteps = 11;
    let step = 0;
    setRouletteLanded(false);
    const tick = () => {
      step += 1;
      if (step < totalSteps) {
        setCurrentIndex((prev) => (prev + 1) % files.length);
        haptics.light();
        sounds.playAt("select", step, { total: totalSteps, force: true });
        const delayMs = Math.round(
          35 + Math.pow(step / totalSteps, 2.15) * 165,
        );
        spinTimerRef.current = globalThis.setTimeout(
          tick,
          delayMs,
        ) as unknown as number;
      } else {
        setCurrentIndex(targetIdx);
        setTrackSelected(true);
        setIsSpinning(false);
        setRouletteLanded(true);
        haptics.success();
        sounds.success();
        const nextStatus = recordDailySpin(
          `share_${fileId}`,
          targetIdx,
          files[targetIdx]?.id ?? null,
          dailySpinLimit,
        );
        setSpinStatus(nextStatus);
      }
    };
    tick();
  };

  useEffect(() => {
    if (!hasMultipleFiles || !files) return;
    const { roulette, dailySpins } = parseRouletteParams(
      globalThis.location?.search ?? "",
    );
    setRouletteMode(roulette);
    setDailySpinLimit(dailySpins);
    const status = canSpinToday(`share_${fileId}`, dailySpins);
    setSpinStatus(status);

    if (dailySpins !== null && !status.allowed) {
      setIsPlaying(false);
      if (
        status.lockedIndex !== null &&
        status.lockedIndex >= 0 &&
        status.lockedIndex < files.length
      ) {
        setCurrentIndex(status.lockedIndex);
      }
    } else if (roulette) {
      setIsPlaying(false);
      spinRoulette(null);
    }

    return () => {
      if (spinTimerRef.current !== null) {
        clearTimeout(spinTimerRef.current);
      }
    };
  }, [fileId, hasMultipleFiles]);

  // Manual navigation takes the wheel from autoplay.
  const goNext = () => {
    if (isDailySpinLocked || isSpinning) return;
    setIsPlaying(false);
    setTrackSelected(true);
    setMediaErrorKey(null);
    nextSlide();
  };
  const goPrev = () => {
    if (isDailySpinLocked || isSpinning) return;
    setIsPlaying(false);
    setTrackSelected(true);
    setMediaErrorKey(null);
    prevSlide();
  };
  const goTo = (idx: number) => {
    if (isDailySpinLocked || isSpinning) return;
    // Changing autoPlay on an already mounted audio element does not start it.
    // Start the selected track in this tap's user gesture, including a replay.
    if (idx === currentIndex && audioRef.current) {
      void audioRef.current.play().catch(() => {
        addToast(
          isSpanish
            ? "No se pudo iniciar la pista. Probar con su control de reproducir."
            : "Couldn't start this track. Try its Play control.",
          4000,
        );
      });
    }
    setIsPlaying(false);
    setTrackSelected(true);
    setMediaErrorKey(null);
    setCurrentIndex(idx);
  };

  useEffect(() => {
    if (!isPlaying || !hasMultipleFiles) return;
    const t = setInterval(nextSlide, SLIDE_MS);
    return () => clearInterval(t);
  }, [isPlaying, hasMultipleFiles, files]);

  // ── Stats beacons ──────────────────────────────────────────────────────
  // One "view" when the page opens (from the browser, so the edge sees the
  // visitor's real country/device), one "engagement" batch when it goes
  // away: which items got seen/played, how long, did they finish, taps.
  // Tallies only; nothing that identifies anyone leaves this page.
  const engagement = useRef({
    items: {} as Record<string, number>,
    started: Date.now(),
    completed: false,
    downloads: 0,
    sent: false,
  });

  const beacon = (body: Record<string, unknown>) => {
    try {
      void fetch(`${getApiUrl()}/share-beacon`, {
        method: "POST",
        keepalive: true,
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ fileId, ...body }),
      }).catch(() => {/* Best-effort telemetry. */});
    } catch {
      // A beacon that fails is a stat that didn't happen. Fine.
    }
  };

  useEffect(() => {
    beacon({ kind: "view" });
    const flush = () => {
      const e = engagement.current;
      if (e.sent) return;
      e.sent = true;
      beacon({
        kind: "engagement",
        items: e.items,
        dwellSeconds: Math.round((Date.now() - e.started) / 1000),
        completed: e.completed,
        downloads: e.downloads,
      });
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    globalThis.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      globalThis.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [fileId]);

  // Count the item on screen; reaching the last one counts as finishing.
  useEffect(() => {
    if (!currentFile || !showPreview || isAudio) return;
    const e = engagement.current;
    e.items[currentFile.id] = (e.items[currentFile.id] ?? 0) + 1;
    if (isAllImages && currentIndex === files!.length - 1) {
      e.completed = true;
    }
  }, [currentIndex, currentFile?.id, showPreview, isAllImages]);

  // Keyboard Navigation
  useEffect(() => {
    if (!hasMultipleFiles) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey ||
        (e.target instanceof Element && e.target.closest(
          'input, textarea, select, button, a, audio, video, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="tab"]',
        ))
      ) return;
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === " " && isAllImages) {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };

    globalThis.addEventListener("keydown", handleKeyDown);
    return () => globalThis.removeEventListener("keydown", handleKeyDown);
  }, [hasMultipleFiles, files, isAllImages]);

  // Touch Navigation
  const minSwipeDistance = 50;

  const onTouchStart = (e: TouchEvent) => {
    if (isAudio) return;
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const onTouchMove = (e: TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const onTouchEnd = () => {
    if (isAudio || touchStart === null || touchEnd === null) return;
    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;

    if (isLeftSwipe) goNext();
    if (isRightSwipe) goPrev();
  };

  // Download All Handler
  const handleDownloadAll = async () => {
    if (!files || isZipping) return;
    engagement.current.downloads += 1;

    try {
      setIsZipping(true);
      const { default: JSZip } = (await import("jszip")) as unknown as {
        default: new () => {
          file: (name: string, data: Blob | Uint8Array | string) => void;
          generateAsync: (opts: { type: "blob" }) => Promise<Blob>;
        };
      };
      const zip = new JSZip();
      const entryNames = safeZipEntryNames(files.map((file) => file.name));

      // Fetch all files
      const promises = files.map(async (file, index) => {
        const response = await fetch(getDownloadUrl(file.path));
        if (!response.ok) {
          throw new Error(`Failed to download ${file.name}`);
        }
        const blob = await response.blob();
        zip.file(entryNames[index], blob);
      });

      await Promise.all(promises);

      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);

      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileName || "slideshow"}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Let browsers (especially Safari) begin consuming the download before
      // releasing its backing Blob URL.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setZipError(null);
    } catch (error) {
      console.error("Failed to zip files:", error);
      const msg = isSpanish
        ? "El ZIP no se armó. Descargar los archivos uno por uno."
        : "The ZIP did not come together. Try the files one by one.";
      setZipError(msg);
      addToast(msg, 4000);
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadClick = () => {
    engagement.current.downloads += 1;
    if (!isUnlimited && remainingDownloads <= 1) {
      // Let the anchor's default navigation begin before replacing it with
      // the one-time status message.
      setTimeout(() => setLastDownloadStarted(true), 0);
      setIsExploding(true);
      setTimeout(() => setIsExploding(false), 2000);
    }
  };

  return (
    <div
      style={getQRThemeStyleVars(theme)}
      class={`min-h-[100dvh] flex flex-col items-center justify-center px-5 py-6 sm:p-8 overflow-x-hidden transition-colors duration-500 ${getThemeStyles()}`}
    >
      {isExploding && (
        <div class="fixed inset-0 z-[100] bg-qr-scrim/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-fade-in">
          <div class="text-7xl sm:text-9xl animate-bounce mb-4">💥</div>
          <h2 class="text-3xl sm:text-5xl font-black text-amber-700 tracking-tight animate-pulse mb-3">
            {isSpanish ? "AUTODESTRUCCIÓN INICIADA" : "SELF-DESTRUCT INITIATED"}
          </h2>
          <p class="text-base sm:text-lg font-mono text-yellow-300 font-bold max-w-md">
            {isSpanish
              ? "La descarga está comenzando. Este enlace usó su último pase."
              : "Your download is starting. This link has used its final pass."}
          </p>
          <div class="mt-8 flex gap-3 text-3xl animate-pulse">
            <span>💣</span>
            <span>🔥</span>
            <span>💨</span>
          </div>
        </div>
      )}

      {/* Slideshow Container */}
      <div class="w-full max-w-2xl flex flex-col items-center gap-4 sm:gap-5 animate-fade-in">
        <header class="w-full max-w-md text-center space-y-2">
          <div
            class={`inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide px-3.5 py-1.5 rounded-full ${
              isTerminal
                ? "bg-black border-2 border-[#00FF41] text-[#00FF41] shadow-[2px_2px_0px_rgba(0,255,65,0.4)]"
                : isDarkTheme
                ? "bg-[#1e1714] border-2 border-white/80 text-white shadow-chunky"
                : "bg-white border-2 border-black text-black shadow-chunky"
            }`}
          >
            <span>
              {isAllAudio
                ? `🎵 Mixtape · ${files!.length} ${
                  isSpanish ? "pistas" : "tracks"
                }`
                : isAllImages
                ? `🖼️ ${isSpanish ? "Galería" : "Slideshow"} · ${
                  currentIndex + 1
                } / ${files!.length}`
                : hasMultipleFiles
                ? `📦 ${isSpanish ? "Paquete" : "File pack"} · ${
                  currentIndex + 1
                } / ${files!.length}`
                : isUnlimited
                ? `${fileGlyph} ${fileKindLabel} · ${fileSizeLabel}`
                : `💣 ${remainingDownloads}/${maxDownloads} ${
                  isSpanish ? "disp." : "left"
                }`}
            </span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-black leading-tight text-balance break-words">
            {shareTitle}
          </h1>
          {hasMultipleFiles && !isAudio && showPreview &&
            prettyName(displayFileName) !== shareTitle && (
            <p class="text-sm font-bold opacity-80 truncate">
              {prettyName(displayFileName)}
            </p>
          )}
          {hasMultipleFiles && showPreview &&
            (rouletteMode || isDailySpinLocked) && (
            <div class="pt-1 flex flex-wrap items-center justify-center gap-2">
              {isDailySpinLocked
                ? (
                  <span
                    role="status"
                    class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-2 border-[#1e1714] bg-amber-100 text-[#1e1714] text-xs font-black shadow-chunky"
                  >
                    🔒 {isSpanish
                      ? `Giro diario bloqueado (${spinStatus?.used}/${spinStatus?.limit} hoy)`
                      : `Daily roll locked (${spinStatus?.used}/${spinStatus?.limit} today)`}
                  </span>
                )
                : (
                  <button
                    type="button"
                    disabled={isSpinning}
                    onClick={() => spinRoulette(currentIndex)}
                    class="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border-2 border-[#1e1714] bg-[var(--qr-theme-tint-strong,#fbcfe8)] hover:bg-[#ffbe0b] text-[#1e1714] text-xs font-black shadow-chunky transition-all hover:scale-105 active:scale-95 disabled:opacity-60"
                  >
                    <span>🎲</span>
                    <span>
                      {isSpinning
                        ? (isSpanish ? "Girando…" : "Spinning…")
                        : dailySpinLimit !== null && spinStatus
                        ? (isSpanish
                          ? `Girar ruleta (${
                            spinStatus.remaining ?? dailySpinLimit
                          } hoy)`
                          : `Roll roulette (${
                            spinStatus.remaining ?? dailySpinLimit
                          } left today)`)
                        : rouletteMode
                        ? (isSpanish ? "Girar de nuevo" : "Spin again")
                        : (isSpanish ? "Girar al azar" : "Roll random")}
                    </span>
                  </button>
                )}
            </div>
          )}
        </header>

        {/* Main Content Card (rendered only when preview is enabled) */}
        {showPreview && (
          <div
            class={`relative w-full ${
              isImage || isVideo
                ? "aspect-[4/3] md:aspect-video"
                : "max-w-md mx-auto p-4 sm:p-5"
            } rounded-3xl overflow-hidden group transition-transform ${
              isSpinning ? "scale-[0.985]" : rouletteLanded ? "animate-pop" : ""
            } ${getCardStyles()}`}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            {/* Audio has a tracklist; overlay arrows would cover native controls. */}
            {hasMultipleFiles && !isAudio && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  class={`absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-10 min-h-[44px] min-w-[44px] rounded-full font-black text-base sm:opacity-85 hover:opacity-100 transition-all shadow-chunky ${
                    isTerminal
                      ? "bg-black text-[#00FF41] border-2 border-[#00FF41] hover:bg-[#00FF41] hover:text-black"
                      : "bg-white text-black border-2 border-black hover:bg-amber-200"
                  }`}
                  aria-label={isSpanish
                    ? "Pista o imagen anterior"
                    : "Previous track or image"}
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  class={`absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-10 min-h-[44px] min-w-[44px] rounded-full font-black text-base sm:opacity-85 hover:opacity-100 transition-all shadow-chunky ${
                    isTerminal
                      ? "bg-black text-[#00FF41] border-2 border-[#00FF41] hover:bg-[#00FF41] hover:text-black"
                      : "bg-white text-black border-2 border-black hover:bg-amber-200"
                  }`}
                  aria-label={isSpanish
                    ? "Pista o imagen siguiente"
                    : "Next track or image"}
                >
                  →
                </button>
              </>
            )}

            {/* Media Content */}
            {isAudio
              ? (
                <div class="w-full space-y-3.5 text-left">
                  <div class="flex items-center gap-3 min-w-0">
                    <span
                      class={`w-11 h-11 rounded-2xl border-2 flex items-center justify-center text-xl shrink-0 ${
                        isTerminal
                          ? "bg-black border-[#00FF41] text-[#00FF41]"
                          : isDarkTheme
                          ? "bg-[#1e1714] border-white/60 text-white"
                          : "bg-amber-200 border-black text-black shadow-[2px_2px_0_#1e1714]"
                      }`}
                      aria-hidden="true"
                    >
                      🎵
                    </span>
                    <div class="min-w-0 flex-1">
                      <p class="font-black text-base leading-snug truncate">
                        {prettyName(displayFileName)}
                      </p>
                      {hasMultipleFiles && (
                        <p class="text-xs font-bold opacity-75">
                          {isSpanish
                            ? `Pista ${currentIndex + 1} de ${files!.length}`
                            : `Track ${currentIndex + 1} of ${files!.length}`}
                        </p>
                      )}
                    </div>
                  </div>
                  <audio
                    ref={audioRef}
                    key={currentDownloadUrl}
                    controls
                    autoPlay={currentIndex > 0 || trackSelected}
                    onError={() => setMediaErrorKey(currentDownloadUrl)}
                    onPlay={() => {
                      if (currentFile) {
                        engagement.current.items[currentFile.id] =
                          (engagement.current.items[currentFile.id] ?? 0) + 1;
                      }
                    }}
                    onEnded={handleTrackEnded}
                    class="w-full"
                  >
                    <source
                      src={currentDownloadUrl}
                      type={displayMimeType}
                    />
                    {isSpanish
                      ? "Este navegador no admite el elemento de audio."
                      : "Your browser does not support the audio element."}
                  </audio>
                  {mediaErrorKey === currentDownloadUrl && (
                    <div class="p-2.5 rounded-xl border-2 border-amber-500 bg-amber-100 text-xs font-bold text-amber-900 flex items-center justify-between gap-2 animate-slide-down">
                      <span>
                        {isSpanish
                          ? "No se pudo cargar el audio."
                          : "Audio failed to load."}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMediaErrorKey(null);
                          audioRef.current?.load();
                          haptics.light();
                        }}
                        class="min-h-[36px] px-3 py-1 rounded-lg border-2 border-black bg-white text-black font-black text-xs hover:bg-amber-100"
                      >
                        {isSpanish ? "Reintentar" : "Retry"}
                      </button>
                    </div>
                  )}

                  {/* Tracklist */}
                  {hasMultipleFiles && (
                    <ol
                      class={`text-left space-y-1 pt-2.5 border-t-2 max-h-64 pb-0.5 overflow-y-auto scrollbar-none ${
                        isTerminal
                          ? "border-[#00FF41]/30"
                          : isDarkTheme
                          ? "border-white/20"
                          : "border-black/15"
                      }`}
                    >
                      {files!.map((file, idx) => {
                        const active = currentIndex === idx;
                        return (
                          <li key={file.id}>
                            <button
                              type="button"
                              onClick={() => goTo(idx)}
                              aria-current={active ? "true" : undefined}
                              class={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-bold transition-all border-2 ${
                                isTerminal
                                  ? active
                                    ? "bg-[#00FF41] text-black border-[#00FF41]"
                                    : "border-transparent text-[#00FF41] hover:bg-[#00FF41]/15"
                                  : isDarkTheme
                                  ? active
                                    ? "bg-white text-black border-white"
                                    : "border-transparent text-white/90 hover:bg-white/10"
                                  : active
                                  ? "bg-amber-200 text-black border-black shadow-chunky"
                                  : "border-transparent text-black/85 hover:bg-amber-50 hover:border-black/20"
                              }`}
                            >
                              <span class="w-5 text-xs font-black opacity-75 text-right shrink-0">
                                {active ? "▶" : idx + 1}
                              </span>
                              <span class="truncate">
                                {prettyName(file.name)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              )
              : (
                <div class="w-full h-full flex items-center justify-center p-4">
                  {isImage && (
                    mediaErrorKey === currentDownloadUrl
                      ? (
                        <div
                          class={`flex flex-col items-center justify-center p-6 text-center space-y-3 rounded-2xl border-2 ${
                            isDarkTheme
                              ? "bg-[#1e1714] border-white/40 text-white"
                              : "bg-[#fffef7] border-[#1e1714] text-[#1e1714] shadow-chunky"
                          }`}
                        >
                          <span class="text-3xl" aria-hidden="true">🖼️</span>
                          <p class="font-black text-sm">
                            {isSpanish
                              ? "No se pudo cargar la foto"
                              : "Couldn't load photo"}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setMediaErrorKey(null);
                              setImageLoadedUrl(null);
                              haptics.light();
                            }}
                            class="min-h-[42px] px-4 py-2 rounded-full border-2 border-[#1e1714] bg-[#ffbe0b] text-[#1e1714] font-black text-xs hover:bg-[#ffd04a] transition-all shadow-chunky"
                          >
                            🔄 {isSpanish ? "Reintentar" : "Retry photo"}
                          </button>
                        </div>
                      )
                      : (
                        <div class="relative w-full h-full flex items-center justify-center">
                          {imageLoadedUrl !== currentDownloadUrl && (
                            <div
                              role="status"
                              aria-label={prettyName(displayFileName)}
                              class={`w-full h-full rounded-2xl animate-pulse ${
                                isDarkTheme
                                  ? "bg-[#fffef7]/10"
                                  : "bg-[#1e1714]/[0.05]"
                              }`}
                            />
                          )}
                          <img
                            key={currentDownloadUrl}
                            ref={(el) => {
                              activeImgRef.current = el;
                              if (
                                el && el.complete && el.naturalWidth > 0 &&
                                imageLoadedUrl !== currentDownloadUrl
                              ) {
                                setImageLoadedUrl(currentDownloadUrl);
                              }
                            }}
                            src={currentDownloadUrl}
                            alt={imageLoadedUrl === currentDownloadUrl
                              ? prettyName(displayFileName)
                              : ""}
                            onLoad={() => setImageLoadedUrl(currentDownloadUrl)}
                            onError={() => setMediaErrorKey(currentDownloadUrl)}
                            class={`transition-opacity duration-200 w-full h-full object-contain ${
                              imageLoadedUrl === currentDownloadUrl
                                ? "opacity-100"
                                : "opacity-0 pointer-events-none absolute inset-0"
                            }`}
                          />
                        </div>
                      )
                  )}
                  {isVideo && (
                    <video
                      key={currentDownloadUrl}
                      controls
                      class="w-full h-full object-contain bg-black rounded-xl"
                    >
                      <source src={currentDownloadUrl} type={displayMimeType} />
                      {isSpanish
                        ? "Este navegador no admite el elemento de video."
                        : "Your browser does not support the video element."}
                    </video>
                  )}
                </div>
              )}
          </div>
        )}

        {/* Slideshow transport: dots + play/pause */}
        {isAllImages && showPreview && (
          <div class="flex items-center justify-center gap-3 -mt-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying
                ? (isSpanish ? "Pausar presentación" : "Pause slideshow")
                : (isSpanish ? "Reproducir presentación" : "Play slideshow")}
              class={`min-h-[44px] min-w-[44px] rounded-full text-base font-black flex items-center justify-center transition-all shadow-chunky ${
                isTerminal
                  ? "bg-black border-2 border-[#00FF41] text-[#00FF41] hover:bg-[#00FF41] hover:text-black"
                  : isDarkTheme
                  ? "bg-[#1e1714] border-2 border-white text-white hover:bg-[#1e1714]"
                  : "bg-white border-2 border-black text-black hover:bg-amber-200"
              }`}
            >
              {isPlaying ? "❚❚" : "▶"}
            </button>
            <div class="max-w-[calc(100vw-7rem)] sm:max-w-[480px] flex flex-wrap items-center justify-center gap-1.5">
              {files!.map((file, idx) => (
                <button
                  type="button"
                  key={file.id}
                  onClick={() => goTo(idx)}
                  aria-label={`${isSpanish ? "Foto" : "Photo"} ${idx + 1}`}
                  aria-current={currentIndex === idx ? "step" : undefined}
                  class="min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  <span
                    class={`block h-2.5 rounded-full transition-all ${
                      isTerminal
                        ? currentIndex === idx
                          ? "w-6 bg-[#00FF41]"
                          : "w-2.5 bg-[#00FF41]/40 hover:bg-[#00FF41]/75"
                        : isDarkTheme
                        ? currentIndex === idx
                          ? "w-6 bg-white"
                          : "w-2.5 bg-white/40 hover:bg-white/75"
                        : currentIndex === idx
                        ? "w-6 bg-black"
                        : "w-2.5 bg-black/35 hover:bg-black/65"
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* File Details & Actions (Compressed Neo-Toybrut action dock) */}
        <div class="w-full max-w-md space-y-3.5">
          <div
            class={`rounded-3xl p-3.5 sm:p-4 space-y-2.5 ${getCardStyles()}`}
          >
            {!showPreview && !isUnlimited && (
              <p
                class={`text-xs text-center font-bold leading-snug rounded-2xl px-3 py-2 border-2 ${
                  isDarkTheme
                    ? "text-amber-200 bg-amber-950/60 border-amber-400/50"
                    : "text-[#1e1714] bg-amber-100 border-[#1e1714]/25"
                }`}
              >
                💣 {isSpanish
                  ? `Vista previa oculta · descargar usa 1 de ${maxDownloads} ${
                    maxDownloads === 1 ? "uso" : "usos"
                  }`
                  : `Preview hidden · downloading uses 1 of ${maxDownloads} ${
                    maxDownloads === 1 ? "open" : "opens"
                  }`}
              </p>
            )}

            {hasMultipleFiles && !showPreview && isUnlimited && (
              <div class="flex items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={isSpanish ? "Archivo anterior" : "Previous file"}
                  class={`min-h-[38px] min-w-[38px] rounded-xl border-2 font-black text-sm transition-colors shrink-0 ${
                    isTerminal
                      ? "border-[#00FF41] text-[#00FF41] hover:bg-[#00FF41]/15"
                      : isDarkTheme
                      ? "border-white/50 text-white hover:bg-white/10"
                      : "border-[#1e1714] bg-[#fffef7] text-[#1e1714] hover:bg-amber-100"
                  }`}
                >
                  ←
                </button>
                <p class="flex-1 min-w-0 text-center text-xs font-black truncate">
                  {fileGlyph} {prettyName(displayFileName)}
                </p>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={isSpanish ? "Archivo siguiente" : "Next file"}
                  class={`min-h-[38px] min-w-[38px] rounded-xl border-2 font-black text-sm transition-colors shrink-0 ${
                    isTerminal
                      ? "border-[#00FF41] text-[#00FF41] hover:bg-[#00FF41]/15"
                      : isDarkTheme
                      ? "border-white/50 text-white hover:bg-white/10"
                      : "border-[#1e1714] bg-[#fffef7] text-[#1e1714] hover:bg-amber-100"
                  }`}
                >
                  →
                </button>
              </div>
            )}

            {/* Primary Download + Compact Zip Row */}
            {lastDownloadStarted
              ? (
                <p
                  role="status"
                  class="min-h-[46px] flex items-center justify-center w-full px-4 py-2.5 rounded-2xl bg-amber-100 border-2 border-black text-amber-900 font-black text-center text-sm"
                >
                  {isSpanish
                    ? "Enlace de un solo uso utilizado. La descarga puede tardar un momento."
                    : "One-time link used. Your download may take a moment."}
                </p>
              )
              : (
                <div
                  class={hasMultipleFiles && isUnlimited
                    ? "flex items-center gap-2"
                    : ""}
                >
                  <a
                    href={primaryDownloadUrl}
                    download={primaryDownloadName}
                    onClick={handleDownloadClick}
                    class={`min-h-[46px] flex-1 min-w-0 flex items-center justify-center px-4 py-2 rounded-2xl font-black text-center text-sm sm:text-base transition-all transform hover:-translate-y-0.5 active:translate-y-0 shadow-chunky whitespace-nowrap ${
                      isTerminal
                        ? "bg-[#00FF41] text-black border-2 border-[#00FF41]"
                        : isDarkTheme
                        ? "bg-white text-black border-2 border-white hover:bg-[#efe9dc]"
                        : "bg-[#ffbe0b] text-[#1e1714] border-2 border-[#1e1714] hover:bg-[#ffd04a]"
                    }`}
                  >
                    {isSpanish
                      ? (hasMultipleFiles && !isUnlimited
                        ? "Descargar todo y destruir (.zip) 💥"
                        : isUnlimited
                        ? `Descargar ${fileKindLabel.toLowerCase()} ↓`
                        : "Descargar y destruir 💥")
                      : (hasMultipleFiles && !isUnlimited
                        ? "Download All & Destroy (.zip) 💥"
                        : isUnlimited
                        ? `Download ${fileKindLabel} ↓`
                        : "Download & Destroy 💥")}
                  </a>

                  {hasMultipleFiles && isUnlimited && (
                    <button
                      type="button"
                      onClick={handleDownloadAll}
                      disabled={isZipping}
                      class={`min-h-[46px] shrink-0 px-3.5 py-2 rounded-2xl font-black text-center text-xs sm:text-sm transition-all border-2 disabled:opacity-60 whitespace-nowrap ${
                        isTerminal
                          ? "border-[#00FF41] text-[#00FF41] hover:bg-[#00FF41]/10"
                          : isDarkTheme
                          ? "border-white/50 text-white hover:bg-white/10"
                          : "bg-white border-black text-black shadow-chunky hover:bg-amber-100"
                      }`}
                    >
                      {isZipping
                        ? (isSpanish ? "ZIP…" : "Zipping…")
                        : (isSpanish ? "Todo (.zip)" : "All (.zip)")}
                    </button>
                  )}
                </div>
              )}

            {zipError && (
              <p
                role="alert"
                class="text-xs text-center text-amber-900 font-bold bg-amber-100 p-2 rounded-xl border-2 border-black animate-slide-down"
              >
                {zipError}
              </p>
            )}

            <ShareActions
              compact
              shareUrl={resolvedShareUrl}
              lang={lang}
              shareText={isSpanish
                ? `Mira ${shareTitle} en QRBuddy.`
                : `Check out ${shareTitle} on QRBuddy.`}
              onShared={() => beacon({ kind: "engagement", shares: 1 })}
            />

            {/* Single compact metadata footer */}
            <div
              class={`flex items-center justify-center text-center text-[11px] font-bold opacity-75 pt-2 border-t-2 ${
                isDarkTheme ? "border-white/20" : "border-black/15"
              }`}
            >
              <span class="truncate">
                {[
                  !hasMultipleFiles && !isUnlimited
                    ? `${fileKindLabel} · ${fileSizeLabel}`
                    : hasMultipleFiles
                    ? fileSizeLabel
                    : null,
                  shortExpiry
                    ? `${isSpanish ? "Vence" : "Expires"} ${shortExpiry}`
                    : null,
                  isUnlimited
                    ? (isSpanish ? "∞ libre" : "∞ unlimited")
                    : (isSpanish
                      ? `${remainingDownloads}/${maxDownloads} ${
                        remainingDownloads === 1 ? "uso" : "usos"
                      }`
                      : `${remainingDownloads}/${maxDownloads} left`),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>

          {/* Owner only — renders nothing for everyone else */}
          {files && (
            <OwnerStrip
              fileId={fileId}
              shareUrl={resolvedShareUrl}
              title={shareTitle}
              files={files}
              theme={theme}
              isLimited={!isUnlimited}
              kind={ownerKind}
              lang={lang}
              unbranded={unbranded}
              onUnbranded={() => setUnbranded(true)}
              onTitle={setFileName}
              onFiles={(next) => {
                setFiles(next);
                setCurrentIndex((i) => Math.min(i, next.length - 1));
              }}
              onTheme={setTheme}
            />
          )}

          {/* Create Your Own */}
          {!unbranded && (
            <div class="text-center">
              <a
                href={isSpanish
                  ? "/es?utm_source=file_download&utm_medium=slideshow"
                  : "/?utm_source=file_download&utm_medium=slideshow"}
                class={SHARE_FOOTER_PILL_CLASS}
              >
                {getShareFooterPillCopy(lang)}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
