import { $, api, daysBetween, el, niceDate, workoutItem } from "./common.js";

let pages = 1, busy = false, preOpen = null, mine = new URLSearchParams(location.search).has("mine");
function heading(date, today) {
  const ago = daysBetween(date, today);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : niceDate(date, { weekday: "long", month: "long", day: "numeric" });
}
/** Everything from before the start, in one block that folds away once the contest is on. */
const prePeriod = (pre, rules) =>
  el("details", { class: "fold pre", open: preOpen ?? rules.today < rules.start, ontoggle: (e) => { preOpen = e.target.open; } },
    el("summary", {}, el("h3", {}, "Pre-period")),
    pre.workouts.length
      ? el("ul", { class: "log" }, pre.workouts.map((w) => workoutItem(w, rules, { who: w.name, test: true, extra: controls(w, rules) })))
      : el("p", { class: "quiet" }, "Nothing yet"));
async function change(path, body) {
  try { await api(path, { method: "POST", body }); } catch (e) { alert(e.message); }
  load();
}
/** What you can do to your own workouts, once one is open. */
const controls = (w, rules) => w.mine && !w.voided && (w.manual
  ? el("button", { class: "textbtn", onclick: () => confirm("Remove this workout?") && change("manual/delete", { id: w.id }) }, "Remove")
  : el("select", { "aria-label": `Activity type for ${w.type} on ${w.date}`, onchange: (e) => change("kind", { id: w.id, kind: e.target.value }) },
      Object.entries(rules.kinds).map(([k, v]) => el("option", { value: k, selected: k === w.kind }, v))));
async function load() {
  if (busy) return;
  busy = true;
  const wanted = mine;
  $("#mine").setAttribute("aria-pressed", String(mine));
  try {
    await drawFeed(mine);
    $("#problem").hidden = true;
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
  busy = false;
  if (wanted !== mine) load(); // they switched while it was loading
}
async function drawFeed(mine) {
  // Fetch every page already open, so a refresh never drops what someone scrolled to
  const days = [];
  let rules, before = null, more = true;
  for (let i = 0; i < pages && more; i++) {
    const got = await api("feed?" + new URLSearchParams({ ...(mine && { mine: 1 }), ...(before && { before }) }));
    rules = got.rules; days.push(...got.days); before = got.next; more = got.more;
  }
  const pre = more ? null : await api("feed?pre=1" + (mine ? "&mine=1" : "")); // the oldest thing in the feed, so it waits for the last page
  $("#more").hidden = !more;
  $("#feed").replaceChildren(...days.map((d) => el("section", { class: "day" },
    el("h3", {}, heading(d.date, rules.today)),
    el("ul", { class: "log" }, d.workouts.map((w) => workoutItem(w, rules, { who: w.name, extra: controls(w, rules) }))))));
  if (!days.length && rules.today >= rules.start) $("#feed").append(el("p", { class: "quiet" }, "Nothing yet"));
  if (pre && (pre.workouts.length || rules.today < rules.start)) $("#feed").append(prePeriod(pre, rules));
}
$("#mine").onclick = () => { mine = !mine; history.replaceState(null, "", mine ? "/feed?mine" : "/feed"); pages = 1; load(); };
$("#more").onclick = async () => { pages++; $("#more").disabled = true; await load(); $("#more").disabled = false; };
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && document.activeElement?.tagName !== "SELECT" && load(), 60000); // not while they are picking from a list
load();
