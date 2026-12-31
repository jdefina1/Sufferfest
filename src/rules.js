// Everything you might want to argue about in the group chat lives here.
// Change a number, run `npm run deploy`, and the whole month re-scores.
export const RULES = {
  title: "SUFFERFEST 2027",
  start: "2027-01-01",
  end: "2027-01-31",
  timezone: "America/Los_Angeles",

  // The one cutoff, on the last day: nothing can be added or changed after it, and the last wagers settle.
  // The results get read out that evening. If you move it, move the second timer in wrangler.jsonc too.
  closesAt: "2027-01-31T17:00:00-08:00",
  // Wagers cover one of these weeks or the whole contest. Monday to Sunday, like "This week" on the
  // leaderboard. January 1 to 3 only count toward whole-month wagers.
  wagerWeeks: [["2027-01-04", "2027-01-10"], ["2027-01-11", "2027-01-17"], ["2027-01-18", "2027-01-24"], ["2027-01-25", "2027-01-31"]],
  // Recorded when someone joins. Raise it if you change what the terms mean, and everyone who
  // accepted an older version is asked to accept the new one the next time they open the site.
  termsVersion: "1.5",

  // Below zone 2 is easy, and earns nothing. Strength & Control has a flat rate instead, below.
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
  // Only shown on the profile page, so people can set their watch to match. Everything from zone 3 up scores the same.
  zone4From: 0.8,
  zone5From: 0.9,

  // Strength & Control: hard work that doesn't always raise the heart rate. Each workout
  // earns its heart rate points like anything else, or a flat 1 point a minute, whichever is higher, never both.
  // The flat rate needs heart rate too, and covers at most this many minutes a day across all of it.
  // The names are from KINDS in activity.js. The menus, the Info page and the terms all follow this list.
  strengthControl: ["strength", "pilates", "yoga", "barre"],
  flatMinutes: 30,

  // What each kudos (a fire in the feed) from someone else adds to a workout. On top of the daily cap.
  firePoints: 1,

};
