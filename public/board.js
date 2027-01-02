import { $, live, avatar, capFor, closeTime, dateRange, daysBetween, el, fmt, isOver, niceDate, plural, proTag } from "./common.js";
import { badge, badges, meaning } from "./badges.js";

let data, open = null, view = "month";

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
/** What someone is after, and what each of their badges means. */
const detail = (p, earned) => el("div", { class: "detail", id: "d" + p.id },
  p.goal && el("p", { class: "goal" }, `“${p.goal}”`),
  earned.length > 0 && el("ul", { class: "earned" }, earned.map(meaning)),
  p.pro ? el("p", { class: "quiet" }, `${p.name} is a pro, so their points don’t count toward the competition.`)
    : !p.goal && !earned.length && el("p", { class: "quiet" }, "No goal or badges yet"));

function drawBoard() {
  const { rules: r } = data, dates = dateRange(r.start, r.end);
  const live = r.today >= r.start && r.today <= r.end;
  if (!live) view = "month";
  $("#views").hidden = !live || !data.players.length;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  const days = windowDays(r);
  const ranked = (people) => people.map((p) => ({ ...p, total: days ? days.reduce((s, d) => s + (p.days[d]?.points || 0), 0) : p.total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  // Pros are sorted in by their points, but have no place or badges, and nobody else's place counts them
  const everyone = ranked([...data.players, ...(data.pros ?? []).map((p) => ({ ...p, pro: true }))]), players = everyone.filter((p) => !p.pro);
  const earned = badges(data.players, r, days);
  const list = $("#board");
  const hadFocus = document.activeElement?.dataset?.id;
  list.classList.toggle("unranked", !players.some((p) => p.total)); // no numbers yet, so no gap for them
  let last = null, place = 0;
  // Your total in this view, so everyone above you can show how far ahead they are. null for the organizer.
  // At 0 the gap would just repeat their score, so it isn't shown.
  const myTotal = players.find((p) => p.id === data.me)?.total ?? null;
  list.replaceChildren(...everyone.map((p) => {
    const won = earned.get(p.id) ?? [];
    if (!p.pro && p.total !== last) { place = players.indexOf(p) + 1; last = p.total; }
    const strip = el("span", { class: "strip", style: `--days:${dates.length}`, "aria-hidden": "true" }, dates.map((d) => {
      const pts = p.days[d]?.points || 0;
      return el("i", { class: [d > r.today ? "future" : pts ? "l" + level(pts) : "", new Date(d + "T12:00:00Z").getUTCDay() === 1 && "mon"].filter(Boolean).join(" ") || null, title: d > r.today ? null : `${niceDate(d)}: ${plural(pts, "point")}` });
    }));
    const isOpen = open === p.id;
    return el("li", { class: [p.id === data.me && "mine", p.pro && "ispro", isOpen && "open"].filter(Boolean).join(" ") || null },
      el("button", { class: "row", "data-id": p.id, "aria-expanded": String(isOpen), "aria-controls": "d" + p.id, onclick: () => { open = isOpen ? null : p.id; drawBoard(); } },
        el("span", { class: "rank num" }, p.total && !p.pro ? place : ""),
        avatar(p),
        el("span", { class: "name" }, p.name, p.pro && [" ", proTag()]),
        el("span", { class: "total" },
          !p.pro && myTotal > 0 && p.total > myTotal && el("small", { class: "ahead", title: `${plural(p.total - myTotal, "point")} ahead of you` }, `+${fmt(p.total - myTotal)}`),
          fmt(p.total)),
        won.length > 0 && el("span", { class: "badges" }, won.map(badge)), strip),
      isOpen && detail(p, won));
  }));
  if (!everyone.length) list.append(el("li", {}, el("p", {}, "Nobody here yet.")));
  if (hadFocus) $(`[data-id="${hadFocus}"]`)?.focus();
}

async function load() {
  try {
    await live("board", (d) => {
      data = d;
      const r = data.rules;
      $("#problem").hidden = true;
      $("#when").textContent = `${when(r)}${r.today >= r.start && r.today <= r.end && !isOver(r) ? `. Today’s cap is ${capFor(r.today, r) / 60} hours` : ""}`;
      drawBoard();
    });
    if (data.catchingUp) setTimeout(load, 700);
  } catch (e) {
    $("#problem").textContent = e.message; $("#problem").hidden = false;
    if (!data) $("#when").textContent = "";
  }
}
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
