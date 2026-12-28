export const $ = (s, r = document) => r.querySelector(s);
/** el("p", {class:"x"}, "text", child): text is always inserted as text, never HTML */
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
}
export const fmt = (n) => Number(n).toLocaleString("en-US");
export const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? "" : "s"}`;
const utc = (d) => new Date(d + "T12:00:00Z");
export const niceDate = (d, o = { weekday: "short", month: "short", day: "numeric" }) =>
  utc(d).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export function dateRange(a, b) {
  return Array.from({ length: daysBetween(a, b) + 1 }, (_, i) => new Date(+utc(a) + i * 864e5).toISOString().slice(0, 10));
}
export const isWeekend = (d, r) => [0, 6].includes(utc(d).getUTCDay()) || r.extraWeekendDays.includes(d);
export const capFor = (d, r) => (isWeekend(d, r) ? r.capMinutes.weekend : r.capMinutes.weekday);

const store = {
  get() { try { return localStorage.getItem("suffer-token"); } catch { return null; } },
  set(t) { try { localStorage.setItem("suffer-token", t); } catch {} },
};
export function token() {
  const fromLink = location.hash.slice(1);
  if (/^[0-9a-f]{40}$/.test(fromLink)) { store.set(fromLink); return fromLink; }
  return store.get();
}
export async function api(path, { method = "GET", body, raw, auth } = {}) {
  const headers = {};
  if (auth) headers.Authorization = "Bearer " + auth;
  if (body) headers["Content-Type"] = "application/json";
  let res;
  try { res = await fetch("/api/" + path, { method, headers, body: raw ?? (body && JSON.stringify(body)) }); }
  catch { throw new Error("Can't reach the leaderboard. Check your connection and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status });
  return data;
}
export function say(node, text, bad = false) { node.textContent = text; node.classList.toggle("bad", bad); }

export function rulesText(r) {
  const p = r.pointsPerMinute, pct = (x) => Math.round(x * 100) + "%";
  const basis = r.zoneMethod === "max" ? "of your max heart rate" : "of the gap between your resting and max heart rate";
  return [
    `Zone 2 earns ${plural(p.zone2, "point")} a minute. Zone 3 and up earns ${plural(p.zone3, "point")} a minute. Anything easier earns nothing.`,
    `Zone 2 starts at ${pct(r.zone2From)} ${basis}, and zone 3 starts at ${pct(r.zone3From)}. Each minute is scored on its average, the same way for every watch.`,
    `Up to ${r.capMinutes.weekday / 60} hours a day count on weekdays and ${r.capMinutes.weekend / 60} hours on weekends. Your best minutes count first.`,
    r.flatStrength && `Weight training is the exception. It earns 1 point a minute at any heart rate, for up to ${r.flatStrengthMinutes} minutes a day.`,
    "A workout counts for the day it started. If the same session comes in twice, it counts once.",
    "Workouts added manually are marked with a notch. Open anyone’s row to see how each one was read, when it was added, and the screenshot if there is one.",
  ].filter(Boolean);
}

export const clock = (ts) => new Date(ts * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const SOURCE = { rungap: "RunGap", garmin: "Garmin", file: "Uploaded file", apple: "Health Auto Export", manual: "Manual" };

/** One workout, the same way everywhere: what it was, what it earned, and where it came from. */
export function workoutItem(w, extra, { who } = {}) {
  const notes = [
    w.voided && `Voided by the organizer: ${w.voided}`,
    w.duplicate && "The same session came in another way, so this copy isn’t counted.",
    w.noHeartRate && "No heart rate came through, so it scores 0.",
    w.typeWas && `Changed from ${w.typeWas}.`,
    !w.counted && "Outside the contest dates.",
  ].filter(Boolean);
  return el("li", { class: [w.voided || w.duplicate ? "off" : "", w.manual ? "manual" : ""].join(" ").trim() || null },
    el("span", {}, who ? [el("strong", {}, who), " ", el("span", { class: "did" }, w.type)] : el("strong", {}, w.type), w.manual && el("span", { class: "tag" }, "Manual")),
    el("span", { class: "num" }, plural(w.points, "point")),
    el("span", { class: "quiet" },
      `${who ? "" : niceDate(w.date) + " at "}${clock(w.start)}, ${plural(w.minutes, "minute")} long${w.strength ? "" : `, with ${fmt(w.z2)} in zone 2 and ${fmt(w.z3)} in zone 3+`}. `,
      w.manual ? `${w.note}. Added ${new Date(w.entered * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. ` : `From ${SOURCE[w.source]}. `,
      w.manual && (w.proof ? el("a", { href: `/api/proof?id=${w.proof}`, target: "_blank", rel: "noopener" }, "See the screenshot") : "No screenshot."),
      notes.length ? " " + notes.join(" ") : null, extra));
}
