# Chinese Checkers — Rules & Game Theory Notes (2-player)

Reference for anyone (human or Claude) changing game logic or the AI. Scope: **2-player, 10 pieces each, standard 121-hole star board.** 3–6 player variants are out of scope.

## Board
- Six-pointed star = central hexagon (61 holes) + 6 triangles of 10 holes = **121 holes**.
- Rows top→bottom hold 1,2,3,4,13,12,11,10,9,10,11,12,13,4,3,2,1 holes (`rowData` in `board.js`).
- Each hole has up to **6 neighbours** (hex grid): left, right, and 4 diagonals.
- 2-player setup uses two **opposite** triangles. Here: Player 1 (Blue) starts in the bottom triangle (zone 4) and targets the top (zone 1); Player 2 (Yellow) the reverse. The other four triangles are unused.

## Moves
A turn moves exactly **one** piece, using **either**:
1. **Step** — to an adjacent empty hole, any of the 6 directions; or
2. **Hop chain** — jump over one adjacent piece (own *or* opponent's) to the empty hole directly beyond, in a straight line. May chain any number of hops in one turn, changing direction between hops. Player may stop the chain at any point.

Rules that follow:
- No captures; hopped pieces stay put.
- A step and a hop can't be combined in one turn.
- Moving backwards/sideways is legal.
- A chain can't revisit a hole in the same turn (repeats are pointless; `getValidMoves` BFS enforces this).
- A move is identified by `(from, to)` only; the hop path doesn't matter for game state.

## Winning
- Win = **all 10 of your pieces in the opposite (target) triangle.**
- Passing is not allowed. If a player has no legal move (extremely rare), treat it as a pass.

## Project rule decisions (Wikipedia/standard rules are silent here — these are ours)
These close loopholes the casual rules leave open. Implement in game logic + AI consistently.

| Issue | Decision | Why |
|---|---|---|
| **Spoiling**: opponent parks pieces in your target triangle forever so you can't fill it | You **win if your target triangle is full and ≥1 of those pieces is yours** | Otherwise a player can block the game indefinitely |
| **Leaving the target** | Allowed (it's legal) but AI should treat it as heavily penalised | Needed for some hop chains; rarely good |
| **Unused triangles** | Pieces may enter/stop in them | Simplest; no rule forbids it in 2-player |
| **Repetition / stalling** | Draw after the same position repeats 3× **or** a move cap (e.g. 300 plies) | Game graph has cycles; search depth is otherwise unbounded |

Current code status: the **anti-spoiling win rule is implemented** (`playerHasWon` in `board.js`, used by the UI and the benchmark referee) since 2026-12-07. Repetition/draw handling isn't in the UI yet. The benchmark scores the 400-ply cap as a draw. Engines v1/v2 were built under the strict rule and don't know this rule internally.

## How hard is the game?
Measured with this repo's move generator (`board.js`), random forward-biased playouts:

| Metric | Value |
|---|---|
| Opening moves (Player 1) | 14 |
| Avg branching factor, midgame | **~55** (max seen 118) |
| Upper bound on piece placements, C(121,10)·C(111,10) | **~10²⁷** |
| Shortest possible complete game | 30 moves total, 15 per player ([arXiv 0803.1245](https://arxiv.org/abs/0803.1245)) |

For comparison, chess averages ~35 legal moves per turn, so this game branches about 1.5× more. Two features make it harder still:
- **Branching does not shrink** as the game goes on, because no pieces are ever captured.
- **No depth bound**: moving backwards and repeating positions are legal, so the game tree has cycles.

So full-width minimax only reaches about depth 3–4 interactively (55⁴ ≈ 9M nodes before pruning).

## Is it solved?
**No, not for the standard board.**
- Sturtevant (2019) strongly solved 2-player Chinese Checkers on **smaller boards**. Every size solved was a **first-player win**.
- A later University of Alberta thesis reports solutions up to **6×6 diamond, 6 pieces each**.
- The standard 9×9 diamond board with 10 pieces each (the 2-player playable area of the 121-hole star) remains unsolved. It's far beyond current retrograde-analysis capacity.

Sources: [Sturtevant 2019](https://www.cs.du.edu/~sturtevant/papers/sturtevant2019chinesecheckers.html), [UAlberta thesis](https://era.library.ualberta.ca/items/6de3cbc7-74ef-40bc-ba81-9b1d5c4987a1), [Heuristics/MCTS/RL paper (arXiv 1903.01747)](https://arxiv.org/abs/1903.01747), [Wikipedia](https://en.wikipedia.org/wiki/Chinese_checkers).

## Strategy knowledge (useful for evaluation functions)
- **Progress** toward the target corner dominates. The standard heuristic is the sum of each piece's distance to the target.
- **Ladders/bridges**: chains of pieces spaced one apart let you make long multi-hop moves. Keep your own ladders, deny the opponent theirs.
- **Stragglers** lose games. The last 1–2 pieces left behind with nothing to hop over cost many single steps. Penalise the max distance, not just the sum.
- **Endgame** is a race (pieces have separated). Search can switch to pure distance minimisation, or use precomputed single-agent tables.
- **Filling the target**: fill the far tip holes first so later pieces don't block each other.
- Top games are reportedly decided by only a couple of tempi, so small evaluation errors matter.
