import { $, api, say } from "./common.js";
const code = new URLSearchParams(location.search).get("code");
if (code) $("#code").value = code;
$("#guess").onclick = () => { $("#agebox").hidden = false; $("#age").focus(); };
$("#age").oninput = () => { const a = +$("#age").value; if (a >= 13 && a <= 99) $("#hr_max").value = Math.round(208 - 0.7 * a); };
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  $("#go").disabled = true; say($("#msg"), "Joining");
  try {
    const { rules } = await api("rules");
    const { token } = await api("join", { method: "POST", body: { code: $("#code").value, name: $("#name").value, hr_max: $("#hr_max").value, hr_rest: $("#hr_rest").value, accept: $("#accept").checked ? rules.termsVersion : null } });
    location.href = "/add#" + token;
  } catch (err) { say($("#msg"), err.message, true); $("#go").disabled = false; }
};
