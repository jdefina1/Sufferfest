// The terms make promises about the scoring. These hold the code to them.
import test from "node:test";
import assert from "node:assert/strict";
import { RULES } from "../src/rules.js";
import { histogram, scorePlayer, thresholds } from "../src/scoring.js";
import { parseFit } from "../src/fit.js";
import { parseTerms, termsText } from "../public/terms.js";
import { makeFit } from "./make-fit.js";

const me = { hr_max: 190, hr_rest: 50 };
const run = (date, hist, start, secs, extra) => ({ ext_id: date + start, source: "rungap", kind: "run", local_date: date, start_ts: start, end_ts: start + secs, hist, ...extra });
const text = termsText(RULES);

test("every reference points at a clause, and nothing is left unfilled", () => {
  const all = JSON.stringify(parseTerms(text));
  assert.ok(!/\{\{|undefined|NaN|\[object/.test(all));
  assert.ok(!/\u2014/.test(all));
});
test("the terms assume the weight training rule is on", () => assert.equal(RULES.flatStrength, true));
test("the example zones and the maximum score are right", () => {
  const t = thresholds(me);
  assert.ok(text.includes(`Zone 2 from ${t.zone2} and Zone 3+ from ${t.zone3}`));
  let best = 0;
  for (let d = new Date(RULES.start + "T12:00Z"); d.toISOString().slice(0, 10) <= RULES.end; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10), s = d / 1000 - 30000;
    best += scorePlayer(me, [run(date, { 180: 36000 }, s, 36000)]).total;
  }
  assert.ok(text.includes(`and ${best.toLocaleString("en-US")} over`), String(best));
});
test("a workout belongs to the day it started, at both ends of the month", () => {
  const go = (iso) => { const w = parseFit(makeFit({ start: Date.parse(iso) / 1000, seconds: 1200, bpm: 160 }), RULES.timezone); return scorePlayer(me, [{ ...w, source: "rungap" }]).total; };
  assert.equal(go("2026-12-31T23:50:00-08:00"), 0);
  assert.equal(go("2027-01-31T23:50:00-08:00"), 40);
});
test("overlap of exactly half counts both; a second more counts one", () => {
  const pair = (gap) => scorePlayer(me, [run("2027-01-04", { 160: 1200 }, 5e8, 1200), run("2027-01-04", { 160: 1200 }, 5e8 + gap, 1200)]).total;
  assert.equal(pair(600), 80);
  assert.equal(pair(599), 40);
});
test("one reading is enough for a minute, a minute on the line is in the higher zone, and silly readings are ignored", () => {
  assert.deepEqual(histogram([{ t: 1.8e9 + 30, bpm: 148 }, { t: 1.8e9 + 90, bpm: 250 }, { t: 1.8e9 + 150, bpm: 29 }], 1.8e9, 1.8e9 + 180), { 148: 60 });
  assert.equal(scorePlayer(me, [run("2027-01-04", { 148: 600 }, 5e8, 600)]).total, 20);
  assert.equal(scorePlayer(me, [run("2027-01-04", { 134: 600 }, 5e8, 600)]).total, 10);
});
test("holidays on a weekday get the weekday cap", () => {
  if (RULES.extraWeekendDays.length) return;
  for (const d of ["2027-01-01", "2027-01-18"]) assert.equal(scorePlayer(me, [run(d, { 160: 18000 }, 5e8, 18000)]).total, 240);
});
