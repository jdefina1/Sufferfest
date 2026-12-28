import { $, api, daysBetween, el, niceDate, workoutItem } from "./common.js";

let pages = 1, busy = false, preOpen = null;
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
      el("ul", { class: "log" }, d.workouts.map((w) => workoutItem(w, rules, { who: w.name }))))));
    if (!days.length && rules.today >= rules.start) $("#feed").append(el("p", { class: "quiet" }, "Nothing yet"));
    if (pre && (pre.workouts.length || rules.today < rules.start)) $("#feed").append(prePeriod(pre, rules));
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
  busy = false;
}
$("#more").onclick = async () => { pages++; $("#more").disabled = true; await load(); $("#more").disabled = false; };
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
