import { kindOr } from "./activity.js";
import { MIN_WORKOUT_POINTS } from "./bets.js";
import { RULES } from "./rules.js";

/** The heart rate part of the way up, such as 0.6, whichever way the rules measure it. */
const bpmAt = (player, p, rules) =>
  Math.round(
    rules.zoneMethod === "max"
      ? player.hr_max * p
      : player.hr_rest + (player.hr_max - player.hr_rest) * p,
  );

export function thresholds(player, rules = RULES) {
  return { zone2: bpmAt(player, rules.zone2From, rules), zone3: bpmAt(player, rules.zone3From, rules) };
}

/** All five zones for setting up a watch, as [from, to] in bpm. Zone 1 has no bottom and zone 5 has no top. */
export function fiveZones(player, rules = RULES) {
  const from = [rules.zone2From, rules.zone3From, rules.zone4From, rules.zone5From].map((p) => bpmAt(player, p, rules));
  return [null, ...from].map((low, i) => [low, i < from.length ? from[i] - 1 : null]);
}

/** Minutes in each of the five zones for a synced workout, to a tenth. For trying out other point systems, not for scoring. */
export function fiveZoneMinutes(w, player, rules = RULES) {
  const from = fiveZones(player, rules).slice(1).map(([low]) => low), secs = [0, 0, 0, 0, 0];
  for (const [bpm, s] of Object.entries(typeof w.hist === "string" ? JSON.parse(w.hist) : w.hist)) secs[from.filter((low) => +bpm >= low).length] += s;
  return secs.map((s) => Math.round(s / 6) / 10);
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

/** Seconds below zone 2, in zone 2 and in zone 3+ for one workout. Time with no heart rate is in none of them. */
export function zoneSeconds(w, thr) {
  if (w.manual_z2 != null || w.manual_z3 != null)
    return { easy: Math.max(0, w.end_ts - w.start_ts - ((w.manual_z2 || 0) + (w.manual_z3 || 0)) * 60), z2: (w.manual_z2 || 0) * 60, z3: (w.manual_z3 || 0) * 60 };
  let easy = 0, z2 = 0, z3 = 0;
  const hist = typeof w.hist === "string" ? JSON.parse(w.hist) : w.hist;
  for (const [bpm, secs] of Object.entries(hist)) {
    if (+bpm >= thr.zone3) z3 += secs;
    else if (+bpm >= thr.zone2) z2 += secs;
    else easy += secs;
  }
  return { easy, z2, z3 };
}

/** Strength & Control can score a flat rate instead of heart rate points. See rules.js. */
export const isStrengthControl = (kind, rules = RULES) => rules.strengthControl.includes(kind);

/** Bump when the scoring code itself changes, so saved scores are worked out again. */
export const SCORING_VERSION = 10;

/**
 * Shares out the day's flat minutes. Each workout's flat minutes replace its heart rate points, so
 * they only gain it the difference. Finds the split that gives the day the most, and sets w.topUp to
 * what each workout gains. Level choices go to the earlier workout.
 */
function shareFlat(list, limit) {
  let best = Array.from({ length: limit + 1 }, () => ({ gain: 0, picks: [] }));
  for (const w of list) {
    best = best.map((was, room) => {
      let top = was;
      for (let flat = w.hr + 1; flat <= Math.min(room, w.recorded); flat++) {
        const rest = best[room - flat], gain = rest.gain + flat - w.hr;
        if (gain > top.gain) top = { gain, picks: [...rest.picks, [w, flat - w.hr]] };
      }
      return top;
    });
  }
  for (const [w, gain] of best[limit].picks) w.topUp = gain;
}

/**
 * Score one player's workouts. Everything is in whole minutes and everything adds up:
 * a workout's counted minutes make its points, workouts add up to the day, days to the total.
 *
 * A Strength & Control workout on the flat rate keeps its zone minutes and tops them up with easy
 * minutes at 1 point each until it reaches the flat rate. It comes to the same number, there are always
 * enough easy minutes to do it, and the minutes still add up to the points.
 *
 * When a day goes over the cap, zone 3+ minutes count first, then zone 2, then those top-ups.
 * Within each of those, the day's earlier workouts count first.
 */
export function scorePlayer(player, workouts, rules = RULES) {
  const thr = thresholds(player, rules);
  const p = rules.pointsPerMinute;
  const inMonth = (w) => w.local_date >= rules.start && w.local_date <= rules.end;
  const scored = workouts.map((w) => {
    const kind = kindOr(w.kind_override || w.kind);
    const control = isStrengthControl(kind, rules);
    const z = zoneSeconds(w, thr);
    const minutes = Math.round((w.end_ts - w.start_ts) / 60);
    // Round the two zones together, so they never add up to more than the workout
    const z3 = Math.round(z.z3 / 60), z2 = Math.round((z.z2 + z.z3) / 60) - z3;
    // Rounded together with the zones again. silent is pauses and lost heart rate, which score nothing in any activity.
    const easy = Math.min(minutes, Math.round((z.easy + z.z2 + z.z3) / 60)) - z2 - z3, silent = minutes - easy - z2 - z3;
    const hr = z2 * p.zone2 + z3 * p.zone3, recorded = easy + z2 + z3;
    const worth = control ? Math.max(hr, Math.min(recorded, rules.flatMinutes)) : hr;
    return { ...w, kind, control, minutes, silent, easy, z2, z3, hr, recorded, worth, topUp: 0, flat: 0, duplicate: false, count2: 0, count3: 0, countEasy: 0, fires: w.fires || 0, bonus: 0, points: 0 };
  });

  // The same session from two places counts once. A device that scored beats a manual entry,
  // and after that the higher score wins.
  const rank = (w) => (inMonth(w) ? 2 : 0) + (w.source !== "manual" && w.worth > 0 ? 1 : 0);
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
  let total = 0, z2 = 0, z3 = 0, easy = 0, bonus = 0;
  kept.sort((a, b) => a.start_ts - b.start_ts);
  for (const [date, list] of Map.groupBy(kept, (w) => w.local_date)) {
    let left = isWeekend(date, rules) ? rules.capMinutes.weekend : rules.capMinutes.weekday;
    const take = (want) => { const got = Math.min(want, left); left -= got; return got; };
    for (const w of list) w.count3 = take(w.z3);
    for (const w of list) w.count2 = take(w.z2);
    shareFlat(list.filter((w) => w.control), rules.flatMinutes);
    for (const w of list) if (w.topUp) { w.countEasy = take(w.topUp); if (w.countEasy) w.flat = w.hr + w.countEasy; }

    const day = { points: 0, z2: 0, z3: 0, easy: 0, bonus: 0, fires: 0, caps: 0, workouts: 0, minutes: 0, longest: 0, lifting: 0, kinds: [], by: {}, manuals: 0, capped: false, manual: false };
    for (const w of list) {
      w.points = w.count2 * p.zone2 + w.count3 * p.zone3 + w.countEasy;
      day.fires += w.fires; day.caps += w.caps || 0; // for the badges
      // Fires from other people, for any workout that was worth something
      if (w.worth > 0) { w.bonus = w.fires * rules.firePoints; w.points += w.bonus; day.bonus += w.bonus; }
      day.points += w.points; day.z2 += w.count2; day.z3 += w.count3; day.easy += w.countEasy;
      if (w.points) day.by[w.kind] = (day.by[w.kind] || 0) + w.points; // for the charts: adds up to the day's points
      // For wagers: whole workouts, before the daily cap, as long as they were worth something
      if (w.worth >= MIN_WORKOUT_POINTS) {
        day.workouts++; day.minutes += w.minutes; day.longest = Math.max(day.longest, w.minutes);
        if (w.kind === "strength") day.lifting += w.minutes;
        if (!day.kinds.includes(w.kind)) day.kinds.push(w.kind);
      }
      if (w.source === "manual") { day.manual = true; day.manuals++; }
      if (w.count2 + w.count3 < w.z2 + w.z3) day.capped = true;
    }
    if (list.some((w) => w.countEasy < w.topUp)) day.capped = true;
    for (const w of list) { w.dayPoints = day.points; w.dayCapped = day.capped; }
    if (!inMonth(list[0])) continue; // practice workouts are scored for show, but never counted
    days[date] = day;
    total += day.points; z2 += day.z2; z3 += day.z3; easy += day.easy; bonus += day.bonus;
  }
  return { thresholds: thr, total, z2, z3, easy, bonus, days, workouts: scored };
}
