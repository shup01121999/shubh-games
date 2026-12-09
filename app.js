// Shubh Games: two players, one shared room, live on both phones.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getDatabase, ref, onValue, set, update, push, runTransaction, serverTimestamp, onDisconnect,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import * as C from "./content.js";
import * as S from "./streak.js";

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
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
const today = () => new Date().toLocaleDateString("en-CA");
const other = (p) => (p === "A" ? "B" : "A");

// ── Room and player ───────────────────────────────────────────────────────
// A room is made once and remembered on each phone. The link carries the room code and,
// for the invite, the seat (A = whoever made the room, B = the person invited).
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};
const params = new URLSearchParams(location.hash.slice(1));
const room = params.get("room") || (params.get("new") ? null : store.get("room"));
let me = params.get("me") || (room && store.get("me_" + room));
window.addEventListener("hashchange", () => location.reload());

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const R = (p = "") => ref(db, `rooms/${room}${p ? "/" + p : ""}`);
let offset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (s) => (offset = s.val() || 0));
const now = () => Date.now() + offset;

const EMPTY = { meta: {}, players: {}, totals: {}, days: {}, history: {}, live: null, shop: {}, redeemed: {}, kudos: {} };
let state = { ...EMPTY };
let loaded = false;
const name = (p) => state.players?.[p]?.name || (p === me ? "You" : "Your partner");
const named = (p) => !!state.players?.[p]?.name;

// The pair level (from all points ever scored) and what it does to the games.
const lvl = (st = state) => S.level(S.xp(st.history));
const T = () => S.tuning(lvl());
/** Prompts for the pair's level: everyday ones first, harder ones mixed in from level 4, mostly hard from level 7. */
function pool(easy, hard) {
  const k = T().hard;
  return k === 0 ? easy : k === 1 ? [...easy, ...hard] : [...hard, ...hard, ...easy.slice(0, Math.ceil(easy.length / 4))];
}
const pickP = (easy, hard) => pick(pool(easy, hard));
/** Streak, freezes and nudges for this room today. */
const streakNow = (st = state) => S.status(st.freezes, st.days, today());
const site = location.origin + location.pathname;
const inviteLink = () => `${site}#room=${room}&me=${other(me)}`;
const myLink = () => `${site}#room=${room}&me=${me}`;

function savedRooms() { try { return JSON.parse(store.get("rooms") || "[]"); } catch { return []; } }
function rememberRoom(code, seat, roomName) {
  const list = savedRooms().filter((r) => r.code !== code);
  store.set("rooms", JSON.stringify([{ code, me: seat, name: roomName || "" }, ...list].slice(0, 8)));
  store.set("room", code);
  store.set("me_" + code, seat);
}

function newCode() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => abc[b % 32]).join("");
}

function codeFrom(text) {
  const t = (text || "").trim();
  const m = t.match(/room=([a-z0-9]{24,})/i);
  if (m) return m[1];
  return /^[a-z0-9]{24,}$/i.test(t) ? t : null;
}


function landing() {
  const rooms = savedRooms();
  const create = async () => {
    const rn = $("#rn").value.trim(), yn = $("#yn").value.trim();
    if (!rn || !yn) { $("#err1").textContent = "Please fill in both."; return; }
    const code = newCode();
    await update(ref(db, `rooms/${code}`), { meta: { name: rn.slice(0, 40), createdAt: serverTimestamp() }, players: { A: { name: yn.slice(0, 20) } } });
    rememberRoom(code, "A", rn);
    location.hash = `room=${code}&me=A`;
  };
  const join = () => {
    const code = codeFrom($("#jl").value);
    if (!code) { $("#err2").textContent = "Paste the whole link you were sent."; return; }
    location.hash = `room=${code}`;
  };
  $("#app").replaceChildren(h("main", {},
    header("Play together"),
    rooms.length ? card(h("div", { class: "kicker" }, "YOUR ROOMS"),
      rooms.map((r) => h("button", { class: "tile wide", onclick: () => { location.hash = `room=${r.code}&me=${r.me}`; } },
        h("div", { class: "tt" }, r.name || "Our room"), h("div", { class: "mute" }, "Open")))) : null,
    card(h("div", { class: "kicker" }, "MAKE A NEW ROOM"),
      h("p", { class: "mute" }, "Do this once. The room keeps your scores, streak and history for good."),
      h("label", {}, "Room name"), h("input", { id: "rn", placeholder: "e.g. Shubham & Riya" }),
      h("label", {}, "Your name"), h("input", { id: "yn", placeholder: "Your name" }),
      h("div", { id: "err1", class: "err" }),
      h("button", { class: "primary", onclick: create }, "Create room")),
    card(h("div", { class: "kicker" }, "JOIN A ROOM"),
      h("p", { class: "mute" }, "Got a link? Just tap it. Or paste it here."),
      h("input", { id: "jl", placeholder: "Paste the link" }),
      h("div", { id: "err2", class: "err" }),
      h("button", { class: "chip", onclick: join }, "Join")),
  ));
}

async function start() {
  // The whole room, fresh each time: a cleared game must disappear on both phones.
  onValue(R(), (s) => {
    const prev = state, first = !loaded;
    state = { ...EMPTY, ...(s.val() || {}) };
    loaded = true;
    if (!first) celebrate(prev);
    settleFreezes();
    if (me) {
      const o = other(me);
      if (first) {}
      else if (!prev.players?.[o]?.name && named(o)) toast(`${name(o)} joined the room 🎉`);
      else if (prev.players?.[o] && !prev.players[o].online && state.players?.[o]?.online) toast(`${name(o)} is here now`);
      if (state.meta?.name) rememberRoom(room, me, state.meta.name);
    }
    render();
  });
  if (me) takeSeat(me);
  setInterval(tick, 500);
}

// Missed days use a freeze, and freezes are earned, in one transaction, so both phones agree.
let settling = false;
async function settleFreezes() {
  if (settling || !S.settle(state.freezes, state.days, today())) return;
  settling = true;
  try { await runTransaction(R("freezes"), (cur) => S.settle(cur, state.days, today()) ?? undefined); } catch {}
  settling = false;
}

/** Toasts when something good happened since the last update: streak milestones, a freeze earned, a new level. */
function celebrate(prev) {
  const a = streakNow(prev), b = streakNow();
  if (b.streak > a.streak && [7, 14, 30, 50, 100].includes(b.streak)) toast(`🔥 ${b.streak}-day streak together! ${b.streak === 7 ? "You earned a streak freeze ❄️" : "Amazing!"}`);
  else if (b.freezes > a.freezes && b.streak > 0) toast(`❄️ Streak freeze earned (${b.freezes}/2). A missed day won't break your streak.`);
  if (lvl() > lvl(prev)) toast(`⭐ Level ${lvl()}! Games get a little harder.`);
}

function takeSeat(seat) {
  me = seat;
  rememberRoom(room, me, state.meta?.name);
  const mine = R(`players/${me}`);
  update(mine, { online: true, seen: serverTimestamp() });
  onDisconnect(mine).update({ online: false, seen: serverTimestamp() });
  render();
}

let toastTimer;
function toast(text) {
  let t = $("#toast");
  if (!t) { t = h("div", { id: "toast", class: "toast" }); document.body.append(t); }
  t.textContent = text; t.classList.add("show");
  if (navigator.vibrate) navigator.vibrate(80);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3500);
}

async function share() {
  const url = inviteLink();
  const text = `Join me for English games: ${url}`;
  if (navigator.share) { try { await navigator.share({ title: state.meta?.name || "Shubh Games", text: "Join me for English games", url }); return; } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(text); toast("Link copied. Paste it in Botim."); } catch { prompt("Copy this link:", url); }
}

// ── Actions on the shared game (transactions, so both phones agree) ──────
function act(fn) {
  return runTransaction(R("live"), (live) => {
    if (!live) return live;
    const next = fn(structuredClone(live));
    return next === undefined ? live : next;
  });
}

function addPoints(live, p, n, why) {
  live.scores[p] = (live.scores[p] || 0) + n;
  live.log = [...(live.log || []).slice(-30), `${name(p)} ${n >= 0 ? "+" : ""}${n} · ${why}`];
  return live;
}

let saving = null;
function finishGame() { return (saving ||= saveGame().finally(() => { saving = null; })); }
async function saveGame() {
  // Saves the result once, whichever phone gets there first; the end screen stays until "Back to games".
  const res = await runTransaction(R("live"), (x) => { if (!x || x.saved) return; x.saved = true; return x; });
  if (!res.committed) return;
  const l = res.snapshot.val();
  const scores = { A: l.scores?.A || 0, B: l.scores?.B || 0 };
  const secs = Math.round((now() - l.startedAt) / 1000);
  await push(R("history"), { game: l.game, at: serverTimestamp(), day: today(), scores, secs });
  await runTransaction(R("totals"), (t) => ({ A: (t?.A || 0) + scores.A, B: (t?.B || 0) + scores.B }));
  await runTransaction(R(`days/${today()}`), (d) => ({ games: (d?.games || 0) + 1, secs: (d?.secs || 0) + secs }));
}

// Timers: whichever phone notices first applies the timeout (once, by deadline id).
function tick() {
  const l = state.live;
  const g = l && GAMES[l.game];
  if (l && l.phase === "play" && l.deadline && now() > l.deadline && g?.timeout) {
    const id = l.deadline;
    act((x) => (x.deadline === id ? g.timeout(x) : undefined));
  }
  const t = $("#timer");
  if (t && l?.deadline) t.textContent = Math.max(0, Math.ceil((l.deadline - now()) / 1000)) + "s";
}

// ── The games ─────────────────────────────────────────────────────────────
// Each game: rules, start(), view(live, myTurn) and, if timed, timeout(live).
const turnOf = (l) => l.turn;
const nextTurn = (l, secs) => { l.turn = other(l.turn); l.round = (l.round || 0) + 1; l.deadline = secs ? now() + secs * 1000 : null; return l; };
const rateButtons = (label, max, fn) => h("div", { class: "row" }, ...Array.from({ length: max + 1 }, (_, i) => h("button", { class: "chip", onclick: () => fn(i) }, `${i}`)), h("span", { class: "mute" }, label));
const card = (...k) => h("div", { class: "card" }, ...k);
const big = (t) => h("div", { class: "big" }, t);
const whoTurn = (l) => h("div", { class: "kicker" }, `${l.turn === me ? "YOUR TURN" : name(l.turn).toUpperCase() + "'S TURN"} · ROUND ${Math.min(l.round + 1, l.maxRounds)}/${l.maxRounds}`);
const endIfDone = (l) => { if (l.round >= l.maxRounds) l.phase = "end"; return l; };

async function checkWord(w) {
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
    return r.status !== 404;
  } catch { return true; } // offline: trust the players
}

const GAMES = {
  chain: {
    title: "Word Chain", minutes: 5,
    get rules() { return ["Say a word, then type it.", "Your word must start with the LAST letter of the previous word.", "No repeats, real English words only (checked by a dictionary).", `${T().chainSecs} seconds per turn.`]; },
    get scoring() { return `+1 per good word (+2 if 7 letters or more). Wrong word or time out: your partner gets +2. First to ${T().chainTarget} wins.`; },
    start: () => ({ letter: pick("abcdefghilmnoprstw".split("")), used: [], last: "" }),
    timeout: (l) => { addPoints(l, other(l.turn), 2, "time ran out"); return nextTurn(l, T().chainSecs); },
    view(l, mine) {
      const d = l.data;
      const input = h("input", { placeholder: `A word starting with ${d.letter.toUpperCase()}`, autocapitalize: "off", autocomplete: "off" });
      const msg = h("div", { class: "mute" });
      const submit = async () => {
        const w = input.value.trim().toLowerCase().replace(/[^a-z'-]/g, "");
        if (!w) return;
        if (w[0] !== d.letter) { msg.textContent = `It must start with ${d.letter.toUpperCase()}.`; return; }
        if ((d.used || []).includes(w)) { msg.textContent = "Already used!"; return; }
        msg.textContent = "Checking…";
        const ok = await checkWord(w);
        act((x) => {
          if (x.turn !== me) return;
          if (!ok) { addPoints(x, other(me), 2, `"${w}" isn't a word`); return nextTurn(x, T().chainSecs); }
          addPoints(x, me, w.length >= 7 ? 2 : 1, w);
          x.data.used = [...(x.data.used || []), w]; x.data.last = w; x.data.letter = w.at(-1);
          if ((x.scores[me] || 0) >= T().chainTarget) { x.phase = "end"; return x; }
          return nextTurn(x, T().chainSecs);
        });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && submit());
      return [
        h("div", { class: "kicker" }, l.turn === me ? "YOUR TURN" : `${name(l.turn).toUpperCase()}'S TURN`),
        card(d.last ? h("div", { class: "mute" }, `Last word: ${d.last}`) : null, big(d.letter.toUpperCase()), h("div", { id: "timer", class: "timer" })),
        mine ? [input, h("button", { class: "primary", onclick: submit }, "Send"), msg] : h("p", { class: "mute" }, "Listen… then it's your turn."),
        h("div", { class: "used" }, (d.used || []).slice(-12).join(" · ")),
      ];
    },
  },

  jam: {
    title: "Just a Minute", minutes: 6,
    rules: ["Talk for 60 seconds on the topic without hesitating, repeating yourself or going off topic.", "The listener taps Hesitation, Repetition or Deviation when it happens.", "Then swap. 4 rounds."],
    scoring: "Speaker: +1 per 10 seconds, +3 for the full minute. Listener: +1 per fair challenge. A third challenge ends the turn.",
    start: () => ({ topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 }),
    view(l, mine) {
      const d = l.data;
      const speaker = l.turn;
      const endTurn = (x, reason) => {
        const secs = Math.min(60, Math.round((now() - x.data.began) / 1000));
        addPoints(x, speaker, Math.floor(secs / 10) + (secs >= 60 ? 3 : 0), `${secs}s talking${reason ? " · " + reason : ""}`);
        x.data = { topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 };
        x.deadline = null;
        return endIfDone(nextTurn(x, 0));
      };
      if (!d.talking) return [whoTurn(l), card(h("div", { class: "kicker" }, "TOPIC"), big(d.topic)),
        speaker === me ? h("button", { class: "primary", onclick: () => act((x) => { x.data.talking = true; x.data.began = now(); x.deadline = now() + 60000; return x; }) }, "Start my minute")
          : h("p", { class: "mute" }, `${name(speaker)} starts when ready.`)];
      const challenge = (kind) => act((x) => {
        addPoints(x, other(speaker), 1, kind);
        x.data.challenges++;
        if (x.data.challenges >= 3) return endTurn(x, "3 challenges");
        return x;
      });
      return [whoTurn(l), card(h("div", { class: "kicker" }, "TOPIC"), big(d.topic), h("div", { id: "timer", class: "timer" }), h("div", { class: "mute" }, `${d.challenges}/3 challenges`)),
        speaker === me ? h("p", {}, "Keep talking!") : h("div", { class: "row" }, ...["Hesitation", "Repetition", "Deviation"].map((k) => h("button", { class: "chip", onclick: () => challenge(k) }, k)))];
    },
    timeout(l) {
      const speaker = l.turn;
      addPoints(l, speaker, 9, "full minute!");
      l.data = { topic: pickP(C.JAM_TOPICS, C.JAM_TOPICS_HARD), talking: false, challenges: 0, began: 0 };
      l.deadline = null;
      return endIfDone(nextTurn(l, 0));
    },
  },

  taboo: {
    title: "Taboo", minutes: 6,
    rules: ["The describer sees a word and four forbidden words. Explain the word without saying any of them.", "The guesser says guesses out loud.", "60 seconds per turn, as many cards as you can. 4 turns."],
    scoring: "Each word guessed: +1 to both. Forbidden word said: −1 to the describer.",
    start: () => ({ card: pickP(C.TABOO, C.TABOO_HARD), going: false }),
    timeout: (l) => { l.data = { card: pickP(C.TABOO, C.TABOO_HARD), going: false }; l.deadline = null; return endIfDone(nextTurn(l, 0)); },
    view(l, mine) {
      const d = l.data;
      const describer = l.turn;
      if (!d.going) return [whoTurn(l), card(big(describer === me ? "You describe" : `${name(describer)} describes`), h("p", { class: "mute" }, "60 seconds. Ready?")),
        describer === me ? h("button", { class: "primary", onclick: () => act((x) => { x.data.going = true; x.deadline = now() + 60000; return x; }) }, "Start") : null];
      if (describer !== me) return [whoTurn(l), card(big("Guess the word!"), h("div", { id: "timer", class: "timer" })), h("p", { class: "mute" }, "Say your guesses out loud.")];
      const [word, banned] = d.card;
      const next = (fn) => act((x) => { fn(x); x.data.card = pickP(C.TABOO, C.TABOO_HARD); return x; });
      return [whoTurn(l), card(big(word), h("div", { class: "banned" }, banned.map((b) => h("span", {}, b))), h("div", { id: "timer", class: "timer" })),
        h("div", { class: "row" },
          h("button", { class: "primary", onclick: () => next((x) => { addPoints(x, describer, 1, word); addPoints(x, other(describer), 1, word); }) }, "Got it!"),
          h("button", { class: "chip", onclick: () => next((x) => addPoints(x, describer, -1, "said a taboo word")) }, "I said a taboo word"),
          h("button", { class: "chip", onclick: () => next(() => {}) }, "Skip"))];
    },
  },

  paraphrase: {
    title: "Paraphrase Relay", minutes: 5,
    rules: ["The speaker sees a sentence and says it in a different way, keeping the meaning.", "Use different words and structure, like IELTS paraphrasing.", "The listener scores it. 8 sentences, taking turns."],
    scoring: "Listener gives 0–3: same meaning (+1), mostly different words (+1), correct grammar (+1).",
    start: () => ({ s: pickP(C.PARAPHRASE, C.PARAPHRASE_HARD) }),
    view(l, mine) {
      const sp = l.turn;
      return [whoTurn(l), card(h("div", { class: "kicker" }, "SAY THIS ANOTHER WAY"), big(l.data.s)),
        sp === me ? h("p", { class: "mute" }, "Say your version out loud. Your partner scores it.")
          : rateButtons(`Score ${name(sp)}'s version`, 3, (n) => act((x) => { addPoints(x, sp, n, "paraphrase"); x.data.s = pickP(C.PARAPHRASE, C.PARAPHRASE_HARD); return endIfDone(nextTurn(x, 0)); }))];
    },
  },

  wyr: {
    title: "Would You Rather", minutes: 6,
    rules: ["Choose one and give two clear reasons, with an example.", "Use linking words: firstly, what's more, for instance, on the other hand.", "The listener scores it. 6 questions, taking turns."],
    scoring: "Listener gives 0–3: a clear choice (+1), two reasons (+1), an example or a contrast (+1).",
    start: () => ({ q: pick(C.WYR) }),
    view(l) {
      const sp = l.turn;
      return [whoTurn(l), card(h("div", { class: "kicker" }, "WOULD YOU RATHER…"), big(l.data.q + "?")),
        sp === me ? h("p", { class: "mute" }, "Answer out loud. Your partner scores it.")
          : rateButtons(`Score ${name(sp)}'s answer`, 3, (n) => act((x) => { addPoints(x, sp, n, "answer"); x.data.q = pick(C.WYR); return endIfDone(nextTurn(x, 0)); }))];
    },
  },

  story: {
    title: "Story Chain", minutes: 6,
    rules: ["Build a story together, one sentence each.", "Your sentence must use the three words you are given.", "Your partner taps the words you really used. 10 sentences."],
    scoring: "+1 per word used (max 3), +1 bonus for using all three.",
    start: () => ({ opener: pick(C.STORY_OPENERS), words: shuffle(C.STORY_WORDS).slice(0, 3), lines: 0 }),
    view(l) {
      const sp = l.turn;
      const d = l.data;
      if (sp === me) return [whoTurn(l), card(h("div", { class: "mute" }, d.lines === 0 ? `Story starts: “${d.opener}”` : "Continue the story with these words:"), h("div", { class: "words" }, d.words.map((w) => h("span", {}, w)))), h("p", { class: "mute" }, "Say your sentence out loud.")];
      const used = new Set();
      const btns = d.words.map((w) => h("button", { class: "chip", onclick: (e) => { used.has(w) ? used.delete(w) : used.add(w); e.target.classList.toggle("on"); } }, w));
      return [whoTurn(l), card(h("div", { class: "mute" }, `${name(sp)} must use:`), h("div", { class: "row" }, btns)),
        h("button", { class: "primary", onclick: () => act((x) => { const n = used.size; addPoints(x, sp, n + (n === 3 ? 1 : 0), `${n} words`); x.data.words = shuffle(C.STORY_WORDS).slice(0, 3); x.data.lines++; return endIfDone(nextTurn(x, 0)); }) }, "Done: these were used")];
    },
  },

  alphabet: {
    title: "Alphabet Conversation", minutes: 6,
    rules: ["Have a conversation on the topic.", "Each line must start with the next letter of the alphabet (skip X).", "Your partner taps ✓ if your line worked, ✗ if it didn't."],
    scoring: "+1 per good line. A miss gives your partner +2 and restarts from a new letter. Reaching Z: +5 each.",
    start: () => ({ topic: pick(C.ALPHABET_TOPICS), letter: pick("ABCDEFGHIJ".split("")) }),
    view(l) {
      const sp = l.turn;
      const d = l.data;
      const nextLetter = (c) => (c === "W" ? "Y" : String.fromCharCode(c.charCodeAt(0) + 1));
      return [h("div", { class: "kicker" }, `${sp === me ? "YOUR LINE" : name(sp).toUpperCase() + "'S LINE"}`), card(h("div", { class: "mute" }, d.topic), big(d.letter)),
        sp === me ? h("p", { class: "mute" }, `Start your line with ${d.letter}.`)
          : h("div", { class: "row" },
            h("button", { class: "primary", onclick: () => act((x) => { addPoints(x, sp, 1, x.data.letter); if (x.data.letter === "Z") { addPoints(x, "A", 5, "reached Z"); addPoints(x, "B", 5, "reached Z"); x.phase = "end"; return x; } x.data.letter = nextLetter(x.data.letter); return nextTurn(x, 0); }) }, "✓ Good line"),
            h("button", { class: "chip", onclick: () => act((x) => { addPoints(x, other(sp), 2, "missed " + x.data.letter); x.data.letter = pick("ABCDEFGH".split("")); return nextTurn(x, 0); }) }, "✗ Missed"))];
    },
  },

  hotseat: {
    title: "Interview Hot Seat", minutes: 8,
    rules: ["The interviewer reads real IELTS-style questions.", "Answer each in 2–4 sentences: answer, reason, example.", "The last question is a Part 2 card: talk for up to 2 minutes.", "Then swap."],
    scoring: "Interviewer scores each answer 0–3: fluent (+1), extended with a reason (+1), good vocabulary (+1). Part 2 counts double.",
    start: () => ({ qs: [...shuffle(C.PART1).slice(0, 4), pick(C.PART2)], i: 0 }),
    view(l) {
      const answerer = l.turn;
      const asker = other(answerer);
      const d = l.data;
      const q = d.qs[d.i];
      const part2 = d.i === d.qs.length - 1;
      const head = h("div", { class: "kicker" }, `${answerer === me ? "YOU ANSWER" : name(answerer).toUpperCase() + " ANSWERS"} · QUESTION ${d.i + 1}/${d.qs.length}`);
      if (asker !== me) return [head, card(big(part2 ? "Part 2: listen to the card" : "Listen to the question")), h("p", { class: "mute" }, "Answer out loud.")];
      return [head, card(h("div", { class: "kicker" }, part2 ? "READ OUT THIS CARD" : "ASK"), big(q)),
        rateButtons(`Score the answer`, 3, (n) => act((x) => {
          addPoints(x, answerer, part2 ? n * 2 : n, part2 ? "Part 2" : "answer");
          if (x.data.i < x.data.qs.length - 1) { x.data.i++; return x; }
          x.data = { qs: [...shuffle(C.PART1).slice(0, 4), pick(C.PART2)], i: 0 };
          return endIfDone(nextTurn(x, 0));
        }))];
    },
  },

  synonyms: {
    title: "Synonym Tennis", minutes: 4,
    get rules() { return ["Take turns saying a synonym (or close meaning) for the word, then type it.", `No repeats. ${T().synonymSecs} seconds per hit.`, "Your partner can tap ✗ if a word doesn't fit."]; },
    get scoring() { return `Each good synonym: +1. Can't answer in time or a ✗: your partner wins the point (+2) and a new word starts. First to ${T().synonymTarget}.`; },
    start: () => ({ word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] }),
    timeout: (l) => { addPoints(l, other(l.turn), 2, "no synonym"); l.data = { word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] }; return nextTurn(l, T().synonymSecs); },
    view(l, mine) {
      const d = l.data;
      const input = h("input", { placeholder: `Another word for "${d.word}"`, autocapitalize: "off", autocomplete: "off" });
      const send = () => {
        const w = input.value.trim().toLowerCase();
        if (!w || w === d.word || (d.said || []).includes(w)) return;
        act((x) => { if (x.turn !== me) return; addPoints(x, me, 1, w); x.data.said = [...(x.data.said || []), w]; if ((x.scores[me] || 0) >= T().synonymTarget) { x.phase = "end"; return x; } return nextTurn(x, T().synonymSecs); });
      };
      input.addEventListener("keydown", (e) => e.key === "Enter" && send());
      const reject = () => act((x) => {
        // The player whose turn it is says the previous word doesn't fit: that player wins the point.
        if (x.turn !== me || !(x.data.said || []).length) return;
        const last = x.data.said.pop();
        x.scores[other(me)] = (x.scores[other(me)] || 0) - 1;
        addPoints(x, me, 2, `✗ "${last}" doesn't fit`);
        x.data = { word: pickP(C.SYNONYM_WORDS, C.SYNONYM_WORDS_HARD), said: [] };
        x.deadline = now() + T().synonymSecs * 1000;
        return x;
      });
      return [h("div", { class: "kicker" }, mine ? "YOUR HIT" : `${name(l.turn).toUpperCase()}'S HIT`), card(big(d.word), h("div", { id: "timer", class: "timer" }), h("div", { class: "used" }, (d.said || []).join(" · "))),
        mine ? [input, h("button", { class: "primary", onclick: send }, "Hit"), (d.said || []).length ? h("button", { class: "chip", onclick: reject }, `✗ "${d.said.at(-1)}" doesn't fit`) : null]
          : h("p", { class: "mute" }, "Listen… then it's your hit.")];
    },
  },
};

async function newGame(id) {
  const g = GAMES[id];
  const first = pick(["A", "B"]);
  // Turn-based games get more rounds as the level rises; Word Chain and Synonym Tennis play to a target score.
  const base = { jam: 4, taboo: 4, paraphrase: 8, wyr: 6, story: 10, hotseat: 2 }[id];
  await set(R("live"), {
    game: id, phase: "rules", turn: first, round: 0, maxRounds: base ? T().rounds(base) : 99, level: lvl(),
    scores: { A: 0, B: 0 }, data: g.start(), deadline: null, startedAt: now(), log: [], by: me,
  });
}

// ── Screens ───────────────────────────────────────────────────────────────
let view = "home";
// Redraw without losing what someone is typing (the room changes whenever the other phone does anything).
function paint(node) {
  const root = $("#app");
  const typed = {}; root.querySelectorAll("input[id]").forEach((i) => (typed[i.id] = i.value));
  const focus = document.activeElement?.id;
  root.replaceChildren(node);
  for (const [id, v] of Object.entries(typed)) { const i = document.getElementById(id); if (i && v) i.value = v; }
  if (focus) document.getElementById(focus)?.focus();
}

function render() {
  if (!loaded) return paint(h("main", { class: "center" }, h("p", { class: "mute" }, "Opening your room…")));
  if (!me) return paint(seatScreen());
  if (!named(me) || !state.meta?.name) return paint(setupScreen());
  const l = state.live;
  if (l && view !== "history" && view !== "rewards") return paint(gameScreen(l));
  if (view === "history") return paint(historyScreen());
  if (view === "rewards") return paint(rewardsScreen());
  paint(homeScreen());
}

function header(title, back) {
  return h("header", {},
    back ? h("button", { class: "icon", onclick: back }, "←") : null,
    h("div", {}, h("div", { class: "kicker" }, (state.meta?.name || "SHUBH GAMES").toUpperCase()), h("h1", {}, title)),
  );
}

// Who is opening this room on this phone? Only asked when the link doesn't say.
function seatScreen() {
  const free = ["A", "B"].find((k) => !named(k));
  if (free) { queueMicrotask(() => takeSeat(free)); return h("main", { class: "center" }, h("p", { class: "mute" }, "Joining…")); }
  return h("main", {}, header("Who are you?"),
    h("p", { class: "mute" }, "This room already has two players. Tap your name."),
    ["A", "B"].map((k) => h("button", { class: "tile wide", onclick: () => takeSeat(k) }, h("div", { class: "tt" }, state.players[k].name))));
}

// First time on this phone: name the room (if nobody has) and yourself.
function setupScreen() {
  const needRoom = !state.meta?.name, needMe = !named(me);
  const host = named(other(me)) ? state.players[other(me)].name : null;
  const save = () => {
    const rn = needRoom ? $("#rn").value.trim() : state.meta.name;
    const yn = needMe ? $("#yn").value.trim() : state.players[me].name;
    if (!rn || !yn) { $("#err").textContent = "Please fill in " + (needRoom && needMe ? "both." : "the name."); return; }
    const u = {};
    if (needRoom) { u["meta/name"] = rn.slice(0, 40); u["meta/createdAt"] = serverTimestamp(); }
    u[`players/${me}/name`] = yn.slice(0, 20);
    update(R(), u);
  };
  return h("main", {}, header(host ? `${host} invited you` : "Set up your room"),
    card(
      host ? h("p", {}, `Welcome! You're joining ${state.meta?.name ? "“" + state.meta.name + "”" : host + "'s room"}. Your games, scores and streak are shared live with ${host}.`) : null,
      needRoom ? [h("label", {}, "Room name"), h("input", { id: "rn", placeholder: "e.g. Shubham & Riya" })] : null,
      needMe ? [h("label", {}, "Your name"), h("input", { id: "yn", placeholder: "Your name", autocomplete: "given-name" })] : null,
      h("div", { id: "err", class: "err" }),
      h("button", { class: "primary", onclick: save }, host ? "Join" : "Save")));
}

function scoreboard() {
  const t = state.totals || {};
  const p = (k) => h("div", { class: "player" + (k === me ? " me" : "") },
    h("div", { class: "dot " + (state.players?.[k]?.online ? "on" : "") }), h("div", { class: "pname" }, named(k) ? state.players[k].name : "Waiting…"), h("div", { class: "pts" }, t[k] || 0), h("div", { class: "mute" }, "points"));
  const st = streakNow();
  return h("div", { class: "board" }, p("A"),
    h("div", { class: "streak" }, h("div", { class: "flame" }, "🔥"), h("div", { class: "pts" }, st.streak), h("div", { class: "mute" }, "day streak"),
      h("div", { class: "freezes" + (st.freezes ? "" : " none"), title: "Streak freezes: a missed day uses one" }, `❄️ ×${st.freezes}`)),
    p("B"));
}

/** Pair level: XP from all the points you've scored together. */
function levelBar() {
  const x = S.xp(state.history), l = S.level(x);
  const lo = S.xpFor(l), hi = S.xpFor(l + 1), top = l >= S.MAX_LEVEL;
  const t = T();
  return h("div", { class: "level" },
    h("div", { class: "row spread" }, h("b", {}, `Level ${l}`), h("span", { class: "mute" }, top ? `${x} XP · top level` : `${x - lo} / ${hi - lo} XP to level ${l + 1}`)),
    h("div", { class: "bar" }, h("div", { style: `width:${top ? 100 : Math.round(((x - lo) / (hi - lo)) * 100)}%` })),
    h("div", { class: "mute small" }, `Word Chain ${t.chainSecs}s · Synonym Tennis ${t.synonymSecs}s${t.hard ? " · harder prompts" : ""}${l > 3 ? " · more rounds" : ""}`));
}

/** One line that says what to do today for the streak. */
function nudge() {
  const st = streakNow();
  const msgs = [];
  if (!st.playedToday && st.streak > 0) msgs.push(`Play today to keep your ${st.streak}-day streak${st.freezes ? " (or a freeze will cover today)" : ""}.`);
  else if (!st.playedToday) msgs.push("Finish a game together today to start a streak.");
  if (st.toFreeze > 0 && st.toFreeze <= 3 && st.streak > 0) msgs.push(`${st.toFreeze} more day${st.toFreeze > 1 ? "s" : ""} to earn a freeze ❄️`);
  const usedLately = Object.keys(st.used).filter((d) => d >= S.addDays(today(), -3)).sort().at(-1);
  if (usedLately) msgs.push(`A freeze saved your streak on ${new Date(usedLately + "T12:00").toLocaleDateString("en", { weekday: "long" })}.`);
  return msgs.length ? h("div", { class: "nudge" }, msgs.map((m) => h("div", {}, m))) : null;
}

function ago(ts) {
  if (!ts) return "not yet";
  const m = Math.round((now() - ts) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

function homeScreen() {
  const o = other(me);
  const partnerIn = named(o);
  const online = state.players?.[o]?.online;
  const week = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const status = !partnerIn
    ? card(h("div", { class: "kicker" }, "STEP 2 · INVITE YOUR PARTNER"),
        h("p", {}, "Send the invite link. When they open it and type their name, they appear here and the games unlock."),
        h("button", { class: "primary", onclick: share }, "Send invite link"),
        h("p", { class: "mute" }, "Waiting for your partner to join…"))
    : h("div", { class: "status" + (online ? " on" : "") }, online ? `${name(o)} is here now. Pick a game — it opens on both phones.` : `${name(o)} is not on the page (last here ${ago(state.players?.[o]?.seen)}). Start a game and it'll be waiting for them.`);
  return h("main", {}, header("Play together"), status, scoreboard(), partnerIn ? nudge() : null, partnerIn ? levelBar() : null,
    h("div", { class: "week" }, week.map((d) => { const k = d.toLocaleDateString("en-CA"); return h("div", { class: "day" + (state.days?.[k] ? " done" : streakNow().used[k] ? " frozen" : "") }, h("div", { class: "mute" }, d.toLocaleDateString("en", { weekday: "narrow" })), h("div", {}, d.getDate())); })),
    h("div", { class: "kicker" }, "GAMES"),
    h("div", { class: "grid" + (partnerIn ? "" : " locked") }, Object.entries(GAMES).map(([id, g]) => h("button", { class: "tile", disabled: !partnerIn, onclick: () => newGame(id) }, h("div", { class: "tt" }, g.title), h("div", { class: "mute" }, `~${g.minutes} min`)))),
    h("div", { class: "row" },
      h("button", { class: "chip", onclick: () => { view = "history"; render(); } }, "History"),
      h("button", { class: "chip", onclick: () => { view = "rewards"; render(); } }, "Rewards"),
      partnerIn ? h("button", { class: "chip", onclick: share }, "Invite link") : null,
      h("button", { class: "chip", onclick: () => { const v = prompt("Your name", state.players[me].name); if (v && v.trim()) update(R(`players/${me}`), { name: v.trim().slice(0, 20) }); } }, "My name"),
      h("button", { class: "chip", onclick: () => { location.hash = "new=1"; } }, "Other rooms")),
  );
}

function gameScreen(l) {
  const g = GAMES[l.game];
  const mine = l.turn === me;
  const quit = h("button", { class: "chip", onclick: () => { if (confirm("End this game now? Points so far are kept.")) act((x) => { x.phase = "end"; return x; }); } }, "End game");
  const sc = h("div", { class: "mini" }, h("span", { class: me === "A" ? "me" : "" }, `${name("A")} ${l.scores?.A || 0}`), h("span", { class: me === "B" ? "me" : "" }, `${name("B")} ${l.scores?.B || 0}`));
  if (l.phase === "rules") return h("main", {}, header(g.title), card(h("div", { class: "kicker" }, "RULES"), h("ul", {}, g.rules.map((r) => h("li", {}, r))), h("div", { class: "kicker" }, "POINTS"), h("p", {}, g.scoring)),
    h("p", { class: "mute" }, `${name(l.turn)} goes first.`), h("button", { class: "primary", onclick: () => act((x) => { x.phase = "play"; if (GAMES[x.game].timeout && ["chain", "synonyms"].includes(x.game)) x.deadline = now() + (x.game === "chain" ? T().chainSecs : T().synonymSecs) * 1000; return x; }) }, "Start"), quit);
  if (l.phase === "end") {
    if (!l.saved) finishGame();
    const w = (l.scores.A || 0) === (l.scores.B || 0) ? "A draw!" : `${name((l.scores.A || 0) > (l.scores.B || 0) ? "A" : "B")} wins!`;
    return h("main", {}, header(g.title), card(big(w), sc), h("button", { class: "primary", onclick: async () => { await finishGame(); await set(R("live"), null); } }, "Back to games"));
  }
  return h("main", {}, header(g.title), sc, ...[g.view(l, mine)].flat(2).filter(Boolean),
    h("details", {}, h("summary", {}, "Rules & log"), h("ul", {}, g.rules.map((r) => h("li", {}, r))), h("p", { class: "mute" }, g.scoring), h("div", { class: "log" }, (l.log || []).slice().reverse().map((x) => h("div", {}, x)))), quit);
}

function historyScreen() {
  const items = Object.values(state.history || {}).sort((a, b) => (b.at || 0) - (a.at || 0));
  return h("main", {}, header("History", () => { view = "home"; render(); }), scoreboard(),
    items.length ? items.map((it) => card(h("div", { class: "row spread" }, h("b", {}, GAMES[it.game]?.title || it.game), h("span", { class: "mute" }, it.day || "")),
      h("div", { class: "mini" }, h("span", {}, `${name("A")} ${it.scores?.A || 0}`), h("span", {}, `${name("B")} ${it.scores?.B || 0}`), h("span", { class: "mute" }, `${Math.round((it.secs || 0) / 60)} min`))))
      : h("p", { class: "mute" }, "No games yet."));
}

function rewardsScreen() {
  const t = state.totals || {};
  const shop = Object.entries(state.shop || {});
  const kudos = Object.values(state.kudos || {}).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20);
  const redeemed = Object.values(state.redeemed || {}).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 10);
  const givenToday = Object.values(state.kudos || {}).filter((k) => k.from === me && k.day === today()).length;
  return h("main", {}, header("Rewards", () => { view = "home"; render(); }), scoreboard(),
    card(h("div", { class: "kicker" }, `GIVE ${name(other(me)).toUpperCase()} A STAR (+2 POINTS) · ${3 - givenToday} LEFT TODAY`),
      h("div", { class: "row" }, h("input", { id: "kd", placeholder: "For what? e.g. great paraphrase" }), h("button", { class: "primary", disabled: givenToday >= 3, onclick: async () => {
        const note = $("#kd").value.trim().slice(0, 80); if (!note) return;
        await push(R("kudos"), { from: me, to: other(me), note, at: serverTimestamp(), day: today() });
        await runTransaction(R(`totals/${other(me)}`), (v) => (v || 0) + 2);
      } }, "Give ⭐")),
      kudos.map((k) => h("div", { class: "mute" }, `⭐ ${name(k.from)} → ${name(k.to)}: ${k.note}`))),
    card(h("div", { class: "kicker" }, "REWARD SHOP · SPEND YOUR POINTS"),
      shop.length ? shop.map(([id, s]) => h("div", { class: "row spread" }, h("span", {}, `${s.name}`), h("button", { class: "chip", disabled: (t[me] || 0) < s.price, onclick: async () => {
        if (!confirm(`Redeem "${s.name}" for ${s.price} points?`)) return;
        const r = await runTransaction(R(`totals/${me}`), (v) => ((v || 0) >= s.price ? (v || 0) - s.price : undefined));
        if (r.committed) push(R("redeemed"), { by: me, name: s.name, price: s.price, at: serverTimestamp(), day: today() });
      } }, `${s.price} pts`))) : h("p", { class: "mute" }, "Add rewards you'd both like, e.g. “Loser picks the next film” or “Winner chooses the call topic”."),
      h("div", { class: "row" }, h("input", { id: "rw", placeholder: "New reward" }), h("input", { id: "rp", placeholder: "Points", inputmode: "numeric", style: "max-width:90px" }),
        h("button", { class: "chip", onclick: () => { const n = $("#rw").value.trim(); const p = parseInt($("#rp").value, 10); if (n && p > 0) push(R("shop"), { name: n.slice(0, 60), price: p, by: me }); } }, "Add"))),
    redeemed.length ? card(h("div", { class: "kicker" }, "REDEEMED"), redeemed.map((r) => h("div", { class: "mute" }, `${name(r.by)} · ${r.name} (${r.price}) · ${r.day}`))) : null,
  );
}

// Start only after everything above exists.
if (!room || room.length < 24) landing();
else start();
