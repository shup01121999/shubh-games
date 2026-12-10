# Shubh Games

Two-player English games for Shubham and a friend, played on a call: Word Chain, Just a Minute, Taboo,
Paraphrase Relay, Would You Rather, Story Chain, Alphabet Conversation, Interview Hot Seat and Synonym Tennis.

One fixed room, "Learning", for two fixed players: Shubham (seat A) and Smruthi (seat B). Each opens their own link
(`#room=<code>&me=A` or `&me=B`) once and the phone remembers it. A seat can be open on one phone at a time.
Games open in the waiting area only when both are online and both tap Ready; a game pauses if one drops out. Both phones see the same game,
scoreboard, shared streak, history and rewards, live. Data lives in Firebase Realtime Database under the room code.

## Streak, freezes and level
- **Streak:** a day counts when you finish at least one game together (`rooms/<code>/days/<date>`).
- **Streak freezes ❄️** (like LinkedIn): every 7 straight days earns one, holding at most 2. A missed day uses one
  automatically, so the streak survives. Until the streak reaches 14 days, a freeze expires 14 days after it was
  earned; from 14 days on, freezes never expire and are topped back up to 2 after each day you play. Stored in
  `rooms/<code>/freezes` and applied in a transaction, so both phones agree.
- **Nudges:** "Play today to keep your N-day streak", "2 more days to earn a freeze", and a celebration at 7, 14 and 30 days.
- **Pair level:** XP is every point you've scored together. Each level makes the games a little harder: Word Chain
  20 s → 12 s and Synonym Tennis 10 s → 7 s per turn, more rounds every 3 levels, and harder prompts
  (`*_HARD` lists in `content.js`) mixed in from level 4 and mostly used from level 7.

The rules live in `streak.js` (no Firebase), tested with `node --test tests/streak.test.mjs`.
