import { $, api, copy, el, fmt, logOut, niceDate, plural, say, sendLink, token, workoutItem } from "./common.js";
import { buildPrompt, parsePasted } from "./ai.js";
const auth = token();
let data, typing = false, fromAI = null;

function draw() {
  const d = data, r = d.rules;
  $("#hello").textContent = `${d.player.name}, ${fmt(d.total)} points`;
  $("#z2").textContent = `${d.thresholds.zone2} to ${d.thresholds.zone3 - 1} bpm`; $("#z3").textContent = `${d.thresholds.zone3}+ bpm`;
  $("#heartsub").textContent = `Resting ${d.player.hr_rest}, max ${d.player.hr_max}${d.canEditHeartRates ? `. Locks ${niceDate(r.start, { month: "long", day: "numeric" })}` : ""}`;
  $("#minesub").textContent = d.workouts.length ? plural(d.workouts.length, "workout") : "Nothing yet";
  $("#hr").hidden = !d.canEditHeartRates;
  if (!$("#hr").contains(document.activeElement)) { $("#hr_max").value = d.player.hr_max; $("#hr_rest").value = d.player.hr_rest; }
  for (const n of document.querySelectorAll("[data-watch]")) n.hidden = n.dataset.watch !== d.player.watch;
  $("#watch").value = d.player.watch;
  $("#r2").textContent = `${d.thresholds.zone2} to ${d.thresholds.zone3 - 1} bpm`; $("#r3").textContent = `${d.thresholds.zone3}+ bpm`;

  $("#rg-url").value = d.rungap.url; $("#rg-key").value = d.rungap.passkey; $("#sc-url").value = d.shortcut.url;
  const last = d.rungap.log[0], at = (l) => new Date(l.at * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const synced = d.rungap.log.some((l) => l.ok), broken = !!last && !last.ok;
  $("#synctitle").textContent = synced ? "Sync" : "Set up sync";
  $("#syncsub").textContent = broken ? `Didn’t work, ${at(last)}. Tap to see why` : synced ? `On. Last synced ${at(last)}` : "$5 for 3 months, paid to RunGap, not us. Cancel any time. A few steps to set up, then your workouts post here automatically.";
  $("#syncsub").classList.toggle("bad", broken);
  $("#sync").classList.toggle("first", !synced); // stands out until it works
  $("#syncstate").textContent = broken ? last.note : "";
  $("#syncdetail").hidden = !broken;

  if (!$("#mkind").options.length) $("#mkind").append(el("option", { value: "" }, "Pick one"), ...Object.entries(r.kinds).map(([k, v]) => el("option", { value: k }, v)));
  $("#mdate").max = r.today; if (!fromAI) $("#mdate").value ||= r.today;
  worth();

  $("#log").replaceChildren(...(!d.workouts.length ? [el("li", { class: "quiet" }, "Nothing yet")] : []), ...d.workouts.map((w) => workoutItem(w, r, { extra: el("span", {},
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
  const picked = !!$("#mkind").value, show = picked && (isFlat() || typing || !!fromAI);
  $("#chart").hidden = !picked || isFlat() || typing;
  $("#typeit").hidden = !!fromAI;
  $("#fields").hidden = $("#fields").disabled = !show; // disabled, so a hidden box can't block the button
  $("#zonebox").hidden = !!isFlat();
  const pts = isFlat() ? Math.min(n("#mmin"), r.flatStrengthMinutes) : n("#m2") * r.pointsPerMinute.zone2 + n("#m3") * r.pointsPerMinute.zone3;
  $("#worth").textContent = pts ? `${fmt(pts)} points` : "";
}
$("#manual").oninput = (e) => { if (e.target.id === "mkind") say($("#manmsg"), ""); if (e.target.id === "paste") return; if (fromAI && !["mproof", "mkind"].includes(e.target.id)) fromAI.edited = true; worth(); };
$("#typeit").onclick = () => { typing = true; worth(); $("#mstart").focus(); };
$("#copyprompt").onclick = (e) => copy(buildPrompt(data), e.target);
$("#paste").oninput = () => {
  const text = $("#paste").value.trim();
  if (!text) { fromAI = null; worth(); return say($("#pastemsg"), ""); }
  const got = parsePasted(text, data.rules.kinds);
  if (!got) { fromAI = null; worth(); return say($("#pastemsg"), "Couldn’t read that. Paste the AI’s whole answer.", true); }
  const map = { date: "#mdate", start: "#mstart", minutes: "#mmin", z2: "#m2", z3: "#m3" };
  const missing = [];
  for (const [k, sel] of Object.entries(map)) {
    $(sel).value = got[k] ?? "";
    if (got[k] == null) missing.push($(`label[for="${sel.slice(1)}"]`).firstChild.textContent.trim().toLowerCase());
  }
  fromAI = { confidence: got.confidence, edited: false };
  worth();
  say($("#pastemsg"), missing.length ? `Filled in. Still needs ${missing.join(", ")}.` : "Filled in. Check it against your chart.");
};
/** Shrinks the screenshot and drops its hidden data, such as location. */
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error("Couldn’t read that image."); });
  for (const [side, q] of [[1600, 0.8], [1200, 0.7], [900, 0.6]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", q).split(",")[1];
    if (out.length < 600 * 1024) return out;
  }
  throw new Error("That image is too big.");
}
$("#manual").onsubmit = async (e) => {
  e.preventDefault();
  $("#addbtn").disabled = true; say($("#manmsg"), "Adding");
  try {
    const date = $("#mdate").value, start = $("#mstart").value, file = $("#mproof").files[0];
    const { id } = await api("manual", { method: "POST", auth, body: {
      kind: $("#mkind").value, date, start, start_ts: new Date(`${date}T${start}`).getTime() / 1000,
      minutes: $("#mmin").value, z2: isFlat() ? 0 : $("#m2").value, z3: isFlat() ? 0 : $("#m3").value,
      ai: !!fromAI, confidence: fromAI?.confidence, edited: fromAI?.edited, proof: file ? await shrink(file) : null,
    } });
    e.target.reset(); say($("#pastemsg"), ""); fromAI = null; typing = false;
    await load(); await celebrate(id);
  } catch (err) { say($("#manmsg"), err.message, true); }
  $("#addbtn").disabled = false;
};

const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
/** What they just earned and where it puts them. */
async function celebrate(id) {
  const w = data.workouts.find((x) => x.id === id), r = data.rules, points = `+${fmt(w?.points || 0)} points`;
  const go = (href, text) => el("a", { href }, text);
  say($("#manmsg"), "");
  if (!w || w.duplicate) return $("#manmsg").append("Already synced, so it only counts once.");
  if (!w.counted) return $("#manmsg").append(w.date < r.start ? `${points}, just for practice. Scoring starts ${niceDate(r.start, { month: "long", day: "numeric" })}. ` : "Added, but the contest is over. ", go("/feed", "See it in the feed"));
  const board = await api("board").catch(() => null), place = board && 1 + board.players.filter((p) => p.total > data.total).length;
  $("#manmsg").append(`${points}${place ? `, you’re ${nth(place)}` : ""}. `, go("/", "See the leaderboard"));
}

$("#logout").onclick = () => confirm("Log out? You’ll need your link to get back in.") && logOut();

// Sync
$("#copydetail").onclick = (e) => copy(`RunGap uploads for ${data.player.name}\n${data.rungap.log.map((l) => `${new Date(l.at * 1000).toISOString()} ${l.ok ? "OK" : "FAILED"}: ${l.note}`).join("\n")}\nLast delivery: ${JSON.stringify(data.rungap.detail)}`, e.target);
for (const b of document.querySelectorAll(".copy")) b.onclick = () => copy($("#" + b.dataset.from).value, b);
$("#send").onclick = (e) => sendLink(auth, e.target);
$("#watch").onchange = (e) => change("watch", { watch: e.target.value });
$("#file").onchange = async (e) => {
  const done = [], failed = [];
  for (const f of [...e.target.files]) {
    say($("#filemsg"), `Reading ${f.name}`);
    try { const r = await api("ingest/file", { method: "POST", auth, raw: f }); done.push(`${r.type} on ${niceDate(r.date)}: ${r.z3} min hard, ${r.z2} min moderate.`); }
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
