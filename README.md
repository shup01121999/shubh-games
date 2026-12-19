# Shubh Games

English speaking games for two, played on a call, for IELTS and TOEFL speaking practice. Both phones show the same
game live. Site: https://shup01121999.github.io/shubh-games/

## Rooms, links and the password
- **A room holds two players.** Seat A is the host (the room's owner), seat B is the guest. Players type their own
  names; nothing is hardcoded.
- **Only the owner makes and deletes rooms**, from his own app. The app's host link carries an owner key (`&o=`) that
  the database rules check (`own/<room>`, never readable); the real key is only in the owner's private copy of the rules.
  Deleting: the app opens the host link with `&del=1&o=…`. Many rooms can exist at once; each has its own id and password.
- **Room links:**
  - **Host link** (private, yours): `#r=<roomId>&h=<hostKey>&pw=<password>`. Bookmark it, or put it behind a button
    in your own app. On the first open it can also carry `&hn=<your name>&ha=<emoji>&rn=<room name>`, which creates
    the room if it doesn't exist yet.
  - **Guest link** (send this): `#r=<roomId>`. The guest types the password, then their name.
- **The password is never stored.** The room's data lives at `rooms/<key>`, where the key is worked out from the
  room id and the password (PBKDF2-SHA256, 150,000 rounds). The guest link alone opens nothing, and a wrong password
  finds no room. The phone remembers the password locally and removes it from the address bar.
- **Two players only.** Each phone gets its own id. Once the guest seat is taken, a third phone with the link and the
  password sees "This room is full". The guest can move to a new phone only after the host taps
  "Let <guest> switch phone" in Room settings.
- **You can't play yourself by mistake.** Opening the guest link on the host's phone opens the room as the host. One
  phone can't hold both seats, and the guest can't take the host's name.
- **Group rooms:** `&seats=5` on the first host link makes a five-seat room (`mode = "group"`, seats A to E). Guests
  take the first free seat; the host can free a seat. Group games: Book Role-play and Group Discussion (they work in
  duo rooms too). A group game is for whoever is here when it starts; the next player marks the speaker.

## Free rooms (anyone)
- The home page has **Start a free room**: anyone can play with a partner, no password or account. The link
  (`#g=<code>`) seats the second phone.
- Free rooms keep no scores, history, streaks or rewards. A player can tap **End room**, a phone that starts a new
  free room ends its previous one, and rooms older than 12 hours are wiped when next opened. Data lives at `guest/<code>`, limited to meta, two players and the live game.
- Shubham's own rooms (above) are unchanged.

## Fair play
- Every game opens on a **How to play** screen (rules, points, why it helps, the record to beat). It starts only when
  **both** players tap Ready, then a 3-2-1 countdown on both phones.
- Points come from the game itself or from the other player's scoring, never from yourself. Speaking answers are
  scored on the four IELTS criteria (fluency, vocabulary, grammar, pronunciation) with tick boxes.
- Ending a game early needs both players to agree. An early end has no winner, sets no record and doesn't count for
  the streak; its points still count as XP.
- History is only ever added to, and records, bands, win runs and badges are worked out from it, so nobody can edit
  them. Spending reward coins never lowers your points.

## Games
Warm-up: Word Chain, Synonym Tennis, Taboo. IELTS: IELTS Interview (Part 1 questions, then a Part 2 card with 1 minute
to prepare and 2 to talk), Opinion Duel (Part 3), Just a Minute, Paraphrase Relay. TOEFL (2026 format): Listen &
Repeat, 45-Second Interview. For fun: Would You Rather, Story Chain. Alphabet Conversation was removed.

## Progress
- **Stage (together):** every point you both score is XP; each stage makes the games a little harder (shorter timers,
  more rounds, harder prompts). See `streak.js`.
- **Band (each of you):** your own points plus 10 per win, shown as IELTS-style bands 4.0 to 9.0. See `progress.js`.
- **Records** per game, **win runs**, **badges**, a **daily quest** (one game gives double XP that day) and **combos**
  (3 good answers in a row give +1 each).
- **Day streak with freezes:** a day counts when you finish a game together. Every 7 straight days earns a freeze
  (at most 2); a missed day uses one.

## Database rules
`database.rules.json` holds the Firebase Realtime Database rules: no listing of rooms, writes only inside a room
that exists, history append-only, totals and spent can only go up, no deleting players, totals or history. Paste it
into Firebase console → Realtime Database → Rules → Publish.

What this does not stop: the site is static with no accounts, so someone who has the password and uses the browser's
developer tools can still change a game while it's being played, or open a second browser and join under another
name. The rules stop scores and records being changed or wiped afterwards.

## Tests
`node --test tests/*.mjs` runs the rules for streaks, stages, bands, records and badges (no Firebase needed).
