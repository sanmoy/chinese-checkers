# Human game logs

Real games against the engine, kept for analysis, regression tests and future model training. Never edit a log; add new ones.

- File name: `YYYY-MM-DD-HHMMZ-<engine>-<difficulty>-<result>.txt` (UTC start time).
- Contents: either the full JSON log (`cc-game-log/1`) or the compact `CC1;…` WhatsApp line (moves only, no AI scores).
- Replay and check: `node tools/replay.js game-logs/<file> --engine v3`

## Index
| File | Engine | Difficulty (depth) | Human | Result | Plies | Notes |
|---|---|---|---|---|---|---|
| 2026-12-08-1446Z-v3-hard-human-win.txt | v3 | Hard (4) | Blue | human win | 105 | AI led by 14 rows at ply 60 and lost by ~2 moves. Plies 56–80: 4 zero-gain moves and 5 one-row steps when a 2-row gain was always available, including the same piece moved back and forth twice (41→39 at ply 68, 39→41 at ply 74). Back pieces at rows 5–6 shuffled sideways. Inputs for v4: hop-aware moves-to-finish eval, no undoing its own last move, stronger push on back pieces. |
| 2026-12-08-1508Z-v3-hard-human-win-iphone.txt | v3 | Hard (4) | Blue | human win | 105 | iPhone (Chrome iOS, 4 cores). Full JSON log. All 52 AI moves reproduce exactly on the Mac (same move, score, nodes): phone and desktop play identically, only slower (median 200 ms, max 434 ms per move). AI led by 21 rows at ply 30 and 15 at ply 70, and finished 4 rows short with 3 pieces outside. It rushed front pieces deep (target tip already at ply 22) and left 3 back pieces at home until plies 50–70; they then crawled one step at a time without ladders. Again moved a piece back and forth (68→67 ply 58, 67→68 ply 64); 4 zero-gain moves and one backward move. Endgame plies 70–100: AI 16 rows, human 33. |
