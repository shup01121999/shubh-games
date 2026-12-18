// Personal progress, records and badges. Pure functions over the saved game history, so nothing here
// can be edited by hand: every number is worked out again from finished games, on both phones alike.
//
// A history entry: { game, day, at, scores: {A, B}, mult, early, feats: {A: [...], B: [...]} }
//   mult  – 2 on the day's quest game, else 1 (XP only; the scores themselves are what was played)
//   early – the game was ended before its last round: no winner, no record

/** Personal rank, shown as an IELTS-style band. Each band needs this much personal XP. */
export const BANDS = [
  [0, "4.0"], [40, "4.5"], [100, "5.0"], [180, "5.5"], [280, "6.0"], [400, "6.5"],
  [550, "7.0"], [730, "7.5"], [950, "8.0"], [1200, "8.5"], [1500, "9.0"],
];
export const WIN_XP = 10;

const entries = (history) => Object.values(history || {}).filter(Boolean).sort((a, b) => (a.at || 0) - (b.at || 0));
const pts = (g, p) => Math.max(0, g?.scores?.[p] || 0);

/** Who won a finished game: a seat ("A"…"E"), "draw" when the top score is shared, or null when it was ended early. */
export function winner(g) {
  if (!g || g.early) return null;
  const s = Object.entries(g.scores || {}).map(([p, v]) => [p, v || 0]);
  if (!s.length) return "draw";
  const top = Math.max(...s.map(([, v]) => v));
  const at = s.filter(([, v]) => v === top);
  return at.length > 1 ? "draw" : at[0][0];
}
const sum = (g) => Object.keys(g?.scores || {}).reduce((n, p) => n + pts(g, p), 0);

/** Personal XP: your own points (doubled on the quest game) plus a bonus for each win. */
export function personalXp(history, p) {
  return entries(history).reduce((n, g) => n + pts(g, p) * (g.mult || 1) + (winner(g) === p ? WIN_XP : 0), 0);
}

/** { band: "6.5", index, xp, from, to } — to is null at the top band. */
export function band(xp) {
  let i = 0;
  while (i < BANDS.length - 1 && xp >= BANDS[i + 1][0]) i++;
  return { band: BANDS[i][1], index: i, xp, from: BANDS[i][0], to: BANDS[i + 1]?.[0] ?? null };
}

/** Pair XP for the shared stage: everybody's points, doubled on the quest game. */
export function pairXp(history) {
  return entries(history).reduce((n, g) => n + sum(g) * (g.mult || 1), 0);
}

export const STAGES = ["", "First Words", "Small Talk", "Storytellers", "Quick Thinkers", "Debaters",
  "Smooth Talkers", "Wordsmiths", "Examiners' Favourites", "Fluent Pair", "Band 9 Legends"];

/** Wins, losses, draws, the current win run and the longest one, for player [p]. */
export function record(history, p) {
  let wins = 0, losses = 0, draws = 0, run = 0, best = 0;
  for (const g of entries(history)) {
    const w = winner(g);
    if (!w) continue;
    if (w === "draw") { draws++; run = 0; }
    else if (w === p) { wins++; run++; best = Math.max(best, run); }
    else { losses++; run = 0; }
  }
  return { wins, losses, draws, run, best };
}

/** Best single-game score per game, from history: { game: { score, by, day } }. Early-ended games don't count. */
export function bests(history) {
  const out = {};
  for (const g of entries(history)) {
    if (g.early) continue;
    for (const p of Object.keys(g.scores || {})) {
      const s = g.scores?.[p] || 0;
      if (s > 0 && s > (out[g.game]?.score || 0)) out[g.game] = { score: s, by: p, day: g.day };
    }
  }
  return out;
}

/** Today's quest: one game a day earns double XP. The same on both phones (it depends only on the date). */
export function questFor(day, games) {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return games[h % games.length];
}

/** Badges, earned for good and worked out from history, so they can't be lost. */
export const BADGES = [
  { id: "first", icon: "🥇", name: "First win", hint: "Win a game" },
  { id: "hattrick", icon: "🎩", name: "Hat-trick", hint: "Win 3 games in a row" },
  { id: "perfect", icon: "💯", name: "Perfect answer", hint: "Get all four criteria on one answer" },
  { id: "minute", icon: "⏱️", name: "Full minute", hint: "Talk a full minute in Just a Minute" },
  { id: "fire", icon: "🔥", name: "On fire", hint: "A combo of 5 in one game" },
  { id: "explorer", icon: "🧭", name: "Explorer", hint: "Play 8 different games" },
  { id: "record", icon: "🏆", name: "Record holder", hint: "Hold the record in any game" },
  { id: "band7", icon: "🎓", name: "Band 7", hint: "Reach band 7.0" },
];

export function badges(history, p) {
  const list = entries(history);
  const feats = new Set(list.flatMap((g) => g.feats?.[p] || []));
  const r = record(history, p);
  const played = new Set(list.map((g) => g.game));
  const got = {
    first: r.wins > 0,
    hattrick: r.best >= 3,
    perfect: feats.has("perfect"),
    minute: feats.has("minute"),
    fire: feats.has("fire"),
    explorer: played.size >= 8,
    record: Object.values(bests(history)).some((b) => b.by === p),
    band7: band(personalXp(history, p)).index >= 6,
  };
  return BADGES.map((b) => ({ ...b, got: !!got[b.id] }));
}
