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
  set(t) { try { t ? localStorage.setItem("suffer-token", t) : localStorage.removeItem("suffer-token"); } catch {} },
};
export const logIn = (t) => store.set(t);
export function logOut(why = "") { store.set(null); location.replace("/welcome" + why); }
export function token() {
  const fromLink = location.hash.slice(1);
  if (/^[0-9a-f]{40}$/.test(fromLink)) { store.set(fromLink); return fromLink; }
  return store.get();
}
let viewer = null;
/** The organizer page looks around with its own key instead of a personal login. */
export const viewAs = (key) => { viewer = key; };
async function request(path, { method = "GET", body, raw, auth } = {}) {
  const mine = token();
  auth ??= viewer ?? mine;
  const headers = {};
  if (auth) headers.Authorization = "Bearer " + auth;
  if (body) headers["Content-Type"] = "application/json";
  let res;
  try { res = await fetch("/api/" + path, { method, headers, body: raw ?? (body && JSON.stringify(body)) }); }
  catch { throw new Error("Can't reach the leaderboard. Check your connection and try again."); }
  if (res.ok) return res;
  if (res.status === 401 && auth && auth === mine) logOut("?expired"); // the link was replaced
  const data = await res.json().catch(() => ({}));
  throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status });
}
export const api = async (path, options) => (await request(path, options)).json();

/** Screenshots need a login, so they load on request and open right under the button. */
function proofButton(id) {
  const box = el("span", {});
  box.append(el("button", { class: "textbtn", onclick: async (e) => {
    e.target.disabled = true;
    try {
      const url = URL.createObjectURL(await (await request("proof?id=" + id)).blob());
      box.replaceChildren(el("img", { class: "proof", src: url, alt: "Screenshot added with this workout" }));
    } catch (err) { box.replaceChildren(err.message); }
  } }, "See the screenshot"));
  return box;
}
export function say(node, text, bad = false) { node.textContent = text; node.classList.toggle("bad", bad); }

export const clock = (ts) => new Date(ts * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
export const SOURCE = { rungap: "RunGap", garmin: "Garmin", file: "Uploaded file", apple: "Health Auto Export", manual: "Manual" };

/** The sum behind a workout's points, in whole minutes, so every line can be checked by hand. */
function math(w, r, who) {
  if (w.voided || w.duplicate) return null;
  const p = r.pointsPerMinute, lines = [], why = [];
  const line = (label, counted, had, rate) => lines.push(el("tr", {},
    el("td", {}, label), el("td", {}, `${counted < had ? `${counted} of ${had}` : had} min × ${rate}`), el("td", {}, fmt(counted * rate))));
  if (w.strength) line("Weight training", w.countStrength, w.minutes, 1);
  else {
    line(`Zone 3+, from ${w.zones.zone3} bpm`, w.count3, w.z3, p.zone3);
    line(`Zone 2, ${w.zones.zone2} to ${w.zones.zone3 - 1} bpm`, w.count2, w.z2, p.zone2);
    const easy = w.minutes - w.z2 - w.z3;
    if (easy > 0) line("Easier than zone 2, or paused", easy, easy, 0);
  }
  const lost = w.strength ? w.minutes - w.countStrength : w.z2 + w.z3 - w.count2 - w.count3;
  if (lost && w.strength && !w.dayCapped) why.push(`Weight training counts for up to ${r.flatStrengthMinutes} minutes a day.`);
  else if (lost) why.push(`${plural(lost, "minute")} didn’t count because of the ${capFor(w.date, r) / 60}-hour daily cap${w.strength ? ` or the ${r.flatStrengthMinutes}-minute weight training limit` : ""}. Zone 3+ counts first, then zone 2, then weight training.`);
  if (w.dayPoints !== w.points) why.push(`${who ? who + "’s" : "The"} total for the day is ${plural(w.dayPoints, "point")}.`);
  return el("div", {},
    el("table", { class: "math" }, el("tbody", {}, lines), el("tfoot", {}, el("tr", {}, el("td", { colspan: 2 }, "Points"), el("td", {}, fmt(w.points))))),
    why.length > 0 && el("p", {}, why.join(" ")));
}

const expanded = new Set(); // so a refresh doesn't close what someone is reading

/** One workout, the same way everywhere. Tap it for the math and where it came from. */
export function workoutItem(w, r, { who, extra, test } = {}) {
  const flags = [
    w.voided && `Voided by the organizer: ${w.voided}`,
    w.duplicate && "The same session came in another way, so this copy isn’t counted.",
    w.noHeartRate && "No heart rate came through, so it scores 0.",
    !w.counted && !test && "Outside the contest dates, so it won’t count.",
  ].filter(Boolean);
  const key = `${who || ""}|${w.id}`;
  return el("li", { class: w.voided || w.duplicate ? "off" : null },
    el("details", { open: expanded.has(key), ontoggle: (e) => (e.target.open ? expanded.add(key) : expanded.delete(key)) },
      el("summary", {},
        el("span", {}, who ? [el("strong", {}, who), " ", el("span", { class: "did" }, w.type)] : el("strong", {}, w.type), w.manual && el("span", { class: "tag" }, "Manual")),
        el("span", { class: "num" }, plural(w.points, "point")),
        el("span", { class: "quiet" }, `${who && !test ? "" : niceDate(w.date) + " at "}${clock(w.start)}, ${plural(w.minutes, "minute")}`)),
      el("div", { class: "why" }, math(w, r, who),
        el("p", { class: "quiet" },
          w.manual ? `${w.note}. Added ${new Date(w.entered * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. ` : `From ${SOURCE[w.source]}. `,
          w.manual && (w.proof ? proofButton(w.proof) : "No screenshot."),
          w.typeWas && ` Changed from ${w.typeWas}.`))),
    flags.length > 0 && el("p", { class: "quiet flag" }, flags.join(" ")),
    extra && el("div", { class: "quiet" }, extra));
}
