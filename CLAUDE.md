# Chinese Checkers

Browser game: 2-player Chinese Checkers with a computer opponent. Plain HTML/CSS/JS, no build step, no dependencies.

## ⚠️ Non-negotiable: engine versioning
**Read @docs/ENGINE_VERSIONING.md before touching any AI code.** In short:
- Every AI change goes into a **new file `engines/vN.js`**. Never mix changes into an existing version.
- Registered engines (with a `sha256` in `engines/registry.js`) are **frozen**. Never edit them, not even for bug fixes. `tools/bench.js` aborts if a frozen hash doesn't match.
- A candidate is promoted only through the gate `node tools/bench.js --a vNEW --b vCHAMPION`: same depth for both, both colours, a depth matrix. It must get more wins, or equal wins and be faster.
- Every run is logged in @docs/ENGINE_LOG.md. Then update `champion`, `status` and `sha256` in `engines/registry.js`.
- Keep the **AI depth** setting in the UI. Engines are depth-based.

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

## Files
- `board.js`: **shared rules / referee**. Board geometry (121 holes, `rowData`), zones, `neighbors` adjacency, legal move generation. Used by the UI, every engine and the bench. Change it only for genuine rules bugs.
- `engines/vN.js`: one self-contained engine per version, implementing `ENGINE.searchRoot(pieceState, rootMoves, depth, player)`. No DOM.
- `engines/registry.js`: version list, champion, status, frozen hashes. The UI engine dropdown reads it.
- `worker.js`: generic Web Worker host. Loads `board.js` plus `engines/<engine>.js` from `?engine=vN`.
- `main.js`: canvas UI, input, turn flow, win check. Also orchestrates the AI: it splits root moves round-robin into 4 workers and keeps the best result.
- `tools/bench.js`: promotion-gate benchmark. Each engine runs in an isolated VM context; a separate referee copy of `board.js` checks legality and wins.
- `bench-results/`: raw gate results (`results.csv` plus one markdown table per run). Append new runs; never rewrite old ones.
- `index.html`, `style.css`: UI shell. Controls are mode, human side, engine version and depth.

## Conventions
- Board state = `holes[i].piece`: `null`, `1` (Blue, bottom→top) or `2` (Yellow, top→bottom).
- Zones: `1` = top (P2 start, P1 target), `4` = bottom (P1 start, P2 target), `2,3,5,6` = unused triangles, `0` = centre.
- Score sign: + favours P1 (maximiser), − favours P2.
- A move is `{from, to}` hole indices. Hop paths aren't stored.
- Adjacency is derived from pixel geometry (`HX`, `HY`, distance 30–38 px). **Changing the layout constants can silently break move generation.**
- Win rule = `playerHasWon()` in `board.js` (anti-spoiling: target full and ≥1 own piece). Repetition draws are not in the UI. The bench treats a 400-ply cap as a draw.

## Direction
Hand-built engines (v1, v2, …) set a baseline. The goal is an **AlphaZero-style engine with a trained model**, entering through the same contract and gate. Plain MCTS is deliberately skipped: the analysis showed no big gain over alpha-beta.

## Working agreements
- Keep it dependency-free and static (deployable to GitHub Pages).
- Report engine changes with numbers from `tools/bench.js`, never from impressions.
