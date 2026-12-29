import test from "node:test";
import assert from "node:assert/strict";
import { makeFit } from "./make-fit.js";
import { RULES } from "../src/rules.js";
import { histogram, scorePlayer, thresholds } from "../src/scoring.js";
import { parseDate, parseHealthExport } from "../src/health.js";
import { kindFromFit, kindFromText, pickKind } from "../src/activity.js";
import { credentials, parseDelivery, signatureOk } from "../src/rungap.js";
import { parsePasted, buildPrompt } from "../public/ai.js";
import { createHmac } from "node:crypto";
import { openFit, parseFit } from "../src/fit.js";
import { deflateRawSync } from "node:zlib";

const rules = { ...RULES, start: "2027-01-01", end: "2027-01-31", zoneMethod: "reserve", flatStrength: false, extraWeekendDays: [] };
const me = { hr_max: 190, hr_rest: 50 }; // zone 2 from 134, zone 3 from 148
let n = 0;
const w = (date, hist, start = 1e6 * ++n, mins = 60) =>
  ({ ext_id: "x" + n, source: "rungap", kind: "run", local_date: date, start_ts: start, end_ts: start + mins * 60, hist });
const MON = "2027-01-04", SAT = "2027-01-09";

test("zones come from heart rate reserve", () => assert.deepEqual(thresholds(me, rules), { zone2: 134, zone3: 148 }));

test("1 point in zone 2, 2 points in zone 3 and up, 0 below", () => {
  const s = scorePlayer(me, [w(MON, { 133: 600, 134: 600, 147: 600, 148: 600, 185: 600 })], rules);
  assert.equal(s.total, 20 * 1 + 20 * 2);
});
test("weekday cap is 2 hours and keeps the best minutes", () => {
  const s = scorePlayer(me, [w(MON, { 140: 7200, 160: 3600 }, undefined, 180)], rules);
  assert.equal(s.total, 60 * 2 + 60);
  assert.equal(s.days[MON].capped, true);
});
test("weekend cap is 4 hours", () => {
  assert.equal(scorePlayer(me, [w(SAT, { 160: 5 * 3600 }, undefined, 300)], rules).total, 480);
});
test("the cap covers the whole day, not each workout", () => {
  assert.equal(scorePlayer(me, [w(MON, { 160: 5400 }), w(MON, { 160: 5400 })], rules).total, 240);
});
test("days outside the month don't count", () => {
  assert.equal(scorePlayer(me, [w("2026-12-31", { 160: 3600 }), w("2027-02-01", { 160: 3600 })], rules).total, 0);
});
test("the same session from two devices counts once; back-to-back sessions both count", () => {
  assert.equal(scorePlayer(me, [w(MON, { 160: 3600 }, 5e8), w(MON, { 160: 3500 }, 5e8 + 60)], rules).total, 120);
  assert.equal(scorePlayer(me, [w(MON, { 160: 1800 }, 5e8, 30), w(MON, { 160: 1800 }, 5e8 + 1800, 30)], rules).total, 120);
});
const lifting = { ...rules, flatStrength: true, flatStrengthMinutes: 30 };
const lift = (date, mins, extra = {}) => ({ ...w(date, { 160: mins * 60 }, undefined, mins), kind: "strength", ...extra });
test("weight training: 1 point a minute at any heart rate, 30 minutes a day", () => {
  assert.equal(scorePlayer(me, [lift(MON, 20)], lifting).total, 20);
  assert.equal(scorePlayer(me, [lift(MON, 75, { hist: {} })], lifting).total, 30);
  assert.equal(scorePlayer(me, [lift(MON, 25), lift(MON, 25)], lifting).total, 30);
  assert.equal(scorePlayer(me, [lift(MON, 60), w(MON, { 160: 1800 }, undefined, 30)], lifting).total, 30 + 60);
});
test("weight training rule applies to manual entries and corrected types", () => {
  const typed = lift(MON, 50, { source: "manual", manual_z2: 0, manual_z3: 0, hist: "{}" });
  assert.equal(scorePlayer(me, [typed], lifting).total, 30);
  assert.equal(scorePlayer(me, [{ ...w(MON, { 160: 3600 }), kind: "other", kind_override: "strength" }], lifting).total, 30);
});
test("a synced workout replaces the manual entry for it, even if the manual one claims more", () => {
  const synced = w(MON, { 140: 3600 }, 5e8), manual = { ...w(MON, "{}", 5e8), source: "manual", manual_z2: 0, manual_z3: 60 };
  const s = scorePlayer(me, [manual, synced], lifting);
  assert.equal(s.total, 60);
  assert.equal(s.days[MON].manual, false);
});
test("a lift can't be scored as something else through a second copy", () => {
  assert.equal(scorePlayer(me, [lift(MON, 60, { start_ts: 5e8, end_ts: 5e8 + 3600 }), w(MON, { 160: 3600 }, 5e8)], lifting).total, 30);
});
test("a voided workout scores nothing and frees up its twin", () => {
  const s = scorePlayer(me, [{ ...w(MON, { 160: 3600 }, 5e8), voided: "nope" }, w(MON, { 140: 3600 }, 5e8)], lifting);
  assert.equal(s.total, 60);
});
test("activity types from every naming style", () => {
  for (const [t, k] of [["Traditional Strength Training", "strength"], ["Functional Strength Training", "strength"], ["strength_training", "strength"],
    ["HKWorkoutActivityTypeTraditionalStrengthTraining", "strength"], ["Weight Training", "strength"], ["weightlifting", "strength"], ["Outdoor Run", "run"], ["treadmill_running", "run"],
    ["Indoor Cycling", "ride"], ["Downhill Skiing", "ski"], ["Cross Country Skiing", "skitour"], ["High Intensity Interval Training", "hiit"],
    ["Pool Swim", "swim"], ["Rower", "row"], ["Pickleball", "sport"], ["Hiking", "hike"], ["Surfing", "surf"], ["Yoga", "yoga"], ["Crossfit", "hiit"], ["", null], ["Other", null]])
    assert.equal(kindFromText(t), k, t);
  assert.equal(pickKind({ appType: "Other", fitKind: "strength" }), "strength");
  assert.equal(pickKind({ appType: "", fitKind: "run", title: "Run after weights" }), "run");
  assert.equal(pickKind({ appType: "", fitKind: null, title: "" }), "other");
});
test("per-second and per-minute samples score the same", () => {
  const start = 1800000000 - (1800000000 % 60) + 20, end = start + 1800;
  const secs = Array.from({ length: 1800 }, (_, i) => ({ t: start + i, bpm: 150 }));
  const mins = Array.from({ length: 31 }, (_, i) => ({ t: start - 20 + i * 60, bpm: 150 }));
  assert.deepEqual(histogram(secs, start, end), { 150: 1800 });
  assert.deepEqual(histogram(mins, start, end), { 150: 1800 });
});
test("pauses don't count", () => {
  const s = 1800000000;
  assert.deepEqual(histogram([{ t: s, bpm: 150 }, { t: s + 600, bpm: 150 }], s, s + 660), { 150: 120 });
});
test("dates, including 12-hour clocks", () => {
  assert.equal(parseDate("2027-01-04 07:00:00 -0800").t, Date.parse("2027-01-04T15:00:00Z") / 1000);
  assert.equal(parseDate("2027-01-04 7:00:00\u202fPM -0800").t, Date.parse("2027-01-05T03:00:00Z") / 1000);
  assert.equal(parseDate("2027-01-04 12:05:00 AM +0530").date, "2027-01-04");
  assert.equal(parseDate("nope"), null);
});
test("Health Auto Export payload, ignoring readings after the finish", () => {
  const at = (m) => `2027-01-04 07:${String(m).padStart(2, "0")}:00 -0800`;
  const [out] = parseHealthExport({ data: { workouts: [{
    id: "A", name: "Traditional Strength Training", start: at(0), end: at(30), duration: 1800,
    heartRateData: Array.from({ length: 45 }, (_, i) => ({ date: at(i), Min: 1, Avg: 150.4, Max: 200, units: "count/min" })) }] } });
  assert.deepEqual(out.hist, { 150: 1800 });
  assert.equal(out.kind, "strength");
  assert.equal(parseHealthExport({ data: { metrics: [] } }), null);
});

test(".fit file: minutes, sport, and the local day it started", () => {
  const start = Date.parse("2027-01-05T06:30:00Z") / 1000; // 10:30pm on the 4th in California
  const f = parseFit(makeFit({ start, seconds: 1800, bpm: 150 }), "UTC");
  assert.equal(f.local_date, "2027-01-04");
  assert.equal(f.kind, "run");
  assert.equal(parseFit(makeFit({ start, seconds: 600, bpm: 100, sport: 10, sub: 20 }), "UTC").kind, "strength");
  assert.deepEqual(f.hist, { 150: 1800 });
});
test("zipped .fit file", async () => {
  const fit = makeFit({ start: 1800000000, seconds: 60, bpm: 150 }), z = deflateRawSync(fit), name = Buffer.from("1_ACTIVITY.fit");
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(z.length, 20); cen.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + z.length, 16);
  const zip = new Uint8Array(Buffer.concat([local, name, z, cen, name, end]));
  assert.deepEqual(await openFit(zip), fit);
});
test("junk uploads fail politely", () => {
  assert.throws(() => parseFit(new Uint8Array(100), "UTC"), /isn't a .fit file/);
});

const player = { id: 7, token_hash: "abc" };
const start = Date.parse("2027-01-05T06:30:00Z") / 1000;
function form(parts) {
  const f = new FormData();
  for (const [name, data, file, type] of parts) f.append(name, new Blob([data], { type }), file);
  const r = new Response(f);
  return r.arrayBuffer().then((b) => [new Uint8Array(b), r.headers.get("Content-Type")]);
}
test("RunGap: signed form with a file and a description", async () => {
  const [body, type] = await form([["file", makeFit({ start, seconds: 1200, bpm: 150, sport: 0 }), "a.fit", "application/octet-stream"],
    ["metadata", JSON.stringify({ title: "Push day", activityType: { sourceName: "Traditional Strength Training" }, startTime: { timeZone: "America/New_York" } }), "a.json", "application/json"]]);
  const c = await credentials("s", player);
  const mac = createHmac("sha256", c.passkey).update(body);
  const good = mac.digest();
  assert.ok(await signatureOk(good.toString("hex"), c.passkey, body));
  assert.ok(await signatureOk(good.toString("base64"), c.passkey, body));
  assert.ok(!(await signatureOk("0".repeat(64), c.passkey, body)));
  assert.ok(!(await signatureOk("garbage!", c.passkey, body)));
  const got = await parseDelivery(body, type, "UTC");
  assert.equal(got.kind, "strength");
  assert.equal(got.title, "Push day");
});
// The shape of the first real delivery, from RunGap in December 2026
test("RunGap: real field names are lower case, and give the type, title and time zone", async () => {
  const f = new FormData();
  f.append("metadata", JSON.stringify({ sourceid: "x", activitytypename: "Weight Training", title: "Legs", sport: "Other", timezone: "America/Los_Angeles", starttime: "2027-01-05T06:30:00Z", minlatitude: 1 }));
  f.append("file", new Blob([makeFit({ start, seconds: 1200, bpm: 150, sport: 0 })], { type: "application/vnd.ant.fit" }), "activity.fit");
  const r = new Response(f), bytes = new Uint8Array(await r.arrayBuffer()), detail = {};
  const got = await parseDelivery(bytes, r.headers.get("Content-Type"), "UTC", detail);
  assert.deepEqual([got.kind, got.title, got.local_date], ["strength", "Legs", "2027-01-04"]);
  assert.equal(detail.activityType, "Weight Training");
  assert.ok(!JSON.stringify(detail).includes("06:30")); // names and types only
});
test("RunGap: an offset like GMT-0800 puts the workout on the right day", async () => {
  const day = async (timezone) => { // 06:30 UTC on January 5, in a file whose own clock is no use
    const [body, type] = await form([["file", makeFit({ start, seconds: 600, bpm: 150, offset: 99 * 3600 }), "a.fit", "application/vnd.ant.fit"], ["metadata", JSON.stringify({ timezone }), "m.json", "application/json"]]);
    return (await parseDelivery(body, type, "America/Los_Angeles")).local_date;
  };
  assert.deepEqual(await Promise.all(["GMT-0800", "GMT-0500", "GMT+0100", "GMT+0530", "GMT", "nonsense"].map(day)), ["2027-01-04", "2027-01-05", "2027-01-05", "2027-01-05", "2027-01-05", "2027-01-04"]);
});
test("RunGap: bare file, and a helpful message for the wrong format", async () => {
  assert.equal((await parseDelivery(makeFit({ start, seconds: 600, bpm: 150 }), "application/octet-stream", "UTC")).kind, "run");
  const [body, type] = await form([["file", "<gpx/>", "run.gpx", "application/gpx+xml"]]);
  await assert.rejects(parseDelivery(body, type, "UTC"), /run\.gpx.*Copy error details/);
});
test("RunGap address changes when a personal link is replaced", async () => {
  assert.notEqual((await credentials("s", player)).path, (await credentials("s", { ...player, token_hash: "new" })).path);
});

test("AI answers paste in, however the AI dresses them up", () => {
  const kinds = { run: "Run", strength: "Weight training" };
  const clean = parsePasted("Here you go!\nSUFFERFEST ENTRY\ndate: 2027-01-04\nstart: 07:10\nactivity: run\nduration: 45\nzone2: 10\nzone3: 29\nconfidence: medium\nEND", kinds);
  assert.deepEqual(clean, { date: "2027-01-04", start: "07:10", kind: "run", minutes: 45, z2: 10, z3: 29, confidence: "medium" });
  const messy = parsePasted("**date:** 2027-01-04\n- **Start:** 6:05 PM\n* `activity`: Weight training\n**duration**: 50 minutes\nzone2: unknown\nzone3: 0", kinds);
  assert.deepEqual(messy, { date: "2027-01-04", start: "18:05", kind: "strength", minutes: 50, z3: 0 });
  assert.equal(parsePasted("I can't see a chart in this image.", kinds), null);
});
test("the prompt carries this person's own zones", () => {
  const p = buildPrompt({ thresholds: { zone2: 134, zone3: 148 }, rules: { ...RULES, today: "2027-01-04", kinds: { run: "Run", strength: "Weight training" } } });
  assert.match(p, /134 to 147 bpm/); assert.match(p, /148 bpm and up/); assert.match(p, /2027-01-04/);
});

test("everything adds up, for 500 random months", () => {
  let seed = 11;
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let i = 0; i < 500; i++) {
    const list = Array.from({ length: 1 + rnd(12) }, () => {
      const mins = 1 + rnd(200), secs = mins * 60, a = rnd(secs), b = rnd(secs - a), day = 1 + rnd(4);
      const item = w(`2027-01-0${day}`, { 160: a, 140: b, 100: 5 }, 1.8e9 + day * 86400 + rnd(80000), mins);
      return { ...item, kind: rnd(4) ? "run" : "strength" };
    });
    const s = scorePlayer(me, list, lifting);
    for (const x of s.workouts) {
      assert.equal(x.points, x.count2 + 2 * x.count3 + x.countStrength);
      assert.ok(x.z2 >= 0 && x.z2 + x.z3 <= x.minutes && x.count2 <= x.z2 && x.count3 <= x.z3);
    }
    for (const [d, day] of Object.entries(s.days)) {
      assert.equal(day.points, s.workouts.filter((x) => x.local_date === d).reduce((n, x) => n + x.points, 0));
      assert.ok(day.z2 + day.z3 + day.strength <= (d === "2027-01-02" || d === "2027-01-03" ? 240 : 120));
      assert.ok(day.strength <= 30);
    }
    assert.equal(s.total, Object.values(s.days).reduce((n, d) => n + d.points, 0));
    for (const d of Object.values(s.days)) assert.equal(Object.values(d.by).reduce((n, v) => n + v, 0), d.points);
    assert.equal(s.total, s.z2 + 2 * s.z3 + s.strength);
  }
});
test("over the cap, a later hard workout pushes out earlier easy minutes", () => {
  const s = scorePlayer(me, [w(MON, { 140: 6000 }, 5e8, 100), w(MON, { 160: 3600 }, 6e8, 60)], lifting);
  assert.deepEqual(s.workouts.map((x) => x.points), [60, 120]);
  assert.equal(s.days[MON].points, 180);
});

test("elliptical is recognized from a watch file or an app's words", () => {
  for (const t of ["Elliptical", "HKWorkoutActivityTypeElliptical", "indoor_elliptical", "Cross trainer"]) assert.equal(kindFromText(t), "elliptical", t);
  assert.equal(kindFromFit(4, 15), "elliptical");
  assert.equal(kindFromText("Cross training"), kindFromText("cross train"));
});
