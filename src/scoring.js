import { MIN_WORKOUT_POINTS } from "./bets.js";
import { RULES } from "./rules.js";

export function thresholds(player, rules = RULES) {
  const at = (p) =>
    Math.round(
      rules.zoneMethod === "max"
        ? player.hr_max * p
        : player.hr_rest + (player.hr_max - player.hr_rest) * p,
    );
  return { zone2: at(rules.zone2From), zone3: at(rules.zone3From) };
}

export function isWeekend(date, rules = RULES) {
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  return day === 0 || day === 6 || rules.extraWeekendDays.includes(date);
}

/**
 * Turn heart rate samples into seconds at each bpm. Every clock minute is scored on its
 * average heart rate, so a watch logging each second and one logging each minute score alike.
 * Samples outside the workout are ignored. Minutes with no samples (pauses) don't count.
 * @param samples [{t: unixSeconds, bpm}]
 */
export function histogram(samples, start, end) {
  const minutes = new Map();
  let at = null, b;
  for (const { t, bpm } of samples) {
    if (!(bpm >= 30 && bpm <= 240)) continue;
    const m = Math.floor(t / 60) * 60;
    // A per-minute sample is stamped at the top of its minute, which can be just before start.
    if (m + 60 <= start || m >= end) continue;
    if (t % 60 !== 0 && (t < start || t > end)) continue;
    if (m !== at) {
      at = m;
      b = minutes.get(m);
      if (!b) minutes.set(m, (b = { sum: 0, n: 0 }));
    }
    b.sum += bpm;
    b.n++;
  }
  const hist = {};
  for (const [m, { sum, n }] of minutes) {
    const secs = Math.round(Math.min(m + 60, end) - Math.max(m, start));
    if (secs <= 0) continue;
    const bpm = Math.round(sum / n);
    hist[bpm] = (hist[bpm] || 0) + secs;
  }
  return hist;
}

/** Seconds in zone 2 and in zone 3+ for one workout. */
export function zoneSeconds(w, thr) {
  if (w.manual_z2 != null || w.manual_z3 != null)
    return { z2: (w.manual_z2 || 0) * 60, z3: (w.manual_z3 || 0) * 60 };
  let z2 = 0, z3 = 0;
  const hist = typeof w.hist === "string" ? JSON.parse(w.hist) : w.hist;
  for (const [bpm, secs] of Object.entries(hist)) {
    if (+bpm >= thr.zone3) z3 += secs;
    else if (+bpm >= thr.zone2) z2 += secs;
  }
  return { z2, z3 };
}

/** Bump when the scoring code itself changes, so saved scores are worked out again. */
export const SCORING_VERSION = 5;

/**
 * Score one player's workouts. Everything is in whole minutes and everything adds up:
 * a workout's counted minutes make its points, workouts add up to the day, days to the total.
 *
 * When a day goes over the cap, zone 3+ minutes count first, then zone 2, then weight training.
 * Within each of those, the day's earlier workouts count first.
 */
export function scorePlayer(player, workouts, rules = RULES) {
  const thr = thresholds(player, rules);
  const p = rules.pointsPerMinute;
  const inMonth = (w) => w.local_date >= rules.start && w.local_date <= rules.end;
  const scored = workouts.map((w) => {
    const kind = w.kind_override || w.kind;
    const flat = !!rules.flatStrength && kind === "strength";
    const z = zoneSeconds(w, thr);
    const minutes = Math.round((w.end_ts - w.start_ts) / 60);
    // Round the two zones together, so they never add up to more than the workout
    const z3 = Math.round(z.z3 / 60), z2 = Math.round((z.z2 + z.z3) / 60) - z3;
    const worth = flat ? Math.min(minutes, rules.flatStrengthMinutes) : z2 * p.zone2 + z3 * p.zone3;
    return { ...w, kind, flat, minutes, z2, z3, worth, duplicate: false, count2: 0, count3: 0, countStrength: 0, points: 0 };
  });

  // The same session from two places counts once. A device beats a manual entry, a weight
  // training label beats any other, and after that the higher score wins.
  const rank = (w) => (inMonth(w) ? 4 : 0) + (w.source !== "manual" && w.worth > 0 ? 2 : 0) + (w.flat ? 1 : 0);
  const kept = [];
  for (const w of [...scored].sort((a, b) => rank(b) - rank(a) || b.worth - a.worth)) {
    if (w.voided) continue;
    w.duplicate = kept.some((k) => {
      const overlap = Math.min(k.end_ts, w.end_ts) - Math.max(k.start_ts, w.start_ts);
      const shorter = Math.min(k.end_ts - k.start_ts, w.end_ts - w.start_ts);
      return overlap > shorter * 0.5;
    });
    if (!w.duplicate) kept.push(w);
  }

  const days = {};
  let total = 0, z2 = 0, z3 = 0, strength = 0;
  kept.sort((a, b) => a.start_ts - b.start_ts);
  for (const [date, list] of Map.groupBy(kept, (w) => w.local_date)) {
    let left = isWeekend(date, rules) ? rules.capMinutes.weekend : rules.capMinutes.weekday;
    let lifting = rules.flatStrengthMinutes;
    const take = (want) => { const got = Math.min(want, left); left -= got; return got; };
    for (const w of list) if (!w.flat) w.count3 = take(w.z3);
    for (const w of list) if (!w.flat) w.count2 = take(w.z2);
    for (const w of list) if (w.flat) { w.countStrength = take(Math.min(w.minutes, lifting)); lifting -= w.countStrength; }

    const day = { points: 0, z2: 0, z3: 0, strength: 0, workouts: 0, minutes: 0, longest: 0, lifting: 0, kinds: [], by: {}, manuals: 0, capped: false, manual: false };
    for (const w of list) {
      w.points = w.count2 * p.zone2 + w.count3 * p.zone3 + w.countStrength;
      day.points += w.points; day.z2 += w.count2; day.z3 += w.count3; day.strength += w.countStrength;
      if (w.points) day.by[w.kind] = (day.by[w.kind] || 0) + w.points; // for the charts: adds up to the day's points
      // For wagers: whole workouts, before the daily cap, as long as they were worth something
      if (w.worth >= MIN_WORKOUT_POINTS) {
        day.workouts++; day.minutes += w.minutes; day.longest = Math.max(day.longest, w.minutes);
        if (w.flat) day.lifting += w.minutes;
        if (!day.kinds.includes(w.kind)) day.kinds.push(w.kind);
      }
      if (w.source === "manual") { day.manual = true; day.manuals++; }
      if (!w.flat && w.count2 + w.count3 < w.z2 + w.z3) day.capped = true;
    }
    if (left === 0 && list.some((w) => w.flat && w.countStrength < w.minutes) && lifting > 0) day.capped = true;
    for (const w of list) { w.dayPoints = day.points; w.dayCapped = day.capped; }
    if (!inMonth(list[0])) continue; // practice workouts are scored for show, but never counted
    days[date] = day;
    total += day.points; z2 += day.z2; z3 += day.z3; strength += day.strength;
  }
  return { thresholds: thr, total, z2, z3, strength, days, workouts: scored };
}
