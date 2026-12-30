// Help for people who don't know their heart rates. Nothing typed in here leaves the page.
import { $, el } from "./common.js";

// Max: sex-specific equations from a 2014 study of the age and max heart rate relationship
// (J Sports Med Phys Fitness 55(10):1207-18). Fitness is left out on purpose: it doesn't change max much.
const MAX = { male: [208.609, 0.716], female: [209.273, 0.804], other: [208.852, 0.741] };
// Resting: no good formula exists. These are round numbers from the middle of published charts,
// a few beats higher for women, who average 2 to 7 beats above men.
const REST = { low: 72, some: 65, most: 58, athlete: 50 };
const REST_SEX = { male: 0, female: 4, other: 2 };

export function estimate({ age, sex, fitness }) {
  const [a, b] = MAX[sex];
  return { hr_max: Math.round(a - b * age), hr_rest: REST[fitness] + REST_SEX[sex] };
}

const steps = (...items) => el("ol", { class: "steps" }, items.map((i) => el("li", {}, i)));
const p = (...t) => el("p", t[0]?.class ? t.shift() : {}, ...t);
const ask = (q, ...a) => el("details", { class: "ask", name: "heart-help" }, el("summary", {}, q), el("div", {}, a));

export function calculator() {
  const pick = (id, label, options) => {
    const s = el("select", { id }, el("option", { value: "" }, "Pick one"), options.map(([v, t]) => el("option", { value: v }, t)));
    return [s, el("div", {}, el("label", { for: id }, label), s)];
  };
  const age = el("input", { id: "h-age", type: "number", inputmode: "numeric", min: 13, max: 99 });
  const [sex, sexBox] = pick("h-sex", "Sex", [["female", "Female"], ["male", "Male"], ["other", "Prefer not to say"]]);
  const [fit, fitBox] = pick("h-fit", "How much do you work out?", [["low", "Rarely"], ["some", "One to three times a week"], ["most", "Most days"], ["athlete", "I train hard for endurance sports"]]);
  const out = el("p", { class: "state", role: "status" });
  const update = () => {
    const a = +age.value;
    const result = a >= 13 && a <= 99 && sex.value && fit.value ? estimate({ age: a, sex: sex.value, fitness: fit.value }) : null;
    out.textContent = result ? `Max about ${result.hr_max}, resting about ${result.hr_rest}.` : "";
  };
  for (const n of [age, sex, fit]) n.addEventListener("input", update);
  return el("div", { class: "example" },
    el("div", { class: "pair" }, el("div", {}, el("label", { for: "h-age" }, "Age"), age), sexBox), fitBox, out,
    el("p", { class: "quiet" }, "Your answers stay on this page and aren’t saved."));
}

const ZONES = ["Easy", "Moderate", "Hard", "Hard", "Hard"];
/** "Under 141", "141 to 154" or "181+" */
export const zoneRange = ([from, to]) => (from == null ? `Under ${to + 1}` : to == null ? `${from}+` : `${from} to ${to}`);
export const zoneRows = (zones) => zones.map((z, i) => el("tr", {},
  el("td", {}, el("i", { class: `z${i + 1}` }), `Zone ${i + 1} `, el("span", { class: "quiet" }, ZONES[i])), el("td", {}, `${zoneRange(z)} bpm`)));

/** How to put these zones on a watch. From Apple's and Garmin's own manuals. */
export function watchSteps(watch, zones, { hr_max, hr_rest }) {
  if (watch === "apple") return steps(
    "Open the Watch app on your iPhone.", "Tap Workout, then Heart Rate Zones, then Manual.",
    `Set zone 2 to ${zoneRange(zones[1])}, zone 3 to ${zoneRange(zones[2])} and zone 4 to ${zoneRange(zones[3])}. Zones 1 and 5 are whatever is left.`);
  return el("div", {}, steps(
    "Hold the Menu button, or Up on some watches.", "Go to User Profile, then Heart Rate & Power Zones, then Heart Rate.",
    `Set Max. HR to ${hr_max}. Set Resting HR to Custom, ${hr_rest}.`,
    "Tap Zones, then Based On, then BPM.", "Enter the zones above. If zone 1 asks for a bottom number, any lower one is fine."),
    p({ class: "quiet" }, "Menus differ a little by model. If you’ve set separate zones for a sport, such as running, change those too."));
}

export function heartHelp() {
  return el("div", {},
    p("Real numbers from your watch beat any formula. Use the first one of these that works for you."),
    ask("Apple Watch",
      p(el("strong", {}, "Resting")),
      steps("Open the Health app on your iPhone.", "Tap Browse or Search, then Heart, then Resting Heart Rate.", "Switch to the month view and use the average."),
      p(el("strong", {}, "Max")),
      steps("In the same Heart section, tap Heart Rate and switch to the year view.", "Look for your highest readings from hard workouts. Ignore a lone spike far above the rest, which is usually a bad reading."),
      p("The heart rate zones on your watch start from an age estimate, so your real highest is better.")),
    ask("Garmin",
      p("Both are on the watch, on most models:"),
      steps("Hold the Menu button, or Up on newer watches, and open Settings if you see it.", "Go to User Profile, then Heart Rate.", "Read off Max. HR and Resting HR."),
      p("If you’ve never set your max or worked out hard with the watch, that number may only be an age estimate. Check it against the max heart rate on your hardest recent workout in Garmin Connect, and use whichever is higher.")),
    ask("Strava Premium",
      p(el("strong", {}, "Max")),
      steps("Open your hardest workout from the last year, such as a race or hill repeats.", "Tap View Analysis and find your max heart rate.", "Check one or two more and use the highest that looks real."),
      p("Strava also keeps a max heart rate in your profile settings, but unless you set it yourself, it’s an estimate. With no birthday on file it’s simply 190."),
      p(el("strong", {}, "Resting")),
      p("Get this from your watch’s own app, or count it yourself as described below.")),
    ask("No watch data? Count your resting heart rate",
      steps("Do it soon after waking, before coffee, sitting or lying still for five minutes.", "Put two fingers on your wrist or the side of your neck.", "Count beats for 30 seconds and double it.", "Do it two or three days in a row and use the average."),
      p("This takes a minute and beats the calculator for resting heart rate.")),
    el("details", { class: "ask", name: "heart-help", id: "guess" }, el("summary", {}, "Estimate both from age, sex and fitness"), el("div", {},
      p("A starting point if you have nothing else. Max is based on age and sex, because fitness barely changes it. Resting is based mostly on fitness."),
      calculator(),
      p("Anyone’s real max can be 10 or even 20 beats away from the estimate. If a workout later shows a higher max, tell the organizer, who can correct it."))));
}

export const LOW_MAX = 160;
let sure = null;
/**
 * Someone's daily high looks like a max, and would make a walk score like a sprint. Returns true if the number
 * is fine or they said it's right. Otherwise asks, and calls again() once they do.
 */
export function maxLooksRight(max, { again, estimate }) {
  const box = $("#lowmax");
  if (max >= LOW_MAX || (max >= 120 && sure === max)) { box.hidden = true; return true; }
  box.replaceChildren(
    el("p", {}, el("strong", {}, `${max} is ${max < 120 ? "too " : ""}low for a max.`), " It should be the highest your heart gets in an all-out workout, not on a normal day. Most people are between 170 and 200."),
    el("button", { type: "button", class: "btn small", onclick: () => { box.hidden = true; estimate(box); } }, "Estimate it for me"),
    ...(max >= 120 ? [el("button", { type: "button", class: "textbtn", onclick: () => { sure = max; again(); } }, "It’s right, I’ve gone all out")] : []));
  box.hidden = false; box.scrollIntoView({ block: "center" });
  return false;
}
