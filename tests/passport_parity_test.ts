import { assert, assertEquals } from "$std/assert/mod.ts";
import {
  cardSeedFor,
  codeInput,
  deriveLegacyPhrase,
  formatCode,
  generateMemberIdentity,
  getSyncRoomId,
  idInput,
  normalizeCode,
  normalizeStamps,
  parseFourWordPasskey,
  PASSPHRASE_ENTROPY_BITS,
  phraseFromHash,
  phraseInput,
  PREVIEW_PHRASE,
  PREVIEW_SEED,
  renderMembershipCard,
  selectSkin,
  WORDS,
} from "../utils/softstack-passport/index.js";
import {
  issueSupporterToken,
  verifySupporterToken,
} from "../supabase/functions/_shared/license.ts";

const EXPECTED_MANIFEST_SHA256 =
  "ec1c4934245be7b8001412aaab544a81e39f6422e57037b585eb721c9e660f5b";

const vector = JSON.parse(
  await Deno.readTextFile(
    new URL("../utils/softstack-passport/test-vectors.json", import.meta.url),
  ),
);

const enc = new TextEncoder();
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

async function hmacHex(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(
    new Uint8Array(
      await crypto.subtle.sign("HMAC", key, enc.encode(value)),
    ),
  );
}

async function sha256(value: string) {
  return hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value))),
  );
}

Deno.test("Passport: bank entropy >= 44 bits (4,096 curated words = 48 bits)", () => {
  assertEquals(WORDS.length, 4096);
  assertEquals(new Set(WORDS).size, 4096);
  assert(PASSPHRASE_ENTROPY_BITS >= 44);
  assertEquals(PASSPHRASE_ENTROPY_BITS, 48);
});

Deno.test("Passport: Phrase-First vector derives identical person, skin, and internal SS- ID", async () => {
  const phraseDigest = await hmacHex(phraseInput(vector.seed), vector.secret);
  const phrase = phraseFromHash(phraseDigest);
  assertEquals(phrase, vector.phrase);

  const digest = await hmacHex(codeInput(phrase), vector.secret);
  const code = formatCode(digest.slice(0, 12));
  assertEquals(code, vector.code);
  assertEquals(normalizeCode(`  ${code.toLowerCase()}  `), vector.code);

  const vaultHash = await sha256(idInput(code));
  assertEquals(vaultHash, vector.vaultHash);

  const cardSeed = cardSeedFor(phrase);
  assertEquals(cardSeed, vector.cardSeed);
  assertEquals(getSyncRoomId(phrase), vector.syncRoomId);

  const identity = generateMemberIdentity(vaultHash, code, { phrase });
  assertEquals(identity.name, vector.identity.name);
  assertEquals(identity.phrase, vector.identity.phrase);
  assertEquals(identity.cardSeed, vector.cardSeed);

  const skin = selectSkin(cardSeed);
  assertEquals(skin.name, vector.card.skin);
  assertEquals(skin.palette.name, vector.card.palette);
  assertEquals(skin.choices, vector.card.choices);

  // Legacy helper still resolves deterministically when no phrase exists
  const legacyIdentity = generateMemberIdentity(
    vector.legacy.vaultHash,
    vector.legacy.code,
  );
  assertEquals(legacyIdentity.name, vector.legacy.name);
  assertEquals(
    deriveLegacyPhrase(vector.legacy.vaultHash),
    vector.legacy.phrase,
  );

  // Phrase with one wrong word fails cleanly in < 50ms
  const t0 = performance.now();
  assertEquals(parseFourWordPasskey(vector.phrase)?.phrase, vector.phrase);
  assertEquals(
    parseFourWordPasskey("umbra-scanner-amplify-notawordinbank"),
    null,
  );
  assert(performance.now() - t0 < 50);
});

Deno.test("Passport: v2 card renders zero-QR preview and 3D-flippable unlocked QRBuddy card", () => {
  assertEquals(PREVIEW_PHRASE, vector.preview.phrase);
  assertEquals(PREVIEW_SEED, vector.preview.seed);
  const previewHtml = renderMembershipCard({
    identity: generateMemberIdentity("", "", { phrase: PREVIEW_PHRASE }),
    skin: selectSkin(PREVIEW_SEED),
    appName: "QRBuddy",
    appSlug: "qrbuddy",
    isPreview: true,
    qrImageUrl: "data:image/png;base64,SHOULD_NOT_RENDER",
  });
  assert(previewHtml.includes("is-preview"));
  assert(previewHtml.includes("SPECIMEN · TAP TO SHUFFLE"));
  assert(!previewHtml.includes("SHOULD_NOT_RENDER"));
  assert(!previewHtml.includes("passport-flip-btn"));
  assert(!previewHtml.includes("passport-card-back"));

  const identity = generateMemberIdentity("", vector.code, {
    phrase: vector.phrase,
  });
  const skin = selectSkin(vector.cardSeed);
  const html = renderMembershipCard({
    identity,
    skin,
    appName: "QRBuddy",
    appSlug: "qrbuddy",
    qrImageUrl: "data:image/png;base64,AAAA",
    termLabel: "GOOD TIL DEC 2027",
    statusLabel: "PRO UNLOCKED",
    stamps: ["qrbuddy"],
  });

  assert(html.includes('data-passport-flip="front"'));
  assert(html.includes('role="group"'));
  assert(!html.includes('role="button"'));
  assert(html.includes('data-passport-name="Misty Ibis"'));
  assert(html.includes(`>${vector.phrase}</span>`));
  assert(html.includes("GOOD TIL DEC 2027 · PRO UNLOCKED"));
  assert(html.includes("passport-emv-chip"));
  assert(html.includes('aria-hidden="true" inert data-passport-card-back'));
  assert(html.includes("data:image/png;base64,AAAA"));
  assert(html.includes('data-stamp="qrbuddy"'));
  assert(!html.includes('data-stamp="ziplist"'));
  assert(!html.includes("SS-FA39"));
  assert(!html.includes("•••••"));
  assertEquals(normalizeStamps(["qr-buddy", "qrbuddy"]), ["qrbuddy"]);
});

Deno.test("Passport: vendored files, pinned manifest hash, and static card.css match", async () => {
  const manifestBytes = await Deno.readFile(
    new URL("../utils/softstack-passport/manifest.json", import.meta.url),
  );
  const actualManifestHash = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", manifestBytes)),
  );
  assertEquals(actualManifestHash, EXPECTED_MANIFEST_SHA256);

  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  for (const [file, expected] of Object.entries(manifest.files)) {
    const bytes = await Deno.readFile(
      new URL(`../utils/softstack-passport/${file}`, import.meta.url),
    );
    const actual = hex(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    );
    assertEquals(actual, expected, `${file} drifted from canonical module`);
  }

  const vendoredCss = await Deno.readFile(
    new URL("../utils/softstack-passport/card.css", import.meta.url),
  );
  const servedCss = await Deno.readFile(
    new URL("../static/passport-card.css", import.meta.url),
  );
  assertEquals(
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", servedCss))),
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", vendoredCss))),
  );
});

Deno.test("Passport: the token carries code and a qrbuddy stamp", async () => {
  Deno.env.set("LICENSE_SIGNING_KEY", "test-license-signing-key-32-chars!!");
  const token = await issueSupporterToken({
    sub: vector.code,
    code: vector.code,
    name: vector.identity.name,
    phrase: vector.identity.phrase,
  });
  const payload = await verifySupporterToken(token);
  assert(payload);
  assertEquals(payload.code, vector.code);
  assertEquals(payload.name, vector.identity.name);
  assertEquals(payload.stamps, ["qrbuddy"]);
  assertEquals(payload.sub, vector.code);
});
