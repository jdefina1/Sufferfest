import test from "node:test";
import assert from "node:assert/strict";
import { estimate } from "../public/heart.js";
import { fiveZones, thresholds } from "../src/scoring.js";

test("every estimate is a pair of heart rates the site accepts, with workable zones", () => {
  for (let age = 13; age <= 99; age++) for (const sex of ["male", "female", "other"]) for (const fitness of ["low", "some", "most", "athlete"]) {
    const r = estimate({ age, sex, fitness }), t = thresholds(r);
    assert.ok(r.hr_max >= 120 && r.hr_max <= 230 && r.hr_rest >= 30 && r.hr_rest <= 100, JSON.stringify({ age, sex, fitness, r }));
    assert.ok(t.zone3 > t.zone2 && t.zone3 < r.hr_max);
  }
});
test("matches the published equations, and fitness only moves resting", () => {
  assert.equal(estimate({ age: 30, sex: "male", fitness: "some" }).hr_max, 187);
  assert.equal(estimate({ age: 30, sex: "female", fitness: "some" }).hr_max, 185);
  assert.equal(estimate({ age: 30, sex: "male", fitness: "low" }).hr_max, estimate({ age: 30, sex: "male", fitness: "athlete" }).hr_max);
});
test("the five zones have no gaps and start where the scoring does", () => {
  const me = { hr_max: 195, hr_rest: 61 }, z = fiveZones(me), t = thresholds(me);
  assert.deepEqual(z, [[null, 140], [141, 154], [155, 167], [168, 181], [182, null]]);
  assert.equal(z[1][0], t.zone2); assert.equal(z[2][0], t.zone3);
  for (let i = 1; i < 5; i++) assert.equal(z[i][0], z[i - 1][1] + 1);
});
