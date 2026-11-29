import { Signal, useSignal } from "@preact/signals";
import { useEffect, useRef, useState } from "preact/hooks";

import { useBatchGenerator } from "../hooks/useBatchGenerator.ts";
import {
  type CreateBucketOptions,
  useBucketCreator,
} from "../hooks/useBucketCreator.ts";
import {
  extractShortCodeFromRedirectUrl,
  hydrateBehaviorStateFromConfig,
  type SavedDynamicQRConfig,
  useDynamicQR,
} from "../hooks/useDynamicQR.ts";
import {
  FREE_SLIDESHOW_FILE_SIZE,
  PASSPORT_SLIDESHOW_FILE_SIZE,
  useFileUpload,
} from "../hooks/useFileUpload.ts";
import { QRTemplateType } from "../types/qr-templates.ts";
import { UNLIMITED_SCANS } from "../utils/constants.ts";
import {
  MAX_FILE_SIZE,
  SUPPORTER_MAX_FILE_SIZE,
  validateFile,
} from "../utils/file-validation.ts";
import { haptics } from "../utils/haptics.ts";
import { sounds } from "../utils/sounds.ts";
import {
  addToHistory,
  detectStructuredStagePayload,
  type HistoryItem,
  type SavedQrDesign,
  summarizeQrPayload,
  updateHistoryItem,
} from "../utils/history.ts";
import {
  isValidCustomStyle,
  MAX_STORED_LOGO_LENGTH,
} from "../utils/design-preferences.ts";
import { decodeQRFromFile } from "../utils/qr-decode.ts";
import { getSupporterPass } from "../utils/supporter-pass.ts";
import { getOwnerToken } from "../utils/token-vault.ts";
import { looksLikeUrl } from "../utils/url.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import CreateModal, {
  type ActiveTab as CreateTab,
} from "../components/CreateModal.tsx";
import LibraryDrawer from "../components/LibraryDrawer.tsx";
import { addToast } from "./ToastManager.tsx";

// Sub-components
import QRReader from "../components/QRReader.tsx";
import SmartInputToolbar, {
  STAGE_INPUT,
  STAGE_PRESS,
  STAGE_TOOL_BTN,
  STAGE_WELL,
  StageGlyph,
} from "../components/smart-input/SmartInputToolbar.tsx";
import FileUploadOptions, {
  shareKindOf,
} from "../components/smart-input/FileUploadOptions.tsx";
import ShareReady, {
  type LastShare,
} from "../components/smart-input/ShareReady.tsx";
import {
  buildCounterCardPrintHtml,
  buildPrintProofSheetHtml,
  openPrintArtifactWindow,
} from "../utils/print-artifacts.ts";
import { prepImages } from "../utils/image-prep.ts";
import {
  getQRThemeStyleVars,
  getQRThemeTokens,
  QR_STYLES,
} from "../utils/qr-styles.ts";
import type { BannerTheme, FrameConfig, QRStyle } from "../types/qr-types.ts";

export { detectStructuredStagePayload };

interface SmartInputProps {
  url: Signal<string>;
  isDestructible: Signal<boolean>;
  isDynamic: Signal<boolean>;
  editUrl: Signal<string>;
  maxDownloads: Signal<number>;
  isBucket: Signal<boolean>;
  bucketUrl: Signal<string>;
  logoUrl: Signal<string>;
  qrStyle: Signal<string>;
  customStyle?: Signal<QRStyle | null>;
  pngSize?: Signal<1000 | 2000 | 3000>;
  frameConfig?: Signal<FrameConfig | null>;
  isStagingUpload?: Signal<boolean>;
  onModalStateChange?: (isOpen: boolean) => void;
  hidePrimaryInput?: boolean;
  lang?: Locale;
}

export default function SmartInput(
  {
    url,
    isDestructible,
    isDynamic,
    editUrl,
    maxDownloads,
    isBucket,
    bucketUrl,
    logoUrl,
    qrStyle,
    customStyle,
    pngSize,
    frameConfig,
    isStagingUpload,
    onModalStateChange,
    hidePrimaryInput = false,
    lang,
  }: SmartInputProps,
) {
  const locale = getClientLocale(lang);
  const isSpanish = locale === "es";
  const [validationState, setValidationState] = useState<
    "idle" | "valid" | "invalid"
  >("idle");
  const [touched, setTouched] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<File[] | null>(null);
  const [showReader, setShowReader] = useState(false);
  const [stagedDecoded, setStagedDecoded] = useState<string | null>(null);
  const [shareTitle, setShareTitle] = useState("");
  const [editableLabel, setEditableLabel] = useState("");
  const [isPrepping, setIsPrepping] = useState(false);

  // Keep shared stage signal synced so the preview card dims & locks export while staging media.
  useEffect(() => {
    if (isStagingUpload) {
      isStagingUpload.value = Boolean(stagedFiles);
    }
    return () => {
      if (isStagingUpload) isStagingUpload.value = false;
    };
  }, [stagedFiles, isStagingUpload]);
  const selectionGeneration = useRef(0);
  const stagedUploadLock = useRef(false);
  // The last share that went live — drives the "it's alive" strip until the
  // QR moves on to something else.
  const [lastShare, setLastShare] = useState<LastShare | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  // PWA "Quick QR" shortcut (manifest.json) lands on /?quick=true — jump
  // straight into typing.
  useEffect(() => {
    if (
      new URLSearchParams(globalThis.location?.search ?? "").has("quick")
    ) {
      textInputRef.current?.focus();
    }
  }, []);

  // Create sheet state
  const [selectedTemplate, setSelectedTemplate] = useState<QRTemplateType>(
    "url",
  );
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalTab, setCreateModalTab] = useState<CreateTab>("type");
  const [createContentStep, setCreateContentStep] = useState<"pick" | "fill">(
    "pick",
  );
  const [createHasUpdates, setCreateHasUpdates] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  // Snapshot of the original destination URL before wrapping it in an editable
  // short link, so switching back to Static restores the direct URL cleanly.
  const [staticSourceUrl, setStaticSourceUrl] = useState("");
  const activateStatsEditableRef = useRef<() => void>(() => {});

  // Broadcast vault drawer visibility so top-left Saved capsule stays synced
  useEffect(() => {
    globalThis.dispatchEvent?.(
      new CustomEvent("qrb-vault-visibility", {
        detail: { open: showLibrary },
      }),
    );
  }, [showLibrary]);

  useEffect(() => {
    if (editUrl.value) return;
    const detected = detectStructuredStagePayload(url.value, locale);
    if (detected) {
      if (selectedTemplate !== detected.template) {
        setSelectedTemplate(detected.template);
      }
      if (isDynamic.value) {
        isDynamic.value = false;
      }
    }
  }, [url.value, editUrl.value, locale]);

  // Listen for open library/vault / inspector requests & ?library=1 / ?vault=1 / ?inspect=1 query params
  useEffect(() => {
    const g = globalThis as typeof globalThis & {
      __qrbLibraryListener?: boolean;
      __qrbInspectorListener?: boolean;
      __qrbHydrated?: boolean;
      __qrbEarlyAction?:
        | { kind: "tab" | "vault" | "inspect"; tab?: string }
        | null;
    };
    g.__qrbLibraryListener = true;
    g.__qrbInspectorListener = true;
    g.__qrbHydrated = true;
    if (g.__qrbEarlyAction?.kind === "tab") {
      const earlyTab = g.__qrbEarlyAction.tab === "design" ? "design" : "type";
      g.__qrbEarlyAction = null;
      setShowReader(false);
      setShowLibrary(false);
      setCreateModalTab(earlyTab);
      setCreateContentStep("pick");
      setIsCreateModalOpen(true);
      setCreateHasUpdates(false);
    } else if (g.__qrbEarlyAction?.kind === "inspect") {
      g.__qrbEarlyAction = null;
      setIsCreateModalOpen(false);
      setShowLibrary(false);
      setShowReader(true);
    }

    const handleOpenLibrary = () => {
      setIsCreateModalOpen(false);
      setShowReader(false);
      setShowLibrary(true);
    };
    const handleOpenInspector = () => {
      setIsCreateModalOpen(false);
      setShowLibrary(false);
      setShowReader(true);
    };
    const handleEditLabel = () => {
      setShowReader(false);
      setShowLibrary(false);
      setCreateModalTab("design");
      setIsCreateModalOpen(true);
    };
    const handleOpenBehavior = () => {
      setShowReader(false);
      setShowLibrary(false);
      setCreateModalTab("options");
      setIsCreateModalOpen(true);
    };
    const handlePrintArtifact = (event: Event) => {
      const detail =
        (event as CustomEvent<{ kind?: "sign" | "tent" | "proof" }>)
          .detail;
      const kind = detail?.kind ?? "sign";
      event.preventDefault();
      const payload = url.value || "https://qrbuddy.app";
      const html = kind === "proof"
        ? buildPrintProofSheetHtml({
          data: payload,
          style: customStyle?.value,
          styleKey: qrStyle.value,
          logoUrl: logoUrl.value,
          caption: frameConfig?.value?.enabled
            ? frameConfig.value.caption
            : undefined,
          lang: locale,
        })
        : buildCounterCardPrintHtml({
          data: payload,
          style: customStyle?.value,
          styleKey: qrStyle.value,
          logoUrl: logoUrl.value,
          caption: frameConfig?.value?.enabled
            ? frameConfig.value.caption
            : undefined,
          lang: locale,
          defaultLayout: kind === "tent" ? "tent" : "sign",
        });
      const outcome = openPrintArtifactWindow(
        html,
        kind === "proof"
          ? "qrbuddy-proof-sheet.html"
          : "qrbuddy-counter-sign.html",
      );
      if (outcome === "downloaded") {
        addToast(
          isSpanish
            ? "Archivo de impresión descargado"
            : "Print sheet downloaded",
          2500,
        );
      }
    };
    const onActivateStatsEditable = () => activateStatsEditableRef.current();
    globalThis.addEventListener("qrb-open-library", handleOpenLibrary);
    globalThis.addEventListener("qrb-open-vault", handleOpenLibrary);
    globalThis.addEventListener("qrb-open-inspector", handleOpenInspector);
    globalThis.addEventListener("qr-edit-label", handleEditLabel);
    globalThis.addEventListener("qrb-open-behavior", handleOpenBehavior);
    globalThis.addEventListener(
      "qrb-activate-editable-from-stats",
      onActivateStatsEditable,
    );
    globalThis.addEventListener(
      "qrb-print-artifact",
      handlePrintArtifact as EventListener,
    );

    const params = new URLSearchParams(globalThis.location?.search ?? "");
    let mutatedParams = false;
    if (params.has("library") || params.has("vault")) {
      handleOpenLibrary();
      params.delete("library");
      params.delete("vault");
      mutatedParams = true;
    } else if (params.get("tool") === "batch") {
      // Deep link: /?tool=batch lands straight on the Bulk view.
      setShowReader(false);
      setShowLibrary(false);
      setIsBatchMode(true);
      setCreateModalTab("type");
      setCreateContentStep("fill");
      setIsCreateModalOpen(true);
      params.delete("tool");
      mutatedParams = true;
    } else if (
      params.has("inspect") || globalThis.location?.hash === "#inspect"
    ) {
      handleOpenInspector();
      params.delete("inspect");
      mutatedParams = true;
    }
    if (mutatedParams) {
      const qs = params.toString();
      const cleanHash = globalThis.location.hash === "#inspect"
        ? ""
        : globalThis.location.hash;
      const nextUrl = `${globalThis.location.pathname}${
        qs ? `?${qs}` : ""
      }${cleanHash}`;
      globalThis.history?.replaceState?.(null, "", nextUrl);
    }

    return () => {
      g.__qrbLibraryListener = false;
      g.__qrbInspectorListener = false;
      globalThis.removeEventListener("qrb-open-library", handleOpenLibrary);
      globalThis.removeEventListener("qrb-open-vault", handleOpenLibrary);
      globalThis.removeEventListener("qrb-open-inspector", handleOpenInspector);
      globalThis.removeEventListener("qr-edit-label", handleEditLabel);
      globalThis.removeEventListener("qrb-open-behavior", handleOpenBehavior);
      globalThis.removeEventListener(
        "qrb-activate-editable-from-stats",
        onActivateStatsEditable,
      );
      globalThis.removeEventListener(
        "qrb-print-artifact",
        handlePrintArtifact as EventListener,
      );
    };
  }, []);

  // Report modal state changes
  useEffect(() => {
    onModalStateChange?.(isCreateModalOpen || showLibrary || showReader);
  }, [isCreateModalOpen, showLibrary, showReader, onModalStateChange]);

  // Snapshot the QR content and style when the create sheet opens, so closing
  // it can acknowledge "your QR is ready" — but only when the sheet actually
  // changed something (repeat open/close stays quiet).
  const urlAtSheetOpen = useRef("");
  const styleAtSheetOpen = useRef("");
  const logoAtSheetOpen = useRef("");
  const frameAtSheetOpen = useRef("");
  const customAtSheetOpen = useRef("");
  useEffect(() => {
    if (isCreateModalOpen) {
      urlAtSheetOpen.current = url.value;
      styleAtSheetOpen.current = qrStyle.value;
      logoAtSheetOpen.current = logoUrl.value;
      frameAtSheetOpen.current = JSON.stringify(frameConfig?.value ?? null);
      customAtSheetOpen.current = JSON.stringify(customStyle?.value ?? null);
    }
  }, [isCreateModalOpen]);

  // Dynamic QR options
  const [scanLimit, setScanLimit] = useState<number | null>(null); // Default to null (unlimited)
  const [expiryDate, setExpiryDate] = useState<string>("");
  const [isDynamicActive, setIsDynamicActive] = useState(true);

  // Sequential QR options
  const [isSequential, setIsSequential] = useState(false);
  const [sequentialUrls, setSequentialUrls] = useState<string[]>(["", ""]);
  const [loopSequence, setLoopSequence] = useState(false);
  const [randomSequence, setRandomSequence] = useState(false);
  const [dailySpins, setDailySpins] = useState<number | null>(null);

  // Bulk create options
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [batchUrls, setBatchUrls] = useState("");

  // Intro page options
  const splashConfig = useSignal<
    {
      enabled: boolean;
      title: string;
      buttonText: string;
      imageUrl?: string;
      description?: string;
      brandName?: string;
      accentColor?: string;
      unbranded?: boolean;
    } | null
  >(null);

  const activeThemeTokens = getQRThemeTokens(qrStyle.value, customStyle?.value);
  const prevThemeAccentRef = useRef<string>(activeThemeTokens.accent);

  // Sync active QR theme CSS custom properties onto :root so modals, pills,
  // and CTAs stay bound to the chosen QR palette.
  useEffect(() => {
    const root = globalThis.document?.documentElement;
    if (root) {
      const vars = getQRThemeStyleVars(qrStyle.value, customStyle?.value);
      for (const [k, v] of Object.entries(vars)) {
        root.style.setProperty(k, v);
      }
    }
    const prevAccent = prevThemeAccentRef.current;
    const nextAccent = activeThemeTokens.accent;
    if (
      splashConfig.value &&
      (!splashConfig.value.accentColor ||
        splashConfig.value.accentColor.toLowerCase() ===
          prevAccent.toLowerCase())
    ) {
      splashConfig.value = {
        ...splashConfig.value,
        accentColor: nextAccent,
      };
    }
    prevThemeAccentRef.current = nextAccent;
  }, [qrStyle.value, customStyle?.value, activeThemeTokens.accent]);

  const effectiveSplashConfig = splashConfig.value
    ? {
      ...splashConfig.value,
      accentColor: splashConfig.value.accentColor || activeThemeTokens.accent,
    }
    : (isSequential && randomSequence)
    ? {
      enabled: true,
      title: isSpanish ? "Sorteo de Ruleta" : "Roulette Draw",
      buttonText: isSpanish ? "Abrir resultado" : "Open result",
      accentColor: activeThemeTokens.accent,
    }
    : null;

  // Custom hooks
  const {
    isCreating: isCreatingDynamic,
    isUpdating: isUpdatingDynamic,
    savedDynamicConfig,
    createDynamicQR,
    hydrateDynamicQR,
    updateDynamicQR,
    resetDynamicQR,
  } = useDynamicQR({
    url,
    editUrl,
    scanLimit,
    expiryDate,
    routingMode: isSequential ? "sequential" : "simple",
    routingConfig: isSequential
      ? {
        urls: sequentialUrls.filter((u) => u.trim() !== ""),
        loop: loopSequence,
        ...(randomSequence ? { random: true } : {}),
        ...(randomSequence && dailySpins ? { dailySpins } : {}),
      }
      : undefined,
    splashConfig: effectiveSplashConfig,
  });

  const applyHydratedBehaviorState = (config: SavedDynamicQRConfig) => {
    const hydrated = hydrateBehaviorStateFromConfig(config);
    if (hydrated.destinationUrl) {
      setStaticSourceUrl(hydrated.destinationUrl);
    }
    setIsSequential(hydrated.isSequential);
    setSequentialUrls(hydrated.sequentialUrls);
    setLoopSequence(hydrated.loopSequence);
    setRandomSequence(hydrated.randomSequence);
    setDailySpins(hydrated.dailySpins);
    splashConfig.value = hydrated.splashConfig;
    setScanLimit(hydrated.scanLimit);
    setExpiryDate(hydrated.expiryDate);
    setIsDynamicActive(hydrated.isActive);
  };

  const handleHydrateEditable = async (): Promise<
    SavedDynamicQRConfig | null
  > => {
    const hydratedConfig = savedDynamicConfig ?? (await hydrateDynamicQR());
    if (hydratedConfig) {
      applyHydratedBehaviorState(hydratedConfig);
    }
    return hydratedConfig;
  };

  const handleUpdateEditable = async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    const editedDirectUrl = !extractShortCodeFromRedirectUrl(url.value) &&
        looksLikeUrl(url.value)
      ? url.value
      : "";
    const destinationUrl = editedDirectUrl ||
      savedDynamicConfig?.destinationUrl ||
      staticSourceUrl ||
      "";

    const result = await updateDynamicQR({
      title: editableLabel.trim() || undefined,
      destinationUrl,
      isSequential,
      sequentialUrls,
      loopSequence,
      randomSequence,
      dailySpins,
      splashConfig: effectiveSplashConfig,
      scanLimit,
      expiryDate,
      isActive: isDynamicActive,
    });

    if (result.ok) {
      setStaticSourceUrl(result.data.destinationUrl);
      addToast(
        isSpanish ? "QR editable actualizado" : "Dynamic QR updated",
        2600,
      );
      return { ok: true };
    }
    return { ok: false, error: result.error };
  };

  const { isUploading, uploadProgress, uploadError, uploadFile } =
    useFileUpload({
      url,
      isDestructible,
      maxDownloads,
      qrStyle, // Pass theme
      setInputType: () => {}, // SmartInput doesn't directly manage inputType state for file uploads
      setValidationState,
      setTouched,
    });

  const { isGeneratingBatch, batchProgress, generateBatchZIP } =
    useBatchGenerator({
      batchUrls,
      logoUrl,
      qrStyle,
      customStyle,
    });

  const { isCreatingBucket, createTextBucket, createBucket, uploadToBucket } =
    useBucketCreator(
      {
        url,
        bucketUrl,
      },
    );

  const handleLockerConfirm = async (
    options: CreateBucketOptions,
  ): Promise<boolean> => {
    isDynamic.value = false;
    setIsBatchMode(false);
    setIsSequential(false);
    setScanLimit(null);
    setExpiryDate("");
    splashConfig.value = null; // Reset splash

    const result = await createBucket({
      ...options,
      style: options.style ?? (qrStyle.value || "sunset"),
    });

    if (result) {
      isBucket.value = true;
      setCreateHasUpdates(true);
      return true;
    }

    return false;
  };

  const handleTextCardConfirm = async (text: string): Promise<boolean> => {
    const trimmedText = text.trim();
    if (!trimmedText) return false;

    isDynamic.value = false;
    setIsBatchMode(false);
    setIsSequential(false);
    setScanLimit(null);
    setExpiryDate("");
    splashConfig.value = null;

    const result = await createTextBucket(trimmedText);
    if (result) {
      isBucket.value = true;
      setCreateHasUpdates(true);
      return true;
    }

    return false;
  };

  const handleLockerDisable = () => {
    isBucket.value = false;
    bucketUrl.value = "";
    url.value = "";

    addToast(
      isSpanish
        ? "Buzón desconectado. Pega un nuevo link para continuar."
        : "Locker disconnected. Drop a new link to continue.",
      3000,
    );
  };

  // Handle Smart Media Creation (from MediaHubForm)
  useEffect(() => {
    const handleSmartMediaCreate = async (event: Event) => {
      const detail = (event as CustomEvent<{
        file?: File;
        metadata?: { title?: string; description?: string; creator?: string };
        password?: string | null;
        onComplete?: (success: boolean) => void;
      }>).detail;
      const { file, metadata, password, onComplete } = detail;

      if (!file) {
        onComplete?.(false);
        return;
      }

      let success = false;

      try {
        const bucketData = await createBucket({
          bucketType: "file",
          style: qrStyle.value || "sunset",
          isReusable: true,
          password: password || undefined,
        });

        if (bucketData) {
          success = await uploadToBucket(
            bucketData.bucket_code,
            bucketData.owner_token,
            file,
            metadata,
          );

          if (success) {
            isBucket.value = true;
            isDynamic.value = false;
            editUrl.value = "";
            setCreateHasUpdates(true);
          }
        }
      } finally {
        onComplete?.(success);
      }
    };

    globalThis.addEventListener(
      "smart-media-create",
      handleSmartMediaCreate as EventListener,
    );

    return () => {
      globalThis.removeEventListener(
        "smart-media-create",
        handleSmartMediaCreate as EventListener,
      );
    };
    // Signals are read live inside the handler, so no deps needed — a
    // [qrStyle.value] dep re-registered the listener on every style change,
    // leaving a window where a dispatched event had no listener.
  }, []);

  // URL validation function
  const validateURL = (urlString: string): boolean => {
    if (!urlString.trim()) return false;
    return urlString.length > 0; // Allow any text for QR generation
  };

  // Update validation state when URL changes
  useEffect(() => {
    if (!touched) return;

    const isValid = validateURL(url.value);
    const newState = url.value.trim() === ""
      ? "idle"
      : (isValid ? "valid" : "invalid");

    if (newState !== validationState) {
      setValidationState(newState);

      // Haptic feedback for validation changes
      if (newState === "valid" && validationState === "invalid") {
        haptics.light();
      } else if (newState === "invalid" && validationState === "valid") {
        haptics.error();
      }
    }
  }, [url.value, touched, validationState]);

  // Creating an editable QR writes a real server-side row, so it only happens
  // on an explicit button press (CreateModal → Options → "Create editable
  // link"). It used to auto-fire on a 1200ms debounce after toggling Editable,
  // which spent a short code before the user ever consented.
  const handleCreateEditable = (labelOverride?: string) => {
    let targetUrl = url.value;
    if ((!targetUrl || !looksLikeUrl(targetUrl)) && isSequential) {
      const firstValidSeq = sequentialUrls.find((u) => looksLikeUrl(u));
      if (firstValidSeq) {
        targetUrl = firstValidSeq;
      }
    }

    const cleanLabel = (labelOverride ?? editableLabel).trim();

    if (
      targetUrl && !isCreatingDynamic && !editUrl.value && !isBucket.value &&
      !isCreatingBucket && looksLikeUrl(targetUrl)
    ) {
      setStaticSourceUrl(targetUrl);
      isDynamic.value = true;
      void createDynamicQR(targetUrl, cleanLabel || undefined);
    } else if (targetUrl && !looksLikeUrl(targetUrl)) {
      isDynamic.value = true;
      addToast(
        isSpanish
          ? "Un QR editable necesita un link real: prueba https://…"
          : "Editable needs a real link: try https://…",
        3000,
      );
    } else if (!targetUrl) {
      // Arm Editable mode cleanly and focus the URL field instead of scolding.
      isDynamic.value = true;
      haptics.light();
      requestAnimationFrame(() => textInputRef.current?.focus());
    }
  };

  // Keep the latest handler wired for 1-tap activation from the flipped PocketStatsFace.
  activateStatsEditableRef.current = () => {
    const hasValidTarget = looksLikeUrl(url.value) ||
      (isSequential && sequentialUrls.some((u) => looksLikeUrl(u)));
    if (hasValidTarget) {
      handleCreateEditable(editableLabel);
    } else {
      globalThis.dispatchEvent(
        new CustomEvent("qrb-flip-stats", { detail: { open: false } }),
      );
      handleCreateEditable(editableLabel);
    }
  };

  // Flag create button when new QR management links exist
  useEffect(() => {
    if ((editUrl.value || bucketUrl.value) && !isCreateModalOpen) {
      setCreateHasUpdates(true);
    }
  }, [editUrl.value, bucketUrl.value, isCreateModalOpen]);

  const handleDisableEditable = () => {
    if (staticSourceUrl) {
      url.value = staticSourceUrl;
      setStaticSourceUrl("");
    }
    resetDynamicQR();
    setEditableLabel("");
    setIsDynamicActive(true);
    editUrl.value = "";
    isDynamic.value = false;
  };

  const handleInput = (e: Event) => {
    if (editUrl.value) {
      // Protect an active editable short link from accidental keystroke wipe;
      // the user must explicitly detach / switch to Static first.
      return;
    }
    const input = e.target as HTMLInputElement;
    url.value = input.value;
    isDestructible.value = false; // Regular text/URL, not destructible

    if (!touched) {
      setTouched(true);
    }
  };

  const handleFocus = () => {
    haptics.medium();
  };

  // Drag & drop handlers
  const handleDragEnter = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  // Stage files first so the user can pick a download limit before upload.
  // (The old flow uploaded on drop, which made the limit picker unreachable.)
  const stageFiles = (fileList: FileList | File[]) => {
    if (isUploading || stagedUploadLock.current) {
      addToast(
        isSpanish
          ? "Espera a que termine esta subida antes de elegir más archivos"
          : "Let this upload finish before choosing more files",
        3000,
      );
      return;
    }
    const files = Array.from(fileList);
    if (!files.length) return;
    const hasPass = Boolean(getSupporterPass());
    const multiCap = hasPass
      ? PASSPORT_SLIDESHOW_FILE_SIZE
      : FREE_SLIDESHOW_FILE_SIZE;
    const batchError = files.length > 10
      ? (isSpanish
        ? "Elige hasta 10 fotos o pistas de audio por envío."
        : "Choose up to 10 photos or audio tracks per share.")
      : files.length > 1 && files.some((f) => !/^(image|audio)\//.test(f.type))
      ? (isSpanish
        ? "Los envíos múltiples aceptan fotos y audio. Comparte otros archivos uno por uno."
        : "Multi-file shares support photos and audio. Share other files one at a time.")
      : files.length > 1 &&
          files.some((f) => f.type.startsWith("audio/") && f.size > multiCap)
      ? (hasPass
        ? (isSpanish
          ? "Las pistas de audio deben pesar 25 MB o menos en un mixtape."
          : "Audio tracks must be 25 MB or smaller in a mixtape.")
        : (isSpanish
          ? "Gratis máximo 5 MB/pista · El Pasaporte sube a 25 MB/pista"
          : "5 MB/track free · QRBuddy Passport lifts mixtapes to 25 MB/track"))
      : null;
    if (batchError) {
      addToast(batchError, 4500);
      haptics.error();
      return;
    }
    const maxSize = files.length === 1
      ? (hasPass ? SUPPORTER_MAX_FILE_SIZE : MAX_FILE_SIZE)
      : multiCap;
    for (const file of files) {
      const validation = validateFile(file, maxSize);
      if (!validation.valid) {
        if (
          !hasPass && files.length === 1 && file.size > MAX_FILE_SIZE &&
          file.size <= SUPPORTER_MAX_FILE_SIZE
        ) {
          addToast(
            isSpanish
              ? "Archivo mayor a 50 MB · el Pasaporte QRBuddy desbloquea envíos de hasta 500 MB"
              : "File over 50 MB · QRBuddy Passport unlocks 500 MB file drops",
            4500,
          );
        } else {
          addToast(
            validation.error ??
              (isSpanish ? "Archivo no válido" : "That file is not valid"),
            4000,
          );
        }
        haptics.error();
        return;
      }
    }
    const generation = ++selectionGeneration.current;
    setIsPrepping(false);
    maxDownloads.value = UNLIMITED_SCANS;
    setShareTitle("");
    setStagedFiles(files);
    setStagedDecoded(null);
    haptics.medium();

    // A slideshow of phone photos: downscale on the device so the per-file
    // cap never gets in the way (and iPhone HEIC comes out as JPEG). The
    // card shows immediately with the raw files; the prepped set swaps in.
    if (files.length > 1 && files.every((f) => f.type.startsWith("image/"))) {
      setIsPrepping(true);
      prepImages(files)
        .then((prepped) => {
          if (generation === selectionGeneration.current) {
            setStagedFiles(prepped);
          }
        })
        .catch(() => {
          // Prep is a courtesy — the raw files still go through validation.
        })
        .finally(() => {
          if (generation === selectionGeneration.current) setIsPrepping(false);
        });
    }

    // If a single dropped image is itself a QR code, quietly decode it and
    // offer to read it instead of sharing the image file.
    if (files.length === 1 && files[0].type.startsWith("image/")) {
      decodeQRFromFile(files[0])
        .then((data) => {
          if (data && generation === selectionGeneration.current) {
            setStagedDecoded(data);
          }
        })
        .catch(() => {
          // Not decodable — it's just a regular image, carry on.
        });
    }
  };

  const handleStagedConfirm = () => {
    if (!stagedFiles || isPrepping || isUploading || stagedUploadLock.current) {
      return;
    }
    stagedUploadLock.current = true;
    const files = stagedFiles;
    const kind = shareKindOf(files);
    const title = shareTitle.trim() ||
      (kind === "file"
        ? files[0].name
        : `${files.length} ${kind === "playlist" ? "tracks" : "photos"}`);
    void uploadFile(files, { title: shareTitle }).then((uploadedUrl) => {
      if (!uploadedUrl) return;

      selectionGeneration.current++;
      isDynamic.value = false;
      editUrl.value = "";
      isBucket.value = false;
      bucketUrl.value = "";
      setStagedFiles(null);
      setStagedDecoded(null);
      setShareTitle("");
      setLastShare({ url: uploadedUrl, kind, count: files.length, title });
    }).finally(() => {
      stagedUploadLock.current = false;
    });
  };

  const handleStagedCancel = () => {
    if (isUploading || stagedUploadLock.current) return;
    selectionGeneration.current++;
    setIsPrepping(false);
    setStagedFiles(null);
    setStagedDecoded(null);
    setShareTitle("");
    maxDownloads.value = UNLIMITED_SCANS;
    if (fileInputRef.current) fileInputRef.current.value = "";
    haptics.light();
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      stageFiles(files);
    }
  };

  // File input click handler
  const handleFileInputClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (files && files.length > 0) {
      stageFiles(files);
      input.value = "";
    }
  };

  const uploadStatusText = uploadProgress >= 99
    ? (isSpanish ? "Procesando..." : "Processing...")
    : (isSpanish ? "Subiendo..." : "Uploading...");

  const getInputClass = () => {
    const hasRightAction = !isUploading && !isDestructible.value &&
      !(editUrl.value && url.value.trim() !== "");
    const rightPadding = hasRightAction ? "pr-12" : "pr-4";
    const baseClass = `
      w-full pl-4 sm:pl-5 ${rightPadding} py-3.5 sm:py-4 text-base sm:text-lg font-bold text-[#1e1714] text-ellipsis
      bg-[#fffef7] border-3 border-[#1e1714]
      rounded-2xl shadow-[0_3px_0_#1e1714]
      focus:outline-none focus:border-[#1e1714] focus:-translate-y-px
      focus:shadow-[0_4px_0_#1e1714,0_0_0_4px_rgba(255,190,11,0.42)]
      transition-[border-color,box-shadow,transform,background-color] duration-150 ease-out
      placeholder:text-[#7c7267] placeholder:font-semibold
    `;

    if (isDragging) {
      return `${baseClass} border-[#1e1714] bg-[#fef3c7] shadow-[0_4px_0_#1e1714,0_0_0_4px_rgba(255,190,11,0.5)] scale-[1.01]`;
    }

    // Valid stays sepia; invalid is amber + shake, never red (fleet law).
    if (touched && validationState === "invalid") {
      return `${baseClass} border-amber-500 animate-shake`;
    }

    return baseClass;
  };

  const restoreSavedDesign = (design?: SavedQrDesign) => {
    if (!design || typeof design !== "object") return;

    if (
      typeof design.style === "string" &&
      Object.prototype.hasOwnProperty.call(QR_STYLES, design.style)
    ) {
      qrStyle.value = design.style;
      if (customStyle) {
        customStyle.value =
          design.customStyle && isValidCustomStyle(design.customStyle)
            ? design.customStyle
            : null;
      }
    } else if (
      design.style === "custom" &&
      design.customStyle &&
      isValidCustomStyle(design.customStyle)
    ) {
      qrStyle.value = "custom";
      if (customStyle) {
        customStyle.value = design.customStyle;
      }
    }

    if (frameConfig) {
      if (design.frameConfig?.enabled) {
        const theme: BannerTheme = design.frameConfig.theme === "ink" ||
            design.frameConfig.theme === "paper" ||
            design.frameConfig.theme === "accent"
          ? design.frameConfig.theme
          : "accent";
        frameConfig.value = {
          enabled: true,
          caption: (design.frameConfig.caption ?? "").slice(0, 24),
          theme,
        };
      } else {
        frameConfig.value = null;
      }
    }

    if (typeof design.logoUrl === "string") {
      if (design.logoUrl === "") {
        logoUrl.value = "";
      } else if (
        (design.logoUrl.startsWith("data:image/") ||
          design.logoUrl.startsWith("/") ||
          design.logoUrl.startsWith("https://")) &&
        design.logoUrl.length <= MAX_STORED_LOGO_LENGTH
      ) {
        logoUrl.value = design.logoUrl;
      }
    } else {
      logoUrl.value = "";
    }
  };

  const mapHistoryTypeToTemplate = (
    type: HistoryItem["type"],
    content: string,
  ): QRTemplateType => {
    if (
      type === "wifi" ||
      type === "vcard" ||
      type === "whatsapp" ||
      type === "event" ||
      type === "location" ||
      type === "email" ||
      type === "sms" ||
      type === "phone" ||
      type === "social" ||
      type === "text"
    ) {
      return type;
    }
    if (type === "url") {
      const detected = summarizeQrPayload(content).type;
      if (
        detected === "wifi" ||
        detected === "vcard" ||
        detected === "whatsapp" ||
        detected === "event" ||
        detected === "location" ||
        detected === "email" ||
        detected === "sms" ||
        detected === "phone" ||
        detected === "social" ||
        detected === "text"
      ) {
        return detected;
      }
    }
    return "url";
  };

  const handleHistorySelect = (item: HistoryItem) => {
    const loadToStage = item.metadata?.loadToStage === true;

    if (!loadToStage) {
      if (item.type === "media") {
        globalThis.location.href = item.content;
        return;
      }

      if (item.type === "file" && item.metadata?.bucketCode) {
        const bucketCode = item.metadata.bucketCode;
        getOwnerToken("bucket", bucketCode).then((token) => {
          const historyUrl = `/bucket/${bucketCode}${
            token ? `?owner_token=${token}` : ""
          }`;
          globalThis.location.href = historyUrl;
        });
        return;
      }

      if (item.type === "file") {
        globalThis.location.href = item.content;
        return;
      }

      if (item.metadata?.shortCode) {
        const shortCode = item.metadata.shortCode;
        void (async () => {
          const token = (await getOwnerToken("qr", shortCode)) ??
            (await getOwnerToken("dynamic", shortCode));
          if (token) {
            globalThis.location.href = `/edit?token=${token}`;
          } else if (
            typeof item.metadata?.editUrl === "string" &&
            item.metadata.editUrl
          ) {
            globalThis.location.href = item.metadata.editUrl;
          } else {
            addToast(
              isSpanish
                ? "Llave de edición no disponible en este dispositivo."
                : "Edit key unavailable on this device.",
              4000,
            );
          }
        })();
        return;
      }
    }

    if (editUrl.value || isDynamic.value) {
      handleDisableEditable();
    }
    if (isBucket.value) {
      isBucket.value = false;
      bucketUrl.value = "";
    }
    isDestructible.value = false;

    restoreSavedDesign(item.metadata?.design);
    setSelectedTemplate(mapHistoryTypeToTemplate(item.type, item.content));
    url.value = item.content;
    setTouched(true);
    setShowLibrary(false);
  };

  const structuredSummary = !editUrl.value && !isInputFocused && !isUploading
    ? detectStructuredStagePayload(url.value, locale)
    : null;

  // Effect to save to history when a QR is successfully generated/updated
  useEffect(() => {
    if (isBucket.value && bucketUrl.value && url.value && !isCreatingBucket) {
      addToHistory({
        type: "file",
        content: url.value,
        metadata: {
          title: url.value.length > 30
            ? url.value.substring(0, 30) + "..."
            : url.value,
          bucketCode: bucketUrl.value.split("/").pop(),
        },
      });
    }
  }, [
    bucketUrl.value,
    url.value,
    isCreatingBucket,
    isBucket.value,
  ]);

  return (
    <div class="w-full space-y-2.5">
      <LibraryDrawer
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        onSelect={handleHistorySelect}
        lang={locale}
      />

      {/* QR Reader - decode images, screenshots, or camera */}
      <QRReader
        isOpen={showReader}
        onClose={() => {
          setShowReader(false);
          setStagedDecoded(null);
        }}
        url={url}
        initialResult={stagedDecoded}
        lang={locale}
      />

      {/* Create Modal - Rendered here for mobile layout flow */}
      <CreateModal
        isOpen={isCreateModalOpen}
        initialTab={createModalTab}
        initialContentStep={createContentStep}
        onTabChange={setCreateModalTab}
        onShowHistory={() => {
          setIsCreateModalOpen(false);
          setShowLibrary(true);
        }}
        onClose={() => {
          setIsCreateModalOpen(false);
          if (editUrl.value && savedDynamicConfig) {
            if (
              !extractShortCodeFromRedirectUrl(url.value) &&
              extractShortCodeFromRedirectUrl(urlAtSheetOpen.current)
            ) {
              url.value = urlAtSheetOpen.current;
            }
            applyHydratedBehaviorState(savedDynamicConfig);
          }
          const contentChanged = url.value.trim() !== "" &&
            url.value !== urlAtSheetOpen.current;
          const designChanged = qrStyle.value !== styleAtSheetOpen.current ||
            logoUrl.value !== logoAtSheetOpen.current ||
            JSON.stringify(frameConfig?.value ?? null) !==
              frameAtSheetOpen.current ||
            JSON.stringify(customStyle?.value ?? null) !==
              customAtSheetOpen.current;
          // Bridge the "kicked back to the main page" moment: if the sheet
          // changed the QR, say so and point at the save pill.
          if (contentChanged) {
            haptics.success();
            sounds.success();
          } else if (designChanged) {
            haptics.light();
            sounds.click();
          }
        }}
        selectedTemplate={selectedTemplate}
        onSelectTemplate={(template) => {
          setSelectedTemplate(template);
          setTouched(false);
          setValidationState("idle");
        }}
        url={url}
        isDynamic={isDynamic}
        isBucket={isBucket}
        editUrl={editUrl}
        bucketUrl={bucketUrl}
        logoUrl={logoUrl}
        qrStyle={qrStyle}
        scanLimit={scanLimit}
        setScanLimit={setScanLimit}
        expiryDate={expiryDate}
        setExpiryDate={setExpiryDate}
        isBatchMode={isBatchMode}
        setIsBatchMode={setIsBatchMode}
        isSequential={isSequential}
        setIsSequential={setIsSequential}
        sequentialUrls={sequentialUrls}
        setSequentialUrls={setSequentialUrls}
        loopSequence={loopSequence}
        setLoopSequence={setLoopSequence}
        randomSequence={randomSequence}
        setRandomSequence={setRandomSequence}
        dailySpins={dailySpins}
        setDailySpins={setDailySpins}
        batchUrls={batchUrls}
        setBatchUrls={setBatchUrls}
        isGeneratingBatch={isGeneratingBatch}
        batchProgress={batchProgress}
        onGenerateBatch={generateBatchZIP}
        onLockerConfirm={handleLockerConfirm}
        onLockerDisable={handleLockerDisable}
        onTextCardConfirm={handleTextCardConfirm}
        isCreatingLocker={isCreatingBucket}
        onCreateEditable={() => handleCreateEditable(editableLabel)}
        onDisableEditable={handleDisableEditable}
        isCreatingEditable={isCreatingDynamic}
        isUpdatingEditable={isUpdatingDynamic}
        savedDynamicConfig={savedDynamicConfig}
        isDynamicActive={isDynamicActive}
        setIsDynamicActive={setIsDynamicActive}
        onHydrateEditable={handleHydrateEditable}
        onUpdateEditable={handleUpdateEditable}
        splashConfig={splashConfig}
        frameConfig={frameConfig}
        customStyle={customStyle}
        pngSize={pngSize}
        onStageMedia={stageFiles}
        lang={locale}
      />

      <div class="relative group">
        {/* Hidden file input (always mounted so toolbar/dropzone can trigger it) */}
        <input
          ref={fileInputRef}
          type="file"
          class="hidden"
          onChange={handleFileInputChange}
          accept="*/*"
          multiple
        />

        {/* URL/File Input or Structured Summary Bar - Hidden while staging files or when a vertical quick-builder owns the primary input */}
        {!stagedFiles && !hidePrimaryInput && (
          <div
            class="relative"
            data-dropzone="true"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {structuredSummary
              ? (
                <div
                  data-structured-stage-chip={structuredSummary.template}
                  class={`w-full min-h-[56px] sm:min-h-[60px] flex items-center justify-between gap-2 pl-3.5 sm:pl-4 pr-2.5 py-2 ${STAGE_INPUT} ${
                    isDragging
                      ? "border-[#1e1714] bg-[#fef3c7] shadow-[0_4px_0_#1e1714,0_0_0_4px_rgba(255,190,11,0.5)] scale-[1.01]"
                      : ""
                  } transition-[border-color,box-shadow,transform,background-color] duration-150 ease-out`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTemplate(structuredSummary.template);
                      setShowLibrary(false);
                      setShowReader(false);
                      setCreateModalTab("type");
                      setCreateContentStep("fill");
                      setIsCreateModalOpen(true);
                      setCreateHasUpdates(false);
                      haptics.light();
                      sounds.click();
                    }}
                    aria-label={isSpanish
                      ? `${structuredSummary.typeLabel}: ${structuredSummary.label}. Editar contenido`
                      : `${structuredSummary.typeLabel}: ${structuredSummary.label}. Edit content`}
                    class="group/chip flex-1 min-w-0 min-h-[40px] flex items-center justify-between gap-2.5 text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1e1714]"
                  >
                    <span class="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        class="w-8 h-8 rounded-xl border-2 border-[#1e1714] bg-[#f7ecdc] flex items-center justify-center shrink-0 text-[#1e1714]"
                      >
                        <StageGlyph
                          kind={structuredSummary.template}
                          size={16}
                        />
                      </span>
                      <span class="font-black text-sm sm:text-base text-[#1e1714] truncate">
                        {structuredSummary.label}
                      </span>
                    </span>
                    <span class="shrink-0 px-2.5 py-1 rounded-lg border-2 border-[#1e1714] bg-[#f7ecdc] group-hover/chip:bg-amber-200 text-xs font-black text-[#1e1714] shadow-[0_1.5px_0_#1e1714] transition-colors">
                      {isSpanish ? "Editar" : "Edit"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      url.value = "";
                      isDestructible.value = false;
                      setSelectedTemplate("url");
                      setValidationState("idle");
                      setTouched(false);
                      haptics.light();
                      requestAnimationFrame(() =>
                        textInputRef.current?.focus()
                      );
                    }}
                    aria-label={isSpanish
                      ? "Borrar contenido del QR"
                      : "Clear QR content"}
                    title={isSpanish ? "Borrar" : "Clear"}
                    class="shrink-0 min-w-[36px] min-h-[36px] w-9 h-9 rounded-full border-2 border-[#1e1714] bg-[#fffef7] hover:bg-amber-100 active:scale-90 transition-transform flex items-center justify-center font-black text-xs text-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                  >
                    ✕
                  </button>
                </div>
              )
              : (
                <>
                  <input
                    ref={textInputRef}
                    type="text"
                    value={url.value}
                    readOnly={Boolean(editUrl.value)}
                    onInput={handleInput}
                    onKeyDown={(e: KeyboardEvent) => {
                      if (
                        e.key === "Enter" &&
                        isDynamic.value &&
                        !editUrl.value &&
                        !isCreatingDynamic &&
                        looksLikeUrl(url.value)
                      ) {
                        e.preventDefault();
                        handleCreateEditable(editableLabel);
                        return;
                      }
                      if (
                        editUrl.value &&
                        !e.metaKey &&
                        !e.ctrlKey &&
                        !e.altKey &&
                        (e.key.length === 1 ||
                          e.key === "Backspace" ||
                          e.key === "Delete")
                      ) {
                        e.preventDefault();
                        addToast(
                          isSpanish
                            ? "Link editable bloqueado — toca Estático o Desvincular para editar el URL directo"
                            : "Editable link locked — tap Static or Detach to edit the raw URL",
                          3000,
                        );
                      }
                    }}
                    onFocus={() => {
                      setIsInputFocused(true);
                      handleFocus();
                    }}
                    onBlur={(e: FocusEvent) => {
                      (e.target as HTMLInputElement).scrollLeft = 0;
                      setIsInputFocused(false);
                      setTouched(true);
                    }}
                    placeholder={isDragging
                      ? (isSpanish ? "Suelta archivo aquí…" : "Drop file here…")
                      : (isDynamic.value && !editUrl.value
                        ? (isSpanish
                          ? "Link de destino (https://…)"
                          : "Destination URL (https://…)")
                        : (isSpanish
                          ? "Pega un link, texto o archivo"
                          : "Paste a link, text, or drop a file"))}
                    aria-label={isSpanish
                      ? "Link, texto o archivo para codificar en QR"
                      : "URL, text, or file to encode in QR code"}
                    aria-invalid={validationState === "invalid"}
                    aria-describedby={validationState === "invalid"
                      ? "input-error"
                      : undefined}
                    class={getInputClass()}
                    disabled={isUploading}
                  />

                  {/* Context-aware right action: Upload file when empty, Clear ✕ when text is present */}
                  {!isUploading && !isDestructible.value &&
                    url.value.trim() === "" && (
                    <button
                      type="button"
                      onClick={handleFileInputClick}
                      class="absolute right-1.5 top-1/2 transform -translate-y-1/2
                           w-11 h-11 flex items-center justify-center rounded-xl
                           text-[#1e1714] hover:bg-[#1e1714]/[0.06] hover:scale-105 transition-all"
                      aria-label={isSpanish ? "Subir archivo" : "Upload file"}
                      title={isSpanish ? "Subir archivo" : "Upload file"}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M21 11.5 12.5 20a5.5 5.5 0 0 1-7.8-7.8l9-9a3.5 3.5 0 0 1 5 5l-9 9a1.5 1.5 0 0 1-2.1-2.1L16 6.7" />
                      </svg>
                    </button>
                  )}

                  {!isUploading && !isDestructible.value && !editUrl.value &&
                    url.value.trim() !== "" && (
                    <button
                      type="button"
                      onClick={() => {
                        url.value = "";
                        isDynamic.value = false;
                        setValidationState("idle");
                        setTouched(false);
                        haptics.light();
                        requestAnimationFrame(() =>
                          textInputRef.current?.focus()
                        );
                      }}
                      class="absolute right-1.5 top-1/2 transform -translate-y-1/2
                           w-11 h-11 flex items-center justify-center rounded-xl
                           text-[#1e1714] group/clear"
                      aria-label={isSpanish
                        ? "Borrar enlace o texto"
                        : "Clear link or text"}
                      title={isSpanish ? "Borrar" : "Clear"}
                    >
                      <span class="w-7 h-7 rounded-full border-2 border-[#1e1714] bg-[#f7ecdc] group-hover/clear:bg-[#ffbe0b] group-active/clear:scale-90 transition-all flex items-center justify-center text-xs font-black text-[#1e1714]">
                        ✕
                      </span>
                    </button>
                  )}

                  {/* Upload progress */}
                  {isUploading && (
                    <div class="absolute inset-x-0 bottom-0 h-1 bg-[#efe9dc] rounded-b-xl overflow-hidden">
                      <div
                        class="h-full bg-[#ffbe0b] transition-all duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  )}
                </>
              )}
          </div>
        )}

        {/* Helper text */}
        {touched && validationState === "invalid" && url.value.trim() !== "" &&
          (
            <p
              id="input-error"
              class="text-amber-800 text-sm font-bold mt-2 text-center animate-slide-down"
              role="alert"
            >
              {isSpanish
                ? "Pega un link, escribe algo o suelta un archivo"
                : "Enter any text, URL, or drop a file"}
            </p>
          )}

        {/* Upload error */}
        {uploadError && (
          <p
            class="text-amber-800 text-sm font-bold mt-2 text-center animate-slide-down"
            role="alert"
          >
            {uploadError}
          </p>
        )}

        {/* Staged file panel — pick a download limit, then upload */}
        {stagedFiles && (
          <>
            {stagedDecoded && (
              <button
                type="button"
                onClick={() => {
                  // Preserve decoded data for the reader, but invalidate pending prep.
                  if (isUploading || stagedUploadLock.current) return;
                  selectionGeneration.current++;
                  setStagedFiles(null);
                  maxDownloads.value = UNLIMITED_SCANS;
                  if (fileInputRef.current) fileInputRef.current.value = "";
                  setShowReader(true);
                  haptics.medium();
                }}
                class="w-full mt-4 min-h-[48px] rounded-xl border-3 border-[#1e1714] bg-[var(--qr-theme-tint,#fce7f3)] px-4 py-3 text-sm font-black text-[#1e1714] shadow-chunky hover:-translate-y-0.5 transition animate-slide-down inline-flex items-center justify-center gap-2"
              >
                <StageGlyph kind="magnifier" size={16} />
                <span>
                  {isSpanish
                    ? "Esta imagen es un código QR · leerlo en su lugar"
                    : "This image is a QR code · read it instead"}
                </span>
              </button>
            )}
            <FileUploadOptions
              files={stagedFiles}
              maxDownloads={maxDownloads}
              isUploading={isUploading}
              isPrepping={isPrepping}
              title={shareTitle}
              setTitle={setShareTitle}
              onConfirm={handleStagedConfirm}
              onCancel={handleStagedCancel}
              onReorderFiles={(newFiles) => setStagedFiles(newFiles)}
              lang={locale}
            />
          </>
        )}

        {/* It's alive: open it, copy it, sticker it */}
        {lastShare && !stagedFiles && !isUploading &&
          url.value === lastShare.url && (
          <ShareReady
            share={lastShare}
            frameConfig={frameConfig}
            onUpdateUrl={(nextUrl) => {
              url.value = nextUrl;
              setLastShare((prev) => prev ? { ...prev, url: nextUrl } : null);
            }}
            lang={locale}
          />
        )}

        {/* In-flow Link Mode Bar (progressive disclosure on valid URLs or active editable QRs) */}
        {!stagedFiles && !isUploading && !isBucket.value &&
          !isDestructible.value && !structuredSummary &&
          (looksLikeUrl(url.value) || isDynamic.value ||
            Boolean(editUrl.value)) &&
          !(lastShare && url.value === lastShare.url) && (
          <div class="mt-3 space-y-2 animate-slide-down">
            {
              /* A recessed track, not a card: the switch modifies the link,
                it isn't an action. Only the active segment lifts. */
            }
            <div
              role="group"
              aria-label={isSpanish ? "Modo de enlace QR" : "QR link mode"}
              class={`${STAGE_WELL} grid grid-cols-2 gap-0.5`}
            >
              {(() => {
                const staticActive = !isDynamic.value && !editUrl.value &&
                  !isCreatingDynamic;
                const seg = (active: boolean) =>
                  `min-h-[30px] px-2 rounded-[9px] flex items-center justify-center gap-1.5 leading-none transition-[transform,box-shadow,background-color] duration-[70ms] border-2 ${
                    active
                      ? "bg-[#fffef7] border-[#1e1714] text-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                      : "border-transparent text-[#1e1714] hover:bg-[#fffef7]/70 active:translate-y-px"
                  }`;
                const title = "text-[13px] font-black whitespace-nowrap";
                const badge =
                  "text-[10px] font-black leading-none px-1.5 py-0.5 rounded-full bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] whitespace-nowrap";
                return (
                  <>
                    <button
                      type="button"
                      aria-pressed={staticActive}
                      onClick={() => {
                        if (editUrl.value || isDynamic.value) {
                          handleDisableEditable();
                          haptics.light();
                        }
                      }}
                      class={seg(staticActive)}
                    >
                      <span class={title}>
                        {isSpanish ? "Estático" : "Static"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isCreatingDynamic}
                      aria-pressed={!staticActive}
                      onClick={() => {
                        if (!editUrl.value && !isCreatingDynamic) {
                          if (looksLikeUrl(url.value)) {
                            handleCreateEditable(editableLabel);
                          } else {
                            isDynamic.value = true;
                            haptics.light();
                            requestAnimationFrame(() =>
                              textInputRef.current?.focus()
                            );
                          }
                        }
                      }}
                      class={seg(!staticActive)}
                    >
                      <span class={title}>Editable</span>
                      {(isCreatingDynamic || editUrl.value) && (
                        <span class={badge}>
                          {isCreatingDynamic
                            ? "…"
                            : (isSpanish ? "activo" : "live")}
                        </span>
                      )}
                    </button>
                  </>
                );
              })()}
            </div>

            {isDynamic.value && !editUrl.value && (
              <div
                data-editable-armed
                class="bg-[#fffef7] border-2 border-[#1e1714] rounded-2xl p-2.5 space-y-2 shadow-[0_2px_0_#1e1714] animate-slide-down"
              >
                <div class="flex items-center gap-2">
                  <input
                    type="text"
                    value={editableLabel}
                    maxLength={64}
                    onInput={(e) =>
                      setEditableLabel((e.target as HTMLInputElement).value)}
                    onKeyDown={(e: KeyboardEvent) => {
                      if (
                        e.key === "Enter" &&
                        looksLikeUrl(url.value) &&
                        !isCreatingDynamic
                      ) {
                        e.preventDefault();
                        handleCreateEditable(editableLabel);
                      }
                    }}
                    placeholder={isSpanish
                      ? "Nombre (ej. Menú, Mesa 4)"
                      : "Name (e.g. Lunch Menu)"}
                    aria-label={isSpanish ? "Nombre del QR" : "QR name"}
                    class="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl border-2 border-[#1e1714]/25 focus:border-[#1e1714] focus:outline-none bg-[#fbf1e4] text-base sm:text-xs font-bold text-[#1e1714] placeholder:text-[#7c7267]"
                  />
                  <button
                    type="button"
                    disabled={!looksLikeUrl(url.value) || isCreatingDynamic}
                    onClick={() => handleCreateEditable(editableLabel)}
                    class={`${STAGE_PRESS} shrink-0 min-h-[38px] px-3 py-1.5 rounded-xl border-2 border-[#1e1714] bg-[#ffbe0b] hover:bg-[#ffd04a] text-xs font-black text-[#1e1714] shadow-[0_1.5px_0_#1e1714] disabled:opacity-45 disabled:pointer-events-none whitespace-nowrap`}
                  >
                    {isCreatingDynamic
                      ? "…"
                      : (isSpanish ? "Crear →" : "Create →")}
                  </button>
                </div>
                {!looksLikeUrl(url.value) && (
                  <p class="text-[11px] font-bold text-[#57524b] px-0.5">
                    {url.value.trim()
                      ? (isSpanish
                        ? "Los QR editables necesitan un link (https://…)."
                        : "Editable QRs need a destination link (https://…).")
                      : (isSpanish
                        ? "Pega arriba tu link para crear el QR editable."
                        : "Paste your destination link above to mint an editable QR.")}
                  </p>
                )}
              </div>
            )}

            {editUrl.value && (
              <div
                class={`${STAGE_WELL} space-y-1.5 p-1.5 bg-[var(--qr-theme-tint,#fdf2f8)] text-xs font-bold text-[#1e1714]`}
              >
                <input
                  type="text"
                  value={editableLabel}
                  maxLength={64}
                  onInput={(e) => {
                    const next = (e.target as HTMLInputElement).value;
                    setEditableLabel(next);
                    const code = extractShortCodeFromRedirectUrl(url.value);
                    if (code) {
                      const clean = next.trim();
                      updateHistoryItem(
                        (item) =>
                          item.metadata?.shortCode === code ||
                          item.content.includes(`code=${code}`),
                        (item) => ({
                          ...item,
                          metadata: {
                            ...item.metadata,
                            label: clean || undefined,
                            title: clean ||
                              (typeof item.metadata?.destinationUrl === "string"
                                ? item.metadata.destinationUrl
                                : item.content),
                          },
                        }),
                      );
                    }
                  }}
                  placeholder={isSpanish
                    ? "Nombra este QR (ej. Menú Comida, Mesa 4)"
                    : "Name this QR (e.g. Lunch Menu, Table 4)"}
                  aria-label={isSpanish ? "Nombre del QR" : "QR name"}
                  class="w-full min-h-[34px] px-2.5 py-1 rounded-lg border border-[#1e1714]/35 focus:border-[#1e1714] focus:outline-none bg-[#fffef7] text-base sm:text-xs font-bold text-[#1e1714] placeholder:text-[#7c7267]"
                />
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleDisableEditable();
                      haptics.light();
                      textInputRef.current?.focus();
                    }}
                    class={`${STAGE_TOOL_BTN} ${STAGE_PRESS} min-h-[32px] px-2 rounded-lg font-black text-[11px] sm:text-xs whitespace-nowrap`}
                  >
                    {isSpanish ? "Desvincular" : "Detach"}
                  </button>
                  <div class="flex flex-wrap items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        globalThis.dispatchEvent(
                          new CustomEvent("qrb-flip-stats", {
                            detail: { open: true },
                          }),
                        );
                        haptics.light();
                      }}
                      class={`${STAGE_TOOL_BTN} ${STAGE_PRESS} min-h-[32px] px-2 rounded-lg font-black text-[11px] sm:text-xs whitespace-nowrap`}
                    >
                      {isSpanish ? "Datos ↻" : "Stats ↻"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(editUrl.value);
                          haptics.success();
                          addToast(
                            isSpanish
                              ? "Link de edición copiado"
                              : "Edit link copied",
                          );
                        } catch {
                          haptics.error();
                        }
                      }}
                      class={`${STAGE_TOOL_BTN} ${STAGE_PRESS} min-h-[32px] px-2 rounded-lg font-black text-[11px] sm:text-xs whitespace-nowrap`}
                    >
                      {isSpanish ? "Copiar llave" : "Copy key"}
                    </button>
                    <a
                      href={isSpanish
                        ? `${editUrl.value}${
                          editUrl.value.includes("?") ? "&" : "?"
                        }lang=es`
                        : editUrl.value}
                      class={`${STAGE_TOOL_BTN} ${STAGE_PRESS} min-h-[32px] inline-flex items-center px-2 rounded-lg bg-[#1e1714] text-[#fffef7] hover:bg-[#3b2e25] font-black text-[11px] sm:text-xs whitespace-nowrap`}
                    >
                      {isSpanish ? "Panel ↗" : "Manage ↗"}
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Upload progress text */}
        {isUploading && (
          <p class="text-[#574c44] text-sm mt-2 text-center animate-pulse">
            {uploadStatusText} {uploadProgress}%
          </p>
        )}
      </div>

      {/* Toolbar - Below input so users enter data first, then customize (hidden while staging upload) */}
      {!stagedFiles && (
        <SmartInputToolbar
          selectedTemplate={selectedTemplate}
          onOpenCreate={(tab) => {
            setShowLibrary(false);
            setShowReader(false);
            setCreateModalTab(tab);
            setCreateContentStep("pick");
            setIsCreateModalOpen(true);
            setCreateHasUpdates(false);
          }}
          onOpenInspector={() => {
            setIsCreateModalOpen(false);
            setShowLibrary(false);
            setShowReader(true);
          }}
          createHasUpdates={createHasUpdates}
          openPanel={isCreateModalOpen
            ? createModalTab
            : showReader
            ? "inspect"
            : null}
          isBucket={isBucket.value && bucketUrl.value !== ""}
          isBatchMode={isBatchMode}
          lang={locale}
        />
      )}
    </div>
  );
}
