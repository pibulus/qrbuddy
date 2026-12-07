import { IS_BROWSER } from "$fresh/runtime.ts";
import {
  parseCalendarEvent,
  parseEmail,
  parseLocation,
  parsePhone,
  parseSMS,
  parseVCard,
  parseWhatsApp,
  parseWiFi,
} from "../types/qr-templates.ts";
import type { QRStyle } from "../types/qr-types.ts";
import type { Locale } from "./i18n.ts";

export interface SavedQrDesign {
  style: string;
  customStyle?: QRStyle | null;
  frameConfig?: {
    enabled: boolean;
    caption?: string;
    theme?: "ink" | "paper" | "accent";
  } | null;
  logoUrl?: string;
}

export interface HistoryItem {
  id: string;
  type:
    | "text"
    | "url"
    | "wifi"
    | "email"
    | "phone"
    | "vcard"
    | "whatsapp"
    | "event"
    | "location"
    | "file"
    | "dynamic"
    | "sms"
    | "social"
    | "media";
  content: string; // The main text/url or a summary
  timestamp: number;
  metadata?: {
    title?: string; // User-friendly title (e.g. filename)
    bucketCode?: string;
    ownerToken?: string;
    shortCode?: string;
    editUrl?: string;
    design?: SavedQrDesign;
    tags?: string[];
    batchId?: string;
    [key: string]: unknown;
  };
}

export type VaultFilter = "all" | "editable" | "static" | "files";

export interface FilterHistoryOptions {
  query?: string;
  filter?: VaultFilter;
}

export interface VaultBackup {
  version: 1;
  app: "qrbuddy";
  exportedAt: string;
  items: HistoryItem[];
}

export type StructuredQrTemplate =
  | "wifi"
  | "vcard"
  | "event"
  | "location"
  | "email"
  | "sms"
  | "phone";

export interface StructuredStageSummary {
  template: StructuredQrTemplate;
  typeLabel: string;
  label: string;
  detail?: string;
}

const HISTORY_KEY = "qrbuddy_time_machine";
export const MAX_HISTORY_ITEMS = 200;
const MAX_ITEMS = MAX_HISTORY_ITEMS; // Supports up to a 200-code batch without self-eviction
const HISTORY_TYPES: HistoryItem["type"][] = [
  "text",
  "url",
  "wifi",
  "email",
  "phone",
  "vcard",
  "whatsapp",
  "event",
  "location",
  "file",
  "dynamic",
  "sms",
  "social",
  "media",
];

function getStorage(storageOverride?: Storage): Storage | null {
  if (storageOverride) return storageOverride;
  if (!IS_BROWSER) return null;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function isHistoryItem(value: unknown): value is HistoryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<HistoryItem>;
  return typeof item.id === "string" &&
    typeof item.type === "string" &&
    HISTORY_TYPES.includes(item.type as HistoryItem["type"]) &&
    typeof item.content === "string" &&
    typeof item.timestamp === "number" &&
    Number.isFinite(item.timestamp) &&
    (item.metadata === undefined || (
      Boolean(item.metadata) && typeof item.metadata === "object" &&
      !Array.isArray(item.metadata)
    ));
}

function persistHistory(
  history: HistoryItem[],
  storageOverride?: Storage,
): boolean {
  const storage = getStorage(storageOverride);
  if (!storage) return false;

  try {
    storage.setItem(HISTORY_KEY, JSON.stringify(history));
    globalThis.dispatchEvent?.(new CustomEvent("history-updated"));
    return true;
  } catch (error) {
    console.error("History: local save failed", error);
    return false;
  }
}

export function getHistory(storageOverride?: Storage): HistoryItem[] {
  const storage = getStorage(storageOverride);
  if (!storage) return [];

  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isHistoryItem).slice(0, MAX_ITEMS)
      : [];
  } catch (error) {
    console.error("History: local read failed", error);
    return [];
  }
}

export function addToHistory(
  item: Omit<HistoryItem, "id" | "timestamp">,
  storageOverride?: Storage,
): boolean {
  const storage = getStorage(storageOverride);
  if (!storage) return false;

  const history = getHistory(storageOverride);

  // Create new item
  const newItem: HistoryItem = {
    ...item,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
  };

  // Add to top, remove duplicates (by content/type/codes) if they exist to bump them up
  const filtered = history.filter((h) =>
    !(h.type === newItem.type && h.content === newItem.content &&
      h.metadata?.bucketCode === newItem.metadata?.bucketCode &&
      h.metadata?.shortCode === newItem.metadata?.shortCode)
  );

  const updated = [newItem, ...filtered].slice(0, MAX_ITEMS);

  return persistHistory(updated, storageOverride);
}

export interface DynamicHistoryInput {
  url: string;
  redirectUrl?: string;
  isDynamic?: boolean;
  shortCode: string;
  editUrl?: string;
  label?: string;
  ownerScope?: "qr";
  design?: SavedQrDesign;
  tags?: string[];
  batchId?: string;
}

/** Record a minted dynamic QR (single or batch) in Time Machine history. */
export function addDynamicToHistory(
  input: DynamicHistoryInput,
  storageOverride?: Storage,
): boolean {
  const cleanLabel = input.label?.trim() || "";
  const cleanUrl = input.url.trim();
  const content = input.redirectUrl?.trim() || cleanUrl;
  if (!content || !input.shortCode) return false;

  return addToHistory(
    {
      type: "dynamic",
      content,
      metadata: {
        title: cleanLabel || cleanUrl,
        url: cleanUrl,
        destinationUrl: cleanUrl,
        isDynamic: input.isDynamic ?? true,
        shortCode: input.shortCode,
        ...(input.editUrl ? { editUrl: input.editUrl } : {}),
        ...(cleanLabel ? { label: cleanLabel } : {}),
        ...(input.ownerScope ? { ownerScope: input.ownerScope } : {}),
        ...(input.design ? { design: input.design } : {}),
        ...(input.tags ? { tags: input.tags } : {}),
        ...(input.batchId ? { batchId: input.batchId } : {}),
      },
    },
    storageOverride,
  );
}

function historyIdentityKey(item: HistoryItem): string {
  const shortCode = typeof item.metadata?.shortCode === "string"
    ? item.metadata.shortCode.trim()
    : "";
  if (shortCode) return `sc:${shortCode}`;
  const bucketCode = typeof item.metadata?.bucketCode === "string"
    ? item.metadata.bucketCode.trim()
    : "";
  if (bucketCode) return `bk:${bucketCode}`;
  return `${item.type}::${item.content}`;
}

function mergeMetadata(
  existing: HistoryItem["metadata"],
  incoming: HistoryItem["metadata"],
): HistoryItem["metadata"] {
  if (!existing && !incoming) return undefined;
  const resolvedLabel =
    typeof existing?.label === "string" && existing.label.trim()
      ? existing.label.trim()
      : (typeof incoming?.label === "string" && incoming.label.trim()
        ? incoming.label.trim()
        : "");
  return {
    ...(incoming ?? {}),
    ...(existing ?? {}),
    ...(resolvedLabel ? { label: resolvedLabel, title: resolvedLabel } : {}),
    ...(existing?.design ?? incoming?.design
      ? { design: existing?.design ?? incoming?.design }
      : {}),
    ...(existing?.tags ?? incoming?.tags
      ? { tags: existing?.tags ?? incoming?.tags }
      : {}),
    ...(existing?.batchId ?? incoming?.batchId
      ? { batchId: existing?.batchId ?? incoming?.batchId }
      : {}),
    ...(existing?.editUrl ?? incoming?.editUrl
      ? { editUrl: existing?.editUrl ?? incoming?.editUrl }
      : {}),
    ...(existing?.shortCode ?? incoming?.shortCode
      ? { shortCode: existing?.shortCode ?? incoming?.shortCode }
      : {}),
  };
}

/** Merge a synced history into this device and persist it using the canonical key. */
export function mergeHistory(
  items: HistoryItem[],
  storageOverride?: Storage,
): { mergedCount: number; saved: boolean } {
  const storage = getStorage(storageOverride);
  if (!storage) return { mergedCount: 0, saved: false };

  const current = getHistory(storageOverride).map((item) => ({ ...item }));
  const seenIds = new Set(current.map((item) => item.id));
  const indexByIdentity = new Map<string, number>();
  current.forEach((item, idx) => {
    indexByIdentity.set(historyIdentityKey(item), idx);
  });

  const additions: HistoryItem[] = [];

  for (const item of items.filter(isHistoryItem)) {
    const ident = historyIdentityKey(item);
    if (seenIds.has(item.id) || indexByIdentity.has(ident)) {
      const existingIdx = indexByIdentity.get(ident) ??
        current.findIndex((c) => c.id === item.id);
      if (existingIdx !== -1 && existingIdx < current.length) {
        current[existingIdx] = {
          ...current[existingIdx],
          metadata: mergeMetadata(current[existingIdx].metadata, item.metadata),
        };
      }
      continue;
    }
    seenIds.add(item.id);
    indexByIdentity.set(ident, current.length + additions.length);
    additions.push(item);
  }

  const incomingIds = new Set(additions.map((item) => item.id));
  const updated = [...current, ...additions]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_ITEMS);

  if (!persistHistory(updated, storageOverride)) {
    return { mergedCount: 0, saved: false };
  }

  return {
    mergedCount: updated.filter((item) => incomingIds.has(item.id)).length,
    saved: true,
  };
}

export function isFileHistoryItem(item: HistoryItem): boolean {
  return (
    item.type === "file" ||
    item.type === "media" ||
    Boolean(item.metadata?.bucketCode) ||
    item.metadata?.ownerScope === "file"
  );
}

export function isEditableHistoryItem(item: HistoryItem): boolean {
  if (isFileHistoryItem(item)) return false;
  return (
    item.type === "dynamic" ||
    Boolean(item.metadata?.shortCode) ||
    Boolean(item.metadata?.editUrl) ||
    Boolean(item.metadata?.ownerToken) ||
    item.metadata?.isDynamic === true ||
    item.metadata?.ownerScope === "qr"
  );
}

/**
 * Filter local vault items by free-text query and category pill.
 * Searches across content, metadata.title, metadata.subtitle, metadata.label,
 * metadata.shortCode, and metadata.tags.
 */
export function filterHistoryItems(
  items: HistoryItem[],
  options: FilterHistoryOptions = {},
): HistoryItem[] {
  const filter = options.filter ?? "all";
  const q = (options.query ?? "").trim().toLowerCase();

  return items.filter((item) => {
    if (filter === "files" && !isFileHistoryItem(item)) return false;
    if (filter === "editable" && !isEditableHistoryItem(item)) return false;
    if (
      filter === "static" &&
      (isFileHistoryItem(item) || isEditableHistoryItem(item))
    ) {
      return false;
    }

    if (!q) return true;

    const meta = item.metadata;
    const tags = Array.isArray(meta?.tags)
      ? meta.tags.filter((t): t is string => typeof t === "string")
      : [];
    const summary = summarizeQrPayload(item.content);
    const haystacks = [
      item.content,
      typeof meta?.title === "string" ? meta.title : "",
      typeof meta?.subtitle === "string" ? meta.subtitle : "",
      typeof meta?.label === "string" ? meta.label : "",
      typeof meta?.shortCode === "string" ? meta.shortCode : "",
      typeof meta?.destinationUrl === "string" ? meta.destinationUrl : "",
      typeof meta?.bucketCode === "string" ? meta.bucketCode : "",
      summary.title,
      summary.subtitle,
      ...tags,
    ];

    return haystacks.some((h) => h.toLowerCase().includes(q));
  });
}

/**
 * Export saved vault items as a human-portable JSON archive.
 */
export function exportVaultJson(
  items?: HistoryItem[],
  storageOverride?: Storage,
): string {
  const source = items
    ? items.filter(isHistoryItem)
    : getHistory(storageOverride);
  const archive: VaultBackup = {
    version: 1,
    app: "qrbuddy",
    exportedAt: new Date().toISOString(),
    items: source,
  };
  return JSON.stringify(archive, null, 2);
}

/**
 * Import and deduplicate a portable JSON vault archive into local storage.
 */
export function importVaultJson(
  rawJson: string,
  storageOverride?: Storage,
): { imported: number; total: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Invalid vault JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid vault archive format");
  }

  const record = parsed as Record<string, unknown>;
  if (
    record.version !== 1 ||
    (record.app !== undefined && record.app !== "qrbuddy") ||
    !Array.isArray(record.items)
  ) {
    throw new Error("Unsupported vault archive version");
  }

  const validItems = record.items.filter(isHistoryItem);
  const result = mergeHistory(validItems, storageOverride);
  if (!result.saved) {
    throw new Error("Vault storage unavailable");
  }

  return {
    imported: result.mergedCount,
    total: getHistory(storageOverride).length,
  };
}

/**
 * Detect structured non-URL QR schemas (Wi-Fi, vCard, Email, SMS, Phone) so
 * the home stage can render a crisp tactile summary chip instead of raw
 * protocol strings like `WIFI:T:WPA;S:...` or `BEGIN:VCARD`.
 */
export function detectStructuredStagePayload(
  payload: string,
  locale: Locale = "en",
): StructuredStageSummary | null {
  const raw = (payload || "").trim();
  if (!raw) return null;

  const isEs = locale === "es";
  const shorten = (value: string, max = 34) =>
    value.length > max ? `${value.slice(0, max - 1)}…` : value;

  if (/^WIFI:/i.test(raw)) {
    const wifi = parseWiFi(raw);
    if (wifi) {
      const sec = wifi.encryption === "nopass"
        ? (isEs ? "Abierta" : "Open")
        : wifi.encryption;
      return {
        template: "wifi",
        typeLabel: "Wi-Fi",
        label: wifi.ssid
          ? `${shorten(wifi.ssid)} · ${sec}`
          : (isEs ? `Red · ${sec}` : `Network · ${sec}`),
        detail: sec,
      };
    }
    const fallback = summarizeQrPayload(raw);
    const cleanSsid = fallback.title.replace(/^Wi-Fi:\s*/i, "").trim();
    const secFallback = fallback.subtitle === "Open network"
      ? (isEs ? "Abierta" : "Open")
      : fallback.subtitle;
    return {
      template: "wifi",
      typeLabel: "Wi-Fi",
      label: cleanSsid && cleanSsid !== "Wi-Fi network"
        ? `${cleanSsid} · ${secFallback}`
        : (isEs ? "Red Wi-Fi" : "Wi-Fi network"),
      detail: secFallback,
    };
  }

  if (/^BEGIN:VCARD/i.test(raw)) {
    const vcard = parseVCard(raw);
    const typeLabel = isEs ? "Contacto" : "Contact";
    if (vcard) {
      const fullName = [vcard.firstName, vcard.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() ||
        vcard.organization.trim() ||
        vcard.email.trim() ||
        vcard.phone.trim();
      const org = vcard.organization.trim();
      const hasDistinctOrg = Boolean(org && org !== fullName);
      return {
        template: "vcard",
        typeLabel,
        label: fullName
          ? (hasDistinctOrg
            ? `${shorten(fullName, 24)} · ${shorten(org, 20)}`
            : shorten(fullName))
          : typeLabel,
        detail: hasDistinctOrg ? shorten(org, 28) : undefined,
      };
    }
    const fallback = summarizeQrPayload(raw);
    const cleanContact = fallback.title.replace(/^Contact:\s*/i, "").trim();
    const hasDistinctOrg = Boolean(
      fallback.subtitle &&
        fallback.subtitle !== "Contact card" &&
        fallback.subtitle !== cleanContact,
    );
    return {
      template: "vcard",
      typeLabel,
      label: cleanContact && cleanContact !== "Contact card"
        ? (hasDistinctOrg
          ? `${cleanContact} · ${fallback.subtitle}`
          : cleanContact)
        : typeLabel,
      detail: hasDistinctOrg ? fallback.subtitle : undefined,
    };
  }

  if (/^mailto:/i.test(raw)) {
    const email = parseEmail(raw);
    const typeLabel = isEs ? "Correo" : "Email";
    if (email) {
      return {
        template: "email",
        typeLabel,
        label: shorten(email.email),
        detail: email.subject.trim()
          ? shorten(email.subject.trim(), 28)
          : undefined,
      };
    }
    return null;
  }

  if (/^(?:smsto|sms):/i.test(raw)) {
    const sms = parseSMS(raw);
    if (sms) {
      return {
        template: "sms",
        typeLabel: "SMS",
        label: shorten(sms.phone),
        detail: sms.message.trim()
          ? shorten(sms.message.trim(), 28)
          : undefined,
      };
    }
    return null;
  }

  if (/^tel:/i.test(raw)) {
    const phone = parsePhone(raw);
    const typeLabel = isEs ? "Llamada" : "Call";
    if (phone) {
      return {
        template: "phone",
        typeLabel,
        label: shorten(phone.phone),
      };
    }
    return null;
  }

  if (/^BEGIN:(?:VCALENDAR|VEVENT)/i.test(raw) || /BEGIN:VEVENT/i.test(raw)) {
    const ev = parseCalendarEvent(raw);
    const typeLabel = isEs ? "Evento" : "Event";
    if (ev) {
      return {
        template: "event",
        typeLabel,
        label: shorten(ev.title || typeLabel),
        detail: ev.location.trim()
          ? shorten(ev.location.trim(), 28)
          : ev.start
          ? shorten(ev.start.replace("T", " "), 28)
          : undefined,
      };
    }
    return null;
  }

  // Only match explicit offline geo: coordinates here so HTTP map & wa.me URLs
  // stay compatible with Editable mode on the home stage.
  if (/^geo:[-+]?\d/i.test(raw)) {
    const loc = parseLocation(raw);
    const typeLabel = isEs ? "Ubicación" : "Map Pin";
    if (loc) {
      return {
        template: "location",
        typeLabel,
        label: `${loc.latitude}, ${loc.longitude}`,
      };
    }
    return null;
  }

  return null;
}

export function removeFromHistory(id: string, storageOverride?: Storage) {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  const history = getHistory(storageOverride);
  const updated = history.filter((h) => h.id !== id);
  persistHistory(updated, storageOverride);
}

export function clearHistory(storageOverride?: Storage) {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(HISTORY_KEY);
    globalThis.dispatchEvent?.(new CustomEvent("history-updated"));
  } catch (error) {
    console.error("History: local clear failed", error);
  }
}

/**
 * Turn a raw QR payload into something a person can read in the Time Machine.
 *
 * Templates write their encoded payloads (`WIFI:T:WPA;S:...`, `BEGIN:VCARD`,
 * `mailto:`, `tel:`, `SMSTO:`) straight into the shared `url` signal, so the
 * history row used to show the raw string twice — once as the title, once as
 * the subtitle. Detect the format, pull the useful bit out, and hand back a
 * type the drawer can pick an icon for.
 */
export function summarizeQrPayload(content: string): {
  type: HistoryItem["type"];
  title: string;
  subtitle: string;
} {
  const raw = (content || "").trim();
  const shorten = (value: string, max = 42) =>
    value.length > max ? `${value.slice(0, max - 1)}…` : value;

  // Wi-Fi: WIFI:T:WPA;S:Network;P:secret;H:true;;
  if (/^WIFI:/i.test(raw)) {
    const readField = (key: string) => {
      // The first field follows "WIFI:", not a semicolon — strip the prefix
      // so the same regex finds T:, S:, and P:.
      const body = raw.replace(/^WIFI:/i, "");
      const match = body.match(
        new RegExp(`(?:^|;)${key}:((?:\\\\.|[^;])*)`, "i"),
      );
      if (!match) return "";
      // Undo the backslash escaping applied by formatWiFi().
      return match[1].replace(/\\(.)/g, "$1").trim();
    };
    const ssid = readField("S");
    const security = readField("T");
    const securityLabel = !security || security.toLowerCase() === "nopass"
      ? "Open network"
      : security.toUpperCase();
    return {
      type: "wifi",
      title: ssid ? `Wi-Fi: ${shorten(ssid)}` : "Wi-Fi network",
      subtitle: securityLabel,
    };
  }

  // Contact card: multi-line vCard.
  if (/^BEGIN:VCARD/i.test(raw)) {
    const line = raw.match(/^FN:(.+)$/im)?.[1] ??
      [raw.match(/^N:(.+)$/im)?.[1], raw.match(/^ORG:(.+)$/im)?.[1]]
        .filter(Boolean)
        .join(" ");
    const title = line?.replace(/\\(.)/g, "$1").replace(/;+$/, "").trim();
    const org = raw.match(/^ORG:(.+)$/im)?.[1]?.replace(/\\(.)/g, "$1")
      .trim();
    return {
      type: "vcard",
      title: title ? `Contact: ${shorten(title)}` : "Contact card",
      subtitle: org && org !== title ? org : "Contact card",
    };
  }

  if (/^mailto:/i.test(raw)) {
    const address = raw.slice(7).split("?")[0];
    const subject = new URLSearchParams(raw.split("?")[1] ?? "").get("subject");
    return {
      type: "email",
      title: address ? `Email: ${shorten(address)}` : "Email",
      subtitle: subject?.trim() || "Email draft",
    };
  }

  if (/^tel:/i.test(raw)) {
    const number = raw.slice(4).replace(/[^\d+]/g, "");
    return {
      type: "phone",
      title: number ? `Call: ${shorten(number)}` : "Phone call",
      subtitle: "Phone call",
    };
  }

  if (/^SMSTO:/i.test(raw)) {
    const [number, ...message] = raw.slice(6).split(":");
    return {
      type: "sms",
      title: number ? `Text: ${shorten(number)}` : "Text message",
      subtitle: shorten(message.join(":").trim() || "Text message", 60),
    };
  }

  if (/BEGIN:VEVENT/i.test(raw)) {
    const ev = parseCalendarEvent(raw);
    return {
      type: "event",
      title: ev?.title ? `Event: ${shorten(ev.title)}` : "Calendar event",
      subtitle: ev?.location?.trim() || ev?.start?.replace("T", " ") ||
        "Calendar event",
    };
  }

  if (
    /^https?:\/\/(?:www\.)?(?:wa\.me|api\.whatsapp\.com|whatsapp\.com)/i.test(
      raw,
    )
  ) {
    const wa = parseWhatsApp(raw);
    if (wa) {
      return {
        type: "whatsapp",
        title: `WhatsApp: ${shorten(wa.phone)}`,
        subtitle: wa.message.trim()
          ? shorten(wa.message.trim(), 60)
          : "WhatsApp chat",
      };
    }
  }

  if (
    /^geo:[-+]?\d/i.test(raw) ||
    /^https?:\/\/(?:www\.)?(?:maps\.google\.|google\.[^/]+\/maps|maps\.apple\.com)/i
      .test(raw)
  ) {
    const loc = parseLocation(raw);
    const placeText = loc
      ? (loc.mode === "coords"
        ? `${loc.latitude}, ${loc.longitude}`
        : loc.query)
      : raw;
    return {
      type: "location",
      title: `Map: ${shorten(placeText)}`,
      subtitle: loc?.mode === "coords" ? "GPS coordinates" : "Map pin",
    };
  }

  if (/^https?:\/\//i.test(raw)) {
    let host = "";
    let path = "";
    try {
      const parsed = new URL(raw);
      host = parsed.hostname.replace(/^www\./, "");
      path = parsed.pathname === "/" ? "" : parsed.pathname;
    } catch { /* leave host empty for malformed URLs */ }
    const label = `${host}${path}`;
    return {
      type: "url",
      title: shorten(label || raw),
      subtitle: shorten(raw, 60),
    };
  }

  // Plain text: first line is the gist.
  const firstLine = raw.split("\n")[0].trim();
  return {
    type: "text",
    title: shorten(firstLine || "Text"),
    subtitle: raw.includes("\n") ? "Multi-line text" : "Text",
  };
}

/** Find a saved local history entry matching a short code. */
export function getSavedItemByShortCode(
  shortCode: string,
  storageOverride?: Storage,
): HistoryItem | undefined {
  const clean = shortCode.trim();
  if (!clean) return undefined;
  return getHistory(storageOverride).find(
    (item) =>
      item.metadata?.shortCode === clean ||
      item.content.includes(`code=${clean}`),
  );
}

/** Parse comma/whitespace/hash-separated tag lists into clean normalized tags. */
export function parseTagsInput(rawTags: string[] | string): string[] {
  const parts = Array.isArray(rawTags) ? rawTags : rawTags.split(/[\s,]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = part
      .trim()
      .replace(/^#+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 24);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
}

/** Update matching history items locally and emit a change event. */
export function updateHistoryItem(
  matcher: (item: HistoryItem) => boolean,
  updater: (item: HistoryItem) => HistoryItem,
  storageOverride?: Storage,
): boolean {
  if (!storageOverride && !IS_BROWSER) return false;
  const history = getHistory(storageOverride);
  let changed = false;
  const updated = history.map((item) => {
    if (matcher(item)) {
      changed = true;
      return updater(item);
    }
    return item;
  });
  if (changed) {
    return persistHistory(updated, storageOverride);
  }
  return false;
}

/** Rename a saved QR entry (by history id or shortCode) while preserving destinationUrl. */
export function renameHistoryItem(
  idOrShortCode: string,
  nextLabel: string,
  storageOverride?: Storage,
): boolean {
  const key = idOrShortCode.trim();
  if (!key) return false;
  const cleanLabel = nextLabel.trim().slice(0, 80);
  return updateHistoryItem(
    (item) =>
      item.id === key ||
      item.metadata?.shortCode === key ||
      item.content.includes(`code=${key}`),
    (item) => {
      const fallbackTitle = typeof item.metadata?.destinationUrl === "string" &&
          item.metadata.destinationUrl.trim()
        ? item.metadata.destinationUrl.trim()
        : summarizeQrPayload(item.content).title;
      return {
        ...item,
        metadata: {
          ...item.metadata,
          label: cleanLabel || undefined,
          title: cleanLabel || fallbackTitle,
        },
      };
    },
    storageOverride,
  );
}

/** Replace tags on a saved QR entry (by history id or shortCode). */
export function setHistoryItemTags(
  idOrShortCode: string,
  rawTags: string[] | string,
  storageOverride?: Storage,
): boolean {
  const key = idOrShortCode.trim();
  if (!key) return false;
  const nextTags = parseTagsInput(rawTags);
  return updateHistoryItem(
    (item) =>
      item.id === key ||
      item.metadata?.shortCode === key ||
      item.content.includes(`code=${key}`),
    (item) => ({
      ...item,
      metadata: {
        ...item.metadata,
        tags: nextTags.length > 0 ? nextTags : undefined,
      },
    }),
    storageOverride,
  );
}

const RAW_PROTOCOL_TITLE_RE =
  /^(?:SMSTO:|sms:|WIFI:|BEGIN:VCARD|BEGIN:VEVENT|mailto:|tel:|geo:)/i;
const QRBUDDY_INTERNAL_URL_RE =
  /^(?:https?:\/\/)?(?:www\.)?qrbuddy\.app\/(f|bucket|note|r)(?:\/([^?#\s]+)|\?([^#\s]+))?/i;

function truncateLabel(value: string, max = 44): string {
  const clean = value.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Turns internal QRBuddy URLs (like `/f/<uuid>`, `/bucket/<code>`, `/note/<code>`,
 * `/r?code=<code>`) or bare URLs into clean human labels instead of raw UUID dumps.
 */
export function humanizeSavedUrl(
  rawUrl: string,
  isSpanish = false,
): { title: string; subtitle: string; badge?: string } | null {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return null;

  const internalMatch = QRBUDDY_INTERNAL_URL_RE.exec(trimmed);
  if (internalMatch) {
    const kind = internalMatch[1].toLowerCase();
    const pathId = (internalMatch[2] ?? "").trim();
    const query = internalMatch[3] ?? "";
    if (kind === "f") {
      const shortId = pathId ? `#${pathId.slice(0, 6)}` : "";
      return {
        title: isSpanish ? "Envío de archivo" : "File Drop",
        subtitle: shortId,
        badge: isSpanish ? "Archivo" : "File Drop",
      };
    }
    if (kind === "bucket") {
      const shortId = pathId ? `#${pathId.slice(0, 8)}` : "";
      return {
        title: isSpanish ? "Buzón de archivos" : "File Locker",
        subtitle: shortId,
        badge: isSpanish ? "Buzón" : "Locker",
      };
    }
    if (kind === "note") {
      const shortId = pathId ? `#${pathId.slice(0, 8)}` : "";
      return {
        title: isSpanish ? "Nota de texto" : "Text Note",
        subtitle: shortId,
        badge: isSpanish ? "Nota" : "Note",
      };
    }
    if (kind === "r") {
      const code = new URLSearchParams(query).get("code")?.trim() || pathId;
      return {
        title: isSpanish ? "Link editable" : "Editable Link",
        subtitle: code ? `#${code}` : "",
        badge: "Editable",
      };
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.replace(/^www\./, "");
      const path = parsed.pathname === "/"
        ? ""
        : parsed.pathname.replace(/\/$/, "");
      return {
        title: truncateLabel(`${host}${path}` || host, 44),
        subtitle: "",
      };
    } catch {
      return {
        title: truncateLabel(
          trimmed.replace(/^https?:\/\/(?:www\.)?/i, ""),
          44,
        ),
        subtitle: "",
      };
    }
  }

  return null;
}

function isRawSavedTitle(value: string): boolean {
  const s = value.trim();
  if (!s) return true;
  if (RAW_PROTOCOL_TITLE_RE.test(s)) return true;
  if (QRBUDDY_INTERNAL_URL_RE.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  return false;
}

/**
 * Produces a clean human title and non-redundant subtitle for a Saved drawer row,
 * stripping raw protocol strings (`SMSTO:...`, `WIFI:...`) and long UUID URLs.
 */
export function formatSavedItemDisplay(
  item: HistoryItem,
  isSpanish = false,
): {
  title: string;
  subtitle: string;
  displayType: HistoryItem["type"];
  kindBadge?: string;
} {
  const summary = summarizeQrPayload(item.content);
  const displayType: HistoryItem["type"] =
    item.type === "url" && summary.type !== "url" ? summary.type : item.type;

  const explicitLabel = typeof item.metadata?.label === "string"
    ? item.metadata.label.trim()
    : "";
  const rawMetaTitle = typeof item.metadata?.title === "string"
    ? item.metadata.title.trim()
    : "";
  const cleanMetaTitle = rawMetaTitle && !isRawSavedTitle(rawMetaTitle)
    ? rawMetaTitle
    : "";

  const shortCode = typeof item.metadata?.shortCode === "string"
    ? item.metadata.shortCode.trim()
    : "";
  const destUrl = typeof item.metadata?.destinationUrl === "string"
    ? item.metadata.destinationUrl.trim()
    : (typeof item.metadata?.url === "string" ? item.metadata.url.trim() : "");

  const destHuman = destUrl ? humanizeSavedUrl(destUrl, isSpanish) : null;
  const contentHuman = humanizeSavedUrl(item.content, isSpanish);

  let title = explicitLabel || cleanMetaTitle;
  if (!title) {
    if (destHuman && destUrl !== item.content) {
      title = destHuman.title;
    } else if (contentHuman) {
      title = contentHuman.title;
    } else {
      title = summary.title;
    }
  }

  // Build a calm, single-line subtitle that never repeats the title or dumps UUIDs
  let subtitle = "";
  if (isEditableHistoryItem(item)) {
    const destDisplay = destHuman
      ? (destHuman.title !== title ? destHuman.title : destHuman.subtitle)
      : "";
    subtitle = [destDisplay, shortCode ? `#${shortCode}` : ""]
      .filter(Boolean)
      .join(" · ");
  } else if (contentHuman?.badge) {
    subtitle = contentHuman.subtitle;
  } else if (item.type === "file") {
    const bucketCode = typeof item.metadata?.bucketCode === "string"
      ? item.metadata.bucketCode.trim()
      : "";
    subtitle = bucketCode
      ? `#${bucketCode.slice(0, 8)}`
      : (isSpanish ? "Buzón de archivos" : "File Locker");
  } else {
    const rawSub = typeof item.metadata?.subtitle === "string"
      ? item.metadata.subtitle.trim()
      : "";
    const candidate = rawSub && !isRawSavedTitle(rawSub)
      ? rawSub
      : (summary.subtitle && !isRawSavedTitle(summary.subtitle)
        ? summary.subtitle
        : "");
    if (
      candidate &&
      candidate.toLowerCase() !== title.toLowerCase() &&
      !(displayType === "url" && candidate === item.content)
    ) {
      subtitle = displayType === "wifi" && !/wi-?fi/i.test(candidate) &&
          candidate !== "Open network"
        ? `${candidate} Wi-Fi`
        : candidate;
    }
  }

  let kindBadge: string | undefined;
  if (isEditableHistoryItem(item)) {
    kindBadge = "Editable";
  } else if (contentHuman?.badge) {
    kindBadge = contentHuman.badge;
  } else if (isFileHistoryItem(item)) {
    kindBadge = item.type === "file"
      ? (isSpanish ? "Buzón" : "Locker")
      : (isSpanish ? "Archivo" : "File Drop");
  }

  return {
    title: truncateLabel(title, 46),
    subtitle: truncateLabel(subtitle, 54),
    displayType,
    kindBadge,
  };
}
