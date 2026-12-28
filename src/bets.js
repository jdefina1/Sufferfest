// Bets between two people, for tokens that are worth nothing. A finished bet records who won;
// there are no balances, and no way to send, buy or cash in a token.
import { RULES } from "./rules.js";

export const MIN_WORKOUT_POINTS = 10; // a workout has to earn this much to count in a workouts bet
export const METRICS = {
  points: { label: "Points", of: (d) => d.points },
  hard: { label: "Hard minutes (zone 3+)", of: (d) => d.z3 },
  minutes: { label: "Total minutes", of: (d) => d.z2 + d.z3 + d.strength },
  workouts: { label: `Workouts (${MIN_WORKOUT_POINTS}+ points)`, of: (d) => d.workouts },
};
export const LENGTHS = { day: "One day", week: "One week", month: "Rest of the month" };
export const MAX_TOKENS = 1_000_000_000;

export const plusDays = (date, n) => new Date(Date.parse(date + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const endOf = (start, length, rules = RULES) => (length === "day" ? start : length === "week" ? plusDays(start, 6) : rules.end);
/** The first day a bet can be called: two full days for late workouts, or once disputes close if it ran to the last day. */
export const finalOn = (end, rules = RULES) => plusDays(end === rules.end ? rules.disputesClose : plusDays(end, 2), 1);

export function tally(days, metric, start, end) {
  let sum = 0;
  for (const [date, d] of Object.entries(days || {})) if (date >= start && date <= end) sum += METRICS[metric].of(d) || 0;
  return sum;
}
/** 1 if the challenger is ahead, 2 if the other person is, 0 if level. The head start belongs to the person challenged. */
export const leader = (a, b, head) => (a > b + head ? 1 : a < b + head ? 2 : 0);

/** Tokens won and lost by each person, best first. */
export function ranking(bets) {
  const by = new Map();
  const row = (id, name) => by.get(id) ?? by.set(id, { id, name, net: 0, won: 0, lost: 0 }).get(id);
  for (const b of bets) {
    const a = row(b.from_id, b.from_name), z = row(b.to_id, b.to_name);
    if (!b.winner) continue;
    const [w, l] = b.winner === 1 ? [a, z] : [z, a];
    w.net += b.amount; w.won++; l.net -= b.amount; l.lost++;
  }
  return [...by.values()].sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}
