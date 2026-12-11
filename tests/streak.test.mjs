// Run with: node --test tests/*.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, status, addDays, xp, level, xpFor, tuning } from "../streak.js";

const D0 = "2026-12-01";
/** Days played: the offsets from D0 that were played. */
const played = (...offsets) => Object.fromEntries(offsets.map((o) => [addDays(D0, o), { games: 1 }]));
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const day = (n) => addDays(D0, n);

test("a day counts when a game is finished; a missed day with no freeze ends the streak", () => {
  assert.equal(status(null, played(0, 1, 2), day(2)).streak, 3);
  assert.equal(status(null, played(0, 1, 2), day(3)).streak, 3);           // today not played yet: still 3
  assert.equal(status(null, played(0, 1, 2), day(4)).streak, 0);           // yesterday missed, no freeze
  assert.equal(status(null, played(0, 1, 3), day(3)).streak, 1);
});

test("7 straight days earn a freeze, and a missed day uses it", () => {
  const s7 = status(null, played(...range(0, 6)), day(6));
  assert.equal(s7.freezes, 1);
  assert.equal(s7.toFreeze, 7);
  assert.equal(status(null, played(...range(0, 5)), day(5)).toFreeze, 1);  // 1 more day to earn one
  // Day 7 missed: the freeze covers it, the streak survives and goes on.
  const s = status(null, played(...range(0, 6), 8, 9), day(9));
  assert.equal(s.streak, 9);
  assert.equal(s.freezes, 0);
  assert.deepEqual(Object.keys(s.used), [day(7)]);
});

test("at most 2 freezes", () => {
  assert.equal(status(null, played(...range(0, 13)), day(13)).freezes, 2);
  assert.equal(status(null, played(...range(0, 12)), day(12)).freezes, 1);
});

test("before a 14-day streak, a freeze expires 14 days after it was earned", () => {
  const s = settle(null, played(...range(0, 6)), day(6));
  assert.equal(s.have[0].exp, day(20));                                      // earned day 6, usable through day 20
  const held = { through: day(19), run: 9, since: 2, have: [{ at: day(6), exp: day(20) }], used: {} };
  assert.ok(settle(held, {}, day(21)).used[day(20)]);                       // a miss on day 20 is covered
  const late = { ...held, through: day(20) };
  const gone = settle(late, {}, day(22));                                    // on day 21 it has expired
  assert.equal(gone.used[day(21)], undefined);
  assert.equal(gone.run, 0);
});

test("from a 14-day streak, freezes never expire and refill to 2", () => {
  const days = played(...range(0, 13));
  const s = settle(null, days, day(13));
  assert.equal(s.run, 14);
  assert.deepEqual(s.have.map((f) => f.exp), ["", ""]);
  // Miss day 14 (one used), play day 15: back to 2.
  const next = status(s, { ...days, ...played(15) }, day(15));
  assert.equal(next.streak, 15);
  assert.equal(next.freezes, 2);
  assert.ok(next.used[day(14)]);
  // Two misses in a row are covered, a third ends it.
  assert.equal(status(s, days, day(16)).streak, 14);
  assert.equal(status(s, days, day(17)).streak, 0);
});

test("settling is idempotent and both phones get the same result", () => {
  const days = played(...range(0, 9));
  const a = settle(null, days, day(9));
  assert.equal(settle(a, days, day(9)), null);
  assert.deepEqual(settle(settle(null, days, day(5)), days, day(9)), a);
});

test("pair level grows with points and makes games harder", () => {
  assert.equal(level(0), 1);
  assert.equal(level(xpFor(2)), 2);
  assert.equal(level(99), 1);
  assert.equal(level(1e9), 10);
  assert.equal(xp({ a: { scores: { A: 10, B: 5 } }, b: { scores: { A: 3, B: -1 } } }), 18);
  assert.equal(tuning(1).chainSecs, 20);
  assert.equal(tuning(9).chainSecs, 12);
  assert.equal(tuning(1).synonymSecs, 10);
  assert.equal(tuning(9).synonymSecs, 7);
  assert.equal(tuning(1).rounds(4), 4);
  assert.ok(tuning(7).rounds(8) > 8);
  assert.equal(tuning(1).hard, 0);
  assert.equal(tuning(8).hard, 2);
});

test("a stored state without empty fields (as Firebase returns it) still works", () => {
  const stored = { through: day(2), run: 3, since: 3 };   // no have, no used
  const s = status(stored, played(0, 1, 2), day(2));
  assert.equal(s.streak, 3);
  assert.equal(s.freezes, 0);
  assert.equal(status(stored, played(0, 1, 2, 3), day(3)).streak, 4);
});
