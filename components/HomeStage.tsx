import { useSignal } from "@preact/signals";
import QRCanvas from "../islands/QRCanvas.tsx";
import SmartInput from "../islands/SmartInput.tsx";
import StyleSelector from "../islands/StyleSelector.tsx";
import EasterEggs from "../islands/EasterEggs.tsx";
import ErrorBoundary from "../islands/ErrorBoundary.tsx";
import ToastManager from "../islands/ToastManager.tsx";
import { AboutModal } from "../islands/AboutModal.tsx";
import { PricingModal } from "../islands/PricingModal.tsx";
import FooterDock from "../islands/FooterDock.tsx";
import DesignPreferencesSync from "../islands/DesignPreferencesSync.tsx";
import { QR_STYLES } from "../utils/qr-styles.ts";
import { DEFAULT_PAPER_SUNSET_STYLE } from "../utils/design-preferences.ts";
import type { QRStyle } from "../types/qr-types.ts";
import { UNLIMITED_SCANS } from "../utils/constants.ts";
import type { Locale } from "../utils/i18n.ts";

export interface HomeStageProps {
  lang?: Locale;
  /** Seeds the stage, e.g. legacy `/q?d=` share links. */
  initialUrl?: string;
  initialStyle?: keyof typeof QR_STYLES | "custom";
}

export default function HomeStage(
  { lang = "en", initialUrl = "", initialStyle }: HomeStageProps,
) {
  const url = useSignal(initialUrl);
  const style = useSignal<keyof typeof QR_STYLES | "custom">(
    initialStyle ?? "sunset",
  );
  const customStyle = useSignal<QRStyle | null>(
    initialStyle ? null : DEFAULT_PAPER_SUNSET_STYLE,
  );
  const triggerDownload = useSignal(false);
  const isDestructible = useSignal(false);
  const isDynamic = useSignal(false);
  const editUrl = useSignal("");
  const logoUrl = useSignal("");
  const maxDownloads = useSignal(UNLIMITED_SCANS);
  const isBucket = useSignal(false);
  const bucketUrl = useSignal("");
  const isModalOpen = useSignal(false);
  const frameConfig = useSignal<{ enabled: boolean; caption: string } | null>(
    null,
  );
  const pngSize = useSignal<1000 | 2000 | 3000>(1000);
  const isStagingUpload = useSignal(false);
  const isEs = lang === "es";

  return (
    <>
      {/* Skip to main content link for accessibility */}
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[60] focus:px-4 focus:py-2 focus:bg-black focus:text-white focus:rounded"
      >
        {isEs ? "Saltar al contenido principal" : "Skip to main content"}
      </a>

      <div class="min-h-[100dvh] w-full overflow-x-hidden flex flex-col items-center px-5 sm:px-6 pt-5 sm:pt-8 bg-gradient-to-br from-qr-cream via-qr-sunsetMid to-qr-sunset1 relative sm:bg-[length:200%_200%] sm:animate-gradient-flow sm:[animation-duration:16s]">
        <ToastManager />

        <EasterEggs url={url} style={style} />
        <DesignPreferencesSync
          style={style}
          customStyle={customStyle}
          logoUrl={logoUrl}
          frameConfig={frameConfig}
          pngSize={pngSize}
          restoreStyle={false}
        />

        {/* Saved Codes - top-left counterweight opposite StyleSelector */}
        <div
          role="region"
          class="absolute top-4 left-4 sm:top-7 sm:left-7 z-50 animate-fade-in"
          aria-label={isEs ? "Códigos guardados" : "Saved codes"}
        >
          <ErrorBoundary>
            <StyleSelector
              variant="saved"
              isHidden={isModalOpen}
              lang={lang}
            />
          </ErrorBoundary>
        </div>

        {/* Style Selector - top-right 1-tap themes */}
        <div
          role="region"
          class="absolute top-4 right-4 sm:top-7 sm:right-7 z-50 animate-fade-in"
          aria-label={isEs ? "Selector de estilos" : "Style selector"}
        >
          <ErrorBoundary>
            <StyleSelector
              style={style}
              customStyle={customStyle}
              isHidden={isModalOpen}
              lang={lang}
            />
          </ErrorBoundary>
        </div>

        <main
          id="main-content"
          class="w-full max-w-md flex-1 flex flex-col justify-center pt-12 pb-3 sm:py-6 space-y-4 sm:space-y-6"
        >
          {/* Hero Text */}
          <header class="text-center space-y-1.5 px-4 mb-1 sm:mb-2 animate-fade-in">
            <h1 class="font-chunky text-[2.45rem] min-[360px]:text-[2.85rem] sm:text-[3.5rem] font-black text-[#1e1714] tracking-[-0.035em] leading-[1.04]">
              QRBuddy
              <span class="qr-marker text-[0.68em] tracking-[-0.02em]">
                .app
              </span>
            </h1>
            <p class="text-sm sm:text-base text-[#574c44] font-bold leading-snug">
              {isEs
                ? "Códigos QR limpios, sin registro."
                : "Clean QR codes, zero sign-up."}
            </p>
          </header>

          {/* QR Code Display - FIRST */}
          <div class="flex justify-center animate-slide-up">
            <div class="w-full max-w-[336px] sm:max-w-[360px] transition-all duration-300">
              <ErrorBoundary>
                <QRCanvas
                  url={url}
                  style={style}
                  customStyle={customStyle}
                  triggerDownload={triggerDownload}
                  isDestructible={isDestructible}
                  isDynamic={isDynamic}
                  editUrl={editUrl}
                  isBucket={isBucket}
                  enableStatsFlip
                  logoUrl={logoUrl}
                  maxDownloads={maxDownloads}
                  frameConfig={frameConfig}
                  pngSize={pngSize}
                  listenForExportEvents
                  isStagingUpload={isStagingUpload}
                  lang={lang}
                />
              </ErrorBoundary>
            </div>
          </div>

          {/* Smart Input - BELOW QR */}
          <div class="mx-auto w-full max-w-[336px] sm:max-w-[360px] !mt-6 sm:!mt-7">
            <SmartInput
              url={url}
              isDestructible={isDestructible}
              isDynamic={isDynamic}
              editUrl={editUrl}
              maxDownloads={maxDownloads}
              isBucket={isBucket}
              bucketUrl={bucketUrl}
              logoUrl={logoUrl}
              qrStyle={style}
              customStyle={customStyle}
              pngSize={pngSize}
              frameConfig={frameConfig}
              isStagingUpload={isStagingUpload}
              onModalStateChange={(isOpen) => (isModalOpen.value = isOpen)}
              lang={lang}
            />
          </div>
        </main>

        <FooterDock lang={lang} />
      </div>

      {/* Modals */}
      <PricingModal lang={lang} />
      <AboutModal lang={lang} />
    </>
  );
}
