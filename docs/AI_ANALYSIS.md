# AI Strength Analysis (2026-12-07)

Why the current AI is easy to beat, and what to change. All numbers come from a Node harness that loads the repo's `board.js` and `worker.js` **unmodified**, plus prototype engines that reuse the repo's move generator. The prototypes are analysis only: none of this code is in the repo yet.

## 1. Current engine, as built
- **Search:** minimax with alpha-beta to a fixed depth that the user picks (UI allows 1–6, default 3). There's no time limit, no iterative deepening, no move ordering and no transposition table.
- **Parallelism:** root moves are split round-robin across 4 Web Workers. Each worker searches its own share with a full (-∞, ∞) window and shares no bounds. Result: no pruning at depth 2, and weak pruning at the root.
- **Evaluation:** per-piece row progress (×10), a tiny centre bias (×0.5 per column), +50 per piece in target, and ±999999 for a win.

### Cost per move (single thread, Node)
| Depth | Opening (14 moves) | Midgame (55 moves) |
|---|---|---|
| 3 | 7 ms / 4k leaves | 48 ms / 22k leaves |
| 4 | 58 ms / 32k | 0.8 s / 490k |
| 5 | 0.55 s / 351k | 9.9 s / 5.7M |
| 6 | — | ~2 min est. (~30 s+ over 4 workers) |

The effective branching after pruning is about 11–22 per extra ply. Good move ordering would bring that close to √55 ≈ 7.

## 2. Root causes of weak play (ranked)

### 2.1 Bug: it postpones wins forever (critical)
`evaluateBoard()` returns ±999999 for a win no matter how many plies away the win is, and `minimax` doesn't check for a finished game at inner nodes. So "win now" and "win in 3" score the same, and the first move in list order is played. Often that's a shuffle, which postpones the win again next turn.
- In one replayed depth-3 game, the side to move **had a winning move on 146 turns and never played it**. It oscillated one piece inside its target until the 400-ply cap.
- Self-play of the current engine at a 400-ply cap:

| Match | Result (A–B–draw) |
|---|---|
| depth 1 vs depth 3 | **8–0–2** (depth 1 wins: it has no horizon to postpone over) |
| depth 2 vs depth 3 | 2–0–8 |
| depth 3 vs depth 3 | 0–0–6 |
| depth 3 vs depth 4 | 0–0–6 (more depth doesn't help: both stall) |

  A human beats it because it stalls in the endgame while the human finishes.

### 2.2 Evaluation is too crude (major)
- It measures progress in **rows, not distance** to the target. It ranks 2.6% of hole pairs the wrong way round. For example, it values a side-triangle hole 39 points above a centre hole that is the same distance (8 steps) from the tip.
- It has **no straggler term**: one piece left behind costs nothing extra until it's too late.
- It ignores **ladders/mobility** (hop chains), which decide real games.
- Fixing the win bug alone (`fix3` below) still gave 9 draws in 10 games. With this evaluation, the engine can't steer the last pieces home.

### 2.3 Search inefficiency (major for depth)
- With no move ordering, alpha-beta prunes far less than it could.
- The per-worker full window wastes the work of the other 3 workers.
- A fixed depth means a midgame move can take 50× longer than an opening move at the same setting.

## 3. Prototype experiments (10 games each, colours alternated, 4 random opening plies)
| A vs B | A–B–draw | Notes |
|---|---|---|
| `fix3` (win fix only) vs current d3 | 1–0–9 | Fixing the bug alone doesn't fix play |
| `dist3` (win fix + distance eval + move ordering, depth 3) vs current d3 | **8–0–2** | Evaluation is the big lever |
| `abT300` (alpha-beta, iterative deepening, 300 ms, distance eval) vs current d3 | **10–0–0** | Reaches depth ~4 in 300 ms; games ~105 plies |
| `mcts300` (UCT, guided 12-ply rollouts, 300 ms) vs current d3 | **7–0–3** | ~3–4k simulations per move |
| `mcts300` vs `abT300` (equal time) | 2–8–0 | At short times alpha-beta is better |
| `mcts1000` vs `abT1000` (equal time, 6 games) | 4–1–1 | At 1 s MCTS pulled ahead (~16k simulations) |

The `distEval` used in these tests: (opponent's total steps to its target tip − own total) × 10, plus a straggler penalty on the max distance (× 4). Step distances are computed by BFS on the empty board.

**Caveat:** samples are small (6–10 games), so read the MCTS vs alpha-beta rows as "roughly comparable", not as a ranking. The prototypes are untuned.

## 4. Will MCTS make it smarter?
**Not by itself.** Any engine with the win fix and a distance-aware evaluation beats the current AI. The gain comes from those two, not from choosing MCTS or alpha-beta.
- **Pure MCTS with random playouts would be weak.** Random play almost never finishes a Chinese Checkers game, so playout results are noise. MCTS only works here with **guided playouts** (greedy-by-distance plus some randomness), cut off after a few plies and scored by a heuristic.
- **At equal time, the two were roughly level.** Alpha-beta won at 300 ms, MCTS at 1 s, and both samples are small.
- **MCTS is easier to spread across threads.** Each worker can run independent trees (root parallelisation) and merge visit counts. Alpha-beta needs shared bounds or a shared transposition table, which is harder with Web Workers.
- **MCTS is easier to cap by time.** It returns a reasonable move whenever stopped, which fits a "think for N seconds" UI better than a depth setting.
- **It is the path to a stronger long-term engine.** MCTS with a learned value/policy (AlphaZero-style) is what research uses to go beyond hand-tuned heuristics. Plain MCTS doesn't get you there by itself.

## 5. Recommended order of work
1. **Fix the win bug:** check for a finished game at every node, and score a win as `WIN − ply` so faster wins score higher.
2. **Replace the evaluation:** sum of BFS distances to the target, straggler penalty, then mobility/ladder terms. Tune weights by self-play.
3. **Search hygiene:** move ordering by distance gain, iterative deepening with a **time budget** (replace "depth" in the UI with a time or difficulty setting), and a transposition table with Zobrist hashing (positions repeat often).
4. **Parallelism:** share alpha via the main thread, or switch to root-parallel MCTS.
5. **Endgame:** once the armies have separated, use pure race search or precomputed single-player distance tables.
6. **Then** decide between alpha-beta and MCTS with a proper benchmark: 100+ games per pairing at equal time, reported with confidence intervals.
7. **Rules:** implement the anti-spoiling rule and repetition/move-cap draws from [GAME_RULES.md](GAME_RULES.md) so self-play can't loop forever.

A benchmark harness should come first, so every change is measured as a win rate.
