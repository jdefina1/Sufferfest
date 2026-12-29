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
const names = (b, lead) => [el("strong", { class: lead === 2 ? "dim" : null }, b.from.name), el("span", { class: "dim" }, " vs "), el("strong", { class: lead === 1 ? "dim" : null }, b.to.name)];
const top = (title, amount) => el("span", { class: "what" }, el("span", {}, title), el("span", { class: "num" }, amount));
const sub = (...t) => el("span", { class: "quiet" }, t.filter(Boolean).join(", "));
const score = (b) => `${fmt(b.from.score)} to ${fmt(b.to.score + b.head)}`;
const side = (p, on, extra) => el("div", { class: on ? "on" : null }, el("span", {}, p.name, extra ? el("small", {}, ` +${fmt(extra)}`) : null), el("span", { class: "num" }, fmt(p.score + (extra || 0))));
const deal = (b) => `Most ${b.metric.toLowerCase()}, ${dates(b)}.${head(b)}`;

const expanded = new Set(); // so a refresh doesn't close what someone is reading
const row = (b, title, line, ...more) => el("li", {},
  el("details", { open: expanded.has(b.id), ontoggle: (e) => (e.target.open ? expanded.add(b.id) : expanded.delete(b.id)) },
    el("summary", {}, top(title, tokens(b.amount)), line), el("div", { class: "more" }, more)));

/** Everything between you and one other person that still needs an answer. */
function pending() {
  const mine = (b) => [b.from.id, b.to.id].includes(data.me), item = (title, line, ...buttons) => el("li", {}, el("strong", {}, title), line, el("div", { class: "acts" }, buttons));
  return [
    ...data.waiting.map((b) => item(`${b.from.name} wagers you ${tokens(b.amount)}`, el("span", { class: "quiet" }, deal(b)), button("Accept", b.id, "accept"), button("Decline", b.id, "decline"))),
    ...data.open.filter((b) => mine(b) && b.cancelBy && b.cancelBy !== data.me).map((b) => item(`${(b.cancelBy === b.from.id ? b.from : b.to).name} wants to cancel your wager`, el("span", { class: "quiet" }, `${tokens(b.amount)}. ${deal(b)}`), button("Agree", b.id, "cancel"), button("Keep it", b.id, "keep"))),
    ...data.sent.map((b) => item(`You wagered ${b.to.name} ${tokens(b.amount)}`, el("span", { class: "quiet" }, deal(b)),
      ...(b.status === "declined" ? [el("span", {}, "Declined")] : [el("span", { class: "quiet" }, "Waiting for an answer"), button("Take it back", b.id, "cancel")]))),
  ];
}
function active(b) {
  const today = data.rules.today, started = today >= b.start;
  const when = !started ? `starts ${short(b.start)}` : today < b.end ? `${plural(daysBetween(today, b.end), "day")} left` : today === b.end ? "last day" : `final ${short(b.final)}`;
  return row(b, names(b, b.ahead), sub(b.metric, started && score(b), when),
    started && el("div", { class: "score" }, side(b.from, b.ahead === 1), side(b.to, b.ahead === 2, b.head)),
    el("p", {}, deal(b)), today > b.end && el("p", {}, "Late workouts still count until it’s final."),
    [b.from.id, b.to.id].includes(data.me) && (!b.cancelBy ? button("Cancel wager", b.id, "cancel", "Ask to cancel? The other person has to agree.")
      : b.cancelBy === data.me && el("div", { class: "acts" }, el("span", {}, "You asked to cancel."), button("Never mind", b.id, "keep"))));
}
function finished(b) {
  const [w, l] = b.winner === 1 ? [b.from, b.to] : [b.to, b.from];
  return row(b, b.winner ? [el("strong", {}, w.name), el("span", { class: "dim" }, " beat "), el("strong", { class: "dim" }, l.name)] : [...names(b), el("span", { class: "dim" }, " tied")], sub(b.metric, b.winner === 2 ? `${fmt(b.to.score + b.head)} to ${fmt(b.from.score)}` : score(b), dates(b)),
    el("div", { class: "score" }, side(b.from, b.winner === 1), side(b.to, b.winner === 2, b.head)),
    el("p", {}, b.winner ? `${w.name} won ${tokens(b.amount)} from ${l.name}.` : "Nobody won any tokens."), el("p", {}, deal(b)));
}
function draw() {
  const { rules: r, me } = data, first = r.today < r.start ? r.start : plusOne(r.today), wait = pending();
  $("#pending").hidden = !wait.length; $("#pending").replaceChildren(...wait);
  $("#open").replaceChildren(...(data.open.length ? data.open.map(active) : [el("li", { class: "quiet" }, "Nothing yet")]));
  $("#finished").hidden = !data.done.length; $("#done").replaceChildren(...data.done.map(finished));
  $("#rank").hidden = !data.ranking.length;
  $("#rank ol").replaceChildren(...data.ranking.map((p) => el("li", {}, el("strong", {}, p.name), el("span", { class: "num" }, (p.net > 0 ? "+" : p.net < 0 ? "−" : "") + fmt(Math.abs(p.net))))));

  $("#banned").hidden = !data.banned;
  $("#plus").hidden = !me || data.banned || first > r.end || data.people.length < 2;
  if ($("#to").options.length !== data.people.length) $("#to").replaceChildren(el("option", { value: "" }, "Pick one"), ...data.people.filter((p) => p.id !== me).map((p) => el("option", { value: p.id }, p.name)));
  if (!$("#metric").options.length) {
    $("#metric").append(...Object.entries(data.metrics).map(([k, v]) => el("option", { value: k }, v)));
    $("#length").append(...Object.entries(data.lengths).map(([k, v]) => el("option", { value: k, selected: k === "week" }, v)));
  }
  $("#start").min = first; $("#start").max = r.end; if (!$("#start").value || $("#start").value < first) $("#start").value = first;
}
$("#plus").onclick = () => $("#new").showModal();
$("#close").onclick = () => $("#new").close();
$("#new").onclick = (e) => { if (e.target === $("#new")) $("#new").close(); }; // a tap outside the form. Braces matter: returning false would block Send
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true;
  const v = (id) => $("#" + id).value;
  try {
    await api("bets", { method: "POST", body: { to: v("to"), metric: v("metric"), length: v("length"), start: v("start"), amount: v("amount"), head: v("head") } });
    $("#to").value = $("#amount").value = $("#head").value = "";
    $("#new").close(); await load(); scrollTo(0, 0);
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
