// Run with: node --test tests/*.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { winner, personalXp, band, pairXp, record, bests, questFor, badges, WIN_XP } from "../progress.js";
import { xp } from "../streak.js";

const g = (game, A, B, extra = {}) => ({ game, scores: { A, B }, at: (g.t = (g.t || 0) + 1), day: "2026-12-11", ...extra });
const hist = (...gs) => Object.fromEntries(gs.map((x, i) => ["k" + i, x]));

test("a game ended early has no winner and no record", () => {
  assert.equal(winner(g("jam", 5, 3)), "A");
  assert.equal(winner(g("jam", 3, 3)), "draw");
  assert.equal(winner(g("jam", 5, 3, { early: true })), null);
  assert.deepEqual(bests(hist(g("jam", 50, 3, { early: true }))), {});
});

test("personal XP is your own points (doubled on the quest game) plus a bonus per win", () => {
  const h = hist(g("jam", 10, 4), g("taboo", 3, 6, { mult: 2 }));
  assert.equal(personalXp(h, "A"), 10 + WIN_XP + 3 * 2);
  assert.equal(personalXp(h, "B"), 4 + 6 * 2 + WIN_XP);
  assert.equal(personalXp(hist(g("jam", -2, 4)), "A"), 0); // a negative score never takes XP away
});

test("bands start at 4.0 and step up with XP", () => {
  assert.equal(band(0).band, "4.0");
  assert.equal(band(39).band, "4.0");
  assert.equal(band(40).band, "4.5");
  assert.equal(band(550).band, "7.0");
  assert.equal(band(99999).band, "9.0");
  assert.equal(band(99999).to, null);
});

test("pair XP matches the stage XP in streak.js", () => {
  const h = hist(g("jam", 10, 4), g("taboo", 3, 6, { mult: 2 }));
  assert.equal(pairXp(h), 14 + 18);
  assert.equal(xp(h), pairXp(h));
});

test("win runs count in order and reset on a loss or draw", () => {
  const h = hist(g("a", 2, 1), g("a", 2, 1), g("a", 1, 2), g("a", 2, 1), g("a", 2, 1), g("a", 2, 1), g("a", 1, 1, { early: true }));
  assert.deepEqual(record(h, "A"), { wins: 5, losses: 1, draws: 0, run: 3, best: 3 });
  assert.deepEqual(record(h, "B"), { wins: 1, losses: 5, draws: 0, run: 0, best: 1 });
});

test("records only go up and name who set them", () => {
  const h = hist(g("chain", 12, 9), g("chain", 7, 15), g("chain", 10, 3));
  assert.deepEqual(bests(h).chain, { score: 15, by: "B", day: "2026-12-11" });
});

test("the daily quest is the same for everyone on a date", () => {
  const games = ["a", "b", "c", "d"];
  assert.equal(questFor("2026-12-11", games), questFor("2026-12-11", games));
  assert.ok(games.includes(questFor("2026-12-12", games)));
});

test("badges come from history and feats", () => {
  const h = hist(g("jam", 5, 1, { feats: { A: ["minute", "perfect"] } }), g("taboo", 5, 1), g("wyr", 5, 1));
  const got = Object.fromEntries(badges(h, "A").map((b) => [b.id, b.got]));
  assert.equal(got.first, true);
  assert.equal(got.hattrick, true);
  assert.equal(got.minute, true);
  assert.equal(got.perfect, true);
  assert.equal(got.fire, false);
  assert.equal(got.record, true);
  assert.equal(badges(h, "B").find((b) => b.id === "first").got, false);
});
