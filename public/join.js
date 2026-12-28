import { $, api, logIn, say, sendLink, zoneText } from "./common.js";
import { estimate } from "./heart.js";
const code = new URLSearchParams(location.search).get("code");
if (code) { $("#code").value = code; $("#codebox").hidden = true; }
const { rules } = await api("rules").catch(() => ({}));

let known = false; // true once they say they know their own numbers
function rates() {
  if (known) return { hr_max: +$("#hr_max").value, hr_rest: +$("#hr_rest").value };
  const age = +$("#age").value, sex = $("#sex").value, fitness = $("#fitness").value;
  return age >= 13 && age <= 99 && sex && fitness ? estimate({ age, sex, fitness }) : {};
}
function showZones() {
  const { hr_max: max, hr_rest: rest } = rates();
  const ok = rules && max >= 120 && max <= 230 && rest >= 30 && rest <= 100;
  const at = (x) => Math.round(rules.zoneMethod === "max" ? max * x : rest + (max - rest) * x);
  $("#zones").textContent = ok ? zoneText(at(rules.zone2From), at(rules.zone3From)) : "";
}
$("#form").addEventListener("input", showZones);
$("#swap").onclick = () => {
  const guess = rates();
  known = !known;
  $("#guess").hidden = $("#guess").disabled = known;
  $("#real").hidden = $("#real").disabled = !known;
  $("#swap").textContent = known ? "Estimate them for me" : "I know my heart rates";
  if (known && guess.hr_max && !$("#hr_max").value) { $("#hr_max").value = guess.hr_max; $("#hr_rest").value = guess.hr_rest; }
  showZones();
};
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true; say($("#msg"), "Joining");
  try {
    const { rules } = await api("rules");
    const name = $("#name").value.trim();
    const { token } = await api("join", { method: "POST", body: { code: $("#code").value, name, ...rates(), watch: $("[name=watch]:checked").value, accept: $("#accept").checked ? rules.termsVersion : null } });
    logIn(token);
    $("#hi").textContent = `You’re in, ${name}`;
    $("#send").onclick = (e) => sendLink(token, e.target);
    $("#joining").hidden = true; $("#joined").hidden = false;
    scrollTo(0, 0); $("#hi").focus();
  } catch (err) {
    if (err.status === 403) $("#codebox").hidden = false; // the invite link had a wrong code
    say($("#msg"), err.message, true); $("#go").disabled = false;
  }
};
