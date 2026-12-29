// One list of activity types for every source, so "Traditional Strength Training" from an
// Apple Watch, strength_training from a Garmin and a manual entry all hit the same rule.
export const KINDS = {
  run: "Run", ride: "Ride", swim: "Swim", walk: "Walk", hike: "Hike", row: "Row", elliptical: "Elliptical",
  strength: "Weight training", hiit: "HIIT", ski: "Ski or snowboard", skitour: "Ski tour or nordic",
  climb: "Climb", surf: "Surf or paddle", yoga: "Yoga or mobility", sport: "Sport", other: "Other workout",
};
export const isKind = (k) => Object.hasOwn(KINDS, k);

const PATTERNS = [
  ["strength", /strength|weight[\s_-]*(train|lift)|weights|weightlift|powerlift|\blifting\b|bodybuild/],
  ["hiit", /hiit|high[\s_-]*intensity|crossfit|cross[\s_-]*fit|circuit|bootcamp/],
  ["skitour", /nordic|cross[\s_-]*country[\s_-]*ski|back[\s_-]*country|ski[\s_-]*tour|skin(ning)?\b|snowshoe/],
  ["ski", /ski(?!p)|snowboard|snow[\s_-]*sport/],
  ["run", /run|jog|treadmill/],
  ["elliptical", /elliptical|cross[\s_-]*trainer|arc[\s_-]*trainer/],
  ["swim", /swim/],
  ["surf", /surf|paddl|kayak|canoe|\bsup\b/],
  ["row", /\brow|rowing|\berg\b/],
  ["ride", /cycl|bik(e|ing)|\bride\b|riding|spin|peloton|zwift/],
  ["hike", /hik|mountaineer|ruck/],
  ["climb", /climb|boulder/],
  ["walk", /walk/],
  ["yoga", /yoga|pilates|stretch|mobility|flexib|barre|cooldown/],
  ["sport", /soccer|football|basketball|tennis|pickleball|volleyball|golf|hockey|baseball|softball|lacrosse|rugby|squash|racquet|racket|badminton|boxing|martial|disc|frisbee/],
];
/** Best guess from words, or null if nothing matches. */
export function kindFromText(text) {
  const t = String(text || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  if (!t) return null;
  for (const [kind, re] of PATTERNS) if (re.test(t)) return kind;
  return null;
}

const FIT_SPORT = {
  1: "run", 2: "ride", 5: "swim", 6: "sport", 7: "sport", 8: "sport", 9: "sport", 11: "walk", 12: "skitour",
  13: "ski", 14: "ski", 15: "row", 16: "hike", 17: "hike", 19: "surf", 21: "ride", 25: "sport", 31: "climb",
  35: "skitour", 37: "surf", 38: "surf", 41: "surf", 47: "sport", 62: "hiit", 64: "sport",
};
/** From a .fit file's sport and sub-sport numbers, or null if it only says "generic". */
export function kindFromFit(sport, sub) {
  if (sub === 20) return "strength";
  if (sub === 70) return "hiit";
  if (sub === 43 || sub === 44 || sub === 19) return "yoga";
  if (sub === 37) return "skitour"; // backcountry
  if (sub === 14) return "row"; // indoor rowing
  if (sub === 15) return "elliptical";
  return FIT_SPORT[sport] || null;
}

/**
 * Settle on one type. If either the app or the file says weight training, it is weight training:
 * otherwise a mislabeled lift would earn heart rate points. A title is only used as a last resort.
 */
export function pickKind({ appType, fitKind, title }) {
  const app = kindFromText(appType);
  if (app === "strength" || fitKind === "strength") return "strength";
  return app || fitKind || kindFromText(title) || "other";
}
