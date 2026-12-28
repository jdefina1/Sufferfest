import { $, api, daysBetween, el, fmt, niceDate, plural, say, waitingDot } from "./common.js";
let data;
const short = (d) => niceDate(d, { month: "short", day: "numeric" });
const plusOne = (d) => new Date(Date.parse(d + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
const tokens = (n) => plural(n, "token");
const dates = (b) => (b.start === b.end ? short(b.start) : `${short(b.start)} to ${short(b.end)}`);
const head = (b) => (b.head ? ` ${b.to.name} gets a ${fmt(b.head)} head start.` : "");

async function answer(id, what) {
  try { await api("bets/answer", { method: "POST", body: { id, answer: what } }); } catch (e) { alert(e.message); }
  await load(); waitingDot();
}
const button = (label, id, what, ask) => el("button", { class: what === "accept" ? "btn small" : "textbtn", onclick: () => (!ask || confirm(ask)) && answer(id, what) }, label);
const card = (title, b, ...rest) => el("li", { class: "bet" }, el("p", { class: "what" }, title), ...rest);
const side = (p, on, extra) => el("div", { class: on ? "on" : null }, el("span", {}, p.name, extra ? el("small", {}, ` +${fmt(extra)}`) : null), el("span", { class: "num" }, fmt(p.score + (extra || 0))));
const terms = (b) => el("p", { class: "quiet" }, `Most ${b.metric.toLowerCase()}, ${dates(b)}.${head(b)}`);

function openCard(b) {
  const today = data.rules.today, mine = [b.from.id, b.to.id].includes(data.me), started = today >= b.start;
  const when = !started ? `Starts ${short(b.start)}` : today <= b.end ? (today === b.end ? "Last day" : `${plural(daysBetween(today, b.end), "day")} left`) : `Over. Final on ${short(b.final)}, after late workouts`;
  const asked = b.cancelBy && (b.cancelBy === b.from.id ? b.from : b.to);
  return card([el("strong", {}, `${b.from.name} vs ${b.to.name}`), el("span", { class: "num" }, tokens(b.amount))], b,
    started && el("div", { class: "score" }, side(b.from, b.ahead === 1), side(b.to, b.ahead === 2, b.head)),
    terms(b), el("p", { class: "quiet" }, when),
    mine && el("div", { class: "acts" },
      !asked ? button("Cancel bet", b.id, "cancel", "Ask to cancel? The other person has to agree.")
        : asked.id === data.me ? [el("span", { class: "quiet" }, "You asked to cancel."), button("Never mind", b.id, "keep")]
        : [el("span", {}, `${asked.name} wants to cancel.`), button("Agree", b.id, "cancel"), button("Keep it", b.id, "keep")]));
}
function doneCard(b) {
  const [w, l] = b.winner === 1 ? [b.from, b.to] : [b.to, b.from];
  return card(el("strong", {}, b.winner ? `${w.name} won ${tokens(b.amount)} from ${l.name}` : `${b.from.name} and ${b.to.name} tied. Nobody won.`), b,
    el("div", { class: "score" }, side(b.from, b.winner === 1), side(b.to, b.winner === 2, b.head)), terms(b));
}
function fill(id, list, make, empty) {
  $("#" + id).hidden = !list.length && !empty;
  $(`#${id} ul`).replaceChildren(...(list.length ? list.map(make) : [el("li", { class: "quiet" }, empty)]));
}
function draw() {
  const { rules: r, me } = data, first = r.today < r.start ? r.start : plusOne(r.today);
  fill("waiting", data.waiting, (b) => card(el("strong", {}, `${b.from.name} bets you ${tokens(b.amount)}`), b, terms(b),
    el("div", { class: "acts" }, button("Accept", b.id, "accept"), button("Decline", b.id, "decline"))));
  fill("sent", data.sent, (b) => card(el("strong", {}, `${tokens(b.amount)} against ${b.to.name}`), b, terms(b),
    b.status === "declined" ? el("p", {}, `${b.to.name} declined.`) : el("div", { class: "acts" }, el("span", { class: "quiet" }, "Waiting for an answer"), button("Take it back", b.id, "cancel"))));
  fill("open", data.open, openCard, "Nothing yet");
  fill("done", data.done, doneCard);
  $("#rank").hidden = !data.ranking.length;
  $("#rank ol").replaceChildren(...data.ranking.map((p) => el("li", {}, el("span", {}, el("strong", {}, p.name), el("small", {}, `${fmt(p.won)} won, ${fmt(p.lost)} lost`)), el("span", { class: "num" }, (p.net > 0 ? "+" : p.net < 0 ? "−" : "") + fmt(Math.abs(p.net))))));

  $("#new").hidden = !me || first > r.end || data.people.length < 2;
  if ($("#to").options.length !== data.people.length) $("#to").replaceChildren(el("option", { value: "" }, "Pick one"), ...data.people.filter((p) => p.id !== me).map((p) => el("option", { value: p.id }, p.name)));
  if (!$("#metric").options.length) {
    $("#metric").append(...Object.entries(data.metrics).map(([k, v]) => el("option", { value: k }, v)));
    $("#length").append(...Object.entries(data.lengths).map(([k, v]) => el("option", { value: k, selected: k === "week" }, v)));
  }
  $("#start").min = first; $("#start").max = r.end; if (!$("#start").value || $("#start").value < first) $("#start").value = first;
}
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true;
  const to = $("#to").selectedOptions[0].textContent, v = (id) => $("#" + id).value;
  try {
    await api("bets", { method: "POST", body: { to: v("to"), metric: v("metric"), length: v("length"), start: v("start"), amount: v("amount"), head: v("head") } });
    $("#to").value = $("#amount").value = $("#head").value = "";
    await load(); say($("#msg"), `Sent. ${to} has until it starts to accept.`);
  } catch (err) { say($("#msg"), err.message, true); }
  $("#go").disabled = false;
};
$("#form").oninput = () => say($("#msg"), "");
async function load() {
  try { data = await api("bets"); draw(); $("#problem").hidden = true; if (data.catchingUp) setTimeout(load, 700); }
  catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
}
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
