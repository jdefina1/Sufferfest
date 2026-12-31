// Worked examples, used by both the Info page and the terms so they always agree.
// Minutes at each effort. test/terms.test.js checks every answer against the real scoring.
export const EXAMPLES = [
  { kind: "pilates", what: "45 min Pilates, all easy", easy: 45, z2: 0, z3: 0 },
  { kind: "pilates", what: "45 min Pilates, 15 of it hard", easy: 30, z2: 0, z3: 15 },
  { kind: "strength", what: "60 min lifting, all easy", easy: 60, z2: 0, z3: 0 },
  { kind: "strength", what: "45 min lifting, 10 of it hard", easy: 35, z2: 0, z3: 10 },
  { kind: "yoga", what: "60 min yoga, 20 moderate and 15 hard", easy: 25, z2: 20, z3: 15 },
  { kind: "run", what: "45 min run, 10 moderate and 29 hard", easy: 6, z2: 10, z3: 29 },
  { kind: "hike", what: "60 min hike, 40 of it moderate", easy: 20, z2: 40, z3: 0 },
  { kind: "walk", what: "60 min walk, all easy", easy: 60, z2: 0, z3: 0 },
];
/** The sum in words and the answer, for a day with only this workout in it. */
export function workOut(x, r) {
  const p = r.pointsPerMinute, control = r.strengthControl.includes(x.kind), all = x.easy + x.z2 + x.z3;
  const hr = x.z2 * p.zone2 + x.z3 * p.zone3, flat = control ? Math.min(all, r.flatMinutes) : 0;
  if (flat > hr) return { control, sum: `Flat rate, ${flat < all ? `${flat} of ${all}` : all} min × 1`, points: flat };
  const parts = [x.easy && `${x.easy} easy × 0`, x.z2 && `${x.z2} moderate × ${p.zone2}`, x.z3 && `${x.z3} hard × ${p.zone3}`].filter(Boolean);
  return { control, sum: parts.join(" + "), points: hr };
}
