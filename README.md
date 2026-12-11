# Rapid Recall

A game-style study app with spaced repetition. Drill flashcards as timed quizzes, earn coins, build combos, open crates and keep a streak, while an Anki-style scheduler decides what comes back when. It works fully offline.

**Use it:** https://doonoo.github.io/rapid-recall/

## Ways to run it

| | How | Offline |
|---|---|---|
| **Web app** | Open the link above. In Chrome or Chromium choose **Install app**, or on a phone **Add to Home screen**. | Yes, after the first visit |
| **Android app** | Download the `.apk` from [Releases](../../releases) and open it on your phone. You may need to allow installs from your browser or file manager. | Yes |
| **Single file** | Download `Rapid-Recall-Offline-*.html` from [Releases](../../releases), save it anywhere and open it in Chrome or Chromium. | Yes |

Each copy keeps its own decks and progress on that device. To move them between copies, use **Stats → Backup → Save backup file**, then **Load backup file** in the other copy. The backup holds your decks, progress, coins, unlocks, pictures and audio.

## Getting decks in

Under **Add a deck → Import cards**:

- **Anki decks** (`.apkg`), with text, cloze cards, pictures and audio
- **Deck files** (`.json`) in either shape:
  - multiple choice: `{"title": "…", "cards": [{"q": "…", "choices": ["…", "…", "…", "…"], "answer": 0, "explain": "…"}]}`
  - question and answer: `{"title": "…", "cards": [{"q": "…", "a": "…"}]}`
- **Text** (`.txt`, `.csv`, Quizlet exports): one card per line, question and answer split by a tab, ` :: `, ` - ` or a comma

The AI deck makers (from videos, notes or pictures) only work in the Claude version of the app, so they're hidden here.

## Building it yourself

```sh
npm ci
python3 tools/build.py      # writes www/: the app with every font and library packed in
```

`src/index.html` is the app. `tools/build.py` packs in the fonts and libraries from `node_modules` and adds the web-app manifest and service worker.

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
