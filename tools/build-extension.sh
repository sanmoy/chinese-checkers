#!/usr/bin/env bash
# Builds the Chrome Web Store package from the same files the website serves.
#
#   tools/build-extension.sh          -> dist/extension/ (Load unpacked) + dist/chinese-checkers-<version>.zip (upload)
#   tools/build-extension.sh --art    -> also re-renders extension/icons/*.png and store/*.png with headless Chrome
#
# Version comes from extension/manifest.json. Bump it before every store upload (it must exceed the live one).
set -euo pipefail
cd "$(dirname "$0")/.."

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT=dist/extension
VERSION=$(node -p "require('./extension/manifest.json').version")

# ---- MV3 policy guards: extension pages may only run script files packaged inside the extension ----
fail() { echo "build-extension: $*" >&2; exit 1; }
for f in index.html; do
  # <script> without src= is an inline script: Chrome blocks it in extension pages (CSP script-src 'self').
  if grep -Eq '<script( [^>]*)?>' "$f" && grep -E '<script( [^>]*)?>' "$f" | grep -vq 'src='; then
    fail "$f has an inline <script>. Move it into a .js file (MV3 CSP blocks inline scripts)."
  fi
  grep -Eq '<script[^>]+src="https?://' "$f" && fail "$f loads a remote script. MV3 forbids remotely hosted code."
  grep -Eq ' on[a-z]+="' "$f" && fail "$f has an inline on...= handler. Use addEventListener in a .js file."
done
grep -En "googleapis|gstatic|googletagmanager" index.html main.js themes.js style.css \
  && fail "remote font/analytics URL found above. Bundle it or keep it out of the extension build."

# ---- optional: re-render icons, promo tile and screenshots ----
if [[ "${1:-}" == "--art" ]]; then
  [[ -x "$CHROME" ]] || fail "Chrome not found at $CHROME (set CHROME=...)"
  PROFILE=$(mktemp -d)
  trap 'rm -rf "$PROFILE"' EXIT
  headless() { "$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" \
                 --allow-file-access-from-files --virtual-time-budget=5000 "$@" 2>/dev/null; }
  mkdir -p extension/icons store
  headless --dump-dom "file://$PWD/tools/store-art.html" | node -e '
    const fs = require("fs");
    const dom = fs.readFileSync(0, "utf8");
    const m = dom.match(/<pre id="out">([\s\S]*?)<\/pre>/);
    if (!m) { console.error("store-art.html produced no output"); process.exit(1); }
    const art = JSON.parse(m[1].replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
    const png = (k) => Buffer.from(art[k].split(",")[1], "base64");
    for (const s of [16, 32, 48, 128]) fs.writeFileSync(`extension/icons/icon${s}.png`, png("icon" + s));
    fs.writeFileSync("store/promo-small-440x280.png", png("promo"));
  '
  for theme in wood neon candy; do
    headless --window-size=1280,800 --screenshot="$PWD/store/screenshot-$theme-1280x800.png" \
      "file://$PWD/index.html?theme=$theme"
  done
  echo "art: extension/icons/, store/"
fi

# ---- assemble ----
rm -rf "$OUT" && mkdir -p "$OUT/engines" "$OUT/fonts" "$OUT/icons"
cp index.html player.js style.css board.js main.js themes.js worker.js "$OUT/"
cp fonts/fonts.css fonts/*.woff2 fonts/LICENSE.md "$OUT/fonts/"
cp extension/manifest.json extension/background.js "$OUT/"
# Analytics: the website's analytics.js loads gtag.js (remote code, forbidden in MV3). Ship the Measurement
# Protocol sender instead; main.js calls gtag() either way (docs/ANALYTICS.md).
cp extension/analytics.js "$OUT/analytics.js"
cp extension/icons/icon{16,32,48,128}.png "$OUT/icons/"
cp engines/registry.js "$OUT/engines/"
# Every registered engine (the UI plays the champion; ?engine=vN needs the others).
for v in $(node -e 'global.window=global; eval(require("fs").readFileSync("engines/registry.js","utf8")); console.log(Object.keys(ENGINE_REGISTRY.versions).join(" "))'); do
  cp "engines/$v.js" "$OUT/engines/"
done

# The package must never contain gtag.js or other remote analytics code.
grep -rlE "googletagmanager|gtag/js" "$OUT" && fail "remote analytics code found in $OUT (files above)."
grep -q "__API_SECRET__" "$OUT/analytics.js" && echo "build-extension: WARNING analytics API secret not set; the extension will send no analytics." >&2

ZIP="dist/chinese-checkers-$VERSION.zip"
rm -f "$ZIP"
(cd "$OUT" && zip -qrX "../$(basename "$ZIP")" .)
echo "built $OUT (load unpacked) and $ZIP ($(du -h "$ZIP" | cut -f1)), version $VERSION"
