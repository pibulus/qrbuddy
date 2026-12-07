import { type Signal, useSignal } from "@preact/signals";
import ModalCloseButton from "./modal/ModalCloseButton.tsx";
import { useEffect, useRef, useState } from "preact/hooks";

import type { CreateBucketOptions } from "../hooks/useBucketCreator.ts";
import {
  extractShortCodeFromRedirectUrl,
  hydrateBehaviorStateFromConfig,
  type SavedDynamicQRConfig,
} from "../hooks/useDynamicQR.ts";
import { QR_TEMPLATES, QRTemplateType } from "../types/qr-templates.ts";
import type { QRStyle } from "../types/qr-types.ts";
import { haptics } from "../utils/haptics.ts";
import { getClientLocale, type Locale } from "../utils/i18n.ts";
import { getQRThemeStyleVars, getQRThemeTokens } from "../utils/qr-styles.ts";
import { sounds } from "../utils/sounds.ts";
import { looksLikeUrl } from "../utils/url.ts";
import ChoiceRow from "./create-modal/ChoiceRow.tsx";
import CompletionState, {
  type CompletionKind,
} from "./create-modal/CompletionState.tsx";
import DesignTab, { resetQrDesignState } from "./create-modal/DesignTab.tsx";
import DesignPreview from "./create-modal/DesignPreview.tsx";
import BatchSettings from "./extras/BatchSettings.tsx";
import EditableLinkSettings from "./extras/EditableLinkSettings.tsx";
import LockerSettings from "./extras/LockerSettings.tsx";
import MultiLinkSettings from "./extras/MultiLinkSettings.tsx";
import SplashSettings from "./extras/SplashSettings.tsx";
import TimeBombSettings from "./extras/TimeBombSettings.tsx";
import { useModalShell } from "./modal/useModalShell.ts";
import EmailForm from "./templates/EmailForm.tsx";
import EventForm from "./templates/EventForm.tsx";
import LocationForm from "./templates/LocationForm.tsx";
import MediaHubForm from "./templates/MediaHubForm.tsx";
import PhoneForm from "./templates/PhoneForm.tsx";
import SMSForm from "./templates/SMSForm.tsx";
import SocialHubForm from "./templates/SocialHubForm.tsx";
import VCardForm from "./templates/VCardForm.tsx";
import WebsiteForm from "./templates/WebsiteForm.tsx";
import WhatsAppForm from "./templates/WhatsAppForm.tsx";
import WiFiForm from "./templates/WiFiForm.tsx";
import { addToast } from "../islands/ToastManager.tsx";
import {
  DEFAULT_NOTE_STYLE,
  NOTE_HEADER_STYLES,
  NOTE_TEXT_STYLES,
  type NoteStyleConfig,
} from "../utils/note-styles.ts";

export type ActiveTab = "type" | "options" | "design";

// The sheet header names the open tab so the title explains the screen —
// one plain sentence of what, one of the choices on it.
const SHEET_HEADINGS: Record<
  ActiveTab,
  Record<"en" | "es", { title: string; sub: string }>
> = {
  type: {
    en: {
      title: "What the QR holds.",
      sub: "Link, Wi-Fi, contact card, file, text…",
    },
    es: {
      title: "Qué lleva el QR.",
      sub: "Enlace, Wi-Fi, contacto, archivo, texto…",
    },
  },
  options: {
    en: {
      title: "How the QR behaves.",
      sub: "Editable link, scan limits, roulette, cover page.",
    },
    es: {
      title: "Cómo se comporta el QR.",
      sub: "Link editable, límites, ruleta, portada.",
    },
  },
  design: {
    en: {
      title: "How the QR looks.",
      sub: "Palette, finish, dot shapes, logo & print kit.",
    },
    es: {
      title: "Cómo se ve el QR.",
      sub: "Paleta, acabado, puntos, logo e imprenta.",
    },
  },
};
type TypeIntent = "qr" | "share-file" | "collect-files";
type ContentStep = "pick" | "fill";

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Tab to land on when the sheet opens; the home row's Design button
   * jumps straight to Design, everything else starts at Content. */
  initialTab?: ActiveTab;
  /** Whether Content opens on the 2x4 picker grid or straight on the active template form. */
  initialContentStep?: ContentStep;
  /** Fires when the open sheet changes tab, so the stage trigger can latch. */
  onTabChange?: (tab: ActiveTab) => void;
  onShowHistory?: () => void;
  selectedTemplate: QRTemplateType;
  onSelectTemplate: (template: QRTemplateType) => void;
  url: Signal<string>;
  isDynamic: Signal<boolean>;
  isBucket: Signal<boolean>;
  editUrl: Signal<string>;
  bucketUrl: Signal<string>;
  logoUrl: Signal<string>;
  qrStyle: Signal<string>;
  scanLimit: number | null;
  setScanLimit: (limit: number | null) => void;
  expiryDate: string;
  setExpiryDate: (date: string) => void;
  isBatchMode: boolean;
  setIsBatchMode: (isBatch: boolean) => void;
  isSequential: boolean;
  setIsSequential: (isSeq: boolean) => void;
  sequentialUrls: string[];
  setSequentialUrls: (urls: string[]) => void;
  loopSequence: boolean;
  setLoopSequence: (loop: boolean) => void;
  randomSequence?: boolean;
  setRandomSequence?: (random: boolean) => void;
  dailySpins?: number | null;
  setDailySpins?: (spins: number | null) => void;
  batchUrls: string;
  setBatchUrls: (urls: string) => void;
  isGeneratingBatch: boolean;
  batchProgress: number;
  onGenerateBatch: (format?: "png" | "svg" | "both") => void;
  onLockerConfirm: (options: CreateBucketOptions) => Promise<boolean>;
  onLockerDisable: () => void;
  onTextCardConfirm: (
    text: string,
    noteStyle?: NoteStyleConfig,
  ) => Promise<boolean>;
  isCreatingLocker: boolean;
  onCreateEditable: () => void;
  onDisableEditable?: () => void;
  isCreatingEditable: boolean;
  isUpdatingEditable?: boolean;
  savedDynamicConfig?: SavedDynamicQRConfig | null;
  isDynamicActive?: boolean;
  setIsDynamicActive?: (active: boolean) => void;
  onHydrateEditable?: () => Promise<SavedDynamicQRConfig | null>;
  onUpdateEditable?: () => Promise<
    { ok: true } | { ok: false; error: string }
  >;
  splashConfig: Signal<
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
  >;
  frameConfig?: Signal<{ enabled: boolean; caption: string } | null>;
  customStyle?: Signal<QRStyle | null>;
  pngSize?: Signal<1000 | 2000 | 3000>;
  onStageMedia?: (files: File[]) => void;
  lang?: Locale;
}

const CONTACT_TYPES: QRTemplateType[] = ["whatsapp", "phone", "sms", "email"];
const CONTACT_HUB_TYPES: QRTemplateType[] = [
  "vcard",
  "whatsapp",
  "social",
  "phone",
  "sms",
  "email",
];
const EVENT_PLACE_TYPES: QRTemplateType[] = ["event", "location"];

const CONTACT_SEGMENTS: {
  key: QRTemplateType;
  label: string;
  labelEs: string;
  icon: string;
}[] = [
  { key: "whatsapp", label: "WhatsApp", labelEs: "WhatsApp", icon: "💬" },
  { key: "phone", label: "Call", labelEs: "Llamar", icon: "📞" },
  { key: "sms", label: "SMS", labelEs: "SMS", icon: "✉️" },
  { key: "email", label: "Email", labelEs: "Correo", icon: "📧" },
];

const QR_TYPE_COPY: Partial<
  Record<
    QRTemplateType,
    {
      label: string;
      labelEs: string;
      description: string;
      descriptionEs: string;
    }
  >
> = {
  url: {
    label: "Link",
    labelEs: "Enlace o Texto",
    description: "Website or page.",
    descriptionEs: "Página web o link directo.",
  },
  text: {
    label: "Plain text",
    labelEs: "Nota de Texto",
    description: "Note, code, or secret.",
    descriptionEs: "Nota, código o mensaje secreto.",
  },
  wifi: {
    label: "Wi-Fi",
    labelEs: "Red Wi-Fi",
    description: "Join without typing the password.",
    descriptionEs: "Conéctate sin escribir la contraseña.",
  },
  vcard: {
    label: "Contact card",
    labelEs: "Tarjeta de Contacto",
    description: "One scan saves straight to contacts.",
    descriptionEs: "Un escaneo guarda el contacto directo.",
  },
  whatsapp: {
    label: "WhatsApp",
    labelEs: "WhatsApp",
    description: "Start a WhatsApp chat with a draft message.",
    descriptionEs: "Abre chat de WhatsApp con mensaje listo.",
  },
  event: {
    label: "Event",
    labelEs: "Evento",
    description: "Add event straight to calendar.",
    descriptionEs: "Guarda el evento en el calendario.",
  },
  location: {
    label: "Map pin",
    labelEs: "Mapa",
    description: "Venue address or GPS coordinates.",
    descriptionEs: "Dirección del lugar o coordenadas GPS.",
  },
  social: {
    label: "Social profile",
    labelEs: "Perfil Social",
    description: "Bio links, Instagram, YouTube & more.",
    descriptionEs: "Links en bio, Instagram, YouTube y más.",
  },
  sms: {
    label: "Text message",
    labelEs: "Mensaje SMS",
    description: "Open a pre-filled SMS.",
    descriptionEs: "Abre un SMS listo para enviar.",
  },
  email: {
    label: "Email",
    labelEs: "Correo",
    description: "Open a pre-filled email.",
    descriptionEs: "Abre un correo listo para enviar.",
  },
  phone: {
    label: "Phone call",
    labelEs: "Llamada",
    description: "Dial a number straight from the scan.",
    descriptionEs: "Marca un número directo al escanear.",
  },
};

export default function CreateModal({
  isOpen,
  onClose,
  initialTab = "type",
  initialContentStep = "pick",
  onTabChange,
  onShowHistory: _onShowHistory,
  selectedTemplate,
  onSelectTemplate,
  url,
  isDynamic,
  isBucket,
  editUrl,
  bucketUrl,
  logoUrl,
  qrStyle,
  scanLimit,
  setScanLimit,
  expiryDate,
  setExpiryDate,
  isBatchMode,
  setIsBatchMode,
  isSequential,
  setIsSequential,
  sequentialUrls,
  setSequentialUrls,
  loopSequence,
  setLoopSequence,
  randomSequence,
  setRandomSequence,
  dailySpins,
  setDailySpins,
  batchUrls,
  setBatchUrls,
  isGeneratingBatch,
  batchProgress,
  onGenerateBatch,
  onLockerConfirm,
  onLockerDisable,
  onTextCardConfirm,
  isCreatingLocker,
  onCreateEditable,
  onDisableEditable,
  isCreatingEditable,
  isUpdatingEditable = false,
  savedDynamicConfig = null,
  isDynamicActive = true,
  setIsDynamicActive,
  onHydrateEditable,
  onUpdateEditable,
  splashConfig,
  frameConfig,
  customStyle,
  pngSize,
  onStageMedia,
  lang,
}: CreateModalProps) {
  const locale = getClientLocale(lang);
  const isSpanish = locale === "es";
  const photoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const fillStageRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Record<ActiveTab, HTMLButtonElement | null>>({
    type: null,
    options: null,
    design: null,
  });

  const scrollBodyToTop = () => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  };

  const handlePhotoSelect = () => {
    photoInputRef.current?.click();
    haptics.light();
    sounds.click();
  };

  const handleAudioSelect = () => {
    audioInputRef.current?.click();
    haptics.light();
    sounds.click();
  };

  const [activeTab, setActiveTab] = useState<ActiveTab>("type");
  const [typeIntent, setTypeIntent] = useState<TypeIntent>("qr");
  const [contentStep, setContentStep] = useState<ContentStep>("pick");
  const [completionKind, setCompletionKind] = useState<CompletionKind | null>(
    null,
  );
  const completionDownload = useSignal(false);
  const [_showLockerSettings, setShowLockerSettings] = useState(false);
  const [isLimitSettingsOpen, setIsLimitSettingsOpen] = useState(false);
  const [expandedBehavior, setExpandedBehavior] = useState<
    "roulette" | "splash" | "limits" | "none" | null
  >(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSavingDynamic, setIsSavingDynamic] = useState(false);
  const [noteStyle, setNoteStyle] = useState<NoteStyleConfig>(
    DEFAULT_NOTE_STYLE,
  );
  const busySavingDynamic = isUpdatingEditable || isSavingDynamic;

  const lockerActive = isBucket.value && bucketUrl.value !== "";
  const splashActive = splashConfig.value?.enabled ?? false;

  useEffect(() => {
    if (scanLimit !== null || expiryDate !== "") {
      setIsLimitSettingsOpen(true);
    }
  }, [scanLimit, expiryDate]);

  useEffect(() => {
    setSaveError(null);
  }, [
    isSequential,
    sequentialUrls,
    loopSequence,
    randomSequence,
    dailySpins,
    splashConfig.value,
    scanLimit,
    expiryDate,
    isDynamicActive,
    url.value,
  ]);

  useEffect(() => {
    if (!isOpen) {
      setTypeIntent("qr");
      setContentStep("pick");
      setCompletionKind(null);
      setShowLockerSettings(false);
      setSaveError(null);
      setIsSavingDynamic(false);
    } else {
      setActiveTab(initialTab);
      setContentStep(initialContentStep);
      setSaveError(null);
      if (isDynamic.value && editUrl.value) {
        if (savedDynamicConfig) {
          const hydrated = hydrateBehaviorStateFromConfig(savedDynamicConfig);
          setIsLimitSettingsOpen(
            hydrated.scanLimit !== null || hydrated.expiryDate !== "",
          );
        }
        void onHydrateEditable?.().then((cfg) => {
          if (cfg) {
            const hydrated = hydrateBehaviorStateFromConfig(cfg);
            setIsLimitSettingsOpen(
              hydrated.scanLimit !== null || hydrated.expiryDate !== "",
            );
          }
        });
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) onTabChange?.(activeTab);
  }, [isOpen, activeTab]);

  useEffect(() => {
    if (!isOpen || activeTab !== "type" || contentStep !== "fill") return;
    const timer = setTimeout(() => {
      const firstInput = fillStageRef.current?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]), textarea',
      );
      firstInput?.focus();
    }, 40);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    activeTab,
    contentStep,
    selectedTemplate,
    typeIntent,
    isBatchMode,
  ]);

  // Dialog behaviour (Escape, scroll-lock, focus trap, backdrop click) lives
  // in the shared modal shell.
  const shell = useModalShell({
    open: isOpen,
    onClose,
  });

  useEffect(() => {
    if (completionKind && !bucketUrl.value) {
      setCompletionKind(null);
    }
  }, [completionKind, bucketUrl.value]);

  if (!shell.mounted) return null;

  const activateDynamicBase = (mintIfReady = false) => {
    isDynamic.value = true;
    isBucket.value = false;
    bucketUrl.value = "";
    setIsBatchMode(false);
    setShowLockerSettings(false);
    if (
      mintIfReady &&
      !editUrl.value &&
      !isCreatingEditable &&
      url.value.trim() !== ""
    ) {
      onCreateEditable();
    }
  };

  const disableDynamicBase = () => {
    const hadExtras = isSequential || scanLimit !== null || expiryDate !== "" ||
      (splashConfig.value?.enabled ?? false) || !isDynamicActive;
    isDynamic.value = false;
    editUrl.value = "";
    onDisableEditable?.();
    setIsSequential(false);
    setIsLimitSettingsOpen(false);
    setScanLimit(null);
    setExpiryDate("");
    setIsDynamicActive?.(true);
    setSaveError(null);
    splashConfig.value = null;
    if (hadExtras) {
      addToast(
        isSpanish ? "Extras editables desactivados" : "Editable extras cleared",
      );
    }
  };

  const handleTemplateSelect = (template: QRTemplateType) => {
    if (selectedTemplate !== template) {
      url.value = "";
    }
    setTypeIntent("qr");
    setIsBatchMode(false);
    setShowLockerSettings(false);
    onSelectTemplate(template);
    setContentStep("fill");
    scrollBodyToTop();
    haptics.medium();
  };

  const handleShareFileSelect = () => {
    disableDynamicBase();
    setTypeIntent("share-file");
    setCompletionKind(null);
    setIsBatchMode(false);
    setShowLockerSettings(false);
    setContentStep("fill");
    scrollBodyToTop();
    haptics.medium();
  };

  const handleCollectFilesSelect = () => {
    disableDynamicBase();
    setTypeIntent("collect-files");
    setCompletionKind(null);
    setShowLockerSettings(true);
    setIsBatchMode(false);
    setContentStep("fill");
    scrollBodyToTop();
    haptics.medium();
  };

  const handleBulkCreateSelect = () => {
    if (lockerActive) {
      addToast(
        isSpanish
          ? "Buzón desconectado de este QR"
          : "Locker cleared from this QR",
      );
    }
    disableDynamicBase();
    setTypeIntent("qr");
    setShowLockerSettings(false);
    setIsBatchMode(true);
    isBucket.value = false;
    bucketUrl.value = "";
    setContentStep("fill");
    scrollBodyToTop();
    haptics.medium();
  };

  const handleLockerConfirmWrapper = async (options: CreateBucketOptions) => {
    const success = await onLockerConfirm(options);
    if (success) {
      setShowLockerSettings(false);
      setIsLimitSettingsOpen(false);
      setScanLimit(null);
      setExpiryDate("");
      splashConfig.value = null;
      setTypeIntent("collect-files");
      setCompletionKind("collect-files");
      setActiveTab("type");
      void handleCopyResult(
        isSpanish ? "¡Link copiado!" : "Share link copied!",
        false,
      );
    }
    return success;
  };

  const handleLockerDisableWrapper = () => {
    onLockerDisable();
    setCompletionKind(null);
    setShowLockerSettings(false);
  };

  const handleTextCardConfirm = async () => {
    const success = await onTextCardConfirm(url.value, noteStyle);
    if (success) {
      setTypeIntent("qr");
      setCompletionKind("text-card");
      setActiveTab("type");
      void handleCopyResult(
        isSpanish ? "¡Link de nota copiado!" : "Text card link copied!",
        false,
      );
    }
  };

  async function handleCopyResult(
    message = isSpanish ? "¡Link copiado!" : "Link copied!",
    showFailure = true,
  ) {
    const resultUrl = bucketUrl.value;
    if (!resultUrl) return;

    try {
      await navigator.clipboard.writeText(resultUrl);
      addToast(message);
      haptics.copy();
    } catch (error) {
      console.error("Copy result link failed:", error);
      if (showFailure) {
        addToast(
          isSpanish ? "No se pudo copiar el link" : "Couldn't copy link",
          3000,
        );
      }
      haptics.error();
    }
  }

  const handleShareResult = async () => {
    const resultUrl = bucketUrl.value;
    if (!resultUrl) return;

    const isFilePage = completionKind === "share-file";
    const isTextCard = completionKind === "text-card";
    const title = isTextCard
      ? (isSpanish ? "Nota en QRBuddy" : "QRBuddy text card")
      : isFilePage
      ? (isSpanish ? "Página de descarga en QRBuddy" : "QRBuddy download page")
      : (isSpanish ? "Buzón de archivos en QRBuddy" : "QRBuddy file locker");
    const text = isTextCard
      ? (isSpanish ? "Lee esta nota en QRBuddy." : "Read this note on QRBuddy.")
      : isFilePage
      ? (isSpanish
        ? "Descarga este archivo desde QRBuddy."
        : "Download this file from QRBuddy.")
      : (isSpanish
        ? "Sube archivos a este buzón de QRBuddy."
        : "Upload to this QRBuddy file locker.");

    if (typeof navigator === "undefined" || !navigator.share) {
      await handleCopyResult(
        isSpanish ? "¡Link copiado!" : "Share link copied!",
      );
      return;
    }

    try {
      await navigator.share({ title, text, url: resultUrl });
      haptics.medium();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      console.error("Native share failed:", error);
      await handleCopyResult(
        isSpanish ? "¡Link copiado!" : "Share link copied!",
      );
    }
  };

  const renderTemplateForm = () => {
    switch (selectedTemplate) {
      case "url":
        return <WebsiteForm url={url} lang={locale} />;
      case "social":
        return <SocialHubForm url={url} lang={locale} />;
      case "wifi":
        return <WiFiForm url={url} lang={locale} />;
      case "vcard":
        return <VCardForm url={url} lang={locale} />;
      case "whatsapp":
        return <WhatsAppForm url={url} lang={locale} />;
      case "event":
        return <EventForm url={url} lang={locale} />;
      case "location":
        return <LocationForm url={url} lang={locale} />;
      case "sms":
        return <SMSForm url={url} lang={locale} />;
      case "email":
        return <EmailForm url={url} lang={locale} />;
      case "phone":
        return <PhoneForm url={url} lang={locale} />;
      case "text": {
        const textLength = url.value.length;
        const nearCapacity = textLength > 800;
        return (
          <div class="qr-menu-pod p-3.5 space-y-3 animate-slide-down">
            <div class="flex items-center justify-between gap-2">
              <label class="qr-field-label" for="qr-plain-note-input">
                <span class="qr-section-pip" aria-hidden="true" />
                <span>{isSpanish ? "Nota en el QR" : "Offline QR note"}</span>
              </label>
              <span
                class={`text-[11px] font-bold tabular-nums ${
                  nearCapacity ? "text-amber-800" : "text-[#6e6058]"
                }`}
              >
                {textLength}/2900
              </span>
            </div>
            <textarea
              id="qr-plain-note-input"
              value={url.value}
              onInput={(e) => {
                url.value = (e.target as HTMLTextAreaElement).value;
                haptics.light();
              }}
              placeholder={isSpanish
                ? "Escribe una nota, un código, un secreto..."
                : "Type a note, a code, a secret..."}
              rows={4}
              maxLength={2900}
              // deno-lint-ignore jsx-boolean-value
              autoFocus={true}
              class="qr-input text-base resize-none"
            />
            {url.value.trim() !== "" && (
              <div class="flex items-center justify-between gap-2 qr-panel-enter">
                <span class="inline-flex items-center gap-1.5 rounded-full bg-[#dcfce7] border border-[#1e1714]/30 px-2.5 py-0.5 text-[11px] font-black text-[#1e1714]">
                  {isSpanish
                    ? "✓ Guardado en el QR · sin internet"
                    : "✓ Stored inside the QR · works offline"}
                </span>
              </div>
            )}

            {/* 3×3 modular look for hosted Text Note pages */}
            <div class="rounded-xl border-2 border-[#1e1714]/15 bg-[#fbf1e4] p-2.5 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-black uppercase tracking-wider text-[#574c44]">
                  {isSpanish ? "Estilo de tarjeta web" : "Note page look"}
                </span>
                <span class="text-[10px] font-bold text-[#6e6058]">
                  3 × 3
                </span>
              </div>
              <div class="grid grid-cols-[64px_1fr] items-center gap-2">
                <span class="text-[11px] font-bold text-[#574c44]">
                  {isSpanish ? "Encabezado" : "Header"}
                </span>
                <div
                  class="grid grid-cols-3 gap-1"
                  role="group"
                  aria-label={isSpanish
                    ? "Estilo de encabezado"
                    : "Note header style"}
                >
                  {NOTE_HEADER_STYLES.map((opt) => {
                    const active = noteStyle.header === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setNoteStyle((prev) => ({ ...prev, header: opt.id }));
                          haptics.light();
                          sounds.click();
                        }}
                        class={`min-h-[30px] rounded-lg px-2 text-[11px] font-black border-2 transition-all ${
                          active
                            ? "border-[#1e1714] bg-[var(--qr-theme-tint-strong,#ffd8b8)] text-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                            : "border-[#1e1714]/20 bg-[#fffef7] text-[#4a3f39] hover:border-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? opt.es : opt.en}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div class="grid grid-cols-[64px_1fr] items-center gap-2">
                <span class="text-[11px] font-bold text-[#574c44]">
                  {isSpanish ? "Texto" : "Text"}
                </span>
                <div
                  class="grid grid-cols-3 gap-1"
                  role="group"
                  aria-label={isSpanish ? "Estilo de texto" : "Note text style"}
                >
                  {NOTE_TEXT_STYLES.map((opt) => {
                    const active = noteStyle.text === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setNoteStyle((prev) => ({ ...prev, text: opt.id }));
                          haptics.light();
                          sounds.click();
                        }}
                        class={`min-h-[30px] rounded-lg px-2 text-[11px] font-black border-2 transition-all ${
                          active
                            ? "border-[#1e1714] bg-[var(--qr-theme-tint-strong,#ffd8b8)] text-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                            : "border-[#1e1714]/20 bg-[#fffef7] text-[#4a3f39] hover:border-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? opt.es : opt.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleTextCardConfirm}
              disabled={!url.value.trim() || isCreatingLocker}
              class="w-full min-h-[44px] rounded-xl border-2 border-[#1e1714] bg-[#fbf1e4] hover:bg-[var(--qr-theme-tint,#fce7f3)] px-4 text-xs sm:text-sm font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] active:translate-y-[1px] transition-all disabled:opacity-50"
              title={isSpanish
                ? "Un link corto y una página más limpia para textos largos"
                : "A short link and a cleaner read for long text"}
            >
              {isCreatingLocker
                ? (isSpanish
                  ? "Creando página de nota…"
                  : "Creating note page…")
                : (isSpanish
                  ? "↗ Alojar como página de nota"
                  : "↗ Host as a note page instead")}
            </button>
          </div>
        );
      }
      default:
        return null;
    }
  };

  const renderCompletionState = () => {
    if (!completionKind || !bucketUrl.value) return null;
    return (
      <CompletionState
        completionKind={completionKind}
        bucketUrl={bucketUrl.value}
        url={url}
        qrStyle={qrStyle}
        logoUrl={logoUrl}
        completionDownload={completionDownload}
        onCopy={() => handleCopyResult()}
        onShare={handleShareResult}
        onEditDesign={() => {
          setCompletionKind(null);
          setActiveTab("design");
          haptics.light();
        }}
        lang={locale}
      />
    );
  };

  const getSelectedStageBadgeLabel = (): string => {
    if (isBatchMode) {
      return isSpanish ? "Crear en Lote" : "Bulk create";
    }
    if (typeIntent === "share-file") {
      return isSpanish ? "Archivos" : "Share files";
    }
    if (typeIntent === "collect-files") {
      return isSpanish ? "Buzón de Archivos" : "Collect files";
    }
    if (CONTACT_TYPES.includes(selectedTemplate)) {
      return isSpanish ? "Contáctame" : "Contact me";
    }
    const template = QR_TEMPLATES[selectedTemplate];
    const copy = QR_TYPE_COPY[selectedTemplate];
    return isSpanish
      ? (copy?.labelEs ?? copy?.label ?? template.label)
      : (copy?.label ?? template.label);
  };

  const renderTypeTab = () => {
    const activeStageBadgeLabel = getSelectedStageBadgeLabel();

    return (
      <div class="space-y-5">
        <input
          ref={photoInputRef}
          type="file"
          multiple
          accept="image/*"
          class="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const files = (e.target as HTMLInputElement).files;
            if (files && files.length > 0) {
              onStageMedia?.(Array.from(files));
              onClose();
            }
          }}
        />
        <input
          ref={audioInputRef}
          type="file"
          multiple
          accept="audio/*"
          class="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const files = (e.target as HTMLInputElement).files;
            if (files && files.length > 0) {
              onStageMedia?.(Array.from(files));
              onClose();
            }
          }}
        />

        {contentStep === "pick"
          ? (
            <div class="qr-panel-enter">
              <div class="grid grid-cols-2 gap-2.5 sm:gap-3">
                {/* 1. Website */}
                <ChoiceRow
                  icon="🔗"
                  iconBg="linear-gradient(135deg, #FEF3C7, #FDE68A)"
                  title={isSpanish ? "Sitio web" : "Website"}
                  description={isSpanish
                    ? "Cualquier link o web"
                    : "Any link or page"}
                  tooltip={isSpanish
                    ? "Abre un sitio web, menú, tienda o enlace directo"
                    : "Open a website, menu, shop, or direct link"}
                  active={typeIntent === "qr" && !isBatchMode &&
                    !lockerActive && selectedTemplate === "url"}
                  onClick={() => handleTemplateSelect("url")}
                />

                {/* 2. Wi-Fi */}
                <ChoiceRow
                  icon="📶"
                  iconBg="linear-gradient(135deg, #FFEDD5, #FED7AA)"
                  title="Wi-Fi"
                  description={isSpanish
                    ? "Escanear y conectar"
                    : "Scan to join"}
                  tooltip={isSpanish
                    ? "Conecta teléfonos al Wi-Fi sin escribir la contraseña"
                    : "Connect phones to Wi-Fi without typing the password"}
                  active={typeIntent === "qr" && !isBatchMode &&
                    !lockerActive && selectedTemplate === "wifi"}
                  onClick={() => handleTemplateSelect("wifi")}
                />

                {/* 3. Contact */}
                <ChoiceRow
                  icon="🪪"
                  iconBg="linear-gradient(135deg, #FCE7F3, #FBCFE8)"
                  title={isSpanish ? "Contacto" : "Contact"}
                  description={isSpanish
                    ? "vCard, WhatsApp, email"
                    : "vCard, WhatsApp, email"}
                  tooltip={isSpanish
                    ? "Tarjeta de contacto, redes, WhatsApp, llamada o correo"
                    : "Saveable contact card, socials, WhatsApp, phone, SMS or email"}
                  active={typeIntent === "qr" && !isBatchMode &&
                    !lockerActive &&
                    CONTACT_HUB_TYPES.includes(selectedTemplate)}
                  onClick={() =>
                    handleTemplateSelect(
                      CONTACT_HUB_TYPES.includes(selectedTemplate)
                        ? selectedTemplate
                        : "vcard",
                    )}
                />

                {/* 4. Text Note */}
                <ChoiceRow
                  icon="📝"
                  iconBg="linear-gradient(135deg, #E0E7FF, #C7D2FE)"
                  title={isSpanish ? "Nota" : "Text Note"}
                  description={isSpanish
                    ? "Nota offline o tarjeta"
                    : "Offline note or card"}
                  tooltip={isSpanish
                    ? "Guarda una nota directo en el QR o como tarjeta web estilizada"
                    : "Store a note offline in the QR or host as a styled note card"}
                  active={typeIntent === "qr" && !isBatchMode &&
                    !lockerActive && selectedTemplate === "text"}
                  onClick={() => handleTemplateSelect("text")}
                />

                {/* 5. Photo Gallery (promoted from Share Files) */}
                <ChoiceRow
                  icon="🖼️"
                  iconBg="linear-gradient(135deg, #FCE7F3, #FDE68A)"
                  shimmer
                  title={isSpanish ? "Galería Fotos" : "Photo Gallery"}
                  description={isSpanish ? "Hasta 10 fotos" : "Up to 10 photos"}
                  tooltip={isSpanish
                    ? "Elige hasta 10 fotos para compartirlas en una galería deslizable"
                    : "Pick up to 10 photos for a swipeable gallery behind one QR"}
                  onClick={handlePhotoSelect}
                />

                {/* 6. Audio Mixtape (promoted from Share Files) */}
                <ChoiceRow
                  icon="🎵"
                  iconBg="linear-gradient(135deg, #DDD6FE, #FBCFE8)"
                  shimmer
                  title={isSpanish ? "Mixtape Audio" : "Audio Mixtape"}
                  description={isSpanish
                    ? "Pistas con reproductor"
                    : "Tracks with player"}
                  tooltip={isSpanish
                    ? "Sube pistas MP3/WAV y genera un reproductor de mixtape en un QR"
                    : "Drop MP3/WAV tracks to turn a QR into a playable audio mixtape"}
                  onClick={handleAudioSelect}
                />

                {/* 7. Share Files */}
                <ChoiceRow
                  icon="📦"
                  iconBg="linear-gradient(135deg, #E0F2FE, #BAE6FD)"
                  shimmer
                  title={isSpanish ? "Archivos" : "Share Files"}
                  description={isSpanish
                    ? "Enviar archivo por QR"
                    : "Send any file via QR"}
                  tooltip={isSpanish
                    ? "Comparte PDFs, ZIPs o documentos con descarga directa"
                    : "Share PDFs, ZIPs, or any file with a clean download page"}
                  active={!isBatchMode && typeIntent === "share-file"}
                  onClick={handleShareFileSelect}
                />

                {/* 8. Photo Drop */}
                <ChoiceRow
                  icon="📥"
                  iconBg="linear-gradient(135deg, #D1FAE5, #A7F3D0)"
                  shimmer
                  title={isSpanish ? "Buzón Fotos" : "Photo Drop"}
                  description={isSpanish
                    ? "Recibir fotos y archivos"
                    : "Inbound guest uploads"}
                  tooltip={isSpanish
                    ? "Crea un buzón para que invitados suban fotos o archivos con un escaneo"
                    : "Collect photos or files from guests with one scan — no app needed"}
                  active={!isBatchMode &&
                    (typeIntent === "collect-files" || lockerActive)}
                  onClick={handleCollectFilesSelect}
                />

                {/* 9. Event & Map */}
                <ChoiceRow
                  icon="📅"
                  iconBg="linear-gradient(135deg, #FEF9C3, #FDE047)"
                  title={isSpanish ? "Evento y Mapa" : "Event & Map"}
                  description={isSpanish
                    ? "Calendario y mapa"
                    : "Calendar & map pin"}
                  tooltip={isSpanish
                    ? "Agrega un evento al calendario o abre una dirección en el mapa"
                    : "Save an event straight to calendar or drop a venue map pin"}
                  active={typeIntent === "qr" && !isBatchMode &&
                    !lockerActive &&
                    EVENT_PLACE_TYPES.includes(selectedTemplate)}
                  onClick={() =>
                    handleTemplateSelect(
                      EVENT_PLACE_TYPES.includes(selectedTemplate)
                        ? selectedTemplate
                        : "event",
                    )}
                />

                {/* 10. Bulk ZIP */}
                <ChoiceRow
                  icon="🗂️"
                  iconBg="linear-gradient(135deg, #EDE9FE, #DDD6FE)"
                  title={isSpanish ? "Lote ZIP" : "Bulk ZIP"}
                  description={isSpanish
                    ? "Decenas de QRs a la vez"
                    : "Many QRs at once"}
                  tooltip={isSpanish
                    ? "Pega varios links y descarga todos los QR en un ZIP u hoja de etiquetas"
                    : "Paste a list of links and export all QR codes as a ZIP or sticker sheet"}
                  active={isBatchMode}
                  onClick={handleBulkCreateSelect}
                />
              </div>
            </div>
          )
          : (
            <div ref={fillStageRef} class="space-y-3 qr-panel-enter">
              {/* Unified Stage Bar: Back button + inline sub-type switcher (eliminates stacked nav soup) */}
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setContentStep("pick");
                    scrollBodyToTop();
                    haptics.light();
                    sounds.toggleOff?.();
                  }}
                  class="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border-2 border-[#1e1714] bg-[#fffef7] px-3 py-1 text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] hover:bg-[var(--qr-theme-tint,#fce7f3)] active:translate-y-[1px] transition-all whitespace-nowrap shrink-0"
                >
                  {isSpanish ? "← Tipos" : "← Types"}
                </button>

                {typeIntent === "qr" && !isBatchMode &&
                    CONTACT_HUB_TYPES.includes(selectedTemplate)
                  ? (
                    <div class="inline-grid grid-cols-3 gap-1 p-0.5 rounded-xl border-2 border-[#1e1714] bg-[#efe9dc]">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate("vcard");
                          haptics.light();
                          sounds.click();
                        }}
                        aria-pressed={selectedTemplate === "vcard"}
                        class={`min-h-[30px] rounded-lg px-2.5 text-xs font-black whitespace-nowrap transition-all ${
                          selectedTemplate === "vcard"
                            ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] shadow-[0_1px_0_#1e1714]"
                            : "text-[#4a3f39] hover:text-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? "Tarjeta" : "vCard"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate("social");
                          haptics.light();
                          sounds.click();
                        }}
                        aria-pressed={selectedTemplate === "social"}
                        class={`min-h-[30px] rounded-lg px-2.5 text-xs font-black whitespace-nowrap transition-all ${
                          selectedTemplate === "social"
                            ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] shadow-[0_1px_0_#1e1714]"
                            : "text-[#4a3f39] hover:text-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? "Redes" : "Socials"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate(
                            CONTACT_TYPES.includes(selectedTemplate)
                              ? selectedTemplate
                              : "whatsapp",
                          );
                          haptics.light();
                          sounds.click();
                        }}
                        aria-pressed={CONTACT_TYPES.includes(selectedTemplate)}
                        class={`min-h-[30px] rounded-lg px-2.5 text-xs font-black whitespace-nowrap transition-all ${
                          CONTACT_TYPES.includes(selectedTemplate)
                            ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] shadow-[0_1px_0_#1e1714]"
                            : "text-[#4a3f39] hover:text-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? "Directo" : "Call / Chat"}
                      </button>
                    </div>
                  )
                  : typeIntent === "qr" && !isBatchMode &&
                      EVENT_PLACE_TYPES.includes(selectedTemplate)
                  ? (
                    <div class="inline-grid grid-cols-2 gap-1 p-0.5 rounded-xl border-2 border-[#1e1714] bg-[#efe9dc]">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate("event");
                          haptics.light();
                          sounds.click();
                        }}
                        aria-pressed={selectedTemplate === "event"}
                        class={`min-h-[30px] rounded-lg px-2.5 text-xs font-black whitespace-nowrap transition-all ${
                          selectedTemplate === "event"
                            ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] shadow-[0_1px_0_#1e1714]"
                            : "text-[#4a3f39] hover:text-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? "Calendario" : "Calendar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTemplate("location");
                          haptics.light();
                          sounds.click();
                        }}
                        aria-pressed={selectedTemplate === "location"}
                        class={`min-h-[30px] rounded-lg px-2.5 text-xs font-black whitespace-nowrap transition-all ${
                          selectedTemplate === "location"
                            ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border border-[#1e1714] shadow-[0_1px_0_#1e1714]"
                            : "text-[#4a3f39] hover:text-[#1e1714]"
                        }`}
                      >
                        {isSpanish ? "Mapa" : "Map Pin"}
                      </button>
                    </div>
                  )
                  : (
                    <span class="min-h-[34px] inline-flex items-center gap-1.5 rounded-full border-2 border-[#1e1714] bg-[var(--qr-theme-tint-strong,#fbcfe8)] px-3 py-1 text-xs font-black text-[#1e1714] truncate whitespace-nowrap">
                      <span class="qr-section-pip" aria-hidden="true" />
                      <span class="truncate">{activeStageBadgeLabel}</span>
                    </span>
                  )}
              </div>

              {/* Focused Form Body */}
              {isBatchMode
                ? (
                  <BatchSettings
                    batchUrls={batchUrls}
                    setBatchUrls={setBatchUrls}
                    isGeneratingBatch={isGeneratingBatch}
                    batchProgress={batchProgress}
                    onGenerateBatch={onGenerateBatch}
                    qrStyle={qrStyle.value}
                    customStyle={customStyle?.value ?? null}
                    lang={locale}
                  />
                )
                : typeIntent === "share-file"
                ? (
                  <div class="space-y-3">
                    {/* Quick multi-file album triggers right inside the unified Media Hub */}
                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handlePhotoSelect}
                        class="min-h-[42px] rounded-xl border-2 border-[#1e1714] bg-[#fffef7] px-3 py-1.5 text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] hover:bg-[var(--qr-theme-tint,#fce7f3)] active:translate-y-[1px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span aria-hidden="true">🖼️</span>
                        <span>
                          {isSpanish ? "Galería (10 fotos)" : "Photo Gallery"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAudioSelect}
                        class="min-h-[42px] rounded-xl border-2 border-[#1e1714] bg-[#fffef7] px-3 py-1.5 text-xs font-black text-[#1e1714] shadow-[0_2px_0_#1e1714] hover:bg-[var(--qr-theme-tint,#fce7f3)] active:translate-y-[1px] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span aria-hidden="true">🎵</span>
                        <span>
                          {isSpanish ? "Mixtape de Audio" : "Audio Mixtape"}
                        </span>
                      </button>
                    </div>
                    <MediaHubForm
                      url={url}
                      lang={locale}
                      onCreated={() => {
                        setTypeIntent("share-file");
                        setCompletionKind("share-file");
                        setShowLockerSettings(false);
                        setActiveTab("type");
                        void handleCopyResult(
                          isSpanish ? "¡Link copiado!" : "Share link copied!",
                          false,
                        );
                      }}
                    />
                  </div>
                )
                : typeIntent === "collect-files"
                ? (
                  <LockerSettings
                    isActive={lockerActive}
                    bucketUrl={bucketUrl.value}
                    isCreating={isCreatingLocker}
                    onClose={() => {
                      setShowLockerSettings(false);
                      setContentStep("pick");
                      scrollBodyToTop();
                    }}
                    onDisable={handleLockerDisableWrapper}
                    onConfirm={handleLockerConfirmWrapper}
                    lang={locale}
                  />
                )
                : (
                  <div class="space-y-3">
                    {CONTACT_TYPES.includes(selectedTemplate) && (
                      <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {CONTACT_SEGMENTS.map((seg) => (
                          <button
                            key={seg.key}
                            type="button"
                            onClick={() => {
                              onSelectTemplate(seg.key);
                              haptics.light();
                              sounds.click();
                            }}
                            aria-pressed={selectedTemplate === seg.key}
                            class={`min-h-[36px] rounded-xl border-2 px-2 font-black text-xs whitespace-nowrap transition-all ${
                              selectedTemplate === seg.key
                                ? "border-[#1e1714] bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] shadow-[0_2px_0_#1e1714]"
                                : "border-[#1e1714]/20 bg-[#fffef7] text-[#4a3f39] hover:border-[#1e1714]"
                            }`}
                          >
                            {seg.icon} {isSpanish ? seg.labelEs : seg.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {renderTemplateForm()}
                  </div>
                )}
            </div>
          )}
      </div>
    );
  };

  const themeTokens = getQRThemeTokens(qrStyle.value, customStyle?.value);
  const themeStyleVars = getQRThemeStyleVars(qrStyle.value, customStyle?.value);

  const renderOptionsTab = () => {
    const isEditableActive = Boolean(editUrl.value) || isDynamic.value;
    const isStaticActive = !isEditableActive && !isBatchMode && !lockerActive;
    const activePanel = expandedBehavior === "none"
      ? null
      : (expandedBehavior ??
        (isSequential
          ? "roulette"
          : splashActive
          ? "splash"
          : isLimitSettingsOpen
          ? "limits"
          : null));
    const isRouletteExpanded = isEditableActive && isSequential &&
      activePanel === "roulette";
    const isSplashExpanded = isEditableActive && splashActive &&
      activePanel === "splash";
    const isLimitsExpanded = isEditableActive && isLimitSettingsOpen &&
      activePanel === "limits";

    return (
      <div class="space-y-3.5">
        <section class="qr-menu-pod p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <h3 class="qr-section-eyebrow whitespace-nowrap">
              <span class="qr-section-pip" aria-hidden="true" />
              <span>
                {isSpanish ? "Comportamiento del link" : "Link behavior"}
              </span>
            </h3>
            <span class="text-[11px] font-bold text-[#6e6058]">
              {isEditableActive
                ? (isSpanish ? "Destino editable" : "Repoint anytime")
                : (isSpanish ? "Directo y eterno" : "Direct & offline-safe")}
            </span>
          </div>

          {/* Unified 2-pill segmented toggle */}
          <div
            role="group"
            aria-label={isSpanish ? "Modo de enlace QR" : "QR link mode"}
            class="grid grid-cols-2 gap-1.5 p-1 rounded-xl border-2 border-[#1e1714] bg-[#efe9dc]"
          >
            <button
              type="button"
              aria-pressed={isStaticActive}
              onClick={() => {
                if (lockerActive) {
                  addToast(
                    isSpanish
                      ? "Buzón desconectado de este QR"
                      : "Locker cleared from this QR",
                  );
                }
                disableDynamicBase();
                setExpandedBehavior(null);
                setIsBatchMode(false);
                isBucket.value = false;
                bucketUrl.value = "";
                haptics.light();
                sounds.toggleOff?.();
              }}
              class={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-black whitespace-nowrap transition-all flex items-center justify-center gap-1.5 border-2 ${
                isStaticActive
                  ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                  : "border-transparent text-[#4a3f39] hover:text-[#1e1714] hover:bg-[#fffef7]/60"
              }`}
            >
              <span>⚡ {isSpanish ? "Estático" : "Static"}</span>
            </button>

            <button
              type="button"
              aria-pressed={isEditableActive}
              onClick={() => {
                if (isEditableActive) {
                  disableDynamicBase();
                  setExpandedBehavior(null);
                  sounds.toggleOff?.();
                } else {
                  activateDynamicBase(true);
                  sounds.toggleOn?.();
                }
                haptics.light();
              }}
              class={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-black whitespace-nowrap transition-all flex items-center justify-center gap-1.5 border-2 ${
                isEditableActive
                  ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border-[#1e1714] shadow-[0_1.5px_0_#1e1714]"
                  : "border-transparent text-[#4a3f39] hover:text-[#1e1714] hover:bg-[#fffef7]/60"
              }`}
            >
              <span>
                🔗 {isSpanish ? "Editable + Stats" : "Editable + Stats"}
              </span>
            </button>
          </div>
        </section>

        <section class="space-y-2 animate-slide-down">
          <h3 class="qr-section-eyebrow px-0.5 whitespace-nowrap">
            <span class="qr-section-pip" aria-hidden="true" />
            <span>
              {isSpanish ? "Trucos para QRs editables" : "Editable extras"}
            </span>
          </h3>

          <ChoiceRow
            icon="🎲"
            title={isSpanish
              ? "Rotación y ruleta de links"
              : "Link rotation & roulette"}
            active={isRouletteExpanded}
            accordion
            badge={isEditableActive && isSequential
              ? (randomSequence
                ? (isSpanish ? "Ruleta" : "Roulette")
                : (isSpanish ? "Activo" : "Active"))
              : undefined}
            clearBadgeLabel={isSpanish ? "Apagar" : "Turn off"}
            onClearBadge={() => {
              setIsSequential(false);
              if (activePanel === "roulette") setExpandedBehavior("none");
              haptics.light();
            }}
            onClick={() => {
              if (!isDynamic.value) activateDynamicBase();
              if (!isSequential) {
                setIsSequential(true);
                setExpandedBehavior("roulette");
              } else if (activePanel !== "roulette") {
                setExpandedBehavior("roulette");
              } else {
                setExpandedBehavior("none");
              }
              haptics.light();
            }}
          >
            {isRouletteExpanded && (
              <MultiLinkSettings
                sequentialUrls={sequentialUrls}
                setSequentialUrls={setSequentialUrls}
                loopSequence={loopSequence}
                setLoopSequence={setLoopSequence}
                randomSequence={randomSequence}
                setRandomSequence={setRandomSequence}
                dailySpins={dailySpins}
                setDailySpins={setDailySpins}
                embedded
                lang={locale}
              />
            )}
          </ChoiceRow>

          <ChoiceRow
            icon={isSequential && randomSequence ? "🎨" : "✨"}
            title={isSequential && randomSequence
              ? (isSpanish ? "Tarjeta de ruleta" : "Brand spin card")
              : (isSpanish ? "Portada de bienvenida" : "Intro page")}
            active={isSplashExpanded}
            accordion
            badge={isEditableActive && splashActive
              ? (isSpanish ? "Activa" : "On")
              : undefined}
            clearBadgeLabel={isSpanish ? "Apagar" : "Turn off"}
            onClearBadge={() => {
              splashConfig.value = null;
              if (activePanel === "splash") setExpandedBehavior("none");
              haptics.light();
            }}
            onClick={() => {
              if (!isDynamic.value) activateDynamicBase();
              const isRoulette = isSequential && randomSequence;
              if (!splashActive) {
                splashConfig.value = isRoulette
                  ? {
                    enabled: true,
                    title: isSpanish
                      ? "Sorteo Misterioso 🎲"
                      : "Mystery Draw 🎲",
                    buttonText: isSpanish
                      ? "Abrir Premio 🎁"
                      : "Open Reward 🎁",
                    brandName: isSpanish ? "SORTEO DIARIO" : "DAILY DROP",
                    accentColor: themeTokens.accent,
                  }
                  : {
                    enabled: true,
                    title: isSpanish ? "¡Hola!" : "Welcome!",
                    buttonText: isSpanish ? "Continuar" : "Continue",
                    accentColor: themeTokens.accent,
                  };
                setExpandedBehavior("splash");
              } else if (activePanel !== "splash") {
                setExpandedBehavior("splash");
              } else {
                setExpandedBehavior("none");
              }
              haptics.light();
            }}
          >
            {isSplashExpanded && (
              <SplashSettings
                splashConfig={splashConfig}
                destinationUrl={url.value}
                isRoulette={isSequential && randomSequence}
                defaultAccentColor={themeTokens.accent}
                embedded
                lang={locale}
              />
            )}
          </ChoiceRow>

          <ChoiceRow
            icon="⏳"
            title={isSpanish
              ? "Límite de escaneos o fecha"
              : "Scan & date limits"}
            active={isLimitsExpanded}
            accordion
            badge={isEditableActive && (scanLimit !== null || expiryDate !== "")
              ? (isSpanish ? "Activo" : "Active")
              : undefined}
            clearBadgeLabel={isSpanish ? "Apagar" : "Turn off"}
            onClearBadge={() => {
              setScanLimit(null);
              setExpiryDate("");
              setIsLimitSettingsOpen(false);
              if (activePanel === "limits") setExpandedBehavior("none");
              haptics.light();
            }}
            onClick={() => {
              if (!isDynamic.value) activateDynamicBase();
              if (!isLimitSettingsOpen) {
                setIsLimitSettingsOpen(true);
                setExpandedBehavior("limits");
              } else if (activePanel !== "limits") {
                setExpandedBehavior("limits");
              } else {
                setExpandedBehavior("none");
              }
              haptics.light();
            }}
          >
            {isLimitsExpanded && (
              <TimeBombSettings
                scanLimit={scanLimit}
                setScanLimit={setScanLimit}
                expiryDate={expiryDate}
                setExpiryDate={setExpiryDate}
                embedded
                lang={locale}
              />
            )}
          </ChoiceRow>

          {Boolean(editUrl.value) && setIsDynamicActive && (
            <ChoiceRow
              icon="⏸️"
              title={isSpanish ? "Pausar escaneos" : "Pause scans"}
              active={!isDynamicActive}
              badge={!isDynamicActive
                ? (isSpanish ? "Pausado" : "Paused")
                : undefined}
              onClick={() => {
                setIsDynamicActive(!isDynamicActive);
                haptics.light();
              }}
            />
          )}

          {isDynamic.value && (
            <EditableLinkSettings
              editUrl={editUrl}
              url={url}
              pendingUrl={url.value}
              isCreating={isCreatingEditable}
              onCreate={onCreateEditable}
              isSequential={isSequential}
              sequentialUrls={sequentialUrls}
              randomSequence={randomSequence}
              dailySpins={dailySpins}
              lang={locale}
            />
          )}
        </section>
      </div>
    );
  };

  const renderDesignTab = () => (
    <DesignTab
      url={url}
      qrStyle={qrStyle}
      logoUrl={logoUrl}
      frameConfig={frameConfig}
      customStyle={customStyle}
      pngSize={pngSize}
      onClose={shell.requestClose}
      lang={locale}
    />
  );

  // Labels carry the meaning; the emoji were garnish on navigation, which the
  // footer-charm exception doesn't cover.
  const tabs: Array<{ id: ActiveTab; label: string }> = [
    { id: "type", label: isSpanish ? "Contenido" : "Content" },
    { id: "options", label: isSpanish ? "Ajustes" : "Behavior" },
    { id: "design", label: isSpanish ? "Diseño" : "Design" },
  ];
  const hasCompletion = completionKind !== null && bucketUrl.value !== "";

  return (
    <>
      <div class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6">
        <div
          ref={shell.backdropRef}
          class={`absolute inset-0 bg-qr-scrim/60 backdrop-blur-sm transition-opacity ${
            shell.closing
              ? "charm-modal-backdrop--closing charm-modal--closing opacity-0"
              : "animate-fade-in"
          }`}
          onClick={shell.onBackdropClick}
        />

        <div
          ref={shell.dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-modal-title"
          tabindex={-1}
          style={themeStyleVars}
          class={`relative w-full max-w-lg h-[84dvh] sm:h-[640px] max-h-[92dvh] sm:max-h-[88dvh] bg-[#fbf1e4] border-t-4 sm:border-3 border-[#1e1714] rounded-t-3xl sm:rounded-3xl shadow-chunky-hover flex flex-col overflow-hidden focus:outline-none focus-visible:outline-none ${
            shell.closing
              ? "charm-modal--closing animate-modal-exit"
              : "animate-slide-up sm:animate-pop-in"
          }`}
        >
          <div class="flex items-start justify-between gap-3 px-4 pt-3.5 pb-1.5 sm:px-6 sm:pt-4">
            <div class="min-w-0">
              <h2
                id="create-modal-title"
                class="font-black text-xl sm:text-2xl tracking-tight text-[#1e1714] leading-tight"
              >
                {hasCompletion
                  ? (isSpanish ? "Listo para compartir." : "Ready to share.")
                  : SHEET_HEADINGS[activeTab][isSpanish ? "es" : "en"].title}
              </h2>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <ModalCloseButton
                onClick={shell.requestClose}
                aria-label={isSpanish ? "Cerrar" : "Close"}
                class="shrink-0"
              />
            </div>
          </div>

          {!hasCompletion && (
            <div class="px-4 sm:px-6 pt-1.5 pb-2 bg-[#fbf1e4] border-b-2 border-[#1e1714]/10 z-10">
              <div
                role="tablist"
                aria-label={isSpanish
                  ? "Secciones del estudio QR"
                  : "QR studio sections"}
                class="grid grid-cols-3 gap-1 rounded-full bg-[#efe9dc] p-1 border-2 border-[#1e1714]"
              >
                {tabs.map((tab, idx) => (
                  <button
                    ref={(el) => {
                      tabButtonRefs.current[tab.id] = el;
                    }}
                    id={`create-modal-tab-${tab.id}`}
                    type="button"
                    key={tab.id}
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    aria-controls={`create-modal-panel-${tab.id}`}
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    onClick={() => {
                      if (tab.id === "type" && activeTab === "type") {
                        setContentStep("pick");
                      }
                      setActiveTab(tab.id);
                      scrollBodyToTop();
                      haptics.light();
                      sounds.click();
                    }}
                    onKeyDown={(e: KeyboardEvent) => {
                      let nextIdx = idx;
                      if (e.key === "ArrowRight") {
                        nextIdx = (idx + 1) % tabs.length;
                      } else if (e.key === "ArrowLeft") {
                        nextIdx = (idx - 1 + tabs.length) % tabs.length;
                      } else if (e.key === "Home") {
                        nextIdx = 0;
                      } else if (e.key === "End") {
                        nextIdx = tabs.length - 1;
                      } else {
                        return;
                      }
                      e.preventDefault();
                      const nextTab = tabs[nextIdx];
                      setActiveTab(nextTab.id);
                      scrollBodyToTop();
                      haptics.light();
                      sounds.click();
                      tabButtonRefs.current[nextTab.id]?.focus();
                    }}
                    class={`min-h-[38px] px-2 rounded-full text-xs min-[380px]:text-sm font-black whitespace-nowrap transition-all flex items-center justify-center min-w-0 border-2 ${
                      activeTab === tab.id
                        ? "bg-[var(--qr-theme-tint-strong,#fbcfe8)] text-[#1e1714] border-[#1e1714] shadow-[0_2px_0_#1e1714]"
                        : "text-[#4a3f39] border-transparent hover:text-[#1e1714] hover:bg-[#fffef7]/65"
                    }`}
                  >
                    <span class="truncate">{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!hasCompletion && activeTab === "design" && (
            <DesignPreview
              url={url}
              qrStyle={qrStyle}
              customStyle={customStyle}
              logoUrl={logoUrl}
              frameConfig={frameConfig}
              es={isSpanish}
              onReset={() =>
                resetQrDesignState({
                  qrStyle,
                  customStyle,
                  logoUrl,
                  frameConfig,
                  pngSize,
                })}
            />
          )}
          <div
            ref={bodyScrollRef}
            id={hasCompletion ? undefined : `create-modal-panel-${activeTab}`}
            role={hasCompletion ? undefined : "tabpanel"}
            aria-labelledby={hasCompletion
              ? undefined
              : `create-modal-tab-${activeTab}`}
            class={`flex-1 min-h-0 overflow-y-auto qr-scrollbar px-4 sm:px-6 ${
              activeTab === "design" ? "py-3 sm:py-2.5" : "py-4 sm:py-4 pb-5"
            }`}
          >
            {hasCompletion ? renderCompletionState() : (
              <>
                {activeTab === "type" && renderTypeTab()}
                {activeTab === "options" && (typeIntent === "qr"
                  ? renderOptionsTab()
                  : (
                    <p class="text-sm font-bold text-[#574c44]">
                      {isSpanish
                        ? "Las opciones de archivos están en Contenido. Usa Diseño para darle estilo al QR."
                        : "File options live in Content. Use Design to style the QR."}
                    </p>
                  ))}
                {activeTab === "design" && renderDesignTab()}
              </>
            )}
          </div>

          {!(
            activeTab === "type" &&
            !hasCompletion &&
            (contentStep === "pick" ||
              isBatchMode ||
              typeIntent === "share-file" ||
              typeIntent === "collect-files")
          ) && (
            <div class="p-4 sm:px-6 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 bg-[#fbf1e4] border-t-2 border-[#1e1714]/10 z-10">
              {saveError && (
                <div
                  role="alert"
                  class="mb-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900"
                >
                  {saveError}
                </div>
              )}
              {(() => {
                const validSeqCount = sequentialUrls.filter((u) =>
                  looksLikeUrl(u)
                )
                  .length;
                const needsDynamicMint = activeTab === "options" &&
                  isDynamic.value && !editUrl.value;
                const canMintDynamic = needsDynamicMint &&
                  (isSequential ? validSeqCount >= 2 : looksLikeUrl(url.value));

                const baseline = savedDynamicConfig
                  ? hydrateBehaviorStateFromConfig(savedDynamicConfig)
                  : null;
                const hasUnsavedDynamicChanges = !baseline ||
                  isSequential !== baseline.isSequential ||
                  JSON.stringify(sequentialUrls) !==
                    JSON.stringify(baseline.sequentialUrls) ||
                  loopSequence !== baseline.loopSequence ||
                  Boolean(randomSequence) !== baseline.randomSequence ||
                  (dailySpins ?? null) !== baseline.dailySpins ||
                  JSON.stringify(splashConfig.value ?? null) !==
                    JSON.stringify(baseline.splashConfig) ||
                  (scanLimit ?? null) !== baseline.scanLimit ||
                  expiryDate !== baseline.expiryDate ||
                  isDynamicActive !== baseline.isActive ||
                  (!extractShortCodeFromRedirectUrl(url.value) &&
                    url.value.trim() !== "" &&
                    url.value.trim() !== baseline.destinationUrl);
                const shouldSaveMintedDynamic = Boolean(
                  isDynamic.value &&
                    editUrl.value &&
                    onUpdateEditable &&
                    hasUnsavedDynamicChanges,
                );

                return (
                  <button
                    type="button"
                    disabled={isCreatingEditable || busySavingDynamic}
                    onClick={async () => {
                      if (needsDynamicMint) {
                        if (canMintDynamic) {
                          onCreateEditable();
                          return;
                        }
                        haptics.error();
                        if (isSequential) {
                          addToast(
                            isSpanish
                              ? "Agrega al menos 2 links válidos arriba"
                              : "Add at least 2 valid links above first",
                            2600,
                          );
                        } else {
                          addToast(
                            isSpanish
                              ? "Agrega un link de destino arriba"
                              : "Add a destination link above first",
                            2600,
                          );
                        }
                        return;
                      }
                      if (shouldSaveMintedDynamic && onUpdateEditable) {
                        setSaveError(null);
                        setIsSavingDynamic(true);
                        try {
                          const result = await onUpdateEditable();
                          if (!result.ok) {
                            setSaveError(result.error);
                            return;
                          }
                        } finally {
                          setIsSavingDynamic(false);
                        }
                      }
                      globalThis.dispatchEvent(
                        new CustomEvent("qrb-modal-bloom"),
                      );
                      shell.requestClose();
                    }}
                    class="qr-pitch-cta disabled:opacity-50"
                  >
                    <span>
                      {busySavingDynamic
                        ? (isSpanish ? "Guardando..." : "Saving...")
                        : hasCompletion
                        ? (isSpanish
                          ? "Listo · Volver al inicio"
                          : "Done · Back to home")
                        : activeTab === "design"
                        ? (isSpanish ? "Listo" : "Done")
                        : isCreatingEditable
                        ? (isSpanish
                          ? (isSequential && randomSequence
                            ? "Creando QR ruleta…"
                            : "Creando link editable…")
                          : (isSequential && randomSequence
                            ? "Creating roulette QR…"
                            : "Creating editable link…"))
                        : needsDynamicMint
                        ? (isSpanish
                          ? (isSequential && randomSequence
                            ? "Crear QR ruleta"
                            : isSequential
                            ? "Crear QR multi-link"
                            : "Crear link editable")
                          : (isSequential && randomSequence
                            ? "Create roulette QR"
                            : isSequential
                            ? "Create multi-link QR"
                            : "Create editable link"))
                        : (isSpanish ? "Listo · Ver QR" : "Done · View QR")}
                    </span>
                  </button>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
