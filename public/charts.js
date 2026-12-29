import { $, api, dateRange, el, fmt, HARD, MODERATE, niceDate } from "./common.js";

let data;
const NS = "http://www.w3.org/2000/svg";
const svg = (t, a = {}, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };
const niceStep = (max) => [1, 2, 5, 10, 25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => max / s <= 5) || 5000;
/** Highlighted: you, else the first in the list (for the organizer, or before you score). Nobody, if you're only missing from this chart. */
const highlight = (players) => players.find((p) => p.id === data.me) || (data.players.some((p) => p.id === data.me && p.total > 0) ? null : players[0]);

/**
 * One line per person, by day.
 * @param series  [{p, v}], best first, with a value for each date, or null for a day with nothing to show
 * @param from    the value at the top of the chart, and to: the one at the bottom
 */
function drawLines(box, { dates, series, from, to, ticks, height, label }) {
  const me = highlight(series.map((q) => q.p)), dir = Math.sign(to - from);
  const W = box.clientWidth, H = height ?? Math.min(340, Math.max(240, W * 0.55)), top = 12, bottom = 26, left = 40;
  const level = (v) => series.filter((q) => q.v.at(-1) === v.at(-1)).length - 1; // how many others end on the same spot
  const right = Math.min(120, 16 + Math.max(...series.map(({ p }) => Math.min(p.name.length, 14))) * 7.2) + (series.some((q) => level(q.v)) ? 18 : 0);
  const x = (i) => left + (i / Math.max(1, dates.length - 1)) * (W - left - right), y = (v) => top + ((v - from) / (to - from)) * (H - top - bottom);
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": label });
  for (const v of ticks) s.append(svg("line", { x1: left, x2: W - right, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }), svg("text", { x: left - 6, y: y(v) + 4, "text-anchor": "end" }, fmt(v)));
  const every = Math.ceil(dates.length / Math.max(2, Math.floor((W - left - right) / 60)));
  dates.forEach((d, i) => i % every === 0 && s.append(svg("text", { x: x(i), y: H - 6, "text-anchor": i ? "middle" : "start" }, niceDate(d, { month: "short", day: "numeric" }))));
  for (const { p, v } of [...series].sort((a, b) => (a.p === me) - (b.p === me))) {
    const points = v.flatMap((n, i) => (n == null ? [] : [`${x(i).toFixed(1)} ${y(n).toFixed(1)}`]));
    s.append(svg("path", { d: `M${points.join("L")}${points.length === 1 ? "h0" : ""}`, class: p === me ? "on" : "" })); // h0: a single day shows as a dot
  }
  // Name line ends, highlighted person first, skipping any that would collide
  const used = [];
  for (const { p, v } of [...series].sort((a, b) => (b.p === me) - (a.p === me))) {
    const at = y(v.at(-1));
    if (used.some((u) => Math.abs(u - at) < 14)) continue;
    used.push(at);
    s.append(svg("text", { x: W - right + 7, y: at + 4, class: p === me ? "who" : "" }, (p.name.length > 14 ? p.name.slice(0, 13) + "…" : p.name) + (level(v) ? ` +${level(v)}` : "")));
  }
  const rule = svg("line", { y1: top, y2: H - bottom, class: "cursor", visibility: "hidden" });
  s.append(rule);
  const tip = el("div", { class: "tip", hidden: true });
  const move = (e) => {
    const px = e.clientX - box.getBoundingClientRect().left;
    const i = Math.max(0, Math.min(dates.length - 1, Math.round(((px - left) / (W - left - right)) * (dates.length - 1))));
    rule.setAttribute("x1", x(i)); rule.setAttribute("x2", x(i)); rule.setAttribute("visibility", "visible");
    const rows = series.filter((q) => q.v[i] != null).sort((a, b) => (a.v[i] - b.v[i]) * dir), mine = rows.find((q) => q.p === me);
    let top8 = rows.slice(0, 8); if (mine && !top8.includes(mine)) top8 = [...rows.slice(0, 7), mine];
    tip.replaceChildren(niceDate(dates[i]), ...top8.map((q) => el("div", { class: q.p === me ? "on" : null }, el("span", {}, q.p.name), el("span", { class: "num" }, fmt(q.v[i])))));
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(i) > W / 2 ? x(i) - tip.offsetWidth - 10 : x(i) + 10)) + "px";
  };
  const leave = () => { tip.hidden = true; rule.setAttribute("visibility", "hidden"); };
  s.addEventListener("pointermove", move); s.addEventListener("pointerdown", move); s.addEventListener("pointerleave", leave);
  box.replaceChildren(s, tip);
}

/** Everyone who has scored, best first, with their running total for each date. */
const running = (dates, points) => data.players
  .map((p) => { let s = 0; return { p, v: dates.map((d) => (s += (p.days[d] && points(p.days[d])) || 0)) }; })
  .filter((q) => q.v.at(-1) > 0).sort((a, b) => b.v.at(-1) - a.v.at(-1));

/** The activities anyone has scored with, most points first. Keeps the choice through a refresh. */
function fillKinds(dates) {
  const sum = {}, pick = $("#kind"), was = pick.value;
  for (const p of data.players) for (const d of dates) for (const [k, n] of Object.entries(p.days[d]?.by || {})) sum[k] = (sum[k] || 0) + n;
  const kinds = Object.keys(sum).sort((a, b) => sum[b] - sum[a]), key = kinds.join();
  if (pick.dataset.key === key) return; // nothing new, so an open list stays open
  pick.dataset.key = key;
  pick.replaceChildren(el("option", { value: "" }, "All activities"), ...kinds.map((k) => el("option", { value: k }, data.rules.kinds[k])));
  pick.value = kinds.includes(was) ? was : "";
}

function drawRace(dates) {
  const kind = $("#kind").value, series = running(dates, (d) => (kind ? d.by?.[kind] : d.points));
  const max = series[0].v.at(-1), step = niceStep(max), yMax = Math.ceil(max / step) * step;
  $("#racenote").textContent = `${kind ? data.rules.kinds[kind] + " points" : "Total points"} by day, after the daily cap.`;
  drawLines($("#race"), { dates, series, from: yMax, to: 0, ticks: Array.from({ length: yMax / step + 1 }, (_, i) => i * step),
    label: `${kind ? data.rules.kinds[kind] + " points" : "Total points"} by day. ${series.map((q) => `${q.p.name}: ${fmt(q.v.at(-1))}`).join(", ")}.` });
}

function drawVersus(dates, all) {
  $("#versus").hidden = all.length < 2;
  if (all.length < 2) return;
  // Level totals share a place. Nobody has one until they score.
  const place = all.map(({ p, v }) => ({ p, v: v.map((n, i) => (n ? 1 + all.filter((q) => q.v[i] > n).length : null)) }));
  const n = all.length, skip = Math.ceil(n / 12);
  drawLines($("#place"), { dates, series: place, from: 1, to: n, ticks: Array.from({ length: n }, (_, i) => i + 1).filter((v) => (v - 1) % skip === 0),
    height: Math.min(460, Math.max(180, 38 + (n - 1) * 28)), label: `Place by day. Now: ${place.map((q) => `${q.p.name} ${q.v.at(-1)}`).join(", ")}.` });

  const lead = dates.map((_, i) => Math.max(...all.map((q) => q.v[i])));
  const gap = all.map(({ p, v }) => ({ p, v: v.map((t, i) => lead[i] - t) }));
  const max = Math.max(1, ...gap.flatMap((q) => q.v)), step = niceStep(max), yMax = Math.ceil(max / step) * step;
  drawLines($("#gap"), { dates, series: gap, from: 0, to: yMax, ticks: Array.from({ length: yMax / step + 1 }, (_, i) => i * step),
    label: `Points behind the leader by day. Now: ${gap.map((q) => `${q.p.name} ${fmt(q.v.at(-1))}`).join(", ")}.` });
}

const PARTS = [["hard", HARD], ["moderate", MODERATE], ["lifting", "Weight training"]];
/** Each person's total, split by how it was earned. The parts add up to their points on the leaderboard. */
function drawMix(players) {
  const box = $("#mix"), rate = data.rules.pointsPerMinute, me = highlight(players), max = players[0].total;
  const rows = players.map((p) => ({ p, hard: p.z3 * rate.zone3, moderate: p.z2 * rate.zone2, lifting: p.strength }));
  const tip = el("div", { class: "tip", hidden: true });
  $("#mixkey").replaceChildren(...PARTS.map(([k, name]) => el("span", {}, el("i", { class: k }), name)));
  box.replaceChildren(...rows.map((r) => {
    const bar = el("div", { class: "bar", "aria-hidden": "true" }, PARTS.filter(([k]) => r[k]).map(([k]) => { const i = el("i", { class: k }); i.style.flexGrow = r[k]; return i; }));
    bar.style.width = (r.p.total / max) * 100 + "%";
    const row = el("div", { class: r.p === me ? "mix on" : "mix" }, el("div", {}, el("span", {}, r.p.name), el("span", { class: "num" }, fmt(r.p.total))), bar);
    const show = () => {
      tip.replaceChildren(r.p.name, ...PARTS.map(([k, name]) => el("div", {}, el("span", {}, name), el("span", { class: "num" }, `${fmt(r[k])} (${Math.round((r[k] / r.p.total) * 100)}%)`))));
      tip.hidden = false;
      tip.style.left = Math.max(0, (box.clientWidth - tip.offsetWidth) / 2) + "px";
      tip.style.top = row.offsetTop + row.offsetHeight + "px";
    };
    row.addEventListener("pointerenter", show); row.addEventListener("pointerdown", show); row.addEventListener("pointerleave", () => { tip.hidden = true; });
    return row;
  }), tip);
  $("#mixtable").replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, ["Player", "Hard", "Moderate", "Lifting"].map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, rows.map((r) => el("tr", {}, el("td", {}, r.p.name), PARTS.map(([k]) => el("td", {}, fmt(r[k]))))))));
}

function draw() {
  const { rules: r } = data, dates = dateRange(r.start, r.end).filter((d) => d <= r.today);
  const all = running(dates, (d) => d.points), ready = all.length > 0 && dates.length > 1;
  $("#charts").hidden = !ready; $("#empty").hidden = ready;
  if (!ready) return;
  fillKinds(dates);
  drawRace(dates); drawVersus(dates, all); drawMix(all.map((q) => q.p));
}

async function load() {
  try {
    data = await api("board");
    $("#problem").hidden = true;
    draw();
    if (data.catchingUp) setTimeout(load, 700);
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
}
$("#kind").addEventListener("change", () => data && draw());
addEventListener("resize", () => data && draw());
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
