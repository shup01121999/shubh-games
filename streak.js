// The shared streak, streak freezes and the pair level. Pure functions: no Firebase here,
// so both phones compute the same thing and the rules can be tested on their own.
//
// Streak: a day counts when the two of you finish at least one game (rooms/<code>/days/<date>).
// Freezes (like LinkedIn's): every 7 straight days earns one, holding at most 2. A missed day
// uses one automatically, so the streak survives. Until the streak reaches 14 days, a freeze
// expires 14 days after it was earned; from 14 days on, freezes never expire and are topped
// back up to 2 after each day you play.

export const MAX_FREEZES = 2;
export const EARN_EVERY = 7;
export const EXPIRE_DAYS = 14;
export const SAFE_STREAK = 14;

/** "2026-12-09" + n days, in calendar days (no time zones involved). */
export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** A fresh freeze state, settled up to the day before [from]. */
export function empty(from) {
  return { through: addDays(from, -1), run: 0, since: 0, have: [], used: {} };
}

/**
 * Brings the stored freeze state [fz] up to date with the played [days] ({ "YYYY-MM-DD": {...} }).
 * Every day after fz.through is settled in order, up to yesterday, and today too once it's played
 * (so a freeze earned today shows at once). Returns the new state, or null if nothing changed.
 *   run   – streak in played days (frozen days keep it alive but don't add to it)
 *   since – played days since the last freeze was earned (or since the streak began)
 *   have  – freezes held: [{ at: day earned, exp: last day it can be used, or "" for never }]
 *   used  – { day: true } for each missed day a freeze covered
 */
export function settle(fz, days, today) {
  const keys = Object.keys(days || {}).sort();
  let s = fz && fz.through ? structuredClone({ ...empty(today), ...fz, have: fz.have || [], used: fz.used || {} }) : null;
  if (!s) {
    if (!keys.length) return null;
    s = empty(keys[0]);
  }
  const last = days?.[today] ? today : addDays(today, -1);
  if (s.through >= last) return null;
  for (let d = addDays(s.through, 1); d <= last; d = addDays(d, 1)) {
    s.have = s.have.filter((f) => !f.exp || f.exp >= d);
    if (days?.[d]) {
      s.run++;
      s.since++;
      if (s.since >= EARN_EVERY) {
        s.since = 0;
        if (s.have.length < MAX_FREEZES) s.have.push({ at: d, exp: addDays(d, EXPIRE_DAYS) });
      }
      if (s.run >= SAFE_STREAK) {
        // A long streak keeps two freezes for good.
        s.have = Array.from({ length: MAX_FREEZES }, (_, i) => ({ at: s.have[i]?.at || d, exp: "" }));
      }
    } else if (s.run > 0 && s.have.length) {
      // Use the one that runs out first.
      s.have.sort((a, b) => (a.exp || "9999") < (b.exp || "9999") ? -1 : 1);
      s.have.shift();
      s.used[d] = true;
    } else {
      s.run = 0;
      s.since = 0;
      s.have = [];
    }
    s.through = d;
  }
  return s;
}

/** What to show: streak, freezes, whether today is played, days to the next freeze, and the next freeze's expiry. */
export function status(fz, days, today) {
  // Firebase drops empty lists and objects, so a stored state may lack them.
  const s = settle(fz, days, today) || { ...empty(today), ...(fz || {}) };
  s.have = s.have || []; s.used = s.used || {};
  // A missed yesterday that nothing covered has already reset the run; an un-played today doesn't count yet.
  const playedToday = !!days?.[today];
  const toFreeze = s.have.length >= MAX_FREEZES ? 0 : EARN_EVERY - s.since;
  const expiring = s.have.filter((f) => f.exp).map((f) => f.exp).sort()[0] || null;
  return { streak: s.run, freezes: s.have.length, playedToday, toFreeze, expiring, used: s.used || {}, state: s };
}

// ── Pair level: grows with points (XP), and makes the games harder ──────────

/** XP needed to reach level L: 0, 100, 300, 600, 1000 … (each level 100 more than the last). */
export const xpFor = (level) => 50 * level * (level - 1);
export const MAX_LEVEL = 10;

/** XP = all points ever scored in games, doubled on the day's quest game (spending coins in the shop doesn't lower it). */
export function xp(history) {
  return Object.values(history || {}).reduce((n, g) => n + Object.values(g?.scores || {}).reduce((t, v) => t + Math.max(0, v || 0), 0) * (g?.mult || 1), 0);
}

export function level(xpTotal) {
  let l = 1;
  while (l < MAX_LEVEL && xpTotal >= xpFor(l + 1)) l++;
  return l;
}

/** From [easy] at level 1 to [hard] at the top level, in whole steps. */
const lerp = (easy, hard, l) => Math.round(easy + (hard - easy) * (Math.min(l, 9) - 1) / 8);

/** Timers and lengths at a level. Word Chain 20 s → 12 s, Synonym Tennis 10 s → 7 s, more rounds every 3 levels. */
export function tuning(l) {
  const extra = Math.floor((l - 1) / 3);
  return {
    chainSecs: lerp(20, 12, l),
    synonymSecs: lerp(10, 7, l),
    chainTarget: 15 + 3 * extra,
    synonymTarget: 12 + 3 * extra,
    rounds: (base) => base + extra * (base >= 6 ? 2 : 1),
    hard: l >= 7 ? 2 : l >= 4 ? 1 : 0, // 0: everyday prompts · 1: mixed · 2: mostly hard
  };
}
