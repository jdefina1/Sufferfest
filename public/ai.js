// The prompt people copy into their own AI, and the reader for what it sends back.
// It asks for all five zones. Zones 3 to 5 score the same, so the form gets them added up, and the split is only kept as data.
export function buildPrompt({ thresholds: t, zones, rules: r }) {
  return `I'm logging a workout for a fitness competition. I've attached one or more screenshots from my watch or fitness app that show my heart rate over time. Work out how many minutes I spent in each zone.

My zones, for this competition only:
- Below ${t.zone2} bpm: zone 1
- ${t.zone2} to ${t.zone3 - 1} bpm: zone 2
- ${t.zone3} to ${zones[2][1]} bpm: zone 3
- ${zones[3][0]} to ${zones[3][1]} bpm: zone 4
- ${zones[4][0]} bpm and up: zone 5

How to read it:
- Use the numbers on the chart's axes. Go through the workout in short, even steps, estimate the average heart rate in each step, and add up the time in each zone.
- Ignore the zones my app shows, unless their bpm ranges match mine exactly.
- Leave out pauses and anything after the workout ended.
- If a stretch sits right on a line, count it in the lower zone.
- If I was never in a zone, put 0 for it. That is a normal answer for lifting, Pilates or yoga.
- The five zones together can't be longer than the workout. Round to whole minutes.
- Don't guess. If you can't see a heart rate chart with readable numbers, say so and tell me which screenshot to take instead. If one detail is missing, write "unknown" for it.

Today is ${r.today}. My friends can audit this, so accuracy matters more than a high score.

First, tell me in two or three sentences how you read the chart. Then end with exactly this block, filled in:

SUFFERFEST ENTRY
date: YYYY-MM-DD
start: HH:MM (24-hour)
activity: one of ${Object.values(r.kinds).join(", ")}
duration: whole minutes
zone1: whole minutes
zone2: whole minutes
zone3: whole minutes, not counting zones 4 and 5
zone4: whole minutes
zone5: whole minutes
confidence: high, medium or low
END`;
}

/** Returns whatever fields it can find, or null if the text isn't an entry. */
export function parsePasted(text, kinds) {
  const found = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const m = /^(date|start|activity|duration|zone ?[1245]|zone ?3\+?|confidence)\s*:\s*(.+)$/i.exec(raw.replace(/[*_`>#]/g, "").replace(/^\s*[-•]\s*/, "").trim());
    if (m) found[m[1].toLowerCase().replace(/ /g, "")] = m[2].trim();
  }
  const out = {};
  const num = (v) => { const m = /^\D{0,3}(\d+(?:\.\d+)?)/.exec(v || ""); return m ? Math.round(+m[1]) : null; };
  const date = /\d{4}-\d\d-\d\d/.exec(found.date || "");
  if (date) out.date = date[0];
  const time = /(\d{1,2}):(\d\d)\s*([ap])?/i.exec(found.start || "");
  if (time) {
    let h = +time[1];
    if (time[3]) h = (h % 12) + (time[3].toLowerCase() === "p" ? 12 : 0);
    if (h < 24) out.start = `${String(h).padStart(2, "0")}:${time[2]}`;
  }
  const said = (found.activity || "").toLowerCase();
  const kind = Object.keys(kinds).find((k) => said === k || said === kinds[k].toLowerCase());
  if (kind) out.kind = kind;
  for (const [from, to] of [["duration", "minutes"], ["zone2", "z2"]]) {
    const n = num(found[from]);
    if (n != null) out[to] = n;
  }
  // z3 is everything from zone 3 up. An answer to the older prompt gives that as one number, with no zone 4 or 5.
  const total = num(found["zone3+"]), hard = ["zone3", "zone4", "zone5"].map((k) => num(found[k]));
  if (total != null) out.z3 = total;
  else if (found.zone4 == null && found.zone5 == null) { if (hard[0] != null) out.z3 = hard[0]; }
  else if (hard.every((n) => n != null)) {
    out.z3 = hard[0] + hard[1] + hard[2];
    out.zones = [num(found.zone1), num(found.zone2), ...hard];
  }
  const sure = /high|medium|low/i.exec(found.confidence || "");
  if (sure) out.confidence = sure[0].toLowerCase();
  return Object.keys(out).filter((k) => k !== "confidence" && k !== "zones").length >= 2 ? out : null;
}
