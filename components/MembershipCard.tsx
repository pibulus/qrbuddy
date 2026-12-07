/**
 * QRBuddy's Passport card wrapper.
 *
 * Everything visual — markup, CSS, skins, palette, avatar, identity — comes
 * from `utils/softstack-passport`. This file only owns Preact state, events and
 * QRBuddy's adapters (clipboard, haptics, sounds, toasts, sync URL, storage).
 * A visual change belongs in the shared module, not here.
 */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import qrcode from "qrcode-generator";
import {
  generateMemberIdentity,
  idInput,
} from "../utils/softstack-passport/index.js";
import {
  selectNamedSkin,
  selectSkin,
  shuffleSkinSeed,
} from "../utils/softstack-passport/skins.js";
import { renderMembershipCard } from "../utils/softstack-passport/card.html.js";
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
const vaultHashCache = new Map<string, string>();

export interface PassportMembershipCardProps {
  passport: QRBuddyPassport;
  /** Word before "Passport" in the kicker. */
  appName?: string;
  isPreview?: boolean;
  /** Force a named skin (e.g. "hacker") for preview/dev. */
  skinName?: string;
}

function sha256Hex(value: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)).then(
    (digest) =>
      Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
        .join(""),
  );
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

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Adjusts vendored SoftStack Passport card markup in place so interactive child
 * controls are never nested inside another `role="button"` container, keeping
 * `utils/softstack-passport/*` SHA-256 parity intact.
 */
export function makeAccessiblePassportMarkup(rawHtml: string): string {
  return rawHtml
    .replace(
      /role="button" tabindex="0" aria-label="([^"]*)" data-passport-card/,
      'role="group" aria-label="$1" data-passport-card',
    )
    .replace(
      '<div class="passport-edge" aria-hidden="true"></div>',
      '<div class="passport-edge" aria-hidden="true"></div><button type="button" class="sr-only" data-passport-cycle aria-label="Shuffle Passport card look">Shuffle card look</button>',
    )
    .replace(
      'class="avatar-input" tabindex="-1" aria-hidden="true"',
      'class="avatar-input hidden" tabindex="-1"',
    )
    .replace(
      /<div class="passport-id-chip" role="button" tabindex="0" title="([^"]*)" aria-label="([^"]*)">([\s\S]*?)<p class="passport-member-id">/,
      '<div class="passport-id-chip" title="$1">$3<p class="passport-member-id" role="button" tabindex="0" aria-label="$2">',
    );
}

export function PassportMembershipCard({
  passport,
  appName = "QRBuddy",
  isPreview = false,
  skinName = "",
}: PassportMembershipCardProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef({ x: 50, y: 50 });
  const squishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qrTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trimmedCode = passport.code?.trim() || "";
  const [vaultHash, setVaultHash] = useState(
    () => (trimmedCode ? vaultHashCache.get(trimmedCode) ?? "" : ""),
  );
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [customAvatarUri, setCustomAvatarUri] = useState("");
  const [copied, setCopied] = useState(false);
  const [squishing, setSquishing] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [showQr, setShowQr] = useState(true);

  // Identity is derived from the code so the card matches the token/email even
  // when older device storage still holds a pre-parity moniker.
  useEffect(() => {
    let alive = true;
    const code = passport.code?.trim() || "";
    if (!code) {
      setVaultHash("");
      return () => {
        alive = false;
      };
    }
    const cached = vaultHashCache.get(code);
    if (cached) {
      setVaultHash(cached);
      return () => {
        alive = false;
      };
    }
    sha256Hex(idInput(code))
      .then((hash) => {
        vaultHashCache.set(code, hash);
        if (alive) setVaultHash(hash);
      })
      .catch(() => {
        if (alive) setVaultHash("");
      });
    return () => {
      alive = false;
    };
  }, [passport.code]);

  const identity = useMemo(() => {
    if (vaultHash) {
      return generateMemberIdentity(vaultHash, passport.code, {
        phrase: passport.phrase,
      });
    }
    return {
      name: passport.name,
      phrase: passport.phrase,
      memberId: passport.code || passport.name,
      initials: initialsFor(passport.name),
      isFallback: !passport.code,
    };
  }, [vaultHash, passport.code, passport.name, passport.phrase]);

  const skin = useMemo(
    () =>
      shuffleSeed > 0
        ? shuffleSkinSeed(shuffleSeed)
        : skinName
        ? selectNamedSkin(skinName, vaultHash)
        : selectSkin(vaultHash),
    [shuffleSeed, skinName, vaultHash],
  );

  useEffect(() => {
    setCustomAvatarUri(readCustomPassportAvatar(undefined, AVATAR_KEY));
  }, []);

  const avatarUri = useMemo(
    () =>
      customAvatarUri ||
      buildPassportAvatar(
        vaultHash || passport.code || "qrbuddy",
        skin.avatarStyle,
      ),
    [customAvatarUri, vaultHash, passport.code, skin.avatarStyle],
  );

  const syncUrl = useMemo(
    () =>
      isPreview
        ? ""
        : buildPassportPhraseUrl(identity.phrase || passport.phrase || ""),
    [identity.phrase, passport.phrase, isPreview],
  );
  const qrTargetUrl = syncUrl || "https://qrbuddy.app";
  const qrImageUrl = useMemo(() => qrDataUrl(qrTargetUrl), [qrTargetUrl]);

  const markup = useMemo(
    () =>
      makeAccessiblePassportMarkup(
        renderMembershipCard({
          identity,
          skin,
          appName,
          isPreview,
          avatarUri,
          customAvatar: Boolean(customAvatarUri),
          qrUrl: syncUrl,
          qrImageUrl,
          reducedMotion,
          revealed,
          showQr,
        }),
      ),
    [
      identity,
      skin,
      appName,
      isPreview,
      avatarUri,
      customAvatarUri,
      syncUrl,
      qrImageUrl,
      reducedMotion,
      revealed,
      showQr,
    ],
  );

  useEffect(() => {
    setReducedMotion(
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false,
    );
  }, []);

  // Class toggles live outside the markup so copying or squishing never
  // re-renders (and never replays the card's reveal animation).
  useEffect(() => {
    const card = hostRef.current?.querySelector(".passport-card");
    card?.classList.toggle("is-squishing", squishing);
    card?.classList.toggle("is-copied", copied);
    card?.classList.toggle("reduced-motion", reducedMotion);
  }, [markup, squishing, copied, reducedMotion]);

  useEffect(() => {
    const card = hostRef.current?.querySelector(".passport-card") as
      | HTMLElement
      | null;
    if (!card) return;
    card.style.setProperty("--hovered", hovered ? "1" : "0");
    writePointerVars(pendingRef.current.x, pendingRef.current.y);
  }, [hovered, markup]);

  useEffect(() => {
    writePointerVars(50, 50);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (squishTimer.current !== null) clearTimeout(squishTimer.current);
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      if (revealTimer.current !== null) clearTimeout(revealTimer.current);
      if (qrTimer.current !== null) clearTimeout(qrTimer.current);
    };
  }, []);

  function cardEl(): HTMLElement | null {
    return hostRef.current?.querySelector(".passport-card") || null;
  }

  function writePointerVars(x: number, y: number) {
    const card = cardEl();
    if (!card) return;
    const s = card.style;
    s.setProperty("--mx", `${x}%`);
    s.setProperty("--my", `${y}%`);
    s.setProperty("--pointer-x", `${x}%`);
    s.setProperty("--pointer-y", `${y}%`);
    s.setProperty("--bg-x", `${50 + (x - 50) * 0.5}%`);
    s.setProperty("--bg-y", `${50 + (y - 50) * 0.5}%`);
    s.setProperty(
      "--from-center",
      `${Math.min(1, Math.max(0, Math.hypot(y - 50, x - 50) / 50))}`,
    );
  }

  function commitPointer() {
    rafRef.current = null;
    writePointerVars(pendingRef.current.x, pendingRef.current.y);
  }

  function schedulePointer(x: number, y: number) {
    pendingRef.current = {
      x: Math.min(100, Math.max(0, x)),
      y: Math.min(100, Math.max(0, y)),
    };
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(commitPointer);
    }
  }

  function handlePointerMove(e: PointerEvent) {
    const card = cardEl();
    if (!card || reducedMotion || e.pointerType !== "mouse") return;
    const rect = card.getBoundingClientRect();
    schedulePointer(
      ((e.clientX - rect.left) / rect.width) * 100,
      ((e.clientY - rect.top) / rect.height) * 100,
    );
  }

  function handlePointerOut(e: PointerEvent) {
    const host = hostRef.current;
    if (!host) return;
    const next = e.relatedTarget as Node | null;
    if (!next || !host.contains(next)) {
      setHovered(false);
      schedulePointer(50, 50);
    }
  }

  function cycleSkin() {
    setShuffleSeed((seed) => (seed + 1) % 50);
    sounds.shuffle();
    haptics.light();
    setSquishing(true);
    if (squishTimer.current !== null) clearTimeout(squishTimer.current);
    squishTimer.current = setTimeout(() => setSquishing(false), 360);
  }

  async function copyPasskey() {
    const toCopy = identity.phrase || passport.code || identity.memberId;
    if (!toCopy) return;
    try {
      await navigator.clipboard.writeText(toCopy);
      setCopied(true);
      sounds.copy();
      haptics.copy();
      addToast("4-word passkey copied");
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2200);
    } catch (err) {
      console.warn("[MembershipCard] Copy failed:", err);
      addToast("Copy unavailable — select the passkey");
    }
  }

  function handleAvatarClick() {
    if (isPreview) return;
    const input = hostRef.current?.querySelector(".avatar-input") as
      | HTMLInputElement
      | null;
    input?.click();
  }

  async function handleAvatarFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const dataUri = await compressAvatarImageFile(file, 128);
      setCustomAvatarUri(
        saveCustomPassportAvatar(dataUri, undefined, AVATAR_KEY),
      );
      sounds.select();
      haptics.light();
    } catch (err) {
      console.warn("[MembershipCard] Custom avatar upload failed:", err);
    }
  }

  function resetAvatar() {
    clearCustomPassportAvatar(undefined, AVATAR_KEY);
    setCustomAvatarUri("");
    sounds.select();
    haptics.light();
  }

  function toggleReveal() {
    if (isPreview) return;
    setRevealed((prev) => {
      const next = !prev;
      if (revealTimer.current !== null) clearTimeout(revealTimer.current);
      if (next) {
        revealTimer.current = setTimeout(() => setRevealed(false), 10000);
      }
      return next;
    });
  }

  function toggleQr() {
    if (isPreview) return;
    setShowQr((prev) => {
      const next = !prev;
      if (qrTimer.current !== null) clearTimeout(qrTimer.current);
      if (next) {
        qrTimer.current = setTimeout(() => setShowQr(false), 60000);
      }
      return next;
    });
  }

  function handleClick(e: MouseEvent) {
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".avatar-reset")) {
      e.stopPropagation();
      resetAvatar();
      return;
    }
    if (target.closest(".avatar-chip")) {
      e.stopPropagation();
      handleAvatarClick();
      return;
    }
    if (target.closest(".avatar-input")) return;
    if (target.closest("[data-passport-qr-toggle]")) {
      e.stopPropagation();
      toggleQr();
      return;
    }
    if (target.closest("[data-passport-reveal]")) {
      e.stopPropagation();
      toggleReveal();
      return;
    }
    // The QR stamp is an anchor on active cards; let it navigate.
    if (!isPreview && syncUrl && target.closest(".passport-qr-stamp")) return;
    if (target.closest("[data-passport-cycle]")) {
      e.stopPropagation();
      cycleSkin();
      return;
    }
    if (target.closest(".passport-id-chip")) {
      e.stopPropagation();
      copyPasskey();
      return;
    }
    cycleSkin();
  }

  function handleChange(e: Event) {
    const target = e.target;
    if (
      target instanceof HTMLInputElement &&
      target.matches(".avatar-input")
    ) {
      handleAvatarFile(target);
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.matches("[data-passport-qr-toggle]")) {
      e.preventDefault();
      toggleQr();
    } else if (target.matches("[data-passport-reveal]")) {
      e.preventDefault();
      toggleReveal();
    } else if (target.matches(".passport-id-chip, .passport-member-id")) {
      e.preventDefault();
      copyPasskey();
    } else if (target.matches(".passport-card, [data-passport-cycle]")) {
      e.preventDefault();
      cycleSkin();
    }
  }

  // Wait for the async SHA-256 hash when a code exists so the card never
  // flashes skin #0 for 1 frame before snapping to the holder's real palette.
  if (trimmedCode && !vaultHash) {
    return (
      <div
        aria-hidden="true"
        class="w-full max-w-[342px] aspect-[1.586/1] rounded-[1.55rem] border-2 border-[#1e1714]/20 bg-[#f7ecdc]"
      />
    );
  }

  return (
    <div
      ref={hostRef}
      style={{ display: "contents" }}
      onClick={handleClick}
      onChange={handleChange}
      onKeyDown={handleKeydown}
      onPointerMove={handlePointerMove}
      onPointerOver={(e) => {
        if (e.pointerType === "mouse" && !reducedMotion) setHovered(true);
      }}
      onPointerOut={handlePointerOut}
      // deno-lint-ignore react-no-danger
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
