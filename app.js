// Shubh Games: English speaking games for two (IELTS and TOEFL practice), live on both phones.
//
// Rooms are permanent and locked with a password. The room's data lives at rooms/<key>, where the key is
// derived from the room id and the password (PBKDF2), so the guest link alone opens nothing.
//   Host link  (owner, e.g. a button in your own app):  #r=<roomId>&h=<hostKey>&pw=<password>
//   Guest link (send this; say the password separately): #r=<roomId>
// Seat A is the host, seat B the guest. A room holds two players ("duo"); a phone can hold only one seat,
// and the guest seat, once taken, belongs to that phone until the host frees it.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getDatabase, ref, onValue, get, set, update, push, runTransaction, serverTimestamp, onDisconnect,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import * as C from "./content.js";
import * as S from "./streak.js";
import * as P from "./progress.js";
import { SCENES, ROLE_RUBRIC } from "./roleplay.js";

const firebaseConfig = {
  apiKey: "AIzaSyA3ZDbYQ7t4VWHSq51FejDMAYDGXKUIkv8",
  authDomain: "shubh-games.firebaseapp.com",
  databaseURL: "https://shubh-games-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "shubh-games",
  storageBucket: "shubh-games.firebasestorage.app",
  messagingSenderId: "754627863425",
  appId: "1:754627863425:web:0c0f8170de03abd7b3fe80",
};

// ── Small helpers ──────────────────────────────────────────────────────────
const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(3)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
const today = () => new Date().toLocaleDateString("en-CA");
const other = (p) => (p === "A" ? "B" : "A");
// A room is a duo (seats A and B) or a group of five (A to E). Seat A is always the host.
let SEATS = ["A", "B"];
const GROUP = () => SEATS.length > 2;
const others = (p = me) => SEATS.filter((s) => s !== p && state.players?.[s]?.name);
/** The seat after [p] among the game's players: who speaks next, and who marks the speaker. */
const after = (l, p) => { const s = l.seats || SEATS; return s[(s.indexOf(p) + 1) % s.length]; };
const AVATARS = ["👦", "👧", "🦊", "🐼", "🦁", "🐯", "🐨", "🐸", "🦉", "🐧"];

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
  json: (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
};

function newCode(n = 24) {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => abc[b % 32]).join("");
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
/** The database key for a room: slow to work out, so a password can't be tried millions of times. */
async function roomKey(roomId, password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode("shubh-games|" + roomId), iterations: 150000, hash: "SHA-256" }, base, 256);
  return hex(bits);
}

// ── Where we are ──────────────────────────────────────────────────────────
const params = new URLSearchParams(location.hash.slice(1));
window.addEventListener("hashchange", () => location.reload());
const site = location.origin + location.pathname;
const roomId = params.get("r");
const saved = (roomId && store.json("sg2:" + roomId)) || {};
let password = params.get("pw") || saved.pw || null;
// Free rooms (#g=<code>): anyone can start one for two players, no password. They keep no history, end when a
// player taps End room, and expire after 12 hours, so they leave almost nothing in the database.
const gcode = /^[a-z0-9]{16}$/.test(params.get("g") || "") ? params.get("g") : null;
const GUEST = !!gcode;
const GUEST_TTL = 12 * 3600e3;
let hostKey = GUEST ? store.json("sgg:" + gcode)?.hk || null : params.get("h") || saved.hk || null;
const guestLink = () => (GUEST ? `${site}#g=${gcode}` : `${site}#r=${roomId}`);
const hostLink = () => `${site}#r=${roomId}&h=${hostKey}&pw=${encodeURIComponent(password)}`;
// This phone's id. One phone holds one seat, so nobody ends up playing against themselves.
const device = store.get("device") || (() => { const d = newCode(12); store.set("device", d); return d; })();

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
let key = null;
const R = (p = "") => ref(db, `${GUEST ? "guest/" + gcode : "rooms/" + key}${p ? "/" + p : ""}`);
let offset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (s) => (offset = s.val() || 0));
const now = () => Date.now() + offset;

const EMPTY = { meta: {}, players: {}, totals: {}, spent: {}, days: {}, history: {}, live: null, shop: {}, redeemed: {}, kudos: {} };
let state = { ...EMPTY };
let loaded = false;
let me = null;        // "A" (host) or "B" (guest)
let seated = false;   // this phone holds its seat
let blocked = null;   // why we don't hold the seat: { kind: "name" | "full" | "busy" | "same" | "moved" }
let ui = {};          // local, unsaved ticks (scoring a turn) that must survive redraws

const name = (p) => state.players?.[p]?.name || (p === "A" ? "Host" : "Guest");
const icon = (p) => state.players?.[p]?.icon || (p === "A" ? "👦" : "👧");
const online = (p) => !!state.players?.[p]?.online;
// A duo plays when both are here; a group when two or more are. In a game, everyone who started it must be here.
const bothHere = () => (GROUP() ? SEATS.filter(online).length >= 2 : SEATS.every(online));
const here = (l) => (l?.seats || SEATS).every(online);
const isHost = () => me === "A";

// The pair stage (from all points ever scored) and what it does to the games.
const lvl = (st = state) => S.level(S.xp(st.history));
const T = () => S.tuning(lvl());
function pool(easy, hard) {
  const k = T().hard;
  return k === 0 ? easy : k === 1 ? [...easy, ...hard] : [...hard, ...hard, ...easy.slice(0, Math.ceil(easy.length / 4))];
}
const pickP = (easy, hard) => pick(pool(easy, hard));
const streakNow = (st = state) => S.status(st.freezes, st.days, today());
const fits = (g) => (g.sizes || [2]).includes(SEATS.length);
const quest = () => P.questFor(today(), Object.keys(GAMES).filter((id) => fits(GAMES[id])));
const coins = (p) => Math.max(0, (state.totals?.[p] || 0) - (state.spent?.[p] || 0));

// ── Opening a room ────────────────────────────────────────────────────────
function remember(extra = {}) {
  store.set("sg2:" + roomId, JSON.stringify({ ...saved, pw: password, ...(hostKey ? { hk: hostKey } : {}), ...extra }));
  // The password stays on this phone, not in the address bar.
  if (params.has("pw") || params.has("h")) history.replaceState(null, "", `#r=${roomId}`);
}

async function openRoom() {
  if (!password) return paint(passwordScreen());
  paint(centerMsg("Unlocking your room…"));
  key = await roomKey(roomId, password);
  let meta = (await get(R("meta"))).val();
  const owner = params.get("o");
  if (meta && hostKey && owner && params.get("del") === "1") return deleteRoom(meta, owner);
  if (!meta && hostKey) {
    // Only the owner's own app can make a room: its host link carries the owner key (o=), which the database checks.
    if (!owner) return paint(centerMsg("This room doesn't exist", "Rooms are made from Shubham's app. Ask him for a new link."));
    const hn = (params.get("hn") || "").trim().slice(0, 20);
    if (!hn) return paint(hostSetupScreen());
    try { meta = await createRoom(hn, params.get("ha") || "👦", params.get("rn") || "Learning", params.get("seats") === "5" ? 5 : 2, owner); }
    catch { return paint(centerMsg("Couldn't make the room", "The owner key in this link wasn't accepted.")); }
  }
  if (!meta) { store.del("sg2:" + roomId); password = null; return paint(passwordScreen("That password doesn't open this room.")); }
  SEATS = "ABCDE".slice(0, meta.seats === 5 ? 5 : 2).split("");
  if (hostKey) {
    if ((await sha256(hostKey)) !== meta.hostKeyHash) return paint(centerMsg("This host link doesn't belong to this room.", "Ask the room's owner for the right link."));
    me = "A";
  } else if (!GROUP()) me = "B";
  else {
    // A group room: this phone's seat if it has one, else the first free seat.
    const pl = (await get(R("players"))).val() || {};
    const guests = SEATS.slice(1);
    me = guests.find((s) => pl[s]?.device === device) || guests.find((s) => !pl[s]?.device) || "B";
  }
  remember({ seat: me });
  start();
}

async function createRoom(hostName, hostIcon, roomName, seats, owner) {
  const meta = { name: roomName.slice(0, 30) || "Learning", mode: seats === 5 ? "group" : "duo", seats, hostKeyHash: await sha256(hostKey), createdAt: serverTimestamp(), guestOpen: true };
  // The owner key goes to own/<room>, which nobody can read; the rules accept the room only with it, then it's cleared.
  await update(ref(db), { [`rooms/${key}/meta`]: meta, [`own/${key}`]: owner });
  await set(ref(db, `own/${key}`), null);
  await set(R("players/A"), { name: hostName, icon: hostIcon });
  return (await get(R("meta"))).val();
}

/** The owner's app deletes a room: everything in it goes, for every player. */
async function deleteRoom(meta, owner) {
  if ((await sha256(hostKey)) !== meta.hostKeyHash) return paint(centerMsg("This link doesn't belong to this room."));
  if (!confirm(`Delete the room "${meta.name}" for everyone? Its scores and history go too.`)) { history.replaceState(null, "", `#r=${roomId}`); return location.reload(); }
  try {
    await update(ref(db), { [`rooms/${key}`]: null, [`own/${key}`]: owner });
    await set(ref(db, `own/${key}`), null);
  } catch { return paint(centerMsg("Couldn't delete the room", "The owner key in this link wasn't accepted.")); }
  store.del("sg2:" + roomId);
  history.replaceState(null, "", location.pathname);
  paint(centerMsg("Room deleted", `"${meta.name}" is gone for everyone.`));
}

function start() {
  onValue(R(), (s) => {
    const prev = state, first = !loaded;
    if (!s.exists()) return paint(GUEST ? endedScreen() : centerMsg("This room was deleted", "Ask Shubham for a new link."));
    state = { ...EMPTY, ...(s.val() || {}) };
    loaded = true;
    if (!first) celebrate(prev);
    settleFreezes();
    if (seated && !first) {
      for (const o of SEATS.filter((x) => x !== me)) {
        if (!prev.players?.[o]?.online && online(o)) toast(`${icon(o)} ${name(o)} is here`);
        else if (prev.players?.[o]?.online && !online(o)) toast(`${name(o)} went offline`);
      }
      if (prev.live?.phase === "howto" && state.live?.phase === "count") toast("Both ready. Here we go!");
    }
    // Someone moved this seat to another phone: this one steps aside.
    if (seated && state.players?.[me]?.device && state.players[me].device !== device) { seated = false; blocked = { kind: "moved" }; }
    // Back after a dropped connection (or another tab closed): say we're here again.
    else if (seated && state.players?.[me] && !state.players[me].online) {
      update(R(`players/${me}`), { online: true, seen: serverTimestamp() });
      onDisconnect(R(`players/${me}`)).update({ online: false, seen: serverTimestamp() });
    }
    if (first) claimSeat(); else render();
  });
  setInterval(tick, 300);
}

/** Takes this phone's seat. [force] moves the host's seat here from another phone. [profile] is a new guest's name. */
async function claimSeat(force = false, profile = null) {
  if (SEATS.some((s) => s !== me && state.players?.[s]?.device === device)) { blocked = { kind: "same" }; return render(); }
  // In a group room a free seat is open to the next phone; in a duo the host opens the guest seat.
  const guestOpen = GROUP() ? !state.players?.[me]?.device : !!state.meta?.guestOpen;
  if (me !== "A" && !profile && state.players?.[me]?.device !== device) {
    blocked = { kind: state.players?.[me]?.device && !guestOpen ? "full" : "name" };
    return render();
  }
  const mine = R(`players/${me}`);
  let why = null;
  const res = await runTransaction(mine, (cur) => {
    why = null;
    if (cur?.device && cur.device !== device) {
      if (me === "A" && cur.online && !force) { why = "busy"; return; }
      if (me !== "A" && !(GROUP() ? false : guestOpen)) { why = "full"; return; }
    }
    return { ...(cur || {}), ...(profile || {}), online: true, device, seen: Date.now() };
  });
  if (!res.committed) { blocked = { kind: why || "busy" }; return render(); }
  if (me === "B" && !GROUP() && guestOpen) await update(R("meta"), { guestOpen: false });
  blocked = null; seated = true;
  onDisconnect(mine).update({ online: false, seen: serverTimestamp() });
  render();
}

// Missed days use a freeze, and freezes are earned, in one transaction, so both phones agree.
let settling = false;
async function settleFreezes() {
  if (GUEST || settling || !S.settle(state.freezes, state.days, today())) return;
  settling = true;
  try { await runTransaction(R("freezes"), (cur) => S.settle(cur, state.days, today()) ?? undefined); } catch {}
  settling = false;
}

/** Toasts when something good happened: streak milestones, a freeze, a new stage, a new band. */
function celebrate(prev) {
  const a = streakNow(prev), b = streakNow();
  if (b.streak > a.streak && [7, 14, 30, 50, 100].includes(b.streak)) toast(`🔥 ${b.streak}-day streak together!`);
  else if (b.freezes > a.freezes && b.streak > 0) toast(`❄️ Streak freeze earned (${b.freezes}/2).`);
  if (lvl() > lvl(prev)) toast(`⭐ Stage ${lvl()}: ${P.STAGES[lvl()]}. The games get a little harder.`);
  for (const p of SEATS) {
    const was = P.band(P.personalXp(prev.history, p)), is = P.band(P.personalXp(state.history, p));
    if (is.index > was.index) toast(`🎓 ${p === me ? "You reached" : name(p) + " reached"} band ${is.band}!`);
  }
}

let toastTimer;
function toast(text) {
  let t = $("#toast");
  if (!t) { t = h("div", { id: "toast", class: "toast" }); document.body.append(t); }
  t.textContent = text; t.classList.add("show");
  if (navigator.vibrate) navigator.vibrate(60);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

async function shareGuest() {
  const url = guestLink();
  const text = GUEST ? "Join me for English speaking games:" : "Join me for English games (I'll tell you the password):";
  if (navigator.share) { try { await navigator.share({ title: "Shubh Games", text, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  copy(url, GUEST ? "Link copied. Send it to your partner." : "Guest link copied. Tell them the password separately.");
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt("Copy this:", text); }
}

// ── Actions on the shared game (transactions, so both phones agree) ──────
function act(fn) {
  return runTransaction(R("live"), (live) => {
    if (!live) return live;
    const next = fn(structuredClone(live));
    return next === undefined ? live : next;
  });
}

/**
 * Adds points. [good] true counts toward a combo (3 in a row: +1 bonus each; 5 in a row: the On fire badge);
 * false breaks it. Points come from the game or from the other player, never from yourself.
 */
function award(l, p, n, why, good = null) {
  l.scores[p] = (l.scores[p] || 0) + n;
  l.log = [...(l.log || []).slice(-30), `${name(p)} ${n >= 0 ? "+" : ""}${n} · ${why}`];
  l.combo ||= {};
  if (good === true) {
    l.combo[p] = (l.combo[p] || 0) + 1;
    if (l.combo[p] >= 3) { l.scores[p] += 1; l.log.push(`${name(p)} +1 · combo ×${l.combo[p]} 🔥`); }
    if (l.combo[p] >= 5) feat(l, p, "fire");
  } else if (good === false) l.combo[p] = 0;
  return l;
}
const miss = (l, p) => { l.combo ||= {}; l.combo[p] = 0; return l; };
function feat(l, p, f) { l.feats ||= {}; l.feats[p] = [...new Set([...(l.feats[p] || []), f])]; }

let saving = null;
function finishGame() { return (saving ||= saveGame().finally(() => { saving = null; })); }
async function saveGame() {
  // Saves the result once, whichever phone gets there first. History is only ever added to.
  const res = await runTransaction(R("live"), (x) => { if (!x || x.saved || x.phase !== "end") return; x.saved = true; return x; });
  if (!res.committed || GUEST) return;
  const l = res.snapshot.val();
  const scores = Object.fromEntries((l.seats || SEATS).map((p) => [p, l.scores?.[p] || 0]));
  const secs = Math.round((now() - (l.playAt || l.startedAt)) / 1000);
  await push(R("history"), { game: l.game, at: serverTimestamp(), day: today(), scores, secs, mult: l.mult || 1, early: !!l.early, feats: l.feats || {} });
  await runTransaction(R("totals"), (t) => { const n = { ...(t || {}) }; for (const [p, v] of Object.entries(scores)) n[p] = (n[p] || 0) + Math.max(0, v); return n; });
  // A game ended early still gives XP, but only a finished game keeps the streak going.
  if (!l.early) await runTransaction(R(`days/${today()}`), (d) => ({ games: (d?.games || 0) + 1, secs: (d?.secs || 0) + secs }));
}

// Timers and the 3-2-1: whichever phone notices first applies it (once, by its id).
function tick() {
  const l = state.live;
  if (!l || !here(l)) return;
  const g = GAMES[l.game];
  if (l.phase === "count" && now() >= l.goAt) {
    const id = l.goAt;
    act((x) => { if (x.phase !== "count" || x.goAt !== id) return; x.phase = "play"; x.playAt = now(); return GAMES[x.game].begin ? GAMES[x.game].begin(x) : x; });
  }
  if (l.phase === "play" && l.deadline && now() > l.deadline && g?.timeout) {
    const id = l.deadline;
    act((x) => (x.deadline === id ? g.timeout(x) : undefined));
  }
  const t = $("#timer");
  if (t && l.deadline) t.textContent = Math.max(0, Math.ceil((l.deadline - now()) / 1000)) + "s";
  const c = $("#count");
  if (c && l.goAt) c.textContent = Math.max(1, Math.ceil((l.goAt - now()) / 1000));
}

// ── Pieces the games share ────────────────────────────────────────────────
const nextTurn = (l, secs) => { l.turn = other(l.turn); l.round = (l.round || 0) + 1; l.deadline = secs ? now() + secs * 1000 : null; return l; };
const endIfDone = (l) => { if (l.round >= l.maxRounds) l.phase = "end"; return l; };
const card = (...k) => h("div", { class: "card" }, ...k);
const big = (t) => h("div", { class: "big" }, t);
const timer = () => h("div", { id: "timer", class: "timer" });
const whoTurn = (l, verb = "TURN") => h("div", { class: "kicker" }, `${l.turn === me ? "YOUR " + verb : name(l.turn).toUpperCase() + "'S " + verb} · ${Math.min(l.round + 1, l.maxRounds)}/${l.maxRounds}`);
const turnId = (l) => `${l.startedAt}:${l.round}:${l.data?.i ?? ""}`;

/** Tick boxes the listener uses to score an answer; one point each. They survive redraws until the turn moves on. */
function checks(l, items, label, give) {
  const id = turnId(l);
  if (ui.id !== id) ui = { id, on: new Set() };
  const on = ui.on;
  const txt = () => `Give ${on.size} point${on.size === 1 ? "" : "s"}`;
  const btn = h("button", { class: "primary" }, txt());
  const boxes = items.map(([k, hint]) => h("button", { class: "check" + (on.has(k) ? " on" : ""), onclick: (e) => {
    on.has(k) ? on.delete(k) : on.add(k); e.currentTarget.classList.toggle("on"); btn.textContent = txt();
  } }, h("b", {}, k), hint ? h("span", {}, hint) : null));
  btn.addEventListener("click", () => { const n = on.size; ui = {}; give(n); });
  return card(h("div", { class: "kicker" }, label), h("div", { class: "checks" }, boxes), btn);
}
/** The four IELTS speaking criteria (TOEFL scores much the same things). */
const RUBRIC = [
  ["Fluency", "kept going, few long pauses"], ["Vocabulary", "precise, varied words"],
  ["Grammar", "mostly correct, some longer sentences"], ["Pronunciation", "clear and easy to follow"],
];
const rubric = (l, who, give) => checks(l, RUBRIC, `Score ${name(who)}'s answer`, give);
/** Rubric points go to the speaker; 4/4 earns the Perfect badge, 3+ keeps a combo going. */
function rubricAward(x, p, n, why, mult = 1) {
  if (n === 4) feat(x, p, "perfect");
  return award(x, p, n * mult, why, n >= 3 ? true : n <= 1 ? false : null);
}

async function checkWord(w) {
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
    return r.status !== 404;
  } catch { return true; } // offline: trust the players
}

// ── The games ─────────────────────────────────────────────────────────────
// Each game: title, group, minutes, why (what it trains), rules, scoring, start(), view(live, mine),
// and optionally begin(live) (when play starts) and timeout(live).
/** Group games move round the players in order; the next player marks the speaker. */
const nextIn = (l, secs) => { l.turn = after(l, l.turn); l.round = (l.round || 0) + 1; l.deadline = secs ? now() + secs * 1000 : null; return l; };

const GAMES = {
  roleplay: {
    title: "Book Role-play", group: "Role-play", minutes: 10, sizes: [2, 5],
    why: "Reading aloud with feeling: stress, tone and pace, the parts of pronunciation that tests reward.",
    rules: ["Each of you plays a character from a famous book. Your lines show on your phone.", "Read your line aloud with the tone in brackets. Act it!", "The next player marks your line, then it moves on.", "With fewer players than characters, some of you play two parts."],
    scoring: "+1 per mark: clear, tone, stress, pace (4 per line). 4/4 earns the Perfect badge.",
    start(seats) {
      const ok = SCENES.map((sc, i) => [sc, i]).filter(([sc]) => (seats.length > 2) === (sc.cast.length > 2));
      const [sc, s] = pick(ok.length ? ok : SCENES.map((x, i) => [x, i]));
      const cast = sc.cast.map((_, i) => seats[i % seats.length]);
      return { s, cast, i: 0, first: cast[sc.lines[0].c] };
    },
    rounds: (seats, d) => SCENES[d.s].lines.length,
    view(l) {
      const d = l.data, sc = SCENES[d.s], line = sc.lines[d.i];
      if (!line) return null;
      const sp = l.turn, marker = after(l, sp);
      const mine = sc.cast.map((c, i) => (d.cast[i] === me ? c : null)).filter(Boolean);
      const next = sc.lines[d.i + 1];
      return [
        h("div", { class: "kicker" }, `${sc.book.toUpperCase()} · ${sc.title.toUpperCase()} · LINE ${d.i + 1}/${sc.lines.length}`),
        d.i === 0 ? h("p", { class: "mute" }, sc.setting) : null,
        h("p", { class: "mute small" }, `You play: ${mine.join(" and ") || "—"}`),
        card(h("div", { class: "kicker" }, `${sc.cast[line.c]} (${name(sp)}${sp === me ? ", you" : ""})`), big(line.t), h("p", { class: "mute" }, `Say it: ${line.tone}`)),
        sp === me ? h("p", { class: "go" }, "Read it aloud now, and act it.")
          : me === marker ? checks(l, ROLE_RUBRIC, `Mark ${name(sp)}'s line`, (n) => act((x) => {
            if (x.turn !== sp || x.data.i !== d.i) return;
            rubricAward(x, sp, n, `${sc.cast[line.c]}'s line`);
            x.data.i++; x.round++;
            const nx = sc.lines[x.data.i];
            if (!nx) { x.phase = "end"; return x; }
            x.turn = x.data.cast[nx.c];
            return x;
          }))
            : h("p", { class: "mute" }, `Listen. ${name(marker)} marks this line.`),
        next ? h("p", { class: "mute small" }, `Next: ${sc.cast[next.c]} (${name(d.cast[next.c])})`) : null,
      ];
    },
  },
  discuss: {
    title: "Group Discussion", group: "Discussion", minutes: 10, sizes: [2, 5],
    get why() { return "IELTS Part 3 thinking out loud: give a view, respond to others, keep the talk going."; },
    rules: ["Everyone gets the same question. Take turns round the group, 60 seconds each.", "Give your view with a reason and an example, and react to the speaker before you: “I agree with… but…”.", "The next player marks the speaker on the four IELTS criteria.", "A new question comes after everyone has spoken."],
    scoring: "+1 per criterion met (4 per turn). Two rounds each.",
    start: (seats) => ({ q: pick(C.PART3), first: seats[0] }),
    rounds: (seats) => seats.length * 2,
    begin: (l) => { l.deadline = now() + 60000; return l; },
    view(l, mine) {
      const sp = l.turn, marker = after(l, sp), n = (l.seats || SEATS).length;
      return [
        whoTurn(l, "TURN"),
        card(h("div", { class: "kicker" }, "QUESTION FOR THE GROUP"), big(l.data.q), timer()),
        mine ? h("p", { class: "go" }, l.round % n === 0 ? "Start the discussion: your view, a reason, an example." : `React to ${name((l.seats || SEATS)[((l.seats || SEATS).indexOf(sp) + n - 1) % n])} first, then add your view.`)
          : me === marker ? rubric(l, sp, (k) => act((x) => {
            if (x.turn !== sp || x.round !== l.round) return;
            rubricAward(x, sp, k, "discussion turn");
            nextIn(x, 60);
            if (x.round % n === 0) x.data.q = pick(C.PART3);
            return endIfDone(x);
          }))
            : h("p", { class: "mute" }, `Listen. ${name(marker)} marks ${name(sp)}.`),
      ];
    },
  },
  chain: {
    title: "Word Chain", group: "Warm-up", minutes: 5, why: "Vocabulary recall under time pressure.",
    get rules() { return ["Say a word, then type it.", "It must start with the LAST letter of the previous word.", "No repeats; real English words only (checked by a dictionary).", `${T().chainSecs} seconds per turn.`]; },
    get scoring() { return `+1 per word (+2 for 7 letters or more). Wrong word or time out: your partner gets +2. First to ${T().chainTarget} wins.`; },
    start: () => ({ letter: pick("abcdefghilmnoprstw".split("")), used: [], last: "" }),
    begin: (l) => { l.deadline = now() + T().chainSecs * 1000; return l; },
    timeout: (l) => { miss(l, l.turn); award(l, other(l.turn), 2, "time ran out"); return nextTurn(l, T().chainSecs); },
    view(l, mine) {
      const d = l.data;
      const input = h("input", { id: "w", placeholder: `A word starting with ${d.letter.toUpperCase()}`, autocapitalize: "off", autocomplete: "off" });
      const msg = h("div", { class: "mute" });
      const submit = async () => {
        const w = input.value.trim().toLowerCase().replace(/[^a-z'-]/g, "");
        if (!w) return;
        if (w[0] !== d.letter) { msg.textContent = `It must start with ${d.letter.toUpperCase()}.`; return; }
        if ((d.used || []).includes(w)) { msg.textContent = "Already used!"; return; }
        msg.textContent = "Checking…";
        const ok = await checkWord(w);
        input.value = "";
        act((x) => {
          if (x.turn !== me) return;
          if (!ok) { miss(x, me); award(x, other(me), 2, `"${w}" isn't a word`); return nextTurn(x, T().chainSecs); }
          award(x, me, w.length >= 7 ? 2 : 1, w, true);
          x.data.used = [...(x.data.used || []), w]; x.data.last = w; x.data.letter = w.at(-1);
          if ((x.scores[me] || 0) >= T().chainTarget) { x.phase = "end"; return x; }
          return nextTurn(x, T().chainSecs);
        });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && submit());
      return [
        h("div", { class: "kicker" }, mine ? "YOUR TURN" : `${name(l.turn).toUpperCase()}'S TURN`),
        card(d.last ? h("div", { class: "mute" }, `Last word: ${d.last}`) : null, big(d.letter.toUpperCase()), timer()),
        mine ? [input, h("button", { class: "primary", onclick: submit }, "Send"), msg] : h("p", { class: "mute" }, "Listen… then it's your turn."),
        h("div", { class: "used" }, (d.used || []).slice(-12).join(" · ")),
      ];
    },
  },

  synonyms: {
    title: "Synonym Tennis", group: "Warm-up", minutes: 4, why: "Lexical range: IELTS rewards not repeating the same word.",
    get rules() { return ["Take turns saying a synonym (or close meaning) for the word, then type it.", `No repeats. ${T().synonymSecs} seconds per hit.`, "If your partner's word doesn't fit, tap ✗ on your turn and win the point."]; },
    get scoring() { return `Each good synonym: +1. No answer in time or a fair ✗: your partner wins the point (+2) and a new word starts. First to ${T().synonymTarget}.`; },
    start: () => ({ word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] }),
    begin: (l) => { l.deadline = now() + T().synonymSecs * 1000; return l; },
    timeout: (l) => { miss(l, l.turn); award(l, other(l.turn), 2, "no synonym"); l.data = { word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] }; return nextTurn(l, T().synonymSecs); },
    view(l, mine) {
      const d = l.data;
      const input = h("input", { id: "w", placeholder: `Another word for "${d.word}"`, autocapitalize: "off", autocomplete: "off" });
      const send = () => {
        const w = input.value.trim().toLowerCase();
        if (!w || w === d.word || (d.said || []).includes(w)) return;
        input.value = "";
        act((x) => { if (x.turn !== me) return; award(x, me, 1, w, true); x.data.said = [...(x.data.said || []), w]; if ((x.scores[me] || 0) >= T().synonymTarget) { x.phase = "end"; return x; } return nextTurn(x, T().synonymSecs); });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && send());
      const reject = () => act((x) => {
        if (x.turn !== me || !(x.data.said || []).length) return;
        const last = x.data.said.pop();
        award(x, other(me), -1, `"${last}" doesn't fit`, false);
        award(x, me, 2, `✗ "${last}" doesn't fit`);
        x.data = { word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] };
        x.deadline = now() + T().synonymSecs * 1000;
        return x;
      });
      return [h("div", { class: "kicker" }, mine ? "YOUR HIT" : `${name(l.turn).toUpperCase()}'S HIT`), card(big(d.word), timer(), h("div", { class: "used" }, (d.said || []).join(" · "))),
        mine ? [input, h("button", { class: "primary", onclick: send }, "Hit"), (d.said || []).length ? h("button", { class: "chip", onclick: reject }, `✗ "${d.said.at(-1)}" doesn't fit`) : null]
          : h("p", { class: "mute" }, "Listen… then it's your hit.")];
    },
  },

  taboo: {
    title: "Taboo", group: "Warm-up", minutes: 6, why: "Paraphrasing: explaining a word you can't say, a key IELTS skill.",
    rules: ["The describer sees a word and four forbidden words, and explains the word without saying any of them.", "The guesser says guesses out loud and taps “We got it” when the describer says yes.", "60 seconds per turn, as many cards as you can, then swap."],
    scoring: "Each word guessed: +1 to the describer and +1 to the guesser. Forbidden word said: −1 to the describer.",
    start: () => ({ card: pickP(C.TABOO, C.TABOO_HARD), going: false }),
    timeout: (l) => { l.data = { card: pickP(C.TABOO, C.TABOO_HARD), going: false }; l.deadline = null; return endIfDone(nextTurn(l, 0)); },
    view(l) {
      const d = l.data, describer = l.turn;
      if (!d.going) return [whoTurn(l), card(big(describer === me ? "You describe" : `${name(describer)} describes`), h("p", { class: "mute" }, "60 seconds.")),
        describer === me ? h("button", { class: "primary", onclick: () => act((x) => { if (x.data.going) return; x.data.going = true; x.deadline = now() + 60000; return x; }) }, "Start") : h("p", { class: "mute" }, `${name(describer)} starts when ready.`)];
      const next = (fn) => act((x) => { if (!x.data.going) return; fn(x); x.data.card = pickP(C.TABOO, C.TABOO_HARD); return x; });
      if (describer !== me) return [whoTurn(l), card(big("Guess the word!"), timer()),
        h("button", { class: "primary big-btn", onclick: () => next((x) => { award(x, describer, 1, "described " + x.data.card[0], true); award(x, me, 1, "guessed " + x.data.card[0]); }) }, "We got it ✓")];
      const [word, banned] = d.card;
      return [whoTurn(l), card(big(word), h("div", { class: "banned" }, banned.map((b) => h("span", {}, b))), timer()),
        h("p", { class: "mute" }, `${name(other(me))} taps “We got it” when they guess right.`),
        h("div", { class: "row" },
          h("button", { class: "chip", onclick: () => next((x) => award(x, describer, -1, "said a taboo word", false)) }, "I said a taboo word"),
          h("button", { class: "chip", onclick: () => next(() => {}) }, "Skip"))];
    },
  },

  hotseat: {
    title: "IELTS Interview", group: "IELTS", minutes: 9, why: "The real IELTS Speaking test: Part 1 questions, then a Part 2 long turn.",
    rules: ["The examiner reads three Part 1 questions. Answer each in 2–4 sentences: answer, reason, example.", "Then a Part 2 card: 1 minute to prepare, then talk for up to 2 minutes.", "The examiner scores each answer on the four IELTS criteria. Then swap."],
    scoring: "+1 for each criterion met: fluency, vocabulary, grammar, pronunciation. Part 2 counts double.",
    start: () => ({ qs: [...shuffle(C.PART1).slice(0, 3), pick(C.PART2)], i: 0, stage: "ask" }),
    timeout(l) {
      if (l.data.stage === "prep") { l.data.stage = "talk"; l.deadline = now() + 120000; }
      else { l.data.stage = "rate"; l.deadline = null; }
      return l;
    },
    view(l) {
      const answerer = l.turn, asker = other(answerer), d = l.data, q = d.qs[d.i];
      const part2 = d.i === d.qs.length - 1;
      const head = h("div", { class: "kicker" }, `${answerer === me ? "YOU ANSWER" : name(answerer).toUpperCase() + " ANSWERS"} · ${part2 ? "PART 2" : "PART 1 · QUESTION " + (d.i + 1) + "/3"} · TURN ${Math.min(l.round + 1, l.maxRounds)}/${l.maxRounds}`);
      if (part2) {
        const stageLine = { prep: "Prepare: make notes", talk: "Talk", rate: "Time's up" }[d.stage];
        const cardEl = card(h("div", { class: "kicker" }, "PART 2 CARD"), h("p", { class: "cue" }, q), stageLine ? h("div", { class: "mute" }, stageLine) : null, d.stage === "prep" || d.stage === "talk" ? timer() : null);
        if (asker !== me) return [head, cardEl, h("p", { class: "mute" }, d.stage === "ask" ? `${name(asker)} starts your minute of preparation.` : d.stage === "prep" ? "Plan what you'll say. Then talk for up to 2 minutes." : "Talk until the time runs out or you've finished.")];
        const startBtn = d.stage === "ask" ? h("button", { class: "primary", onclick: () => act((x) => { if (x.data.stage !== "ask") return; x.data.stage = "prep"; x.deadline = now() + 60000; return x; }) }, "Start 1-minute preparation")
          : d.stage === "prep" ? h("button", { class: "chip", onclick: () => act((x) => { if (x.data.stage !== "prep") return; x.data.stage = "talk"; x.deadline = now() + 120000; return x; }) }, "They're ready: start the 2 minutes") : null;
        return [head, cardEl, startBtn, d.stage === "talk" || d.stage === "rate" ? rubric(l, answerer, (n) => act((x) => {
          if (x.data.i !== d.i || x.turn !== answerer) return;
          rubricAward(x, answerer, n, "Part 2", 2);
          x.data = { qs: [...shuffle(C.PART1).slice(0, 3), pick(C.PART2)], i: 0, stage: "ask" }; x.deadline = null;
          return endIfDone(nextTurn(x, 0));
        })) : null];
      }
      if (asker !== me) return [head, card(big("Listen to the question")), h("p", { class: "mute" }, "Answer out loud: answer, reason, example.")];
      return [head, card(h("div", { class: "kicker" }, "ASK"), big(q)),
        rubric(l, answerer, (n) => act((x) => { if (x.data.i !== d.i || x.turn !== answerer) return; rubricAward(x, answerer, n, "Part 1"); x.data.i++; return x; }))];
    },
  },

  duel: {
    title: "Opinion Duel", group: "IELTS", minutes: 8, why: "IELTS Part 3: give and defend an opinion on an abstract question.",
    rules: ["You both answer the same Part 3 question, one after the other, 45 seconds each.", "Give a clear opinion, two reasons and an example. Compare views: “On the other hand…”.", "The listener scores each answer on the four IELTS criteria."],
    scoring: "+1 per criterion met. The better answer to each question wins +2 more.",
    start: () => ({ q: pick(C.PART3), sc: {}, going: false }),
    timeout: (l) => { l.data.going = false; l.data.done = true; l.deadline = null; return l; },
    view(l) {
      const sp = l.turn, d = l.data, second = Object.keys(d.sc || {}).length === 1;
      const head = whoTurn(l, "ANSWER");
      const qCard = card(h("div", { class: "kicker" }, second ? "SAME QUESTION, SECOND ANSWER" : "PART 3 QUESTION"), big(d.q), d.going ? timer() : null);
      if (!d.going && !d.done) return [head, qCard, sp === me ? h("button", { class: "primary", onclick: () => act((x) => { if (x.turn !== me || x.data.going) return; x.data.going = true; x.deadline = now() + 45000; return x; }) }, "Start my 45 seconds") : h("p", { class: "mute" }, `${name(sp)} starts when ready.`)];
      if (sp === me) return [head, qCard, h("p", { class: "mute" }, d.done ? `Time. ${name(other(me))} is scoring you.` : "Opinion, reasons, example. Go!")];
      return [head, qCard, rubric(l, sp, (n) => act((x) => {
        if (x.turn !== sp || x.data.sc?.[sp] != null) return;
        rubricAward(x, sp, n, "Part 3 answer");
        x.data.sc = { ...(x.data.sc || {}), [sp]: n };
        x.deadline = null;
        x.round++;
        if (Object.keys(x.data.sc).length === 2) {
          const { A: a, B: b } = x.data.sc;
          if (a !== b) award(x, a > b ? "A" : "B", 2, "won the duel", true);
          // Whoever answered second answers first next time, so the turn stays.
          x.data = { q: pick(C.PART3), sc: {}, going: false };
          return endIfDone(x);
        }
        x.data.going = false; x.data.done = false;
        x.turn = other(x.turn);
        return x;
      }))];
    },
  },

  jam: {
    title: "Just a Minute", group: "IELTS", minutes: 6, why: "Fluency: long turns without hesitating, like IELTS Part 2.",
    rules: ["Talk for 60 seconds on the topic without hesitating, repeating yourself or going off topic.", "The listener taps Hesitation, Repetition or Deviation when it happens.", "Then swap."],
    scoring: "Speaker: +1 per 10 seconds, +3 for the full minute. Listener: +1 per fair challenge. A third challenge ends the turn.",
    start: () => ({ topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 }),
    timeout(l) {
      award(l, l.turn, 9, "full minute!", true); feat(l, l.turn, "minute");
      l.data = { topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 };
      l.deadline = null;
      return endIfDone(nextTurn(l, 0));
    },
    view(l) {
      const d = l.data, speaker = l.turn;
      const endTurn = (x, reason) => {
        const secs = Math.min(60, Math.round((now() - x.data.began) / 1000));
        award(x, speaker, Math.floor(secs / 10), `${secs}s talking · ${reason}`, false);
        x.data = { topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 };
        x.deadline = null;
        return endIfDone(nextTurn(x, 0));
      };
      if (!d.talking) return [whoTurn(l), card(h("div", { class: "kicker" }, "TOPIC"), big(d.topic)),
        speaker === me ? h("button", { class: "primary", onclick: () => act((x) => { if (x.data.talking) return; x.data.talking = true; x.data.began = now(); x.deadline = now() + 60000; return x; }) }, "Start my minute")
          : h("p", { class: "mute" }, `${name(speaker)} starts when ready.`)];
      const challenge = (kind) => act((x) => {
        if (!x.data.talking || x.turn !== speaker) return;
        award(x, other(speaker), 1, kind);
        x.data.challenges++;
        return x.data.challenges >= 3 ? endTurn(x, "3 challenges") : x;
      });
      return [whoTurn(l), card(h("div", { class: "kicker" }, "TOPIC"), big(d.topic), timer(), h("div", { class: "mute" }, `${d.challenges}/3 challenges`)),
        speaker === me ? h("p", {}, "Keep talking!") : h("div", { class: "row" }, ...["Hesitation", "Repetition", "Deviation"].map((k) => h("button", { class: "chip", onclick: () => challenge(k) }, k)))];
    },
  },

  paraphrase: {
    title: "Paraphrase Relay", group: "IELTS", minutes: 5, why: "Saying the same idea in new words: vocabulary and grammar range.",
    rules: ["The speaker sees a sentence and says it a different way, keeping the meaning.", "Change the words AND the structure, as in IELTS paraphrasing.", "The listener scores it, then swap."],
    scoring: "+1 each: same meaning, mostly new words, correct grammar.",
    start: () => ({ s: pickP(C.PARAPHRASE, C.PARAPHRASE_HARD) }),
    view(l) {
      const sp = l.turn;
      return [whoTurn(l), card(h("div", { class: "kicker" }, "SAY THIS ANOTHER WAY"), big(l.data.s)),
        sp === me ? h("p", { class: "mute" }, "Say your version out loud. Your partner scores it.")
          : checks(l, [["Meaning", "kept the same meaning"], ["New words", "mostly different words"], ["Grammar", "correct"]], `Score ${name(sp)}'s version`,
            (n) => act((x) => { if (x.turn !== sp) return; award(x, sp, n, "paraphrase", n === 3 ? true : n <= 1 ? false : null); x.data.s = pickP(C.PARAPHRASE, C.PARAPHRASE_HARD); return endIfDone(nextTurn(x, 0)); }))];
    },
  },

  repeat: {
    title: "Listen & Repeat", group: "TOEFL", minutes: 4, why: "TOEFL 2026 task: hear a sentence once and repeat it exactly.",
    rules: ["The reader reads a sentence out loud ONCE, then taps Start.", "The other player repeats it word for word before the timer ends (8–12 seconds).", "Sentences get longer as you go. Turns swap after each sentence."],
    scoring: "Word perfect: +2. One or two small slips: +1. Missed: 0.",
    start: () => ({ s: C.REPEAT[Math.floor(Math.random() * 12)], going: false }),
    timeout: (l) => { l.data.going = false; l.data.done = true; l.deadline = null; return l; },
    view(l) {
      const rep = l.turn, reader = other(rep), d = l.data;
      const secs = d.s.length < 45 ? 8 : d.s.length < 75 ? 10 : 12;
      const nextS = (round) => { const [a, b] = round < 4 ? [0, 12] : round < 8 ? [12, 22] : [22, C.REPEAT.length]; return C.REPEAT[a + Math.floor(Math.random() * (b - a))]; };
      if (reader !== me) return [whoTurn(l, "REPEAT"), card(big(d.going ? "Repeat it now!" : d.done ? "Time" : "Listen…"), d.going ? timer() : null), h("p", { class: "mute" }, `${name(reader)} reads it once. Repeat it exactly.`)];
      const mark = (n, why) => act((x) => { if (x.turn !== rep || !(x.data.going || x.data.done)) return; award(x, rep, n, why, n === 2 ? true : n === 0 ? false : null); x.data = { s: nextS(x.round + 1), going: false }; x.deadline = null; return endIfDone(nextTurn(x, 0)); });
      return [whoTurn(l, "REPEAT"), card(h("div", { class: "kicker" }, "READ THIS ONCE, CLEARLY"), big(d.s), d.going ? timer() : null),
        !d.going && !d.done ? h("button", { class: "primary", onclick: () => act((x) => { if (x.data.going) return; x.data.going = true; x.deadline = now() + secs * 1000; return x; }) }, `Start ${secs} seconds`) : null,
        d.going || d.done ? h("div", { class: "row" },
          h("button", { class: "primary", onclick: () => mark(2, "word perfect") }, "Word perfect"),
          h("button", { class: "chip", onclick: () => mark(1, "small slips") }, "Small slips"),
          h("button", { class: "chip", onclick: () => mark(0, "missed") }, "Missed")) : null];
    },
  },

  interview: {
    title: "45-Second Interview", group: "TOEFL", minutes: 7, why: "TOEFL 2026 task: four questions, 45 seconds each, no preparation.",
    rules: ["The interviewer reads a question and taps Start straight away: no preparation time.", "Answer for up to 45 seconds: your point, a reason, an example.", "Four questions, then swap."],
    scoring: "+1 per criterion met: fluency, vocabulary, grammar, pronunciation.",
    start: () => ({ qs: shuffle(C.INTERVIEW).slice(0, 4), i: 0, going: false }),
    timeout: (l) => { l.data.going = false; l.data.done = true; l.deadline = null; return l; },
    view(l) {
      const ans = l.turn, asker = other(ans), d = l.data, q = d.qs[d.i];
      const head = h("div", { class: "kicker" }, `${ans === me ? "YOU ANSWER" : name(ans).toUpperCase() + " ANSWERS"} · QUESTION ${d.i + 1}/${d.qs.length} · TURN ${Math.min(l.round + 1, l.maxRounds)}/${l.maxRounds}`);
      if (asker !== me) return [head, card(big(d.going ? "Answer now" : d.done ? "Time" : "Listen to the question"), d.going ? timer() : null)];
      return [head, card(h("div", { class: "kicker" }, "ASK, THEN START"), big(q), d.going ? timer() : null),
        !d.going && !d.done ? h("button", { class: "primary", onclick: () => act((x) => { if (x.data.going) return; x.data.going = true; x.deadline = now() + 45000; return x; }) }, "Start 45 seconds")
          : rubric(l, ans, (n) => act((x) => {
            if (x.data.i !== d.i || x.turn !== ans) return;
            rubricAward(x, ans, n, "interview answer");
            x.deadline = null;
            if (x.data.i < x.data.qs.length - 1) { x.data.i++; x.data.going = false; x.data.done = false; return x; }
            x.data = { qs: shuffle(C.INTERVIEW).slice(0, 4), i: 0, going: false };
            return endIfDone(nextTurn(x, 0));
          }))];
    },
  },

  wyr: {
    title: "Would You Rather", group: "For fun", minutes: 6, why: "Quick opinions with reasons and linking words.",
    rules: ["Choose one and give two clear reasons, with an example.", "Use linking words: firstly, what's more, for instance, on the other hand.", "The listener scores it, then swap."],
    scoring: "+1 per criterion met: fluency, vocabulary, grammar, pronunciation.",
    start: () => ({ q: pick(C.WYR) }),
    view(l) {
      const sp = l.turn;
      return [whoTurn(l), card(h("div", { class: "kicker" }, "WOULD YOU RATHER…"), big(l.data.q + "?")),
        sp === me ? h("p", { class: "mute" }, "Answer out loud. Your partner scores it.")
          : rubric(l, sp, (n) => act((x) => { if (x.turn !== sp) return; rubricAward(x, sp, n, "answer"); x.data.q = pick(C.WYR); return endIfDone(nextTurn(x, 0)); }))];
    },
  },

  story: {
    title: "Story Chain", group: "For fun", minutes: 6, why: "Using new words in context and linking ideas.",
    rules: ["Build a story together, one sentence each.", "Your sentence must use the three words you're given.", "Your partner ticks the words you really used."],
    scoring: "+1 per word used, +1 bonus for all three.",
    start: () => ({ opener: pick(C.STORY_OPENERS), words: shuffle(C.STORY_WORDS).slice(0, 3), lines: 0 }),
    view(l) {
      const sp = l.turn, d = l.data;
      if (sp === me) return [whoTurn(l), card(h("div", { class: "mute" }, d.lines === 0 ? `Story starts: “${d.opener}”` : "Continue the story with these words:"), h("div", { class: "words" }, d.words.map((w) => h("span", {}, w)))), h("p", { class: "mute" }, "Say your sentence out loud.")];
      return [whoTurn(l), checks(l, d.words.map((w) => [w, ""]), `Which words did ${name(sp)} use?`,
        (n) => act((x) => { if (x.turn !== sp) return; award(x, sp, n + (n === 3 ? 1 : 0), `${n} words`, n === 3 ? true : n === 0 ? false : null); x.data.words = shuffle(C.STORY_WORDS).slice(0, 3); x.data.lines++; return endIfDone(nextTurn(x, 0)); }))];
    },
  },
};
// Old game names, so older history still reads well.
const TITLES = { alphabet: "Alphabet Conversation" };
const title = (id) => GAMES[id]?.title || TITLES[id] || id;
// Turns per game at stage 1 (more every 3 stages). Word Chain and Synonym Tennis play to a target score.
const BASE_ROUNDS = { jam: 4, taboo: 4, paraphrase: 8, wyr: 6, story: 10, hotseat: 2, duel: 6, repeat: 10, interview: 2 };

async function newGame(id) {
  const g = GAMES[id];
  const base = BASE_ROUNDS[id];
  // In a group room, the game is for whoever is here when it starts.
  const seats = GROUP() ? SEATS.filter(online) : SEATS;
  const zero = Object.fromEntries(seats.map((p) => [p, 0]));
  const data = g.start(seats);
  await set(R("live"), {
    game: id, phase: "howto", seats, ready: Object.fromEntries(seats.map((p) => [p, false])), turn: data.first || pick(seats), round: 0,
    maxRounds: g.rounds ? g.rounds(seats, data) : base ? T().rounds(base) : 99, level: lvl(), mult: quest() === id ? 2 : 1,
    scores: zero, combo: { ...zero }, data, deadline: null, startedAt: now(), log: [], by: me,
  });
}
/** Both tap Ready on the how-to-play screen; then a 3-2-1 and the game starts on both phones together. */
function setReady(v) {
  act((x) => {
    if (x.phase !== "howto") return;
    x.ready = { ...(x.ready || {}), [me]: v };
    if ((x.seats || SEATS).every((p) => x.ready[p])) { x.phase = "count"; x.goAt = now() + 3000; }
    return x;
  });
}

// ── Screens ───────────────────────────────────────────────────────────────
let view = "home";
function paint(node) {
  // Redraw without losing what someone is typing (the room changes whenever the other phone does anything).
  const root = $("#app");
  const typed = {}; root.querySelectorAll("input[id]").forEach((i) => (typed[i.id] = i.value));
  const focus = document.activeElement?.id;
  root.replaceChildren(node);
  for (const [id, v] of Object.entries(typed)) { const i = document.getElementById(id); if (i && v) i.value = v; }
  if (focus) document.getElementById(focus)?.focus();
}
const centerMsg = (t, sub) => h("main", { class: "center" }, h("h1", {}, t), sub ? h("p", { class: "mute" }, sub) : null);

function render() {
  if (!loaded) return paint(centerMsg("Opening your room…"));
  if (blocked) return paint(blocked.kind === "name" ? nameScreen() : blockedScreen());
  if (!seated) return paint(centerMsg("Joining…"));
  const l = state.live;
  if (l && !["history", "rewards", "progress", "room"].includes(view)) return paint(here(l) ? gameScreen(l) : waitScreen(l));
  const screens = { history: historyScreen, rewards: rewardsScreen, progress: progressScreen, room: roomScreen };
  paint((screens[view] || homeScreen)());
}
const go = (v) => () => { view = v; render(); };

function header(t, back) {
  return h("header", {},
    back ? h("button", { class: "icon", onclick: back, "aria-label": "Back" }, "←") : null,
    h("div", {}, h("div", { class: "kicker" }, (state.meta?.name || "Shubh Games").toUpperCase()), h("h1", {}, t)));
}
const avatarPicker = (start, onPick) => {
  const box = h("div", { class: "avatars" }, AVATARS.map((a) => h("button", { class: "av" + (a === start ? " on" : ""), onclick: (e) => {
    onPick(a); box.querySelectorAll(".av").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on");
  } }, a)));
  return box;
};

function ownerOnly() {
  $("#app").replaceChildren(centerMsg("Rooms are made in Shubham's app", "Ask him for a room link."));
}
function landing() {
  const open = () => {
    const t = $("#jl").value.trim();
    if (!/[#&](r|g)=[a-z0-9]{8,}/i.test(t)) { $("#err").textContent = "Paste the whole link you were sent."; return; }
    location.hash = t.slice(t.indexOf("#") + 1);
  };
  $("#app").replaceChildren(h("main", { class: "center" },
    h("h1", {}, "Shubh Games"),
    h("p", { class: "mute" }, "English speaking games for two: IELTS and TOEFL practice on a call."),
    h("button", { class: "primary", onclick: newGuestRoom }, "Start a free room"),
    h("p", { class: "mute small" }, "Free to play with a partner. Nothing is kept after you finish."),
    h("p", { class: "mute" }, "Got a link?"),
    h("input", { id: "jl", placeholder: "Paste your room link" }),
    h("div", { id: "err", class: "err" }),
    h("button", { onclick: open }, "Open")));
}

/** Starts a free room on this phone (and ends this phone's previous one, so rooms don't pile up). */
function newGuestRoom() {
  const last = store.get("sgg-last");
  if (last) { set(ref(db, "guest/" + last), null).catch(() => {}); store.del("sgg:" + last); }
  const code = newCode(16);
  store.set("sgg:" + code, JSON.stringify({ hk: newCode(24) }));
  store.set("sgg-last", code);
  location.hash = "g=" + code;
}
function endedScreen() {
  return h("main", { class: "center" }, h("h1", {}, "This room has ended"), h("p", { class: "mute" }, "Free rooms end when a player ends them, or after 12 hours."),
    h("button", { class: "primary", onclick: () => { location.hash = ""; newGuestRoom(); } }, "Start a new free room"));
}
async function openGuest() {
  paint(centerMsg("Opening the room…"));
  let meta = (await get(R("meta"))).val();
  if (meta && now() - (meta.createdAt || 0) > GUEST_TTL) { await set(R(), null).catch(() => {}); meta = null; if (hostKey) return paint(endedScreen()); }
  if (!meta) {
    if (!hostKey) return paint(endedScreen());
    const hn = (params.get("hn") || "").trim().slice(0, 20);
    if (!hn) return paint(hostSetupScreen());
    await set(R("meta"), { name: "Free room", mode: "duo", seats: 2, hostKeyHash: await sha256(hostKey), createdAt: serverTimestamp(), guestOpen: true });
    await set(R("players/A"), { name: hn, icon: "👦" });
    history.replaceState(null, "", "#g=" + gcode);
    meta = (await get(R("meta"))).val();
  }
  me = hostKey && (await sha256(hostKey)) === meta.hostKeyHash ? "A" : "B";
  start();
}

function oldLinkScreen() {
  $("#app").replaceChildren(centerMsg("This link is from the old version", "Rooms now have a password. Ask the person who invited you for the new link and the password."));
}

/** A host link for a room that doesn't exist yet, with no name in it: ask the host's name. */
function hostSetupScreen() {
  return h("main", { class: "center" }, h("h1", {}, "New room"), h("p", { class: "mute" }, "You're the host. What's your name?"),
    h("input", { id: "hn", maxlength: 20 }), h("div", { id: "err", class: "err" }),
    h("button", { class: "primary", onclick: () => { const v = $("#hn").value.trim(); if (!v) return; params.set("hn", v); location.hash = params.toString(); } }, "Create room"));
}

function passwordScreen(error = "") {
  const submit = () => { const v = $("#pw").value.trim(); if (!v) return; password = v; openRoom(); };
  const input = h("input", { id: "pw", type: "password", autocomplete: "current-password", placeholder: "Room password" });
  input.addEventListener("keydown", (e) => e.key === "Enter" && submit());
  return h("main", { class: "center" }, h("h1", {}, "This room is locked"), h("p", { class: "mute" }, "Enter the password the host told you."),
    input, h("div", { class: "err" }, error), h("button", { class: "primary", onclick: submit }, "Unlock"));
}

/** The guest's first time in the room (or on a new phone): their name and a face. */
let guestAvatar = null;
function nameScreen() {
  guestAvatar ||= state.players?.[me]?.icon || "👧";
  const hostName = name("A");
  const join = () => {
    const n = $("#gn").value.trim().slice(0, 20);
    if (!n) return ($("#err").textContent = "Add your name.");
    const taken = SEATS.find((s) => s !== me && name(s).toLowerCase() === n.toLowerCase() && state.players?.[s]?.name);
    if (taken) return ($("#err").textContent = `${name(taken)} already has a seat in this room. Use your own name.`);
    claimSeat(false, { name: n, icon: guestAvatar });
  };
  return h("main", { class: "center" }, h("h1", {}, `Join ${state.meta?.name || "the room"}`),
    h("p", { class: "mute" }, `${icon("A")} ${hostName} is the host. What's your name?`),
    h("input", { id: "gn", maxlength: 20, value: state.players?.[me]?.name || "" }), avatarPicker(guestAvatar, (a) => (guestAvatar = a)), h("div", { id: "err", class: "err" }),
    h("button", { class: "primary", onclick: join }, "Join"));
}

function blockedScreen() {
  const k = blocked.kind;
  const mine = SEATS.find((s) => s !== me && state.players?.[s]?.device === device);
  if (k === "same") return centerMsg(`This phone is already ${name(mine)}`, `${name(mine)} plays from this phone, so it can't take another seat too. Each player needs their own phone.`);
  if (k === "full" && GROUP()) return centerMsg("This room is full", `All ${SEATS.length} seats are taken. If you had a seat on another phone, ask ${name("A")} to free it in Room settings, then open this link again.`);
  if (k === "full") return centerMsg("This room is full", `It's a room for two, and both seats are taken. If you're ${name("B")} on a new phone, ask ${name("A")} to tap “Let ${name("B")} switch phone” in Room settings, then open this link again.`);
  const again = h("button", { class: "primary", onclick: () => { blocked = null; claimSeat(true); } }, "Use this phone");
  if (k === "moved") return h("main", { class: "center" }, h("h1", {}, "Opened on another phone"), h("p", { class: "mute" }, `${name(me)} is now playing on another phone or tab.`),
    me === "A" ? again : h("p", { class: "mute" }, `To play here again, ask ${name("A")} to let you switch phone.`));
  return h("main", { class: "center" }, h("h1", {}, `${name(me)} is open on another phone`),
    h("p", { class: "mute" }, "Only one phone can hold your seat. Close it there, or move it here."), again,
    h("button", { class: "chip", onclick: () => location.reload() }, "Try again"));
}

/** A game is on but the other player dropped out: wait for them (timers are paused). */
function waitScreen(l) {
  const o = (l.seats || SEATS).find((p) => !online(p)) || other(me);
  return h("main", { class: "center" }, header(title(l.game)),
    h("div", { class: "face pulse" }, icon(o)), h("h1", {}, `Waiting for ${name(o)}…`),
    h("p", { class: "mute" }, `${name(o)} went offline. The game is paused and carries on when they're back.`),
    isHost() ? h("button", { class: "chip", onclick: shareGuest }, `Send ${name(o)} the link`) : null);
}

const pct = (b) => (b.to ? Math.round(((b.xp - b.from) / (b.to - b.from)) * 100) : 100);
function avatarBlock(p) {
  const b = P.band(P.personalXp(state.history, p)), r = P.record(state.history, p);
  return h("div", { class: "player" + (p === me ? " me" : "") },
    h("div", { class: "dot " + (online(p) ? "on" : "") }),
    h("div", { class: "face sm" }, icon(p)),
    h("div", { class: "pname" }, p === me ? `${name(p)} (you)` : name(p)),
    h("div", { class: "bandtag" }, `Band ${b.band}`),
    h("div", { class: "bar thin" }, h("div", { style: `width:${pct(b)}%` })),
    h("div", { class: "mute small" }, `${state.totals?.[p] || 0} pts${r.run >= 2 ? ` · ${r.run} wins in a row` : ""}`));
}

function scoreboard() {
  const st = streakNow();
  if (GROUP()) return h("div", { class: "board group" }, SEATS.filter((p) => state.players?.[p]?.name).map(avatarBlock),
    h("div", { class: "streak" }, h("div", { class: "flame" }, "🔥"), h("div", { class: "pts" }, st.streak), h("div", { class: "mute small" }, "day streak")));
  return h("div", { class: "board" }, avatarBlock("A"),
    h("div", { class: "streak" }, h("div", { class: "flame" }, "🔥"), h("div", { class: "pts" }, st.streak), h("div", { class: "mute small" }, "day streak"),
      h("div", { class: "freezes" + (st.freezes ? "" : " none"), title: "Streak freezes: a missed day uses one" }, `❄️ ×${st.freezes}`)),
    avatarBlock("B"));
}

/** The pair's shared stage: everyone's points carry you forward, and each stage makes the games harder. */
function stageBar() {
  const x = S.xp(state.history), l = S.level(x);
  const lo = S.xpFor(l), hi = S.xpFor(l + 1), top = l >= S.MAX_LEVEL;
  const t = T();
  return h("div", { class: "level" },
    h("div", { class: "row spread" }, h("b", {}, `Stage ${l} · ${P.STAGES[l]}`), h("span", { class: "mute small" }, top ? `${x} XP · final stage` : `${x - lo} / ${hi - lo} XP to stage ${l + 1}`)),
    h("div", { class: "bar" }, h("div", { style: `width:${top ? 100 : Math.round(((x - lo) / (hi - lo)) * 100)}%` })),
    h("div", { class: "mute small" }, `Word Chain ${t.chainSecs}s · Synonym Tennis ${t.synonymSecs}s${t.hard ? " · harder prompts" : ""}${l > 3 ? " · more rounds" : ""}`));
}

function nudge() {
  const st = streakNow(), msgs = [];
  if (!st.playedToday && st.streak > 0) msgs.push(`Play today to keep your ${st.streak}-day streak${st.freezes ? " (or a freeze will cover today)" : ""}.`);
  else if (!st.playedToday) msgs.push("Finish a game together today to start a streak.");
  if (st.toFreeze > 0 && st.toFreeze <= 3 && st.streak > 0) msgs.push(`${st.toFreeze} more day${st.toFreeze > 1 ? "s" : ""} to earn a freeze ❄️`);
  return msgs.length ? h("div", { class: "nudge" }, msgs.map((m) => h("div", {}, m))) : null;
}

function ago(ts) {
  if (!ts) return "not yet";
  const m = Math.round((now() - ts) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

function lobby() {
  const o = other(me);
  const has = (k) => !!state.players?.[k]?.name;
  const seat = (k) => h("div", { class: "seat" + (online(k) ? " on" : "") + (k === me ? " me" : "") },
    h("div", { class: "face" }, has(k) ? icon(k) : "·"),
    h("div", { class: "tt" }, has(k) ? (k === me ? `${name(k)} (you)` : name(k)) : "Empty seat"),
    h("div", { class: "mute small" }, online(k) ? "Here" : has(k) ? `Away · ${ago(state.players?.[k]?.seen)}` : "Waiting for the guest"));
  if (GROUP()) {
    const n = SEATS.filter(online).length;
    return card(h("div", { class: "lobby group" }, SEATS.map(seat)),
      n >= 2 ? h("p", { class: "go" }, `${n} of ${SEATS.length} here. Pick a game; it's for whoever is here now.`) : h("p", { class: "mute" }, "Games open when two or more are here."),
      isHost() ? h("button", { class: "chip", onclick: shareGuest }, "Send the guest link") : null);
  }
  const note = bothHere() ? h("p", { class: "go" }, "You're both here. Pick a game.")
    : [h("p", { class: "mute" }, `Waiting for ${has(o) ? name(o) : "your guest"}… Games open when you're both here.`),
      isHost() ? h("button", { class: "chip", onclick: shareGuest }, "Send the guest link") : null];
  return card(h("div", { class: "lobby" }, seat("A"), h("div", { class: "vs" }, "vs"), seat("B")), note);
}

function homeScreen() {
  const open = bothHere();
  const best = P.bests(state.history);
  const q = quest();
  const week = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const shown = Object.entries(GAMES).filter(([, g]) => fits(g));
  const groups = [...new Set(shown.map(([, g]) => g.group))];
  return h("main", {}, header("Play together"), lobby(), scoreboard(), nudge(),
    h("div", { class: "quest" }, h("span", { class: "qi" }, "⚔️"), h("div", {}, h("b", {}, `Today's quest: ${title(q)}`), h("div", { class: "mute small" }, "Double XP for this game today."))),
    stageBar(),
    h("div", { class: "week" }, week.map((d) => { const k = d.toLocaleDateString("en-CA"); return h("div", { class: "day" + (state.days?.[k] ? " done" : streakNow().used[k] ? " frozen" : "") }, h("div", { class: "mute" }, d.toLocaleDateString("en", { weekday: "narrow" })), h("div", {}, d.getDate())); })),
    groups.map((gr) => [h("div", { class: "kicker" }, gr),
      h("div", { class: "grid" + (open ? "" : " locked") }, shown.filter(([, g]) => g.group === gr).map(([id, g]) => h("button", { class: "tile" + (id === q ? " quest-tile" : ""), disabled: !open, onclick: () => newGame(id) },
        h("div", { class: "tt" }, g.title), h("div", { class: "mute small" }, `~${g.minutes} min${id === q ? " · ⚔️ 2× XP" : ""}`), best[id] ? h("div", { class: "mute small" }, `🏆 ${best[id].score} · ${name(best[id].by)}`) : null)))]),
    h("div", { class: "row" },
      GUEST ? null : h("button", { class: "chip", onclick: go("progress") }, "Progress & badges"),
      GUEST ? null : h("button", { class: "chip", onclick: go("history") }, "History"),
      GUEST ? null : h("button", { class: "chip", onclick: go("rewards") }, "Rewards"),
      isHost() ? h("button", { class: "chip", onclick: go("room") }, "Room settings") : null));
}

/** How to play, the record to beat, and a Ready button for each player. The game starts only when both are ready. */
function howtoScreen(l) {
  const g = GAMES[l.game];
  const best = P.bests(state.history)[l.game];
  const playedBefore = Object.values(state.history || {}).some((x) => x.game === l.game);
  const rd = l.ready || {};
  const seat = (k) => h("div", { class: "rdy" + (rd[k] ? " on" : "") }, h("span", {}, `${icon(k)} ${name(k)}`), h("span", {}, rd[k] ? "Ready ✓" : "Reading…"));
  return h("main", {}, header(g.title),
    !playedBefore ? h("div", { class: "nudge" }, "First time playing this here. Read how it works, then both tap Ready.") : null,
    card(h("div", { class: "kicker" }, "HOW TO PLAY"), h("ul", {}, g.rules.map((r) => h("li", {}, r))),
      h("div", { class: "kicker" }, "POINTS"), h("p", {}, g.scoring),
      h("div", { class: "kicker" }, "WHY IT HELPS"), h("p", { class: "mute" }, g.why)),
    h("div", { class: "row spread" }, h("span", { class: "mute" }, best ? `🏆 Record: ${best.score} by ${name(best.by)}` : "No record yet: set one!"), l.mult > 1 ? h("span", { class: "quest-tag" }, "⚔️ 2× XP today") : null),
    h("p", { class: "mute" }, `${l.turn === me ? "You go" : name(l.turn) + " goes"} first.`),
    h("div", { class: "rdys" }, (l.seats || SEATS).map(seat)),
    rd[me] ? h("button", { class: "chip", onclick: () => setReady(false) }, "Not ready yet") : h("button", { class: "primary big-btn", onclick: () => setReady(true) }, "I'm ready"),
    h("button", { class: "chip", onclick: () => set(R("live"), null) }, "Choose another game"));
}

function gameScreen(l) {
  const g = GAMES[l.game];
  if (!g) return h("main", {}, header("Game"), h("button", { class: "primary", onclick: () => set(R("live"), null) }, "Back to games"));
  if (l.phase === "howto") return howtoScreen(l);
  if (l.phase === "count") return h("main", { class: "center" }, h("div", { class: "kicker" }, g.title), h("div", { id: "count", class: "count" }, Math.max(1, Math.ceil((l.goAt - now()) / 1000))), h("p", { class: "mute" }, `${l.turn === me ? "You go" : name(l.turn) + " goes"} first`));
  const sc = h("div", { class: "mini" }, (l.seats || SEATS).map((p) => h("span", { class: p === me ? "me" : "" }, `${name(p)} ${l.scores?.[p] || 0}${(l.combo?.[p] || 0) >= 3 ? ` 🔥×${l.combo[p]}` : ""}`)));
  if (l.phase === "end") return endScreen(l, g, sc);
  // Ending early needs both: one asks, the other agrees. An early end has no winner and sets no record.
  const ask = l.endAsk;
  const endBar = ask && ask !== me
    ? card(h("b", {}, `${name(ask)} wants to end this game.`), h("p", { class: "mute small" }, "It would end with no winner and no record. Points so far still count toward XP."),
      h("div", { class: "row" }, h("button", { class: "primary", onclick: () => act((x) => { if (!x.endAsk) return; x.phase = "end"; x.early = true; x.deadline = null; return x; }) }, "End it"),
        h("button", { class: "chip", onclick: () => act((x) => { x.endAsk = null; return x; }) }, "Keep playing")))
    : ask === me ? h("div", { class: "row" }, h("span", { class: "mute" }, `Asked ${GROUP() ? "the others" : name(other(me))} to end the game…`), h("button", { class: "chip", onclick: () => act((x) => { x.endAsk = null; return x; }) }, "Cancel"))
      : h("button", { class: "chip", onclick: () => act((x) => { x.endAsk = me; return x; }) }, "Ask to end game");
  return h("main", {}, header(g.title), sc, ...[g.view(l, l.turn === me)].flat(3).filter(Boolean),
    h("details", {}, h("summary", {}, "Rules & log"), h("ul", {}, g.rules.map((r) => h("li", {}, r))), h("p", { class: "mute" }, g.scoring), h("div", { class: "log" }, (l.log || []).slice().reverse().map((x) => h("div", {}, x)))), endBar);
}

function endScreen(l, g, sc) {
  if (!l.saved) finishGame();
  const w = P.winner({ scores: l.scores, early: l.early });
  // The record to beat comes from games finished before this one.
  const earlier = Object.fromEntries(Object.entries(state.history || {}).filter(([, x]) => (x.at || 0) < (l.playAt || l.startedAt)));
  const before = P.bests(earlier)[l.game];
  const ss = Object.entries(l.scores || {}), top = Math.max(0, ...ss.map(([, v]) => v || 0)), topBy = (ss.find(([, v]) => (v || 0) === top) || ["A"])[0];
  const newRecord = !l.early && top > 0 && top > (before?.score || 0);
  const head = l.early ? "Ended early: no winner this time" : w === "draw" ? "A draw!" : `${icon(w)} ${name(w)} wins! 🏆`;
  const mine = Math.max(0, l.scores[me] || 0) * (l.mult || 1) + (w === me ? P.WIN_XP : 0);
  return h("main", {}, header(g.title), card(big(head), sc,
    newRecord ? h("p", { class: "go" }, `🏆 New record: ${top} by ${name(topBy)}!`) : null,
    h("p", { class: "mute" }, `+${mine} XP for you${l.mult > 1 ? " (today's quest: 2×)" : ""}`)),
    h("button", { class: "primary", onclick: async () => { await finishGame(); await set(R("live"), null); } }, "Back to games"));
}

function progressScreen() {
  const best = P.bests(state.history);
  const person = (p) => {
    const b = P.band(P.personalXp(state.history, p)), r = P.record(state.history, p);
    return card(h("div", { class: "row spread" }, h("b", {}, `${icon(p)} ${name(p)}`), h("span", { class: "bandtag" }, `Band ${b.band}`)),
      h("div", { class: "bar" }, h("div", { style: `width:${pct(b)}%` })),
      h("div", { class: "mute small" }, b.to ? `${b.xp} XP · ${b.to - b.xp} to the next band` : `${b.xp} XP · top band`),
      h("div", { class: "mute small" }, `${r.wins} wins · ${r.losses} losses · ${r.draws} draws · best run ${r.best}`),
      h("div", { class: "badges" }, P.badges(state.history, p).map((x) => h("div", { class: "badge" + (x.got ? " got" : ""), title: x.hint }, h("span", { class: "bi" }, x.icon), h("div", {}, x.name), h("div", { class: "mute small" }, x.got ? "Earned" : x.hint)))));
  };
  return h("main", {}, header("Progress", go("home")), stageBar(), SEATS.filter((p) => state.players?.[p]?.name).map(person),
    card(h("div", { class: "kicker" }, "RECORDS · THEY ONLY GO UP"),
      Object.keys(GAMES).map((id) => h("div", { class: "row spread" }, h("span", {}, title(id)), h("span", { class: "mute" }, best[id] ? `${best[id].score} · ${name(best[id].by)} · ${best[id].day}` : "—")))),
    h("p", { class: "mute small" }, "Personal XP: your points in each game (double on the quest game) plus 10 per win. Bands, records and badges are worked out from finished games, so nobody can change them."));
}

function historyScreen() {
  const items = Object.values(state.history || {}).sort((a, b) => (b.at || 0) - (a.at || 0));
  return h("main", {}, header("History", go("home")),
    items.length ? items.map((it) => card(h("div", { class: "row spread" }, h("b", {}, title(it.game)), h("span", { class: "mute" }, `${it.day || ""}${it.early ? " · ended early" : ""}`)),
      h("div", { class: "mini" }, SEATS.map((p) => h("span", {}, `${name(p)} ${it.scores?.[p] || 0}`)), h("span", { class: "mute" }, `${Math.round((it.secs || 0) / 60)} min`))))
      : h("p", { class: "mute" }, "No games yet."));
}

function rewardsScreen() {
  const shop = Object.entries(state.shop || {});
  const kudos = Object.values(state.kudos || {}).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20);
  const redeemed = Object.values(state.redeemed || {}).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 10);
  const givenToday = Object.values(state.kudos || {}).filter((k) => k.from === me && k.day === today()).length;
  const to = others();
  const pickTo = h("select", { id: "kt" }, to.map((p) => h("option", { value: p }, name(p))));
  return h("main", {}, header("Rewards", go("home")),
    h("div", { class: "row spread" }, SEATS.filter((p) => state.players?.[p]?.name).map((p) => h("span", {}, `${icon(p)} ${name(p)}: 🪙 ${coins(p)}`))),
    h("p", { class: "mute small" }, "Every point you score is also a coin to spend here. Spending coins never lowers your points, band or records."),
    card(h("div", { class: "kicker" }, "REWARD SHOP"),
      shop.length ? shop.map(([, s]) => h("div", { class: "row spread" }, h("span", {}, s.name), h("button", { class: "chip", disabled: coins(me) < s.price, onclick: async () => {
        if (!confirm(`Spend ${s.price} coins on "${s.name}"?`)) return;
        const r = await runTransaction(R(`spent/${me}`), (v) => ((state.totals?.[me] || 0) - (v || 0) >= s.price ? (v || 0) + s.price : undefined));
        if (r.committed) push(R("redeemed"), { by: me, name: s.name, price: s.price, at: serverTimestamp(), day: today() });
      } }, `🪙 ${s.price}`))) : h("p", { class: "mute" }, "Add rewards you'd both like, e.g. “Loser picks the next film” or “Winner chooses the call topic”."),
      h("div", { class: "row" }, h("input", { id: "rw", placeholder: "New reward", maxlength: 60 }), h("input", { id: "rp", placeholder: "Coins", inputmode: "numeric", style: "max-width:90px" }),
        h("button", { class: "chip", onclick: () => { const n = $("#rw").value.trim(); const p = parseInt($("#rp").value, 10); if (n && p > 0) push(R("shop"), { name: n.slice(0, 60), price: Math.min(p, 9999), by: me }); } }, "Add"))),
    redeemed.length ? card(h("div", { class: "kicker" }, "REDEEMED"), redeemed.map((r) => h("div", { class: "mute" }, `${name(r.by)} · ${r.name} (${r.price}) · ${r.day}`))) : null,
    card(h("div", { class: "kicker" }, `SEND A ❤️ · ${Math.max(0, 3 - givenToday)} LEFT TODAY`),
      h("div", { class: "row" }, to.length > 1 ? pickTo : null, h("input", { id: "kd", placeholder: "For what? e.g. great paraphrase", maxlength: 80 }), h("button", { class: "primary", disabled: givenToday >= 3, onclick: async () => {
        const note = $("#kd").value.trim().slice(0, 80); if (!note) return;
        $("#kd").value = "";
        const who = to.length > 1 ? $("#kt").value : to[0] || other(me);
        await push(R("kudos"), { from: me, to: who, note, at: serverTimestamp(), day: today() });
      } }, "Send ❤️")),
      kudos.map((k) => h("div", { class: "mute" }, `❤️ ${name(k.from)} → ${name(k.to)}: ${k.note}`))));
}

/** Host only: the links, and letting the guest move to a new phone. Nothing here touches scores. */
function roomScreen() {
  if (GUEST) return h("main", {}, header("Room settings", go("home")),
    card(h("div", { class: "kicker" }, "INVITE LINK"), h("code", { class: "link" }, guestLink()), h("p", { class: "mute small" }, "Send this to your partner. The first phone that opens it takes the second seat."),
      h("button", { class: "chip", onclick: shareGuest }, "Share link")),
    card(h("div", { class: "kicker" }, "FREE ROOM"), h("p", { class: "mute small" }, "Free rooms keep no scores or history and end by themselves after 12 hours."),
      h("button", { class: "chip", onclick: () => { if (confirm("End this room for both of you?")) set(R(), null); } }, "End room")));
  if (GROUP()) return h("main", {}, header("Room settings", go("home")),
    card(h("div", { class: "kicker" }, "GUEST LINK"), h("code", { class: "link" }, guestLink()), h("p", { class: "mute small" }, "Everyone uses this link with the room password. Tell them the password separately."),
      h("button", { class: "chip", onclick: shareGuest }, "Share guest link")),
    card(h("div", { class: "kicker" }, `SEATS · ${SEATS.length} PLAYERS`), SEATS.slice(1).map((p) => h("div", { class: "row spread" },
      h("span", {}, state.players?.[p]?.device ? `${icon(p)} ${name(p)}` : "Free seat"),
      state.players?.[p]?.device ? h("button", { class: "chip", onclick: () => { if (confirm(`Free ${name(p)}'s seat? The next phone that opens the guest link takes it.`)) update(R(`players/${p}`), { device: null, online: false }); } }, "Free seat") : null))),
    h("p", { class: "mute small" }, "To delete this room, use Shubh IELTS on your phone or laptop."));
  const g = state.players?.B;
  return h("main", {}, header("Room settings", go("home")),
    card(h("div", { class: "kicker" }, "GUEST LINK"), h("code", { class: "link" }, guestLink()), h("p", { class: "mute small" }, "Your guest also needs the room password. Tell them separately."),
      h("button", { class: "chip", onclick: shareGuest }, "Share guest link")),
    card(h("div", { class: "kicker" }, "YOUR HOST LINK · PRIVATE"), h("p", { class: "mute small" }, "Opens the room as you, on any phone. This is what your app's button should open."),
      h("button", { class: "chip", onclick: () => copy(hostLink(), "Host link copied. Keep it private.") }, "Copy host link")),
    card(h("div", { class: "kicker" }, "GUEST SEAT"),
      h("p", {}, g?.name ? `${icon("B")} ${g.name} holds the guest seat on their phone.` : "Nobody has joined yet."),
      state.meta?.guestOpen ? h("p", { class: "mute" }, "The guest seat is open: the next phone that opens the guest link with the password takes it.")
        : g?.name ? h("button", { class: "chip", onclick: () => { if (confirm(`Let ${g.name} join from a new phone? The next phone to open the guest link with the password takes the guest seat.`)) update(R("meta"), { guestOpen: true }); } }, `Let ${g.name} switch phone`) : null),
    h("p", { class: "mute small" }, "To delete this room, use Shubh IELTS on your phone or laptop."));
}

// Start only after everything above exists.
if (location.hash === "#new") ownerOnly();
else if (params.get("room")) oldLinkScreen();
else if (GUEST) openGuest();
else if (!roomId) landing();
else openRoom();
