import { $, api, dateRange, el, fmt, niceDate } from "./common.js";

let data;
const NS = "http://www.w3.org/2000/svg";
const svg = (t, a = {}, text) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };

function drawRace() {
  const { rules: r, players } = data, box = $("#race"), shown = players.filter((p) => p.total > 0);
  const dates = dateRange(r.start, r.end), upto = dates.filter((d) => d <= r.today);
  $("#race-section").hidden = shown.length < 1 || upto.length < 2;
  $("#empty").hidden = !$("#race-section").hidden;
  if ($("#race-section").hidden) return;
  // Highlighted: you, else the leader (for the organizer, or before you score)
  const me = shown.find((p) => p.id === data.me) || shown[0];
  const series = shown.map((p) => { let s = 0; return { p, v: upto.map((d) => (s += p.days[d]?.points || 0)) }; });
  const W = box.clientWidth, H = Math.min(340, Math.max(240, W * 0.55)), top = 12, bottom = 26, left = 40;
  const right = Math.min(120, 16 + Math.max(...shown.map((p) => Math.min(p.name.length, 14))) * 7.2);
  const max = shown[0].total, step = [50, 100, 200, 250, 500, 1000, 2000].find((s) => max / s <= 5) || 5000, yMax = Math.ceil(max / step) * step;
  const x = (i) => left + (i / Math.max(1, upto.length - 1)) * (W - left - right), y = (v) => H - bottom - (v / yMax) * (H - top - bottom);
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": "Total points by day. Daily numbers are in each person's row on the leaderboard." });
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
    $("#problem").hidden = true;
    drawRace();
    if (data.catchingUp) setTimeout(load, 700);
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
}
addEventListener("resize", () => data && drawRace());
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
