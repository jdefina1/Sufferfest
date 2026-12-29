// Wagers between two people, for tokens that are worth nothing. A finished wager records who won;
// there are no balances, and no way to send, buy or cash in a token.
//
// duel: pick_id beats rival_id on a metric. goal: pick_id reaches a number.
// race: pick_id, rival_id and third_id finish where the challenger says, like a horse race.
// In a goal or a race, flip means the challenger is the one saying it won't happen.
import { RULES } from "./rules.js";

export const MIN_WORKOUT_POINTS = 10; // what a workout has to be worth, and a day has to earn, to count here
export const MAX_TOKENS = 1_000_000_000;

export const plusDays = (date, n) => new Date(Date.parse(date + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const say = (n, one, many = one + "s") => `${Number(n).toLocaleString("en-US")} ${n === 1 ? one : many}`;
const add = (list, f) => list.reduce((s, [, d]) => s + (f(d) || 0), 0);
const max = (list, f) => list.reduce((m, [, d]) => Math.max(m, f(d) || 0), 0);
const active = (d) => d.points >= MIN_WORKOUT_POINTS;

/**
 * Each is worked out from one person's days, as [date, day] in date order.
 * ties: level scores are common, so points decide.
 */
export const METRICS = {
  points: { label: "Points", group: "Main", most: "most points", goal: (n) => say(n, "point"), of: (l) => add(l, (d) => d.points) },
  active: { label: "Active days", group: "Main", most: "most active days", goal: (n) => say(n, "active day"), ties: true, of: (l) => l.filter(([, d]) => active(d)).length },
  minutes: { label: "Activity minutes", group: "Main", most: "most activity minutes", goal: (n) => say(n, "activity minute"), of: (l) => add(l, (d) => d.minutes) },
  hard: { label: "Hard minutes (zone 3+)", group: "Main", most: "most hard minutes (zone 3+)", goal: (n) => say(n, "hard minute") + " (zone 3+)", of: (l) => add(l, (d) => d.z3) },
  workouts: { label: "Workouts", group: "Main", most: "most workouts", goal: (n) => say(n, "workout"), ties: true, of: (l) => add(l, (d) => d.workouts) },
  streak: { label: "Longest streak", group: "Fun", most: "longest streak", goal: (n) => `a ${n}-day streak`, ties: true, of: (l) => {
    let best = 0, run = 0, last = null;
    for (const [date, d] of l) if (active(d)) { run = last && plusDays(last, 1) === date ? run + 1 : 1; last = date; best = Math.max(best, run); }
    return best;
  } },
  bestday: { label: "Best single day", group: "Fun", most: "best single day", goal: (n) => `${say(n, "point")} in one day`, of: (l) => max(l, (d) => d.points) },
  longest: { label: "Longest workout", group: "Fun", most: "longest workout", goal: (n) => `one workout of ${say(n, "minute")}`, of: (l) => max(l, (d) => d.longest) },
  lifting: { label: "Lifting minutes", group: "Fun", most: "most lifting minutes", goal: (n) => say(n, "lifting minute"), of: (l) => add(l, (d) => d.lifting) },
  variety: { label: "Most variety", group: "Fun", most: "most different activities", goal: (n) => say(n, "different activity", "different activities"), ties: true, of: (l) => new Set(l.flatMap(([, d]) => d.kinds || [])).size },
};

/** need: how many people to name. yes: whether their places make it happen. */
export const RACES = {
  win: { label: "Win: finishes 1st", need: 1, text: (a) => `${a} finishes 1st`, not: (a) => `${a} doesn’t finish 1st`, yes: ([a]) => a === 1 },
  place: { label: "Place: finishes top 2", need: 1, text: (a) => `${a} finishes top 2`, not: (a) => `${a} doesn’t finish top 2`, yes: ([a]) => a <= 2 },
  show: { label: "Show: finishes top 3", need: 1, text: (a) => `${a} finishes top 3`, not: (a) => `${a} doesn’t finish top 3`, yes: ([a]) => a <= 3 },
  exacta: { label: "Exacta: 1st and 2nd, in order", need: 2, ordered: true, text: (a, b) => `${a} 1st, ${b} 2nd`, yes: ([a, b]) => a === 1 && b === 2 },
  quinella: { label: "Quinella: top 2, any order", need: 2, text: (a, b) => `${a} and ${b} are the top 2`, yes: (r) => r.every((x) => x <= 2) },
  trifecta: { label: "Trifecta: 1st, 2nd, 3rd, in order", need: 3, ordered: true, text: (a, b, c) => `${a} 1st, ${b} 2nd, ${c} 3rd`, yes: ([a, b, c]) => a === 1 && b === 2 && c === 3 },
  box: { label: "Trifecta box: top 3, any order", need: 3, text: (a, b, c) => `${a}, ${b} and ${c} are the top 3`, yes: (r) => r.every((x) => x <= 3) },
};

/**
 * The stretches of time still open to a new wager. A week has to be agreed before it starts. The whole month
 * can be wagered on at any point, always counts from day one, and gives the other person three days to answer.
 */
export function periods(today, rules = RULES) {
  const first = today < rules.start ? rules.start : plusDays(today, 1);
  const weeks = rules.wagerWeeks.map(([since, end], i) => ({ key: "w" + (i + 1), name: `Week ${i + 1}`, since, start: since, end })).filter((w) => w.start > today);
  return first > rules.end ? weeks : [...weeks, { key: "month", name: "Whole month", since: rules.start, start: [plusDays(first, 2), rules.end].sort()[0], end: rules.end }];
}
/** Wagers are called the moment they end: midnight after a week, or when the contest closes. What is on the site then is what counts. */
export const hasEnded = (end, today, at = Date.now(), rules = RULES) => (end === rules.end ? at >= Date.parse(rules.closesAt) : today > end);

const between = (days, start, end) => Object.entries(days || {}).filter(([d]) => d >= start && d <= end).sort(([a], [b]) => (a < b ? -1 : 1));
export const measure = (days, metric, start, end) => METRICS[metric].of(between(days, start, end));

/** Everyone's place over some days. Level on points: more hard minutes, then more days with a point, then fewer manual entries. */
export function standings(players, start, end) {
  const rows = players.map((p) => { const l = between(p.days, start, end);
    return { id: p.id, name: p.name, by: [add(l, (d) => d.points), add(l, (d) => d.z3), l.filter(([, d]) => d.points > 0).length, -add(l, (d) => d.manuals)] }; });
  const cmp = (a, b) => { for (let i = 0; i < a.by.length; i++) if (a.by[i] !== b.by[i]) return b.by[i] - a.by[i]; return 0; };
  rows.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  return rows.map((r) => ({ id: r.id, name: r.name, points: r.by[0], place: r.by[0] ? 1 + rows.filter((o) => cmp(o, r) < 0).length : Infinity }));
}

/** Where a wager stands right now. ahead: 1 the challenger, 2 the other person, 0 level or too soon to say. */
export function judge(b, players) {
  const days = (id) => players.find((p) => p.id === id)?.days, side = (yes) => (yes === !b.flip ? 1 : 2);
  if (b.kind === "race") {
    const table = standings(players, b.since, b.end_date), place = (id) => table.find((r) => r.id === id)?.place ?? Infinity;
    const ahead = table.some((r) => r.points) ? side(RACES[b.race].yes([b.pick_id, b.rival_id, b.third_id].slice(0, RACES[b.race].need).map(place))) : 0;
    // Nobody scoring at all means it didn't happen, once it's over
    return { ahead, over: ahead || side(false), table: table.filter((r) => r.points).slice(0, 3).map(({ name, points, place }) => ({ name, points, place })) };
  }
  const a = measure(days(b.pick_id), b.metric, b.since, b.end_date);
  if (b.kind === "goal") return { from_score: a, ahead: a >= b.target ? side(true) : 0, over: side(a >= b.target) };
  const z = measure(days(b.rival_id), b.metric, b.since, b.end_date), points = (id) => measure(days(id), "points", b.since, b.end_date);
  let gap = a - z;
  if (!gap && METRICS[b.metric].ties) gap = points(b.pick_id) - points(b.rival_id);
  const ahead = gap > 0 ? 1 : gap < 0 ? 2 : 0;
  return { from_score: a, to_score: z, ahead, over: ahead };
}

/** The wager in a few words, from the challenger's side. */
export function describeBet(b) {
  const names = [b.pick_name, b.rival_name, b.third_name];
  if (b.kind === "race") { const r = RACES[b.race]; return !b.flip ? r.text(...names) : r.not ? r.not(...names) : "anything but " + r.text(...names); }
  const m = METRICS[b.metric];
  if (b.kind === "goal") return `${b.pick_name} ${b.flip ? "doesn’t get" : "gets"} ${m.goal(b.target)}`;
  return b.pick_id === b.from_id && b.rival_id === b.to_id ? m.most[0].toUpperCase() + m.most.slice(1) : `${b.pick_name} beats ${b.rival_name}: ${m.most}`;
}

/** Tokens won and lost by each person, best first. */
export function ranking(bets) {
  const by = new Map();
  const row = (id, name) => by.get(id) ?? by.set(id, { id, name, net: 0, won: 0, lost: 0 }).get(id);
  for (const b of bets) {
    const a = row(b.from_id, b.from_name), z = row(b.to_id, b.to_name);
    if (!b.winner) continue;
    const [w, l] = b.winner === 1 ? [a, z] : [z, a];
    const n = b.winner === 1 ? b.to_amount : b.amount; // the loser’s stake
    w.net += n; w.won++; l.net -= n; l.lost++;
  }
  return [...by.values()].sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}
