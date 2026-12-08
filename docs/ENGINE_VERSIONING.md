# Engine Versioning — Mandatory Development Process

**This is the core design rule of the project. It must never be violated.**

Every change to AI behaviour ships as a **new, separate engine version**. A new version is promoted only if it beats the current champion in a head-to-head benchmark. This way every regression traces back to exactly one version's changes.

## Rules
1. **One engine = one file:** `engines/vN.js`. Engines live side by side (`v1.js`, `v2.js`, …) and never share search or evaluation code.
2. **Released engines are frozen.** Once a version is registered in `engines/registry.js` with its SHA-256, its file is **never edited**, not even for bug fixes or refactors. A fix goes into the next version. `tools/bench.js` refuses to run if a frozen file's hash doesn't match.
3. **A new version starts as a copy of the current champion**, then the changes are made in the copy. Never mix changes into an existing version.
4. **Game rules are shared and stable.** `board.js` (geometry, adjacency, legal moves) is the referee for every version. Change it only to fix a genuine rules bug. After such a change, re-run benchmarks for all active versions and note it in the log. Engine-specific speedups (e.g. a faster move generator) go **inside the engine file**, not into `board.js`.
5. **Engines are pure:** no DOM and no UI. Each implements the contract below, so the browser (Web Workers) and Node (benchmark) run the identical file.
6. **Promotion gate.** Candidate `vN+1` plays the champion with `node tools/bench.js --a vN+1 --b vN`:
   - at each depth in the matrix (default 1, 2, 3; plus 4 when feasible), with **both engines at the same depth**;
   - with each seeded random opening played **twice, colours swapped**, so each engine starts first and second equally often.

   **Promote** if the candidate has **more total wins** than the champion. If wins are equal, promote if the candidate is **faster**: at least 10% lower average ms per move, so timing noise can't decide. Otherwise **reject**; the candidate stays in the repo, marked `rejected`.
7. **Log every benchmark run** in [ENGINE_LOG.md](ENGINE_LOG.md): what changed, the result table, and the decision. The promoted version becomes the champion (`CHAMPION` in `engines/registry.js`) and the baseline for the next version.
8. **The UI keeps a depth setting** (shown as Difficulty). Engines are depth-based. The UI always plays the champion; any registered version can be loaded for testing with `?engine=vN`.

## Engine contract
```js
// engines/vN.js: loaded after board.js (in a Web Worker via importScripts, or a Node vm context).
// May read/mutate the global `holes[i].piece` (its own private copy) and call board.js functions.
const ENGINE = {
  version: 'vN',
  description: 'one line: what changed vs the previous version',
  // pieceState: Array(121) of null|1|2 (current position)
  // rootMoves:  the subset of the player's legal moves this worker must consider ({from,to})
  // depth:      search depth chosen in the UI (>= 1)
  // player:     1 (Blue, maximiser) or 2 (Yellow, minimiser)
  // returns:    { bestMove, bestScore, nodes }. bestScore is + for P1 and - for P2.
  searchRoot(pieceState, rootMoves, depth, player) { ... }
};
```
The host (`main.js` in the browser, `tools/bench.js` in Node) splits root moves round-robin into 4 chunks, one per worker. It keeps the result with the strictly better score, scanning chunks in order. The benchmark reproduces this exactly. Wall time in the browser is about the slowest chunk, while bench timings are the sum of all chunks (single thread). That's fine for comparing versions, which is all the gate needs.

## Benchmark adjudication (harness only, not game rules)
- Win: `playerHasWon()` from `board.js`, the same rule as the game. The target triangle must be full with at least one own piece (anti-spoiling; in force since 2026-12-07). The mover is checked first.
- A game reaching the ply cap (default 400) is a **draw**.
- Seeded random opening plies (default 4) give variety. Same seed means the same openings for every run.

## Long-term direction
The hand-built engines (v1, v2, …) set a baseline. The project's end goal is an AlphaZero-style engine with a trained model. It will enter through the same contract and the same promotion gate.
