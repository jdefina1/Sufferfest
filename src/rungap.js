// Receives workouts from the iPhone app RunGap (its "Webhook" destination, which sends a FIT file).
// A delivery is either the bare file or a multipart form with the file plus a JSON description.
// RunGap signs the body with the passkey: X-RunGap-HMAC-SHA256.
import { looksLikeFit, looksLikeZip, openFit, parseFit } from "./fit.js";
import { pickKind } from "./activity.js";

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const key = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const sign = async (secret, data) => crypto.subtle.sign("HMAC", await key(secret), typeof data === "string" ? enc.encode(data) : data);

/**
 * Each player's upload address and passkey are worked out from one server secret, so neither is
 * stored, and replacing a player's personal link replaces both.
 */
export async function credentials(secret, player) {
  const seed = `${player.id}:${player.token_hash}`;
  return {
    path: `/api/rungap/${player.id}-${hex(await sign(secret, "address:" + seed)).slice(0, 40)}`,
    shortcut: `/api/ingest/shortcut/${player.id}-${hex(await sign(secret, "shortcut:" + seed)).slice(0, 40)}`,
    passkey: hex(await sign(secret, "passkey:" + seed)).slice(0, 32),
  };
}

/** True if the signature is right or absent. The private address already proves who is sending. */
export async function signatureOk(header, passkey, body) {
  if (!header) return true;
  const given = header.trim().replace(/^sha256=/i, "");
  let bytes;
  if (/^[0-9a-f]{64}$/i.test(given)) bytes = Uint8Array.from(given.match(/../g), (h) => parseInt(h, 16));
  else {
    try { bytes = Uint8Array.from(atob(given), (c) => c.charCodeAt(0)); } catch { return false; }
  }
  return crypto.subtle.verify("HMAC", await key(passkey), bytes, body);
}

/** RunGap's own names come in lower case (activitytypename, timezone). Look them up whatever the case. */
const field = (meta, ...names) => {
  for (const n of names) for (const [k, v] of Object.entries(meta ?? {})) if (k.toLowerCase().replaceAll("_", "") === n && v != null && v !== "") return v;
  return null;
};
/** The type may be a word or an object of names, depending on the app version. */
function typeWords(meta) {
  const words = ["activitytypename", "activitytype", "sport", "type"].map((n) => field(meta, n)).map((t) =>
    typeof t === "string" ? t : t && typeof t === "object" ? Object.values(t).filter((v) => typeof v === "string").join(" ") : "");
  return words.find(Boolean) ?? "";
}
/** The time zone where it happened, by name or as an offset, if RunGap says. */
function zoneOf(meta) {
  const started = field(meta, "starttime"), z = field(meta, "timezone") ?? (started && typeof started === "object" ? field(started, "timezone") : null);
  if (typeof z !== "string") return null;
  const m = /^(?:GMT|UTC)?\s*([+-])(\d{1,2}):?(\d\d)?$/i.exec(z.trim()); // RunGap sends "GMT-0800"
  const zone = m ? `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}` : z;
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return zone; } catch { return null; }
}

/** detail, if given, is filled with the shape of the delivery: names, sizes and types, no health data. */
export async function parseDelivery(bytes, contentType, fallbackZone, detail = {}) {
  let file = null, meta = null;
  const seen = [];
  if (/^multipart\/form-data/i.test(contentType || "")) {
    let form;
    try { form = await new Response(bytes, { headers: { "Content-Type": contentType } }).formData(); }
    catch { throw new Error("The upload was cut off. RunGap should try again."); }
    for (const [name, part] of form) {
      const data = typeof part === "string" ? enc.encode(part) : new Uint8Array(await part.arrayBuffer());
      seen.push(typeof part === "string" ? name : part.name || name);
      (detail.parts ||= []).push({ field: name, file: typeof part === "string" ? null : part.name, type: part.type || null, bytes: data.length });
      if (looksLikeFit(data) || looksLikeZip(data)) file ??= data;
      else if (data.length < 256 * 1024 && data.find((b) => b > 32) === 123) {
        try { meta ??= JSON.parse(new TextDecoder().decode(data)); } catch { /* not a description */ }
      }
    }
  } else if (looksLikeFit(bytes) || looksLikeZip(bytes)) file = bytes;

  if (!file) throw new Error(`No .fit file arrived${seen.length ? ` (got ${seen.join(", ").slice(0, 80)})` : ""}. Tap Copy error details and send them to the organizer.`);

  if (meta) Object.assign(detail, { fields: Object.keys(meta).slice(0, 40), activityType: typeWords(meta).slice(0, 100), timeZone: JSON.stringify(field(meta, "timezone")).slice(0, 60) });
  const zone = zoneOf(meta) ?? fallbackZone;
  const w = parseFit(await openFit(file), zone);
  detail.fit = { sport: w.sport, sub: w.sub, minutesWithHeartRate: Math.round(Object.values(w.hist).reduce((a, b) => a + b, 0) / 60) };
  const named = field(meta, "title"), title = typeof named === "string" ? named.trim().slice(0, 60) : "";
  return { ...w, source: "rungap", title, kind: pickKind({ appType: typeWords(meta), fitKind: w.kind, title }) };
}
