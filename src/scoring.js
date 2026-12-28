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

/** Score one player's workouts. Returns totals per day plus what each workout contributed. */
export function scorePlayer(player, workouts, rules = RULES) {
  const thr = thresholds(player, rules);
  const p = rules.pointsPerMinute;
  const scored = workouts.map((w) => {
    const z = zoneSeconds(w, thr);
    const kind = w.kind_override || w.kind;
    const flat = rules.flatStrength && kind === "strength";
    const worth = flat
      ? Math.min(w.end_ts - w.start_ts, rules.flatStrengthMinutes * 60)
      : z.z2 * p.zone2 + z.z3 * p.zone3;
    return { ...w, ...z, kind, flat, worth };
  });

  // The same session from two places counts once. A device beats a manual entry, a weight
  // training label beats any other, and after that the higher score wins.
  const rank = (w) => (w.source !== "manual" && w.worth > 0 ? 2 : 0) + (w.flat ? 1 : 0);
  const kept = [];
  for (const w of [...scored].sort((a, b) => rank(b) - rank(a) || b.worth - a.worth)) {
    w.duplicate = false;
    if (w.voided) continue;
    w.duplicate = kept.some((k) => {
      const overlap = Math.min(k.end_ts, w.end_ts) - Math.max(k.start_ts, w.start_ts);
      const shorter = Math.min(k.end_ts - k.start_ts, w.end_ts - w.start_ts);
      return overlap > shorter * 0.5;
    });
    if (!w.duplicate) kept.push(w);
  }

  const days = {};
  for (const w of kept) {
    if (w.local_date < rules.start || w.local_date > rules.end) continue;
    const d = (days[w.local_date] ||= { raw2: 0, raw3: 0, flat: 0 });
    if (w.source === "manual") d.manual = true;
    if (w.flat) d.flat += w.end_ts - w.start_ts;
    else { d.raw2 += w.z2; d.raw3 += w.z3; }
  }

  let total = 0, z2 = 0, z3 = 0, strength = 0;
  for (const [date, d] of Object.entries(days)) {
    const cap = (isWeekend(date, rules) ? rules.capMinutes.weekend : rules.capMinutes.weekday) * 60;
    const c3 = Math.min(d.raw3, cap);
    const c2 = Math.min(d.raw2, cap - c3);
    const flat = Math.min(d.flat, rules.flatStrengthMinutes * 60, cap - c3 - c2);
    const points = Math.round((c2 * p.zone2 + c3 * p.zone3 + flat) / 60);
    days[date] = {
      points,
      z2: Math.round(c2 / 60),
      z3: Math.round(c3 / 60),
      strength: Math.round(flat / 60),
      capped: d.raw2 + d.raw3 + Math.min(d.flat, rules.flatStrengthMinutes * 60) > cap,
      manual: !!d.manual,
    };
    total += points; z2 += days[date].z2; z3 += days[date].z3;
    strength += days[date].strength;
  }
  return { thresholds: thr, total, z2, z3, strength, days, workouts: scored };
}
