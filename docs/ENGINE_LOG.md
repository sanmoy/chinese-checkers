# Engine Log

Newest first. One entry per benchmark run. Process: [ENGINE_VERSIONING.md](ENGINE_VERSIONING.md).

| Version | Status | Summary |
|---|---|---|
| v4 | candidate, **work in progress** (not frozen) | v3 + rear-piece pressure (sum of squared distances), stronger straggler penalty, fast internal move generator |
| v3 | **champion** | v2 + anti-spoiling win rule, hole-aware distance to usable target holes |
| v2 | retired | Win-distance fix, BFS distance eval + straggler penalty, move ordering |
| v1 | retired | Original engine: alpha-beta, row-progress eval |

Raw results: `bench-results/` (`results.csv` + one markdown table per run).

## Where things stand (2026-12-12) — engine work PAUSED by the owner
Answer engine questions from this log; don't redo finished work. Focus moved to analytics ([ANALYTICS.md](ANALYTICS.md)).
- **Live in the UI:** v3 (champion). Difficulty = depth: Beginner 1 … Expert 5 (default). ~200 ms per Expert move in the browser.
- **v4** (WIP candidate, not frozen, `?engine=v4`): beat v3 **32–6 (2 draws)** at depth 5 and is ~40% faster per node. Owner chose not to promote yet. To finish: freeze it (sha256 in registry), run the full gate (depth matrix, both colours), log, promote.
- **Parallelism:** engines are single-threaded. `main.js` splits root moves across a fixed **4** Web Workers (not `hardwareConcurrency`); each worker prunes alone, so speedup is ~2–3×. Each extra ply costs ~8–10×, so more cores don't buy a ply. Bench is single-threaded per game; shard with `--opening-start` to use more cores.
- **Depth vs strength:** never measured (bench pits two engines at the same depth; no per-side depth option). At depth ≥ 5, v3 and v2 tie (see informational run below): eval, not depth, is the bottleneck.
- **Known gate weakness:** deterministic engines + 4 random plies → the opening often decides the game. Use more openings/plies; report "openings won with both colours".
- **Open ideas, not started:** from the human games (below): **hop-aware moves-to-finish evaluation** and **never undo its own last move** (v4 only did the third input, more pressure on back pieces); transposition table; hop-chain/ladder awareness; worker count from `hardwareConcurrency`; depth-vs-depth bench mode. **Long-term:** AlphaZero-style trained model through the same contract and gate (plain MCTS declined).

---

- **Tools** (added 2026-12-12 from the v4 working scripts): `tools/bench-parallel.js` (gate sharded over all cores, same results as `bench.js`), `tools/speed-test.js` (controlled timing, same positions both engines), `tools/engine-equivalence.js` (proves a speed-only change plays identically). See "How v4 was built" below.

## How v4 was built: inputs, tuning, method (recovered 2026-12-12)
Written up from the v4 working session (2026-12-08), whose scratch files were never committed.

**Input: two human wins against v3 on Hard (depth 4), 2026-12-08.** The logs themselves are not stored (see CLAUDE.md, Game logs).
- Game 1 (desktop, 105 plies): the AI led by 14 rows at ply 60 and lost by about 2 moves. Plies 56–80: 4 zero-gain moves and 5 one-row steps when a 2-row gain was available, including the same piece moved back and forth twice (41→39 at ply 68, 39→41 at ply 74). Back pieces at rows 5–6 shuffled sideways.
- Game 2 (iPhone, Chrome iOS, 4 cores, full JSON log, 105 plies): all 52 AI moves reproduce exactly on the Mac (same move, score and nodes), so phone and desktop play identically, only slower (median 200 ms, max 434 ms per move). The AI led by 21 rows at ply 30 and 15 at ply 70, then finished 4 rows short with 3 pieces outside. It rushed front pieces deep (target tip by ply 22) and left 3 back pieces at home until plies 50–70, which then crawled one step at a time with no ladders. Again a piece moved back and forth (68→67 ply 58, 67→68 ply 64); 4 zero-gain moves and one backward move. Endgame plies 70–100: AI 16 rows, human 33.
- Proposed inputs for v4: (1) hop-aware moves-to-finish evaluation, (2) never undo its own last move, (3) stronger push on back pieces. **v4 implements only (3).** (1) and (2) are open.

**Weight tuning (before the gate; seed 99, 30 openings × 2 colours, vs v3, same depth).** v4's two new weights were swept on a template copy of v4: `M` = farthest-piece (straggler) weight (v3: 4), `S` = weight of the sum of squared per-piece distances.

| Variant (M, S) | d3: v4 / v3 / draws | d4: v4 / v3 / draws |
|---|---|---|
| 4, 0.25 | 41 / 14 / 5 | 45 / 15 / 0 |
| 4, 0.5 | 39 / 18 / 3 | |
| 4, 1 | 42 / 17 / 1 | 46 / 9 / 5 |
| 4, 2 | 35 / 19 / 6 | |
| 8, 0.25 | 43 / 14 / 3 | 49 / 10 / 1 |
| **8, 0.5 (chosen = v4)** | **45 / 12 / 3** | **52 / 8 / 0** |
| 8, 1 | 39 / 14 / 7 | |
| 8, 2 | 41 / 13 / 6 | 48 / 10 / 2 |

Every variant beat v3, so the gain comes from the idea, not a lucky weight. M = 8, S = 0.5 was best at both depths. The gate then used seed 1, which tuning never touched.

**Method for the speed fix.** Move-ordering experiments saved only ~2.5% of nodes, so the cost was move generation in `board.js`. v4 got its own `Int8Array` board and step/jump tables. `tools/engine-equivalence.js` (then a scratch script) compared the old and new v4 on 6,400 chunk searches plus 4,000 move lists: identical. `tools/speed-test.js --logs <the two human games> --depth 5` gives the numbers below; re-run on 2026-12-12 it reproduced them (v4 380 vs v3 640 ms/move, 381,628 vs 347,302 nodes/move).

**To resume v4:** edit `engines/v4.js` (still unfrozen). After any change run, in order: `tools/engine-equivalence.js` if the change should not alter play; `tools/bench-parallel.js --a v4 --b v3` at depths 1–5 (the gate matrix); `tools/speed-test.js --a v4 --b v3 --depth 5`. Log here, then freeze (sha256 in `engines/registry.js`) and promote if it passes. A behaviour change after freezing means a new `engines/v5.js`.

## v4 (speed fix) vs v3 at depth 5 (Expert) — CANDIDATE, passes on strength and speed (2026-12-08)
v4 was still unregistered (not frozen), so the speed fix went into v4 itself, at the owner's request.

**Diagnosis:** eval-consistent move ordering saved only ~2.5% of nodes (tested: hole-aware and tip-distance squared ordering, both 372k vs 382k nodes/move). The real cost was move generation in the shared `board.js` (`Set`, `.find()`, `queue.shift()` at every node).

**Change 3 in v4 (speed only):** the engine keeps its own `Int8Array` board and generates moves from a precomputed step/jump table. It produces the same move set **in the same order** as `board.js`, so scores, chosen moves and node counts are unchanged. `board.js` is untouched.

**Equivalence checks (old v4 vs new v4):**
- 6,400 chunk searches at depths 1–4 on random-playout positions: identical bestMove, bestScore and node count.
- 4,000 random positions: identical move lists, same order.
- 48 human-game positions at depth 5: same moves, same nodes.
- Browser Web Worker (depth 5, opening position): same move and nodes as v3's worker path.

**Gate rerun** (same command, seed 1, 20 openings × 2 colours, 14 parallel jobs): **all 40 games identical** to the first run, move for move.

| Depth | v4 wins (P1 / P2) | v3 wins (P1 / P2) | Draws | v4 ms/move* | v3 ms/move* | Games |
|---|---|---|---|---|---|---|
| 5 | **32** (18 / 14) | 6 (4 / 2) | 2 | **594.5** | 1,036.7 | 40 |

\* Contended (14 games at once).

**Controlled speed test** (48 human-game positions, depth 5, sequential):

| | v3 | v4 before fix | **v4 now** |
|---|---|---|---|
| ms/move (single thread) | 645 | 739 | **389 (−40% vs v3)** |
| Est. browser wall time (slowest of 4 chunks) | ~197 ms | ~232 ms | **~121 ms** |
| Nodes/move | 347,302 | 381,628 | 381,628 |
| Nodes/ms | 539 | 517 | 982 |

**Verdict:** meets both conditions: more wins (32 vs 6) and faster than v3 at the same depth.

**Owner decision (2026-12-08): keep v4 as a work-in-progress candidate, not frozen.** It is listed in `engines/registry.js` as `candidate` without a sha256 (testable with `?engine=v4`); v3 stays champion. Freeze and re-gate when the work on v4 is finished.

---

## v4 vs v3 at depth 5 (Expert) — first run, before speed fix (superseded) (2026-12-08)
**Changes in v4** (copy of v3; search and move ordering unchanged):
1. Rear-piece pressure: eval adds the sum of squared per-piece distances ×0.5, so pieces left behind cost more the farther back they are.
2. Straggler penalty on the farthest piece raised from ×4 to ×8.

Weights were tuned on a different seed (99, 30 openings, depths 3–4) before the gate; the gate seed (1) was not used for tuning.

Command: sharded `tools/bench.js` logic via a parallel runner (14 jobs), `--a v4 --b v3 --depth 5 --openings 20 --seed 1`; 4 random opening plies; cap 400.

| Depth | v4 wins (P1 / P2) | v3 wins (P1 / P2) | Draws | v4 ms/move | v3 ms/move | Avg plies | Games |
|---|---|---|---|---|---|---|---|
| 5 | **32** (18 / 14) | 6 (4 / 2) | 2 | 1,109.8* | 916.5* | 109.3 | 40 |

\* Timed with 14 games running in parallel on one machine (contended), so absolute ms are inflated; the ratio (+21%) is indicative only. Nodes/move were not recorded by the parallel runner.

- **Openings won with both colours:** v4 12 of 20, v3 0 (6 split, 2 one win + one draw). v3's 6 wins: o12, o2, o20, o5 (v4 as P2), o15, o4 (v4 as P1).
- **Draws:** o3 and o7 (v4 as P2), both at the 400-ply cap.

**Controlled speed test** (48 positions from two human games, depth 5, sequential, single thread, no contention):

| | v3 | v4 | Δ |
|---|---|---|---|
| ms/move (single thread, all 4 chunks summed) | 639 | 729 | **+14%** |
| Estimated browser wall time (slowest of 4 chunks) | ~196 ms | ~227 ms | +16% |
| Nodes/move | 347,302 | 381,628 | +10% |
| Nodes/ms | 543 | 524 | −3.5% |

Same move chosen in 33 of 48 positions. Most of the slowdown is a bigger tree (move ordering still sorts by tip distance, which no longer matches the eval); a smaller part is the extra eval cost.

**Status:** v4 clearly wins on strength (32–6, 12 openings won with both colours). It is **not registered or promoted**: the owner requires parity in speed at the same depth. Open decision: accept +14% time, or first build a speed-fixed candidate (e.g. eval-consistent move ordering) and gate that instead.

---

## v3 vs v2 at depth 5–6 — informational (2026-12-07)
Same seed and openings as the gate run, sharded with `--opening-start`. Not part of the gate; v1 was skipped as too slow.

| Depth | v3 wins (P1 / P2) | v2 wins (P1 / P2) | Draws | v3 ms/move | v2 ms/move | Games |
|---|---|---|---|---|---|---|
| 5 | 9 (2 / 7) | 11 (3 / 8) | 0 | 905 | 920 | 20 |
| 6 | 5 (3 / 2) | 5 (3 / 2) | 0 | 5,263 | 5,479 | 10 |

**Finding:** at depth ≥ 5, v3 and v2 are indistinguishable. In 14 of 15 openings, the **same colour won both games** whichever engine played it. The two engines choose nearly the same moves, so the opening decides the game. v3's eval change only matters in the endgame, and deeper search covers it.
- Same-colour-won-both rate by depth: d1 8/10, d2 6/10, d3 6/10, d4 4/5, d5 9/10, d6 5/5. v3's gate lead comes from the few openings where it won with both colours.
- **Benchmark implication:** deterministic engines plus 4 random plies give little variety. For future gates, consider more openings or more random plies, and report "openings won with both colours" alongside raw wins.

---

## v3 vs v2 — PROMOTED (2026-12-07) · rules: anti-spoiling (board.js 7519f8c4f3ba…)
**Changes in v3:**
1. Internal win check uses the anti-spoiling rule.
2. A piece outside its target is scored by the cheapest route to a usable target hole: min over holes not held by its own pieces of (steps to the hole + the hole's depth to the tip). Pieces inside the target keep their depth-to-tip.

Search, ordering and the straggler penalty are unchanged from v2. Settings for all runs below: 10 openings × 2 colours at depths 1–3 and 5 at depth 4; seed 1; 4 random opening plies; cap 400.

| Depth | v3 wins (P1 / P2) | v2 wins (P1 / P2) | Draws | v3 ms/move | v2 ms/move |
|---|---|---|---|---|---|
| 1 | 12 (4 / 8) | 8 (2 / 6) | 0 | 0.1 | 0.1 |
| 2 | 11 (7 / 4) | 8 (5 / 3) | 1 | 0.8 | 0.8 |
| 3 | 14 (8 / 6) | 6 (4 / 2) | 0 | 8.6 | 8.9 |
| 4 | 6 (3 / 3) | 4 (2 / 2) | 0 | 67.3 | 70.6 |
| **Total** | **43** | **26** | 1 | | |

**Verdict: PROMOTE v3.** It has more wins (43 vs 26), wins at every depth, and runs at the same speed.

### v3 vs v1 (requested reference run)
| Depth | v3 wins (P1 / P2) | v1 wins (P1 / P2) | Draws | v3 ms/move | v1 ms/move |
|---|---|---|---|---|---|
| 1 | 14 (6 / 8) | 6 (2 / 4) | 0 | 0.1 | 0.1 |
| 2 | 18 (9 / 9) | 2 (1 / 1) | 0 | 0.8 | 4.0 |
| 3 | 18 (9 / 9) | 0 | 2 | 8.7 | 74.8 |
| 4 | 8 (3 / 5) | 0 | 2 | 63.0 | 1,514.8 |
| **Total** | **58** | **8** | 4 | | |

### v2 vs v1 re-run (required after the rules change)
| Depth | v2 wins (P1 / P2) | v1 wins (P1 / P2) | Draws | v2 ms/move | v1 ms/move |
|---|---|---|---|---|---|
| 1 | 12 (6 / 6) | 8 (4 / 4) | 0 | 0.1 | 0.1 |
| 2 | 9 (6 / 3) | 7 (5 / 2) | 4 | 0.7 | 3.0 |
| 3 | 18 (9 / 9) | 0 | 2 | 9.1 | 73.8 |
| 4 | 7 (2 / 5) | 0 | 3 | 57.3 | 1,265.4 |
| **Total** | **46** | **15** | 9 | | |

Under the new rule, v2 vs v1 draws fell from 21 to 9, and v2's lead grew from 33–16 to 46–15. Most old draws were spoiling deadlocks.

**Open weaknesses for v4:**
- v1 still takes 6–8 games per 20 at depth 1 (one-move lookahead). v1's +50 target-entry bonus helps it there.
- v3 has no ladder or hop-chain awareness, and its search is single-threaded per root chunk with no transposition table.

---

## v2 vs v1 — PROMOTED (2026-12-07)
**Changes in v2:**
1. Detects a won position at every node and scores it `WIN − ply`, so it prefers faster wins.
2. Evaluation is the BFS step distance of each piece to its target tip (×10), plus a straggler penalty on the farthest piece (×4).
3. Orders moves by distance gained, and carries the alpha-beta window across root moves within a chunk.

Command: `node tools/bench.js --a v2 --b v1 --depths D --openings 10` (5 openings at depth 4), seed 1, 4 random opening plies, cap 400.

| Depth | v2 wins (as P1 / P2) | v1 wins (as P1 / P2) | Draws | v2 ms/move | v1 ms/move | v2 nodes/move | v1 nodes/move |
|---|---|---|---|---|---|---|---|
| 1 | 11 (6 / 5) | 8 (4 / 4) | 1 | 0.1 | 0.1 | 47 | 43 |
| 2 | 5 (3 / 2) | 8 (6 / 2) | 7 | 0.5 | 2.3 | 224 | 1594 |
| 3 | 11 (6 / 5) | 0 | 9 | 5.2 | 42.0 | 2,436 | 23,331 |
| 4 | 6 (1 / 5) | 0 | 4 | 49.4 | 1,916.8 | 20,147 | 707,760 |
| **Total** | **33** | **16** | 21 | | | | |

**Verdict: PROMOTE v2.** It has more wins (33 vs 16) and is 8–39× faster at depth ≥ 3.

**Weaknesses found (inputs for v3):**
- **Loses at depth 1–2 on endgame tempo.** It measures distance to the target *tip*, not to the *empty target holes*. Its last piece wanders sideways along the mouth while pieces shuffle deeper inside the target, and v1's +50 target-entry bonus wins those races.
- **Most draws are a spoiling deadlock.** v1 leaves a piece at its home tip (v2's target), v2 surrounds and traps it, and the game is stuck at 9 vs 9. The strict win rule can never be met. The anti-spoiling rule in GAME_RULES.md (not implemented yet) would score these as v2 wins.

---

## v1 — baseline (2026-12-07)
Extracted verbatim from the original `worker.js` (commit `85f7b33`). Behaviour is identical to the original: 720 sampled searches matched on move, score and node count.
- Alpha-beta minimax, depth from the UI, full window per root move.
- Eval: row progress ×10, centre bias ×0.5/column, +50 per piece in target, ±999999 for a win.
- Known flaws: see [AI_ANALYSIS.md](AI_ANALYSIS.md). It postpones wins, uses a crude evaluation and has no move ordering.
