# Rapid Recall

**Learn anything. Play it like a game. Remember it for good.**

Rapid Recall is a flashcard app that plays like an arcade game. You drill your cards as fast, timed quizzes: right answers earn coins and XP, streaks of right answers set off combo rewards, and every session ends with a score. Behind the game, a spaced-repetition scheduler (the same idea Anki uses) decides which cards come back and when, so the cards you know drift away and the ones you miss come back sooner.

It's made for things you have to know cold: languages like Japanese, medical school, and certification exams like CompTIA Network+. It runs in the browser, installs as an app on Android or desktop, works fully offline, and imports your Anki decks with their progress.

<p align="center">
  <a href="docs/media/trailer.mp4"><img src="docs/media/trailer.gif" alt="Trailer: picking a Quick Play mode and searching for a deck, then a drill session on Japanese JLPT N5 vocabulary. Right answers build a combo, setting off UAV, Care Package and Trophy System rewards, the Trophy System saves the streak from a miss, and the session ends on the results screen." width="720"></a>
  <br>
  <sub>▶ <a href="docs/media/trailer.mp4"><b>Watch the trailer with music</b></a> (the soundtrack is the app's own Overworld Adventure track)</sub>
</p>

<p align="center">
  <a href="https://doonoo.github.io/rapid-recall/"><b>Open the web app</b></a> ·
  <a href="../../releases/latest"><b>Download for Android</b></a> ·
  <a href="../../releases/latest"><b>Offline single-file version</b></a>
</p>

## A look inside

<table>
  <tr>
    <td width="50%"><img src="docs/media/library.png" alt="Library: the Quick Play panel (Due Now, Weak Spots, Starred, Survival) above a Languages folder holding a Japanese (JLPT N5) parent deck, with its subdecks (Hiragana, Katakana, Greetings and more) in an Anki-style table with New, Learn and Due counts."><br><b>Your decks, organized like Anki.</b> Parent decks hold their subdecks, with New / Learn / Due counts and one Play button for the whole tree.</td>
    <td width="50%"><img src="docs/media/drill.png" alt="A drill card from the Time &amp; Days subdeck asking what 木曜日 means, with four choices, a countdown bar, combo and multiplier gauges, and the reward ladder."><br><b>Timed drills.</b> Pick from four, type the answer, think first, or flip and grade yourself. Fast right answers push a card further out.</td>
  </tr>
  <tr>
    <td><img src="docs/media/killstreak.png" alt="A UAV combo reward going off with confetti after three right answers in a row."><br><b>Combos set off rewards.</b> 3 in a row calls a UAV, 4 a Care Package, 5 a Trophy System that saves your streak from one miss, all the way up to a Nuke at 30.</td>
    <td><img src="docs/media/answer.png" alt="The answer side of an imported Anki card for 日曜日, in the card's own layout and colors, with the meaning and reading underneath."><br><b>Anki cards look like they did in Anki.</b> The card's own layout, colors, pictures, sound and math come over.</td>
  </tr>
  <tr>
    <td><img src="docs/media/summary.png" alt="Results screen for the Time &amp; Days subdeck: 94% accuracy, 0.8 second average answer, best streak 16, 16 cards, coins and XP earned, level 12, and the one missed card to review."><br><b>Every session ends with a score.</b> Accuracy, speed, best streak, coins and XP, and the cards you missed to drill again.</td>
    <td><img src="docs/media/shop.png" alt="The shop's Music tab: song cards like Shop Floor, Garage Funk, Night Shift Funk, Westside Cruise, Roller Disco and Memphis Soul with prices and Preview buttons."><br><b>Spend what you earn.</b> 22 soundtracks (preview any of them), plus upgrades, pets, themes, titles and mystery boxes.</td>
  </tr>
  <tr>
    <td><img src="docs/media/pets.png" alt="The shop's Pets tab: Shop Cat, Night Owl, Lucky Fox, Iron Turtle, Robo Pup and Combo Eagle with their perks. Two are adopted, with level bars."><br><b>Pets with perks.</b> A pet levels up as you study and boosts coins, XP, crates or your combo cap.</td>
    <td><img src="docs/media/stats.png" alt="Stats: reviews today, 30-day retention, day streak, cards learned, storage use, a study-days heatmap and reviews coming up."><br><b>Stats that matter.</b> Retention, reviews coming up, and a study-days heatmap.</td>
  </tr>
</table>

<p align="center"><img src="docs/media/phones.png" alt="Three phone screens: the library with level and coins, a drill question asking what 食べる means, and the same card answered correctly." width="760"><br><sub>The same app on a phone, installed from the APK or added to the home screen.</sub></p>

## What makes it different

- **A game you actually want to open.** Coins, XP, levels and prestige, daily chests and goals, a day streak, combo multipliers, combo rewards, power-ups, loot crates, pets, trophies, themes, card effects and 22 music tracks. The music speeds up in a drill, and a harmony line comes in on a 5+ combo.
- **A real memory scheduler underneath.** Every answer updates how well you know that card and when it should come back. You pick how sure you want to be (85%, 90% or 95% retention), and leeches, suspended cards and new-cards-a-day limits work the way Anki users expect.
- **Your Anki decks, with their history.** Import `.apkg` files with sub-decks, tags, review progress, pictures, sound, video, math, cloze and image occlusion, and export any deck, or a whole parent deck, back to Anki. Importing the same deck again updates it and keeps your progress.
- **Yours, and offline.** No account and no server: decks and progress stay on your device. A backup file moves everything between the web app, the Android app and the single-file version.

## Features

### Quick Play

Pick a folder or search for decks in the library, then choose a mode. Select 5, 10, 20 or all available cards for a study round. Survival uses the whole selection.

- **Due Now** combines due reviews across matching decks, then adds new cards within each deck's daily limit. It updates your review schedule.
- **Weak Spots** collects misses and answers you mark as guesses. Get a card right twice in a row without guessing to clear it. Existing decks start with misses from the past week.
- **Mix-ups** remembers which answer you picked by mistake and drills the two cards next to each other. Get one right twice to clear it.
- **Starred** lets you build a practice list. Tap ☆ during a drill, in the editor or on the results screen. Press **S** during a drill to toggle a star. The editor can also show just your starred cards.
- **Survival** starts you with three lives. Each correct answer scores a point and each miss costs a life. Try to beat your personal best before you run out of cards or lives.

The practice modes earn rewards and leave review dates and daily new-card limits alone. Quick Play respects Quiet mode, skips suspended and buried cards, and draws one card per note. Your stars, Weak Spots progress and best score travel with your Rapid Recall backup.

**Studying**
- Four ways to answer: pick from 4, type it, think first then pick, or flip and grade yourself (Again / Hard / Good / Easy)
- A countdown timer per card (or none), undo, pause, auto-next, and hotkeys (listed under Hotkeys below)
- **I don't know** shows the answer and brings the card back soon. It breaks your combo but costs no coins, so there's no reason to guess blindly
- **I'm guessing** marks a pick as a guess. A lucky one counts for less in the schedule, and the results screen separates what you knew from what you guessed
- Typed answers forgive small typos and show you the right spelling. If the app still marks a good answer wrong, **I was right** takes the miss back
- **Custom quiz**: choose how many cards and which ones (due, new, weakest, missed in the last week, flagged and more) from a deck, a subdeck or a whole parent. **Drill all** runs every card
- **First look** shows a new card with its answer, off the clock, and quizzes you on it a few cards later. Turn it off in Settings
- **Review timing learns from you**: after about 400 spaced reviews, the scheduler fits itself to how fast you forget. It only switches if it predicts your answers better than the standard timing. Anki decks imported with their review history count too. The scheduler is [FSRS-7](https://github.com/open-spaced-repetition/fsrs-rs)
- **Daily reminder** (Android app): one notification at a time you pick, only when cards are due or your streak is about to end
- **Quiet mode** skips cards you have to hear and stops card audio from playing by itself, for studying at work or in class. Skipped cards stay due
- Cards made from the same note don't come up back to back: once you answer one, the others wait until tomorrow
- "Drill your misses" at the end of a session, cram modes (new cards, studied cards, last week's misses, by tag, flagged), and custom study across every deck
- Language cards: "hide the example sentence until I answer" for word-and-sentence cards

**The game**
- Coins and XP with a combo multiplier; levels and prestige stars
- Combo rewards you equip and upgrade: UAV, Care Package, Trophy System, Precision Airstrike, Gunship, Nuke and more
- Daily chest, daily goal and day streak; loot crates and mystery boxes
- Shop: upgrades, pets, themes, titles, card effects, sound packs and music; trophies to collect
- An endgame you can only reach by studying: 100 Legend ranks after Prestige 10, relic sets that drop on right answers, and daily and weekly contracts that pay tokens for the Black Market

**Decks**
- Deck trees like Anki: parents with subdecks, combined counts, Play all, and settings for every subdeck at once
- Your own folders: name them, pick a color and one of 66 icons, put them in order, and move decks in bulk. You can choose the folder as you add a deck
- New cards a day for each deck, including 0 for reviews only
- Edit a whole parent deck at once: search, tag, flag, move, suspend or delete cards across every subdeck
- Search every card from the library, ignoring accents
- A deck editor with pictures, multiple-choice or Q&A cards, bulk add, and reverse cards
- Import Anki (`.apkg`, `.colpkg`), JSON, and text or CSV (Quizlet exports work); export a deck or a whole parent deck to Anki
- **Settings → Reset** puts back only what you tick: card progress, history, game progress, settings, folders and more

**Music**
- 22 songs, each with a verse and chorus, a melody and a full band in its style: chiptune, funk, G-funk, disco, soul, lo-fi, piano, jazz, synthwave, orchestral, drum & bass, dubstep, hip hop, trap and rock. Three of them can't be bought, only earned
- Played live by the app (no audio files), mixed in stereo with reverb and echo, with a 20-second preview in the shop

### Hotkeys

| Key | What it does |
|---|---|
| **1–4** or **A–D** | Answer |
| **Space** | Show the answer in Flip mode |
| **Enter** | Next card |
| **0** or **X** | I don't know |
| **G** | I'm guessing |
| **Y** | I was right (after a miss) |
| **S** | Star the card |
| **R** | Replay the card's audio |
| **U** | Undo |
| **P** | Pause |
| **T** | Timer on or off |
| **M** / **E** / **Q** | Music / sound effects / Quiet mode |
| **Esc** | End the session |

## Ways to run it

| | How | Offline |
|---|---|---|
| **Web app** | Open the link above. In Chrome or Chromium choose **Install app**, or on a phone **Add to Home screen**. | Yes, after the first visit |
| **Android app** | Download the `.apk` from [Releases](../../releases) and open it on your phone. You may need to allow installs from your browser or file manager. | Yes |
| **Single file** | Download `Rapid-Recall-Offline-*.html` from [Releases](../../releases), save it anywhere and open it in Chrome or Chromium. | Yes |

Each copy keeps its own decks and progress on that device. To move them between copies, use **Settings → Backup & storage → Save backup file**, then **Load backup file** in the other copy. The backup holds your decks, progress, coins, unlocks, pictures and audio.

## Getting decks in

Under **Add a deck → Import cards**:

- **Anki decks** (`.apkg`, `.colpkg`, old and new formats):
  - each Anki deck and sub-deck becomes its own deck, with Anki's new-cards-a-day setting and card order
  - review progress (due dates, intervals, memory state), plus suspended, buried and flagged cards, if you export with scheduling
  - tags (search with `tag:name`, cram by tag), leeches
  - the card's own layout and styling, every picture, sound, video, custom fonts and background pictures
  - math (`\(…\)` and `\[…\]`, drawn with MathJax), cloze (any field, with hints), image occlusion,
    `furigana:`/`kanji:`/`kana:`, `hint:` and `type:` fields
  - cards with their own scripts run in a sealed frame that can't reach the app
  - importing the same deck again updates its cards and keeps your progress
- **Deck files** (`.json`) in either shape:
  - multiple choice: `{"title": "…", "cards": [{"q": "…", "choices": ["…", "…", "…", "…"], "answer": 0, "explain": "…"}]}`
  - question and answer: `{"title": "…", "cards": [{"q": "…", "a": "…"}]}`
- **Text** (`.txt`, `.csv`, Quizlet exports): one card per line, question and answer split by a tab, ` :: `, ` - ` or a comma.
  Pick what each column holds (question, answer, explanation, tags, deck); Anki's text-export headers are read too.

To go back to Anki, open a deck in the editor and tap **Export to Anki (.apkg)**: cards, progress, tags, flags, pictures,
sound, video and styling go with it, and exporting again updates the same notes in Anki.
To export a whole parent deck with its subdecks, use the same button in the parent's options.

The AI deck makers (from videos, notes or pictures) only work in the Claude version of the app, so they're hidden here.

## Building it yourself

```sh
npm ci
python3 tools/build.py      # writes www/: the app with every font and library packed in
```

`src/index.html` is the app. `tools/build.py` packs in the fonts and libraries from `node_modules` and adds the web-app manifest and service worker.

After building, run `npm test` to check offline caching and run drill scenarios in a temporary Chrome profile. Set `CHROME_BIN` to your Chrome or Chromium executable if it is not available as `google-chrome`. The tests use disposable decks and leave your saved cards alone.

Android (needs JDK 21 and the Android SDK):

```sh
npx cap add android
npx @capacitor/assets generate --android
npx cap sync android
cd android && ./gradlew assembleRelease
```

## Releases

Publishing a release on GitHub (Releases → Draft a new release, with a new tag like `v1.0.1`) runs `.github/workflows/release.yml`. It builds the APK and the single-file version, and attaches them. The APK is only attached when the signing key is in the repo secrets (`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`). Every push to `main` redeploys GitHub Pages.

Keep the signing key safe. Android only installs an update over the existing app when it's signed with the same key.
