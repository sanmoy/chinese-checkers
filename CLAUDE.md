# Chinese Checkers

Browser game: 2-player Chinese Checkers with a computer opponent. Plain HTML/CSS/JS, no build step, no dependencies.

## ⚠️ Non-negotiable: engine versioning
**Read @docs/ENGINE_VERSIONING.md before touching any AI code.** In short:
- Every AI change goes into a **new file `engines/vN.js`**. Never mix changes into an existing version.
- Registered engines (with a `sha256` in `engines/registry.js`) are **frozen**. Never edit them, not even for bug fixes. `tools/bench.js` aborts if a frozen hash doesn't match.
- A candidate is promoted only through the gate `node tools/bench.js --a vNEW --b vCHAMPION`: same depth for both, both colours, a depth matrix. It must get more wins, or equal wins and be faster.
- Every run is logged in @docs/ENGINE_LOG.md. Then update `champion`, `status` and `sha256` in `engines/registry.js`.
- Keep a depth setting in the UI. Engines are depth-based. The UI shows it as **Difficulty** (Beginner 1, Easy 2, Medium 3, Hard 4, Expert 5 = default).

Game rules, rule decisions, complexity: @docs/GAME_RULES.md. Analysis of v1's weaknesses: @docs/AI_ANALYSIS.md.

## Run
Web Workers don't load from `file://`, so serve the folder:
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
Benchmark (Node 18+, no install):
```bash
node tools/bench.js --a v2 --b v1 --depths 1,2,3 --openings 10
```

## Deploy
The live site is GitHub Pages from `main` (root) at https://nascentsoftware.com/chinese-checkers/ (custom domain comes from the `sanmoy.github.io` repo). Pushing to `main` deploys.
**On every deploy, bump the `?v=` asset version in `index.html`.** `main.js` forwards it to the workers and engines. GitHub caches for 10 minutes, and without the bump browsers can mix old and new files.

The same files also ship as a **Chrome Web Store extension** (Games category): `tools/build-extension.sh` packages them with `extension/` into `dist/`. Full process, listing text and MV3 rules: @docs/CHROME_EXTENSION.md. MV3 means **no inline `<script>`, no inline `on…=` handlers, no remote scripts or fonts** in `index.html`/`main.js`; the build script enforces it.

## Files
- `board.js`: **shared rules / referee**. Board geometry (121 holes, `rowData`), zones, `neighbors` adjacency, legal move generation. Used by the UI, every engine and the bench. Change it only for genuine rules bugs.
- `engines/vN.js`: one self-contained engine per version, implementing `ENGINE.searchRoot(pieceState, rootMoves, depth, player)`. No DOM.
- `engines/registry.js`: version list, champion, status, frozen hashes. The UI always plays the champion; hidden test override `?engine=vN`.
- `worker.js`: generic Web Worker host. Loads `board.js` plus `engines/<engine>.js` from `?engine=vN`.
- `main.js`: canvas UI (static board and marble images cached per layout, so each frame is cheap; computer moves slide along their rebuilt hop path, ~140 ms per hop, capped ~650 ms, skipped with prefers-reduced-motion, and leave a dotted hop trail; responsive: phones get a full-width view that crops the unused side-triangle tips), input, turn flow, win check, game log and share. Also orchestrates the AI: it splits root moves round-robin into 4 workers and keeps the best result (chunk order, strict comparison, same as the bench).
- `tools/bench.js`: promotion-gate benchmark. Each engine runs in an isolated VM context; a separate referee copy of `board.js` checks legality and wins.
- `tools/bench-parallel.js`: the same gate sharded over all CPU cores (identical results, much faster). `tools/speed-test.js`: controlled timing of two engines on the same positions (use it for speed claims). `tools/engine-equivalence.js`: proves a speed-only change plays identically.
- `bench-results/`: raw gate results (`results.csv` plus one markdown table per run). Append new runs; never rewrite old ones.
- `tools/replay.js`: replays a shared game log (JSON `.txt` or the `CC1;…` WhatsApp text), checks legality and result; `--engine vN` shows what that engine would have played at each human move.
- `themes.js`: visual themes (Wood & Brass = default, Neon Night, Candy Pop): board/marble colours, zone tints, font (bundled in `fonts/`). The 🎨 button cycles them (saved in localStorage); `?theme=<name>` forces one. Theme CSS lives in `style.css` under `body.theme-<name>`.
- `fonts/`: bundled theme fonts (`fonts.css` + Latin woff2, OFL). No Google Fonts requests.
- `extension/`, `store/`, `tools/build-extension.sh`, `tools/store-art.*`: Chrome Web Store build, icons and listing images (docs/CHROME_EXTENSION.md).
- `player.js`: anonymous player ID (localStorage `cc-player`), loaded before `analytics.js` in both builds.
- `docs/ANALYTICS.md`: Google Analytics 4 (own "Chinese Checkers" property; one property per game), events and parameters, custom definitions to register. **Update it when changing events in `main.js`.** gtag loads only on nascentsoftware.com; test locally with `?analytics=debug` and read `window.dataLayer`.
- `privacy.html`: privacy policy (website + extension; the store listing links it). Update it whenever analytics change.
- `index.html`, `style.css`: UI shell. Header (title, turn, theme button), board, controls (mode, human side, difficulty, restart) below the board; stacked vertically on phones. Tablets/desktops draw only the star (no empty canvas margin) scaled to fill the screen; in landscape (`body.cc-wide`) the header and controls move to a side panel so the board gets the full height.

## Game logs (feedback loop for the engine)
- Every game is logged in memory (`gameLog` in `main.js`, format `cc-game-log/1`): engine + sha, difficulty, human side, device, and each ply `{n, p, by, from, to}` plus AI `depth/score/nodes/ms` or human think time.
- When the human beats the computer, a panel offers **Share log** (Web Share with a `.txt` file → WhatsApp via the share sheet; needs HTTPS) or **Download log** where file sharing isn't supported, plus **Send as WhatsApp text** (compact `CC1;…` line via `wa.me`).
- Hidden test trigger: tap the turn/status text 5 times within 3 s (vs Computer) to simulate a human win; the log is marked `"simulated": true`. `?debug=1` also shows a "Simulate win" button.
- Analyse a received log: `node tools/replay.js <file> --engine v3`. Received logs are not stored in the repo.

## Conventions
- Board state = `holes[i].piece`: `null`, `1` (Player 1, moves first, bottom→top) or `2` (Player 2, top→bottom).
- First-person view: vs Computer the human is always drawn Blue at the bottom. "You play: Second" = internal Player 2, so the UI rotates the board 180° and swaps colours (`flipView`, `sx/sy`, `skin` in `main.js`). Engines, logs and `tools/replay.js` always use the internal numbering.
- Zones: `1` = top (P2 start, P1 target), `4` = bottom (P1 start, P2 target), `2,3,5,6` = unused triangles, `0` = centre.
- Score sign: + favours P1 (maximiser), − favours P2.
- A move is `{from, to}` hole indices. Hop paths aren't stored.
- Adjacency is derived from pixel geometry (`HX`, `HY`, distance 30–38 px). **Changing the layout constants can silently break move generation.**
- Win rule = `playerHasWon()` in `board.js` (anti-spoiling: target full and ≥1 own piece). Repetition draws are not in the UI. The bench treats a 400-ply cap as a draw.

## Direction
Hand-built engines (v1, v2, …) set a baseline. The goal is an **AlphaZero-style engine with a trained model**, entering through the same contract and gate. Plain MCTS is deliberately skipped: the analysis showed no big gain over alpha-beta.

## Working agreements
- Keep it dependency-free and static (deployable to GitHub Pages and packable as an MV3 extension).
- Report engine changes with numbers from `tools/bench.js`, never from impressions.
