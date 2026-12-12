# Chrome Web Store build

The game ships in two places from this one repo:
- **Website**: GitHub Pages serves the repo root (see CLAUDE.md, Deploy).
- **Chrome Web Store**: a Manifest V3 extension built from the **same files** by `tools/build-extension.sh`.

Chrome has no separate "game" package (Chrome Apps are retired). A game in the store is an extension whose
toolbar button opens the game in a tab, listed under the **Games** category. Zen Triangle works the same way.

## Layout
- `extension/manifest.json`: name, description, **version**, icons. No permissions: the game stores the theme in `localStorage`.
- `extension/background.js`: toolbar click opens `index.html` in a tab, or focuses the tab if it is already open
  (`runtime.getContexts`, so `minimum_chrome_version` is 116). The game also opens once on first install.
- `extension/icons/`: 16/32/48/128 px PNGs, rendered from `tools/store-art.js`.
- `store/`: listing images (not packaged): 440×280 promo tile and 1280×800 screenshots, one per theme.
- `fonts/`: theme fonts, bundled for both builds (MV3 pages must not depend on remote code; also makes the game work offline).
- `dist/` (git-ignored): `dist/extension/` for *Load unpacked* and `dist/chinese-checkers-<version>.zip` for upload.

## Build
```bash
tools/build-extension.sh          # package only
tools/build-extension.sh --art    # also re-render icons, promo tile and screenshots (needs Google Chrome)
```
The script refuses to build if `index.html` gets an inline `<script>`, an inline `on…=` handler, or a remote script,
or if any remote font/analytics URL appears, because Chrome blocks those in extension pages.

## Test before uploading
1. `chrome://extensions` → Developer mode on → **Load unpacked** → pick `dist/extension/`.
2. Click the toolbar icon (pin it from the puzzle-piece menu). Play a move vs the computer; check the extension's
   *Errors* button stays empty. Click the icon again: it should focus the open tab, not open a second one.
3. After code changes, press the reload icon on the extension card.

## Release
1. Bump `version` in `extension/manifest.json` (must be higher than the live store version).
2. `tools/build-extension.sh`, test as above.
3. Developer Dashboard (publisher nascentsoftware.com) → the item → *Package* → upload the zip → *Submit for review*.

## Store listing (first submission)
- **Category**: Games. **Language**: English.
- **Single purpose**: "Play Chinese Checkers against the computer or another person."
- **Permissions**: none requested, so there is nothing to justify. **Remote code**: No.
- **Data usage**: declare **user activity** (anonymous gameplay analytics: games started/finished, settings, device language/screen) sent to Google Analytics; not sold, not used for ads or credit. **Privacy policy URL**: https://nascentsoftware.com/chinese-checkers/privacy.html (`privacy.html`, live once on `main`; not packaged).
- **Images**: icon `extension/icons/icon128.png`, small promo tile `store/promo-small-440x280.png`,
  screenshots `store/screenshot-*-1280x800.png` (mid-game shots would sell better than the start position).
- **Description** (draft):
  > Classic Chinese Checkers (Sternhalma) on the full 121-hole star board. Race your ten marbles into the opposite
  > triangle by stepping and chaining long jumps. Play a friend on the same screen, or take on the computer at five
  > levels from Beginner to Expert. Three looks: Wood & Brass, Neon Night and Candy Pop. Works offline, no account,
  > no ads.

## Analytics
Same GA4 property as the website ("Chinese Checkers", G-MLQM8J8CDP), tagged `platform: extension` (decision 2026-12-12). Details: docs/ANALYTICS.md.
- The website's `analytics.js` loads gtag.js, which MV3 forbids. The build packages `extension/analytics.js` in its place: it defines `gtag()` and posts events with the GA4 Measurement Protocol (`navigator.sendBeacon`, no permissions needed). `main.js` and `index.html` are the same in both builds.
- The build fails if the package contains gtag.js, and warns while the Measurement Protocol API secret in `extension/analytics.js` is unset (then nothing is sent).
- Test without sending: open the built page with `?analytics=dry` (logs each event). `?analytics=debug` sends and marks events for GA DebugView.

## Known differences in the extension
- Game logs record `site` as the `chrome-extension://<id>/` URL.
- *Share log* uses the Web Share API, which desktop Chrome supports only on some OSes; *Download log* is the fallback.
