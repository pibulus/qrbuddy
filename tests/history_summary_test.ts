// Tests for utils/history.ts payload summarization.
//
// The Time Machine used to print raw QR payloads straight into the drawer —
// `WIFI:T:WPA;S:...` as both the title and the subtitle. These cases pin the
// human-readable form so it cannot regress.

import { assertEquals } from "$std/testing/asserts.ts";
import {
  formatSavedItemDisplay,
  humanizeSavedUrl,
  summarizeQrPayload,
} from "../utils/history.ts";
import {
  appendNoteStyleParams,
  DEFAULT_NOTE_STYLE,
  parseNoteStyle,
} from "../utils/note-styles.ts";

Deno.test("wifi payload becomes SSID + security label", () => {
  const summary = summarizeQrPayload("WIFI:T:WPA;S:Cafe Lumen;P:hunter2;;");
  assertEquals(summary.type, "wifi");
  assertEquals(summary.title, "Wi-Fi: Cafe Lumen");
  assertEquals(summary.subtitle, "WPA");
});

Deno.test("open wifi reads as an open network", () => {
  const summary = summarizeQrPayload("WIFI:T:nopass;S:Guest;P:;;");
  assertEquals(summary.type, "wifi");
  assertEquals(summary.title, "Wi-Fi: Guest");
  assertEquals(summary.subtitle, "Open network");
});

Deno.test("wifi unescapes special characters in the SSID", () => {
  const summary = summarizeQrPayload("WIFI:T:WPA;S:Bar\\; Grill;P:x;;");
  assertEquals(summary.title, "Wi-Fi: Bar; Grill");
});

Deno.test("vcard payload becomes a contact name", () => {
  const payload = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "FN:Ada Lovelace",
    "N:Lovelace;Ada;;;",
    "ORG:Analytical Engines",
    "END:VCARD",
  ].join("\n");
  const summary = summarizeQrPayload(payload);
  assertEquals(summary.type, "vcard");
  assertEquals(summary.title, "Contact: Ada Lovelace");
  assertEquals(summary.subtitle, "Analytical Engines");
});

Deno.test("mailto payload keeps the address and subject", () => {
  const summary = summarizeQrPayload(
    "mailto:hello@qrbuddy.app?subject=Say%20hello",
  );
  assertEquals(summary.type, "email");
  assertEquals(summary.title, "Email: hello@qrbuddy.app");
  assertEquals(summary.subtitle, "Say hello");
});

Deno.test("tel payload reads as a phone call", () => {
  const summary = summarizeQrPayload("tel:+61412345678");
  assertEquals(summary.type, "phone");
  assertEquals(summary.title, "Call: +61412345678");
});

Deno.test("sms payload previews the message", () => {
  const summary = summarizeQrPayload("SMSTO:+61412345678:Table for two?");
  assertEquals(summary.type, "sms");
  assertEquals(summary.title, "Text: +61412345678");
  assertEquals(summary.subtitle, "Table for two?");
});

Deno.test("url payload shows host and path", () => {
  const summary = summarizeQrPayload("https://www.qrbuddy.app/menu?ref=qr");
  assertEquals(summary.type, "url");
  assertEquals(summary.title, "qrbuddy.app/menu");
  assertEquals(summary.subtitle, "https://www.qrbuddy.app/menu?ref=qr");
});

Deno.test("plain text uses the first line", () => {
  const summary = summarizeQrPayload(
    "Wifi password is hunter2\nAsk at the bar",
  );
  assertEquals(summary.type, "text");
  assertEquals(summary.title, "Wifi password is hunter2");
  assertEquals(summary.subtitle, "Multi-line text");
});

Deno.test("empty input still returns a usable row", () => {
  const summary = summarizeQrPayload("   ");
  assertEquals(summary.type, "text");
  assertEquals(summary.title, "Text");
});

Deno.test("Saved display humanizes internal UUID URLs and legacy raw SMSTO titles", () => {
  assertEquals(
    humanizeSavedUrl(
      "https://qrbuddy.app/f/159da5d7-6f25-411e-a1d6-cec6857566f0",
    ),
    { title: "File Drop", subtitle: "#159da5", badge: "File Drop" },
  );
  assertEquals(
    humanizeSavedUrl("https://qrbuddy.app/bucket/d3zept"),
    { title: "File Locker", subtitle: "#d3zept", badge: "Locker" },
  );
  assertEquals(
    humanizeSavedUrl("https://qrbuddy.app/note/d6brmw"),
    { title: "Text Note", subtitle: "#d6brmw", badge: "Note" },
  );

  const rawSmsRow = formatSavedItemDisplay({
    id: "sms-1",
    type: "sms",
    content: "SMSTO:+61 0450 911 901:SUP G",
    timestamp: Date.now(),
    metadata: { title: "SMSTO:+61 0450 911 901:SUP G" },
  });
  assertEquals(rawSmsRow.title, "Text: +61 0450 911 901");
  assertEquals(rawSmsRow.subtitle, "SUP G");

  const uuidRow = formatSavedItemDisplay({
    id: "file-1",
    type: "media",
    content: "https://qrbuddy.app/f/9772f1a0-76e1-4391-a9b0-3beaa38bfe44",
    timestamp: Date.now(),
    metadata: {
      title: "https://qrbuddy.app/f/9772f1a0-76e1-4391-a9b0-3beaa38bfe44",
    },
  });
  assertEquals(uuidRow.title, "File Drop");
  assertEquals(uuidRow.subtitle, "#9772f1");

  const namedDrop = formatSavedItemDisplay({
    id: "file-2",
    type: "media",
    content: "https://qrbuddy.app/f/9772f1a0-76e1-4391-a9b0-3beaa38bfe44",
    timestamp: Date.now(),
    metadata: { title: "yay" },
  });
  assertEquals(namedDrop.title, "yay");
  assertEquals(namedDrop.subtitle, "#9772f1");
});

Deno.test("Text Note 3x3 modular styles parse safely and keep default URLs clean", () => {
  assertEquals(parseNoteStyle({}), DEFAULT_NOTE_STYLE);
  assertEquals(
    parseNoteStyle({ h: "ticket", t: "letter" }),
    { header: "ticket", text: "letter" },
  );
  assertEquals(
    parseNoteStyle({ h: "invalid", t: "typewriter" }),
    { header: "ribbon", text: "typewriter" },
  );
  assertEquals(
    appendNoteStyleParams(
      "https://qrbuddy.app/note/abc123",
      DEFAULT_NOTE_STYLE,
    ),
    "https://qrbuddy.app/note/abc123",
  );
  assertEquals(
    appendNoteStyleParams("https://qrbuddy.app/note/abc123", {
      header: "minimal",
      text: "typewriter",
    }),
    "https://qrbuddy.app/note/abc123?h=minimal&t=typewriter",
  );
});
