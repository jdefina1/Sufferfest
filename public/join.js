import { $, api, say } from "./common.js";
import { heartHelp } from "./heart.js";
const code = new URLSearchParams(location.search).get("code");
if (code) $("#code").value = code;
const { rules } = await api("rules").catch(() => ({}));
function showZones() {
  const max = +$("#hr_max").value, rest = +$("#hr_rest").value;
  const ok = rules && max >= 120 && max <= 230 && rest >= 30 && rest <= 100;
  const at = (x) => Math.round(rules.zoneMethod === "max" ? max * x : rest + (max - rest) * x);
  $("#zones").textContent = ok ? `Your zone 2 will be ${at(rules.zone2From)} to ${at(rules.zone3From) - 1} bpm, and zone 3+ starts at ${at(rules.zone3From)}.` : "";
}
$("#hr_max").oninput = $("#hr_rest").oninput = showZones;
$("#hearthelp").append(heartHelp((r) => {
  $("#hr_max").value = r.hr_max; $("#hr_rest").value = r.hr_rest;
  showZones();
  $("#help").open = false;
  $("#hr_max").scrollIntoView({ block: "center" });
}));
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true; say($("#msg"), "Joining");
  try {
    const { rules } = await api("rules");
    const { token } = await api("join", { method: "POST", body: { code: $("#code").value, name: $("#name").value, hr_max: $("#hr_max").value, hr_rest: $("#hr_rest").value, accept: $("#accept").checked ? rules.termsVersion : null } });
    location.href = "/add#" + token;
  } catch (err) { say($("#msg"), err.message, true); $("#go").disabled = false; }
};
