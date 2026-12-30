import { $, api, live, avatar, copy, loginLink, logOut, niceDate, say, sendLink, showMe, squarePhoto, token } from "./common.js";
import { heartHelp, maxLooksRight, watchSteps, zoneRows } from "./heart.js";
const auth = token();
let data;
const changed = (id) => $(id).value !== $(id).dataset.saved;
/** Fills a box with what's saved, unless they are in the middle of changing it. */
function fill(id, value) { if ($(id).dataset.saved === undefined || !changed(id)) $(id).value = value; $(id).dataset.saved = value; }

function draw() {
  const { player: p, rules: r } = data;
  $("#photo").replaceChildren(avatar(p)); showMe(p);
  $("#picklabel").textContent = p.photo ? "Change photo" : "Add a photo"; $("#nophoto").hidden = !p.photo;
  fill("#name", p.name); fill("#goal", p.goal || "");
  $("#zones5").replaceChildren(...zoneRows(data.zones));
  $("#heartsub").textContent = `Resting ${p.hr_rest}, max ${p.hr_max}${data.canEditHeartRates ? `. Locks ${niceDate(r.start, { month: "long", day: "numeric" })}` : ". Locked"}`;
  $("#hr").hidden = !data.canEditHeartRates; $("#hrlocked").hidden = data.canEditHeartRates;
  $("#lockrest").textContent = `${p.hr_rest} bpm`; $("#lockmax").textContent = `${p.hr_max} bpm`;
  fill("#hr_max", String(p.hr_max)); fill("#hr_rest", String(p.hr_rest));
  $("#watch").value = p.watch; $("#watchsteps").replaceChildren(watchSteps(p.watch, data.zones, p));
  $("#link").value = loginLink(auth);
}
$("#findhelp").append(heartHelp());
async function load() {
  try { await live("me", (d) => { data = d; draw(); $("#app").hidden = false; $("#problem").hidden = true; }); }
  catch (e) { $("#problem").textContent = e.message; $("#problem").hidden = false; }
}
/** Saves something, says how it went, and shows what's now on record. */
async function save(path, body, msg, done, ids = []) {
  try { await api(path, { method: "POST", auth, body }); for (const id of ids) $(id).dataset.saved = $(id).value; say($(msg), done); await load(); }
  catch (err) { say($(msg), err.message, true); }
}
$("#about").onsubmit = (e) => { e.preventDefault(); save("profile", { name: $("#name").value, goal: $("#goal").value }, "#aboutmsg", "Saved.", ["#name", "#goal"]); };
$("#hr").onsubmit = (e) => {
  e.preventDefault(); say($("#hrmsg"), "");
  if (!maxLooksRight(+$("#hr_max").value, { again: () => $("#hr").requestSubmit(), estimate: () => { $("#hr_max").value = ""; $("#find").open = $("#guess").open = true; $("#guess").scrollIntoView({ block: "center" }); } })) return;
  save("me", { hr_max: $("#hr_max").value, hr_rest: $("#hr_rest").value }, "#hrmsg", "Saved.", ["#hr_max", "#hr_rest"]);
};
$("#watch").onchange = (e) => save("watch", { watch: e.target.value }, "#watchmsg", "Saved.");
$("#pick").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  say($("#photomsg"), "Saving");
  try { await save("photo", { photo: await squarePhoto(file) }, "#photomsg", ""); }
  catch (err) { say($("#photomsg"), err.message, true); }
  e.target.value = "";
};
$("#nophoto").onclick = () => confirm("Remove your photo?") && save("photo", { photo: null }, "#photomsg", "");
$("#copylink").onclick = (e) => copy($("#link").value, e.target);
$("#send").onclick = (e) => sendLink(auth, e.target);
$("#logout").onclick = () => confirm("Log out? You’ll need your link to get back in.") && logOut();
document.addEventListener("visibilitychange", () => !document.hidden && load());
load();
