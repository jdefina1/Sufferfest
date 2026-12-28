import { $, api, daysBetween, el, niceDate, plural, workoutItem } from "./common.js";

let pages = 1, busy = false;
function heading(date, today) {
  const ago = daysBetween(date, today);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : niceDate(date, { weekday: "long", month: "long", day: "numeric" });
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
    $("#problem").hidden = true;
    $("#more").hidden = !more;
    $("#feed").replaceChildren(...days.map((d) => {
      const people = new Set(d.workouts.map((w) => w.name)).size;
      return el("section", { class: "day" },
        el("h3", {}, heading(d.date, rules.today)),
        el("p", { class: "quiet" }, `${daysBetween(d.date, rules.today) < 2 ? niceDate(d.date, { weekday: "long", month: "long", day: "numeric" }) + ". " : ""}${plural(d.workouts.length, "workout")} from ${people === 1 ? "1 person" : people + " people"}`),
        el("ul", { class: "log" }, d.workouts.map((w) => workoutItem(w, rules, { who: w.name }))));
    }));
    $("#intro").hidden = !days.length;
    if (!days.length) $("#feed").replaceChildren(el("p", {}, rules.today < rules.start
      ? `Workouts show up here from ${niceDate(rules.start, { month: "long", day: "numeric" })}. Anything earlier is a test, and only you can see it on your Add page.`
      : "No workouts yet. ", rules.today >= rules.start && el("a", { href: "/add" }, "Add the first one")));
  } catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
  busy = false;
}
$("#more").onclick = async () => { pages++; $("#more").disabled = true; await load(); $("#more").disabled = false; };
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
