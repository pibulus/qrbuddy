/**
 * QRBuddy's Passport v2 card wrapper.
 *
 * Everything visual & interactive — markup, CSS, skins, palette, stamps,
 * 3D flip, pointer holofoil, in-place DOM patching — comes from
 * `utils/softstack-passport`. This thin wrapper owns only Preact props and
 * QRBuddy's adapters (local `#phrase=` QR, clipboard, haptics, sounds,
 * toasts, custom avatar storage).
 */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import qrcode from "qrcode-generator";
import {
  cardSeedFor,
  generateMemberIdentity,
  mountPassportCard,
  parseFourWordPasskey,
  PREVIEW_PHRASE,
  PREVIEW_SEED,
  renderMembershipCard,
  selectNamedSkin,
  selectSkin,
} from "../utils/softstack-passport/index.js";
import {
  buildPassportAvatar,
  clearCustomPassportAvatar,
  compressAvatarImageFile,
  readCustomPassportAvatar,
  saveCustomPassportAvatar,
} from "../utils/softstack-passport/avatar.js";
import {
  buildPassportPhraseUrl,
  type QRBuddyPassport,
} from "../utils/passport.ts";
import { addToast } from "../islands/ToastManager.tsx";
import { haptics } from "../utils/haptics.ts";
import { sounds } from "../utils/sounds.ts";

const AVATAR_KEY = "qrbuddy:passport_avatar";

export interface PassportMembershipCardProps {
  passport?: QRBuddyPassport | null;
  /** Word before "Passport" in the kicker. */
  appName?: string;
  isPreview?: boolean;
  /** Force a named skin (e.g. "hacker") for preview/dev. */
  skinName?: string;
  termLabel?: string;
  statusLabel?: string;
  stamps?: string[];
}

function qrDataUrl(text: string): string {
  if (!text) return "";
  try {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createDataURL(5, 2);
  } catch (error) {
    console.warn("[MembershipCard] Local QR render failed:", error);
    return "";
  }
}

export function PassportMembershipCard({
  passport = null,
  appName = "QRBuddy",
  isPreview = false,
  skinName = "",
  termLabel = "",
  statusLabel = "",
  stamps = ["qrbuddy"],
}: PassportMembershipCardProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ReturnType<typeof mountPassportCard> | null>(
    null,
  );
  const [customAvatarUri, setCustomAvatarUri] = useState("");
  const customAvatarRef = useRef("");
  const previewRef = useRef(isPreview);

  const effectivePhrase = useMemo(() => {
    if (isPreview) return PREVIEW_PHRASE;
    return parseFourWordPasskey(passport?.phrase || "")?.phrase || "";
  }, [isPreview, passport?.phrase]);

  const effectivePreview = isPreview || !effectivePhrase;

  const cardSeed = useMemo(
    () => (effectivePreview ? PREVIEW_SEED : cardSeedFor(effectivePhrase)),
    [effectivePreview, effectivePhrase],
  );

  const identity = useMemo(
    () =>
      effectivePreview
        ? generateMemberIdentity("", "", { phrase: PREVIEW_PHRASE })
        : generateMemberIdentity("", passport?.code || "", {
          phrase: effectivePhrase,
          name: passport?.name || "",
        }),
    [effectivePreview, passport?.code, passport?.name, effectivePhrase],
  );

  // Preview cards carry ZERO QR. Unlocked cards encode `#phrase=<4-words>` locally.
  const qrImageUrl = useMemo(() => {
    if (effectivePreview || !effectivePhrase) return "";
    return qrDataUrl(buildPassportPhraseUrl(effectivePhrase));
  }, [effectivePreview, effectivePhrase]);

  customAvatarRef.current = customAvatarUri;
  previewRef.current = effectivePreview;

  const initialMarkupRef = useRef<string | null>(null);
  if (initialMarkupRef.current === null) {
    const initSkin = skinName
      ? selectNamedSkin(skinName, cardSeed)
      : selectSkin(cardSeed);
    initialMarkupRef.current = renderMembershipCard({
      identity,
      skin: initSkin,
      appName,
      appSlug: "qrbuddy",
      isPreview: effectivePreview,
      avatarUri: buildPassportAvatar(
        cardSeed || "qrbuddy",
        initSkin.avatarStyle,
      ),
      customAvatar: false,
      qrImageUrl: effectivePreview ? "" : qrImageUrl,
      termLabel: effectivePreview ? "" : termLabel,
      statusLabel: effectivePreview ? "" : statusLabel,
      stamps,
    });
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const savedAvatar = readCustomPassportAvatar(undefined, AVATAR_KEY);
    if (savedAvatar) {
      customAvatarRef.current = savedAvatar;
      setCustomAvatarUri(savedAvatar);
    }

    const controller = mountPassportCard(
      host,
      {
        identity,
        cardSeed,
        skinName,
        appName,
        appSlug: "qrbuddy",
        isPreview: effectivePreview,
        avatarUri: !effectivePreview && savedAvatar ? savedAvatar : "",
        customAvatar: Boolean(!effectivePreview && savedAvatar),
        qrImageUrl: effectivePreview ? "" : qrImageUrl,
        termLabel: effectivePreview ? "" : termLabel,
        statusLabel: effectivePreview ? "" : statusLabel,
        stamps,
      },
      {
        resolveAvatar(seed: string, style: string) {
          if (!previewRef.current && customAvatarRef.current) {
            return customAvatarRef.current;
          }
          return buildPassportAvatar(seed || "qrbuddy", style);
        },
        async onCopy(phrase: string) {
          try {
            await navigator.clipboard.writeText(phrase);
            sounds.copy();
            haptics.copy();
            addToast("4-word passkey copied");
            return true;
          } catch (err) {
            console.warn("[MembershipCard] Copy failed:", err);
            addToast("Copy unavailable — select the passkey");
            return false;
          }
        },
        onShuffle() {
          sounds.shuffle();
          haptics.light();
        },
        onFlip() {
          sounds.select();
          haptics.light();
        },
        async onAvatarFile(file: File) {
          try {
            const dataUri = await compressAvatarImageFile(file, 128);
            const saved = saveCustomPassportAvatar(
              dataUri,
              undefined,
              AVATAR_KEY,
            );
            customAvatarRef.current = saved;
            setCustomAvatarUri(saved);
            sounds.select();
            haptics.light();
          } catch (err) {
            console.warn("[MembershipCard] Custom avatar upload failed:", err);
          }
        },
        onAvatarReset() {
          clearCustomPassportAvatar(undefined, AVATAR_KEY);
          customAvatarRef.current = "";
          setCustomAvatarUri("");
          sounds.select();
          haptics.light();
        },
      },
    );
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.update({
      identity,
      cardSeed,
      skinName,
      appName,
      appSlug: "qrbuddy",
      isPreview: effectivePreview,
      avatarUri: !effectivePreview && customAvatarUri ? customAvatarUri : "",
      customAvatar: Boolean(!effectivePreview && customAvatarUri),
      qrImageUrl: effectivePreview ? "" : qrImageUrl,
      termLabel: effectivePreview ? "" : termLabel,
      statusLabel: effectivePreview ? "" : statusLabel,
      stamps,
    });
  }, [
    identity,
    cardSeed,
    skinName,
    appName,
    effectivePreview,
    customAvatarUri,
    qrImageUrl,
    termLabel,
    statusLabel,
    stamps,
  ]);

  return (
    <div
      ref={hostRef}
      style={{ display: "contents" }}
      // deno-lint-ignore react-no-danger
      dangerouslySetInnerHTML={{ __html: initialMarkupRef.current || "" }}
    />
  );
}
