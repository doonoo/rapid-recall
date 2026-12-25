---
description: Release, build-anchor, and test guardrails for Rapid Recall
---

# Rapid Recall Agent Rules

## Releases (Always After Pushing `main`)
- Whenever you push code changes to `main` in `doonoo/rapid-recall`, **always** create and publish the next incremental GitHub Release so `.github/workflows/release.yml` builds and attaches both the signed Android APK (`Rapid-Recall-<ver>.apk`) and the single-file offline app (`Rapid-Recall-Offline-<ver>.html`).
- **Tag format:** bare semver with **no `v` prefix** (e.g., `1.0.22` -> `1.0.23`), incrementing the patch number from the latest tag (`git tag --sort=-v:refname | head -n 1`) unless the user specifies a different version.
- **Title format:** `<tag>: <concise summary>` (matching existing releases such as `1.0.22: Remove the added Spanish voice`).
- **Command:** Publish with `gh release create <tag> -R doonoo/rapid-recall --target main --title "<tag>: <summary>" --notes "<bullet summary>"`, sync tags locally (`git fetch --tags`), and verify `release.yml` started via `gh run list -R doonoo/rapid-recall --workflow release.yml --limit 3`.
- **Exception:** Skip creating a release only if the user explicitly asks not to release, or if the push only edits non-app documentation/rules (such as `README.md` or `AGENTS.md`).

## Build & Verification Invariants
- Keep all `tools/build.py` and `tests/run-browser.mjs` single-occurrence anchors intact in `src/index.html` (`<title>Rapid Recall</title>`, `</body>`, the Google Fonts `<link>`, the 5 `LIBS` URL lines, and `  initStorage();`).
- Keep `tests/drill.js` checks synchronous and run `node tests/offline.test.mjs` plus headless Chrome against `src/index.html` with `tests/drill.js` injected before pushing.
- Checks in `tests/drill.js` whose name starts with "Android" run on a second page, inside a stand-in for Capacitor's bridge (`tests/run-browser.mjs`). Keep the stand-in true to the real one: the app isn't bundled, so `Plugins.X.addListener` returns `{ remove }`, not a promise.
