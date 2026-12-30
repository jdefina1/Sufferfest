import { $, api, logIn, say, sendLink } from "./common.js";
import { estimate, maxLooksRight, watchSteps, zoneRows } from "./heart.js";
const code = new URLSearchParams(location.search).get("code");
if (code) { $("#code").value = code; $("#codebox").hidden = true; }
const { rules } = await api("rules").catch(() => ({}));

const typed = new Set(); // numbers they entered themselves, which an estimate never replaces
/** Their five zones as [from, to], worked out the way the server does, or null until both numbers make sense. */
function zones() {
  const max = +$("#hr_max").value, rest = +$("#hr_rest").value;
  if (!rules || !(max >= 120 && max <= 230 && rest >= 30 && rest <= 100)) return null;
  const from = [rules.zone2From, rules.zone3From, rules.zone4From, rules.zone5From].map((x) => Math.round(rules.zoneMethod === "max" ? max * x : rest + (max - rest) * x));
  return [null, ...from].map((low, i) => [low, i < 4 ? from[i] - 1 : null]);
}
function showZones() {
  const z = zones();
  $("#meter").classList.toggle("on", !!z);
  document.querySelectorAll("#meter b").forEach((b, i) => { b.textContent = !z ? "" : i ? `${z[i][0]}+` : `<${z[1][0]}`; });
}
function fillIn() {
  const age = +$("#age").value, sex = $("#sex").value, fitness = $("#fitness").value;
  const guess = age >= 13 && age <= 99 && sex && fitness ? estimate({ age, sex, fitness }) : null;
  for (const id of ["hr_rest", "hr_max"]) if (!typed.has(id)) $("#" + id).value = guess?.[id] ?? "";
  $("#guess").textContent = !guess ? "" : `Filled in above: ${$("#hr_rest").value} resting, ${$("#hr_max").value} max.`;
}
$("#form").addEventListener("input", (e) => {
  const { id, name, value } = e.target;
  if (id === "hr_rest" || id === "hr_max") value ? typed.add(id) : typed.delete(id);
  if (["age", "sex", "fitness"].includes(id)) fillIn();
  if (name === "watch") { $("#pickfirst").hidden = true; for (const n of document.querySelectorAll("[data-watch]")) n.hidden = n.dataset.watch !== value; }
  showZones();
});
const toggleCalc = (open) => {
  $("#calc").hidden = !open; $("#dunno").setAttribute("aria-expanded", String(open));
  if (open) $("#age").focus();
};
$("#dunno").onclick = () => toggleCalc($("#calc").hidden);
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  if (!maxLooksRight(+$("#hr_max").value, {
    again: () => $("#form").requestSubmit(),
    estimate: () => { typed.delete("hr_max"); $("#hr_max").value = ""; showZones(); toggleCalc(true); fillIn(); },
  })) return;
  $("#go").disabled = true; say($("#msg"), "Joining");
  try {
    const { rules } = await api("rules");
    const name = $("#name").value.trim();
    const { token } = await api("join", { method: "POST", body: { code: $("#code").value, name, hr_max: $("#hr_max").value, hr_rest: $("#hr_rest").value, watch: $("[name=watch]:checked").value, accept: $("#accept").checked ? rules.termsVersion : null } });
    logIn(token);
    $("#hi").textContent = `You’re in, ${name}`;
    const z = zones(), hr = { hr_max: +$("#hr_max").value, hr_rest: +$("#hr_rest").value };
    if (z) { $("#zones5").replaceChildren(...zoneRows(z)); $("#watchsteps").replaceChildren(watchSteps($("[name=watch]:checked").value, z, hr)); }
    $("#send").onclick = (e) => sendLink(token, e.target);
    $("#joining").hidden = true; $("#joined").hidden = false;
    scrollTo(0, 0); $("#hi").focus();
  } catch (err) {
    if (err.status === 403) $("#codebox").hidden = false; // the invite link had a wrong code
    say($("#msg"), err.message, true); $("#go").disabled = false;
  }
};
