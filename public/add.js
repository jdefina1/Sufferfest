import { $, api, el, logOut, niceDate, plural, say, token, workoutItem } from "./common.js";
import { buildPrompt, parsePasted } from "./ai.js";
const auth = token();
const link = `${location.origin}/add#${auth}`;
let data, chosen = false, fromAI = null;

async function copy(text, button) {
  const label = (button.dataset.label ||= button.textContent);
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; setTimeout(() => (button.textContent = label), 2000); }
  catch { prompt("Copy this:", text); }
}
function tab(name) {
  for (const t of ["sync", "manual"]) { $("#p-" + t).hidden = t !== name; $("#t-" + t).setAttribute("aria-selected", String(t === name)); }
}
for (const t of ["sync", "manual"]) $("#t-" + t).onclick = () => { chosen = true; tab(t); };

function draw() {
  const d = data, r = d.rules;
  $("#hello").textContent = `${d.player.name}, ${plural(d.total, "point")}`;
  $("#zones").textContent = `Zone 2 is ${d.thresholds.zone2} to ${d.thresholds.zone3 - 1} bpm. Zone 3 and up starts at ${d.thresholds.zone3}. That’s based on a max of ${d.player.hr_max} and a resting rate of ${d.player.hr_rest}.${d.canEditHeartRates ? "" : " These are locked for the month. Ask the organizer if they’re wrong."}`;
  $("#hr").hidden = !d.canEditHeartRates;
  if (!$("#hr").contains(document.activeElement)) { $("#hr_max").value = d.player.hr_max; $("#hr_rest").value = d.player.hr_rest; }
  $("#linkpanel").hidden = d.workouts.length > 0; $("#linkfoot").hidden = !d.workouts.length;

  $("#rg-url").value = d.rungap.url; $("#rg-key").value = d.rungap.passkey;
  const last = d.rungap.log[0], good = d.rungap.log.find((l) => l.ok), at = (l) => new Date(l.at * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  $("#syncstate").textContent = !last ? "Nothing received from RunGap yet." : last.ok ? `Connected. Last received: ${last.note}, ${at(last)}.` : `The last upload didn’t work, ${at(last)}. ${last.note}`;
  $("#syncstate").classList.toggle("bad", !!last && !last.ok);
  $("#syncdetail").hidden = !d.rungap.detail && !last;
  if (!chosen) tab(good ? "manual" : "sync");

  $("#prompt").textContent = buildPrompt(d);
  if (!$("#mkind").options.length) $("#mkind").append(el("option", { value: "" }, "Pick one"), ...Object.entries(r.kinds).map(([k, v]) => el("option", { value: k }, v)));
  $("#mdate").max = r.today; $("#mdate").value ||= r.today;
  worth();

  const before = r.today < r.start;
  $("#summary").textContent = !d.workouts.length ? "Nothing here yet. Add a recent workout to test your setup."
    : before ? `It works. Points start on ${niceDate(r.start, { month: "long", day: "numeric" })}, so these are only a test. Everyone can see them in the feed under Pre-period.` : "Newest first. If an activity type is wrong, fix it here. The change is shown on the leaderboard.";
  $("#log").replaceChildren(...d.workouts.map((w) => workoutItem(w, r, { extra: el("span", {},
    !w.voided && (w.manual
      ? el("button", { class: "textbtn", onclick: () => confirm("Remove this workout?") && change("manual/delete", { id: w.id }) }, "Remove")
      : el("select", { "aria-label": `Activity type for ${w.type} on ${w.date}`, onchange: (e) => change("kind", { id: w.id, kind: e.target.value }) },
          Object.entries(r.kinds).map(([k, v]) => el("option", { value: k, selected: k === w.kind }, v))))) })));
}
async function change(path, body) {
  try { await api(path, { method: "POST", auth, body }); } catch (e) { alert(e.message); }
  load();
}
async function load() {
  try { data = await api("me", { auth }); draw(); $("#app").hidden = false; $("#problem").hidden = true; }
  catch (e) {
    if (!data) $("#hello").textContent = "";
    $("#problem").textContent = e.message; $("#problem").hidden = false;
  }
}

// Manual entry
const isFlat = () => data?.rules.flatStrength && $("#mkind").value === "strength";
function worth() {
  if (!data) return;
  const r = data.rules, n = (id) => Math.max(0, +$(id).value || 0);
  $("#zonebox").hidden = !!isFlat();
  const pts = isFlat() ? Math.min(n("#mmin"), r.flatStrengthMinutes) : n("#m2") * r.pointsPerMinute.zone2 + n("#m3") * r.pointsPerMinute.zone3;
  $("#worth").textContent = pts ? `Worth ${plural(pts, "point")}, before the daily cap.` : "";
}
$("#manual").oninput = (e) => { if (fromAI && e.target.id !== "mproof") fromAI.edited = true; worth(); };
$("#copyprompt").onclick = (e) => copy(buildPrompt(data), e.target);
$("#paste").oninput = () => {
  const text = $("#paste").value.trim();
  if (!text) { fromAI = null; return say($("#pastemsg"), ""); }
  const got = parsePasted(text, data.rules.kinds);
  if (!got) { fromAI = null; return say($("#pastemsg"), "There’s no entry in that. Copy the AI’s whole answer, down to END. If it couldn’t read the chart, try a clearer screenshot.", true); }
  const map = { kind: "#mkind", date: "#mdate", start: "#mstart", minutes: "#mmin", z2: "#m2", z3: "#m3" };
  const missing = [];
  for (const [k, sel] of Object.entries(map)) {
    $(sel).value = got[k] ?? "";
    if (got[k] == null && !(got.kind === "strength" && /z\d/.test(k))) missing.push($(`label[for="${sel.slice(1)}"]`).firstChild.textContent.trim().toLowerCase());
  }
  fromAI = { confidence: got.confidence, edited: false };
  worth();
  say($("#pastemsg"), missing.length ? `Filled in below, except ${missing.join(", ")}. Add ${missing.length === 1 ? "that" : "those"} yourself.` : "Filled in below. Check it against your screenshot.");
};
/** Shrinks the screenshot and drops its hidden data, such as location. */
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error("That screenshot couldn’t be read. Try a different one."); });
  for (const [side, q] of [[1600, 0.8], [1200, 0.7], [900, 0.6]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", q).split(",")[1];
    if (out.length < 600 * 1024) return out;
  }
  throw new Error("That screenshot is too big. Crop it and try again.");
}
$("#manual").onsubmit = async (e) => {
  e.preventDefault();
  $("#addbtn").disabled = true; say($("#manmsg"), "Adding");
  try {
    const date = $("#mdate").value, start = $("#mstart").value, file = $("#mproof").files[0];
    await api("manual", { method: "POST", auth, body: {
      kind: $("#mkind").value, date, start, start_ts: new Date(`${date}T${start}`).getTime() / 1000,
      minutes: $("#mmin").value, z2: isFlat() ? 0 : $("#m2").value, z3: isFlat() ? 0 : $("#m3").value,
      ai: !!fromAI, confidence: fromAI?.confidence, edited: fromAI?.edited, proof: file ? await shrink(file) : null,
    } });
    e.target.reset(); $("#paste").value = ""; say($("#pastemsg"), ""); fromAI = null;
    await load(); say($("#manmsg"), "Added. It’s in your list below.");
  } catch (err) { say($("#manmsg"), err.message, true); }
  $("#addbtn").disabled = false;
};

$("#logout").onclick = () => confirm("Log out? You’ll need your personal link to get back in, so copy it first.") && logOut();

// Sync
$("#copydetail").onclick = (e) => copy(`RunGap uploads for ${data.player.name}\n${data.rungap.log.map((l) => `${new Date(l.at * 1000).toISOString()} ${l.ok ? "OK" : "FAILED"}: ${l.note}`).join("\n")}\nLast delivery: ${JSON.stringify(data.rungap.detail)}`, e.target);
for (const b of document.querySelectorAll(".copy")) b.onclick = () => copy($("#" + b.dataset.from).value, b);
for (const b of document.querySelectorAll(".copylink")) b.onclick = () => copy(link, b);
$("#file").onchange = async (e) => {
  const done = [], failed = [];
  for (const f of [...e.target.files]) {
    say($("#filemsg"), `Reading ${f.name}`);
    try { const r = await api("ingest/file", { method: "POST", auth, raw: f }); done.push(`${r.type} on ${niceDate(r.date)}: ${r.z2} min zone 2, ${r.z3} min zone 3+.`); }
    catch (err) { failed.push(`${f.name}: ${err.message}`); }
  }
  say($("#filemsg"), [...done, ...failed].join(" "), failed.length > 0);
  e.target.value = ""; load();
};
$("#hae").href = "com.HealthExport://automation?" + Object.entries({
  url: location.origin + "/api/ingest/health", name: "SUFFERFEST 2027", datatype: "workouts", format: "json", exportversion: "v2",
  includeroutes: "false", includeworkoutmetadata: "true", workoutsmetadatainterval: "minutes",
  period: "previous7days", syncinterval: "hours", syncquantity: "1", enabled: "true",
  notifyonupdate: "false", notifywhenrun: "false", headers: `Authorization,Bearer ${auth}`,
}).map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%2C/g, ",")}`).join("&");
$("#hr").onsubmit = async (e) => {
  e.preventDefault();
  try { await api("me", { method: "POST", auth, body: { hr_max: $("#hr_max").value, hr_rest: $("#hr_rest").value } }); say($("#hrmsg"), "Saved."); load(); }
  catch (err) { say($("#hrmsg"), err.message, true); }
};
document.addEventListener("visibilitychange", () => !document.hidden && load());
load();
