import { $, api, plural, fmt, daysBetween, el, niceDate, workoutItem } from "./common.js";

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
      ? el("ul", { class: "log" }, pre.workouts.map((w) => workoutItem(w, rules, { who: w.name, test: true })))
      : el("p", { class: "quiet" }, "Nothing yet"));
async function change(path, body) {
  try { await api(path, { method: "POST", body }); } catch (e) { alert(e.message); }
  load();
}
/** Your own workouts, including test ones, with the controls to fix them. */
async function drawMine() {
  const { workouts, rules, total } = await api("me");
  const controls = (w) => !w.voided && (w.manual
    ? el("button", { class: "textbtn", onclick: () => confirm("Remove this workout?") && change("manual/delete", { id: w.id }) }, "Remove")
    : el("select", { "aria-label": `Activity type for ${w.type} on ${w.date}`, onchange: (e) => change("kind", { id: w.id, kind: e.target.value }) },
        Object.entries(rules.kinds).map(([k, v]) => el("option", { value: k, selected: k === w.kind }, v))));
  $("#more").hidden = true;
  $("#feed").replaceChildren(el("p", { class: "quiet" }, workouts.length ? `${plural(workouts.length, "workout")}, ${fmt(total)} points` : "Nothing yet"),
    el("ul", { class: "log" }, workouts.map((w) => workoutItem(w, rules, { extra: controls(w) }))));
}
async function load() {
  if (busy) return;
  busy = true;
  const wanted = mine;
  $("#title").textContent = mine ? "My workouts" : "Feed"; $("#mine").textContent = mine ? "Everyone" : "My workouts";
  try {
    if (mine) await drawMine(); else await drawFeed();
    $("#problem").hidden = true;
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
  busy = false;
  if (wanted !== mine) load(); // they switched while it was loading
}
async function drawFeed() {
  // Fetch every page already open, so a refresh never drops what someone scrolled to
  const days = [];
  let rules, before = null, more = true;
  for (let i = 0; i < pages && more; i++) {
    const got = await api("feed" + (before ? "?before=" + before : ""));
    rules = got.rules; days.push(...got.days); before = got.next; more = got.more;
  }
  const pre = more ? null : await api("feed?pre=1"); // the oldest thing in the feed, so it waits for the last page
  $("#more").hidden = !more;
  $("#feed").replaceChildren(...days.map((d) => el("section", { class: "day" },
    el("h3", {}, heading(d.date, rules.today)),
    el("ul", { class: "log" }, d.workouts.map((w) => workoutItem(w, rules, { who: w.name }))))));
  if (!days.length && rules.today >= rules.start) $("#feed").append(el("p", { class: "quiet" }, "Nothing yet"));
  if (pre && (pre.workouts.length || rules.today < rules.start)) $("#feed").append(prePeriod(pre, rules));
}
$("#mine").onclick = () => { mine = !mine; history.replaceState(null, "", mine ? "/feed?mine" : "/feed"); $("#feed").replaceChildren(); load(); };
$("#more").onclick = async () => { pages++; $("#more").disabled = true; await load(); $("#more").disabled = false; };
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && !mine && load(), 60000); // not while they may be picking from a list
load();
