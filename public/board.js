import { $, api, capFor, closeTime, dateRange, daysBetween, el, fmt, isOver, niceDate, plural, workoutItem, zoneText } from "./common.js";
import { MEANING, badge, badges } from "./badges.js";

let data, open = null, focus = null, view = "month";
const NS = "http://www.w3.org/2000/svg";
const svg = (t, a = {}, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };

/** The days being ranked. Weeks run Monday to Sunday, and only days inside the contest count. */
function windowDays(r) {
  if (view === "today") return [r.today];
  if (view === "week") {
    const back = (new Date(r.today + "T12:00:00Z").getUTCDay() + 6) % 7;
    return dateRange(r.start, r.today).slice(-(back + 1));
  }
  return null;
}
for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => { view = b.dataset.view; drawBoard(); };

function level(points) { return points >= 180 ? 4 : points >= 100 ? 3 : points >= 45 ? 2 : points > 0 ? 1 : 0; }

function when(r) {
  if (r.today < r.start) { const n = daysBetween(r.today, r.start); return n === 1 ? "Starts tomorrow" : `Starts in ${n} days`; }
  if (isOver(r)) return "Finished";
  if (r.today === r.end) return `Last day. Closes at ${closeTime(r)} Pacific`;
  return `Day ${daysBetween(r.start, r.today) + 1} of ${daysBetween(r.start, r.end) + 1}`;
}
function ago(ts) {
  if (!ts) return "";
  const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60));
  return "Updated " + (m < 2 ? "just now" : m < 60 ? `${m} minutes ago` : m < 2880 ? plural(Math.round(m / 60), "hour") + " ago" : plural(Math.round(m / 1440), "day") + " ago");
}

const loaded = new Map(); // player id -> their workouts
async function loadWorkouts(id) {
  try { loaded.set(id, (await api("player?id=" + id)).workouts); }
  catch (e) { loaded.set(id, e.message); }
  if (open === id) drawBoard();
}

function detail(p, r, earned) {
  const list = loaded.get(p.id);
  const parts = [`${fmt(p.z3)} min hard`, `${fmt(p.z2)} moderate`];
  if (r.flatStrength) parts.push(`${fmt(p.strength)} lifting`);
  return el("div", { class: "detail", id: "d" + p.id },
    earned.length > 0 && el("div", { class: "earned" }, earned.map((b) => badge(b, true))),
    el("p", {}, parts.join(", ")),
    el("p", { class: "quiet" }, `${zoneText(p.thresholds.zone2, p.thresholds.zone3)} ${ago(p.updated)}`),
    typeof list === "string" ? el("p", { class: "msg bad" }, list)
      : !list ? el("p", { class: "quiet" }, "")
      : list.length ? el("ul", { class: "log" }, list.map((w) => workoutItem(w, r))) : null);
}

function drawBoard() {
  const { rules: r } = data, dates = dateRange(r.start, r.end);
  const live = r.today >= r.start && r.today <= r.end;
  if (!live) view = "month";
  $("#views").hidden = !live || !data.players.length;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  const days = windowDays(r);
  const players = data.players.map((p) => ({ ...p, total: days ? days.reduce((s, d) => s + (p.days[d]?.points || 0), 0) : p.total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const earned = badges(data.players, r, days);
  const list = $("#board");
  const hadFocus = document.activeElement?.dataset?.id;
  let last = null, place = 0;
  // Your total in this view, so everyone above you can show how far ahead they are. null for the organizer.
  const myTotal = players.find((p) => p.id === data.me)?.total ?? null;
  list.replaceChildren(...players.map((p, i) => {
    if (p.total !== last) { place = i + 1; last = p.total; }
    const t = p.days[r.today]?.points;
    const strip = el("span", { class: "strip", style: `--days:${dates.length}`, "aria-hidden": "true" }, dates.map((d) => {
      const pts = p.days[d]?.points || 0;
      const manual = p.days[d]?.manual;
      return el("i", { class: [manual && "hand", d > r.today ? "future" : pts ? "l" + level(pts) : "", new Date(d + "T12:00:00Z").getUTCDay() === 1 && "mon"].filter(Boolean).join(" ") || null, title: d > r.today ? null : `${niceDate(d)}: ${plural(pts, "point")}${manual ? ", includes a manual entry" : ""}` });
    }));
    const isOpen = open === p.id, mine = p.id === data.me;
    // How far your row is from the next total up, or how far ahead you are
    let gap = null;
    if (mine && players.length > 1) {
      const above = players.slice(0, i).reverse().find((q) => q.total > p.total);
      const next = players.find((q) => q.id !== p.id && q.total <= p.total);
      gap = above ? `${fmt(above.total - p.total)} behind ${above.name}`
        : next?.total === p.total ? (p.total ? "Tied for the lead" : null)
        : `Leading by ${fmt(p.total - next.total)}`;
    }
    const sub = [mine && "You", gap, t && view !== "today" && `+${t} today`, p.manualCount && `${p.manualCount} manual`].filter(Boolean).join(" · ");
    return el("li", { class: mine ? "mine" : null },
      el("button", { class: "row", "data-id": p.id, "aria-expanded": String(isOpen), "aria-controls": "d" + p.id, onclick: () => { open = isOpen ? null : p.id; focus = isOpen ? null : p.id; drawBoard(); drawRace(); if (!isOpen) loadWorkouts(p.id); } },
        el("span", { class: "rank num" }, p.total ? place : "–"),
        el("span", { class: "who" },
          el("span", { class: "name" }, p.name),
          earned.get(p.id).length > 0 && el("span", { class: "badges" }, earned.get(p.id).map((b) => badge(b))),
          sub && el("small", {}, sub)),
        el("span", { class: "total" },
          myTotal != null && p.total > myTotal && el("small", { class: "ahead", title: `${plural(p.total - myTotal, "point")} ahead of you` }, `+${fmt(p.total - myTotal)}`),
          fmt(p.total)), strip),
      isOpen && detail(p, r, earned.get(p.id)));
  }));
  if (!players.length) list.append(el("li", {}, el("p", {}, "Nobody here yet.")));
  if (hadFocus) $(`[data-id="${hadFocus}"]`)?.focus();
  const seen = new Set([...earned.values()].flat().map((b) => b.key));
  $("#icons").hidden = !seen.size;
  $("#icons").replaceChildren(...Object.keys(MEANING).filter((k) => seen.has(k)).map((key) => badge({ key, text: MEANING[key] }, true)));
  $("#legend").hidden = !players.length;
  $("#key").replaceChildren("Points", ...[["l1", "1–44"], ["l2", "45–99"], ["l3", "100–179"], ["l4", "180+"]].map(([c, t]) => el("span", {}, el("i", { class: c }), t)), el("span", {}, el("i", { class: "l3 hand" }), "Manual"));
}

function drawRace() {
  const { rules: r, players } = data, box = $("#race"), shown = players.filter((p) => p.total > 0);
  const dates = dateRange(r.start, r.end), upto = dates.filter((d) => d <= r.today);
  $("#race-section").hidden = shown.length < 1 || upto.length < 2;
  if ($("#race-section").hidden) return;
  const me = shown.find((p) => p.id === focus) || shown[0];
  const series = shown.map((p) => { let s = 0; return { p, v: upto.map((d) => (s += p.days[d]?.points || 0)) }; });
  const W = box.clientWidth, H = Math.min(340, Math.max(240, W * 0.55)), top = 12, bottom = 26, left = 40;
  const right = Math.min(120, 16 + Math.max(...shown.map((p) => Math.min(p.name.length, 14))) * 7.2);
  const max = shown[0].total, step = [50, 100, 200, 250, 500, 1000, 2000].find((s) => max / s <= 5) || 5000, yMax = Math.ceil(max / step) * step;
  const x = (i) => left + (i / Math.max(1, upto.length - 1)) * (W - left - right), y = (v) => H - bottom - (v / yMax) * (H - top - bottom);
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": "Total points by day. Daily numbers are in each person's row above." });
  for (let v = 0; v <= yMax; v += step) s.append(svg("line", { x1: left, x2: W - right, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }), svg("text", { x: left - 6, y: y(v) + 4, "text-anchor": "end" }, fmt(v)));
  const every = Math.ceil(upto.length / Math.max(2, Math.floor((W - left - right) / 60)));
  upto.forEach((d, i) => i % every === 0 && s.append(svg("text", { x: x(i), y: H - 6, "text-anchor": i ? "middle" : "start" }, niceDate(d, { month: "short", day: "numeric" }))));
  const order = [...series].sort((a, b) => (a.p === me) - (b.p === me));
  for (const { p, v } of order) s.append(svg("path", { d: v.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(""), class: p === me ? "on" : "" }));
  // Name line ends, highlighted person first, skipping any that would collide
  const used = [];
  for (const { p, v } of [...order].reverse().sort((a, b) => (b.p === me) - (a.p === me) || b.p.total - a.p.total)) {
    const at = y(v.at(-1));
    if (used.some((u) => Math.abs(u - at) < 14)) continue;
    used.push(at);
    s.append(svg("text", { x: W - right + 7, y: at + 4, class: p === me ? "who" : "" }, p.name.length > 14 ? p.name.slice(0, 13) + "…" : p.name));
  }
  const rule = svg("line", { y1: top, y2: H - bottom, class: "cursor", visibility: "hidden" });
  s.append(rule);
  const tip = el("div", { class: "tip", hidden: true });
  const move = (e) => {
    const px = e.clientX - box.getBoundingClientRect().left;
    const i = Math.max(0, Math.min(upto.length - 1, Math.round(((px - left) / (W - left - right)) * (upto.length - 1))));
    rule.setAttribute("x1", x(i)); rule.setAttribute("x2", x(i)); rule.setAttribute("visibility", "visible");
    const rows = [...series].sort((a, b) => b.v[i] - a.v[i]);
    let top8 = rows.slice(0, 8); if (!top8.some((q) => q.p === me)) top8 = [...rows.slice(0, 7), rows.find((q) => q.p === me)];
    tip.replaceChildren(niceDate(upto[i]), ...top8.map((q) => el("div", { class: q.p === me ? "on" : null }, el("span", {}, q.p.name), el("span", { class: "num" }, fmt(q.v[i])))));
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(i) > W / 2 ? x(i) - tip.offsetWidth - 10 : x(i) + 10)) + "px";
  };
  const leave = () => { tip.hidden = true; rule.setAttribute("visibility", "hidden"); };
  s.addEventListener("pointermove", move); s.addEventListener("pointerdown", move); s.addEventListener("pointerleave", leave);
  box.replaceChildren(s, tip);
}

async function load() {
  try {
    data = await api("board");
    const r = data.rules;
    $("#problem").hidden = true;
    $("#when").textContent = `${when(r)}${r.today >= r.start && r.today <= r.end && !isOver(r) ? `. Today’s cap is ${capFor(r.today, r) / 60} hours` : ""}`;
    drawBoard(); drawRace();
    if (open) loadWorkouts(open);
    if (data.catchingUp) setTimeout(load, 700);
  } catch (e) {
    $("#problem").textContent = e.message; $("#problem").hidden = false;
    if (!data) $("#when").textContent = "";
  }
}
addEventListener("resize", () => data && drawRace());
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
