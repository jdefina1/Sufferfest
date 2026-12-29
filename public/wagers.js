import { $, api, avatar, live, closeTime, daysBetween, el, fmt, niceDate, plural, say, drawBars } from "./common.js";
let data, view = "open";
const short = (d) => niceDate(d, { month: "short", day: "numeric" });
const tokens = (n) => plural(n, "token");
const ending = (b) => (b.end === data.rules.end ? closeTime(data.rules) : "midnight");
const even = (b) => b.amount === b.toAmount;
const stakes = (b) => (even(b) ? fmt(b.amount) : `${fmt(b.amount)} vs ${fmt(b.toAmount)}`);
const span = (a, z) => (a === z ? short(a) : a.slice(0, 7) === z.slice(0, 7) ? `${short(a)} to ${+z.slice(8)}` : `${short(a)} to ${short(z)}`);
const dates = (b) => span(b.since, b.end);
const face = (p) => avatar(data.people.find((x) => x.id === p.id) ?? p);
const faces = (b) => el("span", { class: "faces", "aria-hidden": "true" }, (b.winner === 2 ? [b.to, b.from] : [b.from, b.to]).map(face));
const CHIP = $('.tabs a[href="/wagers"] g').outerHTML; // the same chip as the tab
/** A number of tokens, with a chip instead of the word. */
const chips = (text) => { const n = el("span", { class: "num chips" }); n.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${CHIP}</svg>`; n.append(text, el("span", { class: "sr" }, " tokens")); return n; };

async function answer(id, what) {
  try { await api("bets/answer", { method: "POST", body: { id, answer: what } }); } catch (e) { alert(e.message); }
  await load(); drawBars();
}
const button = (label, id, what, ask) => el("button", { class: what === "accept" ? "btn small" : "textbtn", onclick: () => (!ask || confirm(ask)) && answer(id, what) }, label);
const names = (b, lead) => [el("strong", { class: lead === 2 ? "dim" : null }, b.from.name), el("span", { class: "dim" }, " vs "), el("strong", { class: lead === 1 ? "dim" : null }, b.to.name)];
const side = (p, on) => el("div", { class: on ? "on" : null }, el("span", {}, p.has), el("span", { class: "num" }, fmt(p.score)));
const deal = (b) => `${b.text}, ${dates(b)}.`;
const picks = (b) => b.others && el("p", {}, b.kind === "duel" ? `${b.from.name} has ${b.from.has}. ${b.to.name} has ${b.to.has}.` : `${b.from.name} wins with: ${b.text}. Otherwise ${b.to.name} wins.`);
const nth = (n) => ["1st", "2nd", "3rd"][n - 1];
/** One line on where it stands. */
function brief(b, winner) {
  if (b.kind === "race") return b.text;
  if (b.kind === "goal") return `${b.text}, ${fmt(b.from.score)}${winner == null ? " so far" : ""}`;
  const pair = winner === 2 ? [b.to, b.from] : [b.from, b.to], m = b.metric.toLowerCase();
  const nums = pair.map((p) => fmt(p.score)).join(" to ");
  return b.others ? `${pair[0].has} vs ${pair[1].has}, ${m}, ${nums}` : `${b.metric}, ${nums}`;
}
/** The numbers behind it, for when it's opened. */
function table(b, lead) {
  const line = (name, n, on) => el("div", { class: on ? "on" : null }, el("span", {}, name), el("span", { class: "num" }, n));
  if (b.kind === "race") return el("div", { class: "score" }, b.podium?.length ? b.podium.map((r) => line(`${nth(r.place)} ${r.name}`, fmt(r.points))) : el("span", {}, "Nobody has points yet"));
  if (b.kind === "goal") return el("div", { class: "score" }, line(b.from.has, `${fmt(b.from.score)} of ${fmt(b.target)}`, b.from.score >= b.target));
  return el("div", { class: "score" }, side(b.from, lead === 1), side(b.to, lead === 2), b.onPoints && el("p", {}, "Level, so points decide."));
}

const expanded = new Set(); // so a refresh doesn't close what someone is reading
const row = (b, title, line, when, amount, ...more) => el("li", {},
  el("details", { open: expanded.has(b.id), ontoggle: (e) => (e.target.open ? expanded.add(b.id) : expanded.delete(b.id)) },
    el("summary", {}, faces(b), el("span", { class: "title" }, title), chips(amount), el("span", { class: "quiet" }, line), el("span", { class: "quiet time" }, when)), el("div", { class: "more" }, more)));

/** Everything between you and one other person that still needs an answer. */
function pending() {
  const mine = (b) => [b.from.id, b.to.id].includes(data.me);
  const item = (who, title, line, ...buttons) => el("li", { class: buttons.length < 2 ? "sent" : null }, face(who), el("div", {}, el("strong", {}, title), el("span", { class: "quiet" }, line)), el("div", { class: "acts" }, buttons));
  const no = (label, id, what) => el("button", { class: "btn plain small", onclick: () => answer(id, what) }, label), yes = (label, id, what) => el("button", { class: "btn small", onclick: () => answer(id, what) }, label);
  return [
    ...data.waiting.map((b) => item(b.from, even(b) ? `${b.from.name} wagers you ${tokens(b.amount)}` : `${b.from.name} wagers ${fmt(b.amount)} tokens to your ${fmt(b.toAmount)}`, deal(b), yes("Accept", b.id, "accept"), no("Decline", b.id, "decline"))),
    ...data.open.filter((b) => mine(b) && b.cancelBy && b.cancelBy !== data.me).map((b) => { const who = b.cancelBy === b.from.id ? b.from : b.to; return item(who, `${who.name} wants to cancel your wager`, `${stakes(b)}${even(b) ? " tokens" : ""}. ${deal(b)}`, yes("Agree", b.id, "cancel"), no("Keep it", b.id, "keep")); }),
    ...data.sent.map((b) => item(b.to, even(b) ? `You wagered ${b.to.name} ${tokens(b.amount)}` : `You wagered ${fmt(b.amount)} tokens to ${b.to.name}’s ${fmt(b.toAmount)}`, `${deal(b)} ${b.status === "declined" ? "Declined." : "Waiting."}`,
      ...(b.status === "declined" ? [] : [no("Take back", b.id, "cancel")]))),
  ];
}
function active(b) {
  const today = data.rules.today, started = today >= b.since;
  const when = !started ? `starts ${short(b.since)}` : today < b.end ? `${plural(daysBetween(today, b.end), "day")} left` : `ends at ${ending(b)}`;
  return row(b, names(b, b.ahead), started ? brief(b) : b.text, when, stakes(b),
    started && table(b, b.ahead), picks(b), !even(b) && el("p", {}, `${b.from.name} risks ${fmt(b.amount)} to win ${fmt(b.toAmount)}. ${b.to.name} risks ${fmt(b.toAmount)} to win ${fmt(b.amount)}.`), el("p", {}, b.kind === "duel" ? deal(b) : dates(b)), started && el("p", {}, `Ends at ${ending(b)} Pacific on ${short(b.end)}. Only workouts on the site by then count.`),
    [b.from.id, b.to.id].includes(data.me) && (!b.cancelBy ? button("Cancel wager", b.id, "cancel", "Ask to cancel? The other person has to agree.")
      : b.cancelBy === data.me && el("div", { class: "acts" }, el("span", {}, "You asked to cancel."), button("Never mind", b.id, "keep"))));
}
function finished(b) {
  const [w, l] = b.winner === 1 ? [b.from, b.to] : [b.to, b.from], prize = b.winner === 1 ? b.toAmount : b.amount;
  return row(b, b.winner ? [el("strong", {}, w.name), el("span", { class: "dim" }, " beat "), el("strong", { class: "dim" }, l.name)] : [...names(b), el("span", { class: "dim" }, " tied")], brief(b, b.winner), dates(b), b.winner ? fmt(prize) : stakes(b),
    table(b, b.winner), el("p", {}, b.winner ? `${w.name} won ${tokens(prize)} from ${l.name}.` : "Nobody won any tokens."), picks(b), el("p", {}, b.kind === "duel" ? deal(b) : dates(b) + "."));
}
function draw() {
  const { me } = data, wait = pending();
  $("#pending").hidden = !wait.length; $("#pending").replaceChildren(...wait);
  // Nothing to switch between until a wager has finished
  if (!data.done.length) view = "open";
  $("#views").hidden = !data.done.length;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  for (const id of ["open", "done", "rank"]) $("#" + id).hidden = id !== view;
  $("#open").replaceChildren(...(data.open.length ? data.open.map(active) : [el("li", { class: "quiet" }, data.done.length ? "No active wagers" : "No wagers yet")]));
  $("#done").replaceChildren(...data.done.map(finished));
  $("#rank").replaceChildren(...data.ranking.map((p) => el("li", {}, face(p), el("strong", {}, p.name), el("span", { class: "num" }, (p.net > 0 ? "+" : p.net < 0 ? "−" : "") + fmt(Math.abs(p.net))))));

  $("#banned").hidden = !data.banned;
  $("#plus").hidden = !me || data.banned || !data.periods.length;
  const alone = data.people.filter((p) => !p.banned).length < 2;
  $("#alone").hidden = !alone; $("#new").classList.toggle("alone", alone);
  const roster = data.people.map((p) => p.id + p.name + p.banned).join();
  if ($("#to").dataset.roster !== roster) {
    const keep = ["to", ...WHO].map((id) => [id, $("#" + id).value]), option = (p) => el("option", { value: p.id }, p.id === me ? "Me" : p.name);
    const all = [...data.people.filter((p) => p.id === me), ...data.people.filter((p) => p.id !== me)];
    $("#to").replaceChildren(el("option", { value: "" }, "Pick one"), ...all.filter((p) => p.id !== me && !p.banned).map(option));
    for (const id of WHO) $("#" + id).replaceChildren(el("option", { value: "" }, "Pick one"), ...all.map(option));
    for (const [id, was] of keep) $("#" + id).value = was;
    if (!$("#race").options.length) $("#race").append(...data.races.map((x) => el("option", { value: x.key }, x.label)));
    $("#to").dataset.roster = roster; shape();
  }
}
const WHO = ["pick", "rival", "third"];
let kind = "duel", matched = false, odds = false; // matched: they chose who it's about, so stop filling it in. odds: same for the other stake
const setOptions = (id, sig, make, fallback) => {
  const s = $("#" + id), was = s.value;
  if (s.dataset.sig === sig) return;
  s.dataset.sig = sig; s.replaceChildren(...make());
  s.value = was; if (!s.value) s.value = fallback;
};
/** Shows the boxes this kind of wager needs. Hidden ones are switched off, so they can't block Send. */
function shape() {
  const race = data.races.find((x) => x.key === $("#race").value) ?? data.races[0];
  for (const b of document.querySelectorAll("[data-kind]")) b.setAttribute("aria-pressed", String(b.dataset.kind === kind));
  const show = (node, on) => { node.hidden = !on; for (const f of node.matches("select, input") ? [node] : node.querySelectorAll("select, input")) f.disabled = !on; };
  for (const n of document.querySelectorAll("#form [data-for]")) show(n, n.dataset.for.split(" ").includes(kind));

  setOptions("period", data.periods.map((p) => p.key).join(), () => data.periods.map((p) => el("option", { value: p.key }, `${p.name}: ${span(p.since, p.end)}`)), "month");
  setOptions("metric", "all", () => ["Main", "Fun"].map((g) => el("optgroup", { label: g }, data.metrics.filter((m) => m.group === g).map((m) => el("option", { value: m.key }, m.label)))), "points");

  const need = kind === "duel" ? 2 : kind === "goal" ? 1 : race.need;
  WHO.forEach((id, i) => { show($("#" + id), i < need); const label = kind === "race" && race.ordered ? nth(i + 1) : "Pick one"; $("#" + id).options[0].textContent = label; $("#" + id).setAttribute("aria-label", label); });
  $("#who").className = "who " + (kind === "duel" ? "beats" : "n" + need);
  $("#whotitle").textContent = kind === "duel" ? "Who wins?" : need === 1 ? "Who" : race.ordered ? "In order" : "Any order";
  $("#metriclabel").textContent = kind === "goal" ? "What" : "Compare";
  if (!matched) { $("#pick").value = kind === "duel" ? data.me : ""; $("#rival").value = kind === "duel" ? $("#to").value : ""; $("#third").value = ""; }
  if (!odds) $("#toAmount").value = $("#amount").value;
  const them = $("#to").value ? $("#to").selectedOptions[0].textContent : "They", mine = +$("#amount").value, theirs = +$("#toAmount").value;
  $("#stakelabel").textContent = $("#to").value ? `${them} risks` : "They risk";
  $("#payoff").textContent = mine > 0 && theirs > 0 && mine !== theirs ? `If you’re right you win ${fmt(theirs)}. If not, you lose ${fmt(mine)}.` : "";
}
for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => { view = b.dataset.view; draw(); };
for (const b of document.querySelectorAll("[data-kind]")) b.onclick = () => { kind = b.dataset.kind; matched = false; if (kind === "race") $("#period").value = "month"; say($("#msg"), ""); shape(); };
$("#plus").onclick = () => $("#new").showModal();
$("#close").onclick = () => $("#new").close();
$("#new").onclick = (e) => { if (e.target === $("#new")) $("#new").close(); }; // a tap outside the form. Braces matter: returning false would block Send
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true;
  const v = (id) => $("#" + id).value;
  try {
    await api("bets", { method: "POST", body: { kind, to: v("to"), pick: v("pick"), rival: v("rival"), third: v("third"), race: v("race"), target: v("target"), flip: !!v("flip"), metric: v("metric"), period: v("period"), amount: v("amount"), toAmount: v("toAmount") } });
    for (const id of ["to", "amount", "toAmount", "target", "flip"]) $("#" + id).value = ""; matched = odds = false; shape();
    $("#new").close(); await load(); scrollTo(0, 0);
  } catch (err) { say($("#msg"), err.message, true); }
  $("#go").disabled = false;
};
$("#form").oninput = (e) => { if (WHO.includes(e.target.id)) matched = true; if (e.target.id === "toAmount") odds = !!e.target.value; if (e.target.id !== "toAmount" || odds) shape(); say($("#msg"), ""); };
async function load() {
  try { await live("bets", (d) => { data = d; draw(); $("#problem").hidden = true; }); if (data.catchingUp) setTimeout(load, 700); }
  catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
}
document.addEventListener("visibilitychange", () => !document.hidden && load());
setInterval(() => !document.hidden && load(), 60000);
load();
