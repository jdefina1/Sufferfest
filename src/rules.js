// Everything you might want to argue about in the group chat lives here.
// Change a number, run `npm run deploy`, and the whole month re-scores.
export const RULES = {
  title: "SUFFERFEST 2027",
  start: "2027-01-01",
  end: "2027-01-31",
  timezone: "America/Los_Angeles",

  // Last day people can add or change workouts, and last day to raise a dispute.
  // The site enforces the first one. Both appear in the terms.
  entriesClose: "2027-02-02",
  disputesClose: "2027-02-04",
  // Recorded when someone joins. Raise it if you change what the terms mean.
  termsVersion: "1.0",

  pointsPerMinute: { zone2: 1, zone3: 2 },

  // Daily cap on minutes that count. Your highest-scoring minutes count first.
  capMinutes: { weekday: 120, weekend: 240 },
  // Dates that should get the weekend cap, e.g. ["2027-01-01", "2027-01-18"]
  extraWeekendDays: [],

  // "reserve": percent of the gap between resting and max heart rate.
  // "max": percent of max heart rate.
  zoneMethod: "reserve",
  zone2From: 0.6,
  zone3From: 0.7,

  // Weight training scores 1 point a minute at any heart rate, up to this many minutes a day.
  // Set flatStrength to false to score it on heart rate like everything else.
  flatStrength: true,
  flatStrengthMinutes: 30,
};
