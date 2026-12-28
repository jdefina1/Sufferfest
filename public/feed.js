import { $, api, daysBetween, el, niceDate, plural, workoutItem } from "./common.js";

let pages = 1, busy = false, preOpen = null;
function heading(date, today) {
  const ago = daysBetween(date, today);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : niceDate(date, { weekday: "long", month: "long", day: "numeric" });
}
const tally = (list) => {
  const people = new Set(list.map((w) => w.name)).size;
  return `${plural(list.length, "workout")} from ${people === 1 ? "1 person" : people + " people"}`;
};
/** Everything from before the start, in one block that folds away once the contest is on. */
function prePeriod(pre, rules) {
  const start = niceDate(rules.start, { month: "long", day: "numeric" });
  return el("details", { class: "fold pre", open: preOpen ?? rules.today < rules.start, ontoggle: (e) => { preOpen = e.target.open; } },
    el("summary", {}, el("h3", {}, "Pre-period")),
    el("div", {},
      el("p", { class: "quiet" }, `Test workouts from before ${start}. None of these count. The points show what they would have earned.`),
      pre.workouts.length
        ? [el("p", { class: "quiet" }, pre.more ? `The newest ${pre.workouts.length} workouts` : tally(pre.workouts)),
          el("ul", { class: "log" }, pre.workouts.map((w) => workoutItem(w, rules, { who: w.name, test: true })))]
        : el("p", {}, "Nothing yet. ", el("a", { href: "/add" }, "Add a workout"), " to test your setup.")));
}
async function load() {
  if (busy) return;
  busy = true;
  try {
    // Fetch every page already open, so a refresh never drops what someone scrolled to
    const days = [];
    let rules, before = null, more = true;
    for (let i = 0; i < pages && more; i++) {
      const got = await api("feed" + (before ? "?before=" + before : ""));
      rules = got.rules; days.push(...got.days); before = got.next; more = got.more;
    }
    const pre = more ? null : await api("feed?pre=1"); // the oldest thing in the feed, so it waits for the last page
    $("#problem").hidden = true;
    $("#more").hidden = !more;
    $("#feed").replaceChildren(...days.map((d) => el("section", { class: "day" },
      el("h3", {}, heading(d.date, rules.today)),
      el("p", { class: "quiet" }, `${daysBetween(d.date, rules.today) < 2 ? niceDate(d.date, { weekday: "long", month: "long", day: "numeric" }) + ". " : ""}${tally(d.workouts)}`),
      el("ul", { class: "log" }, d.workouts.map((w) => workoutItem(w, rules, { who: w.name }))))));
    if (!days.length && rules.today >= rules.start) $("#feed").append(el("p", {}, "No workouts yet. ", el("a", { href: "/add" }, "Add the first one")));
    if (pre && (pre.workouts.length || rules.today < rules.start)) $("#feed").append(prePeriod(pre, rules));
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
  busy = false;
}
$("#more").onclick = async () => { pages++; $("#more").disabled = true; await load(); $("#more").disabled = false; };
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
