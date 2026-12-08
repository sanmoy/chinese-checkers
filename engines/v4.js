// Engine v4. Copy of v3 with the changes below.
// STATUS: WORK IN PROGRESS. Candidate, NOT frozen and NOT champion; it may still change (owner decision 2026-12-08).
// It passed the depth-5 gate vs v3 (32-6, 40% faster), but is deliberately kept open for further work.
// Changes vs v3 (docs/ENGINE_LOG.md):
//   1. Rear-piece pressure: the evaluation adds the SUM OF SQUARED per-piece distances (x0.5), so a step by a
//      piece far behind is worth more than the same step by a piece already near the target. v3 only penalised
//      the single farthest piece, and in human games it left back pieces at home, then lost the race while
//      they crawled forward one step at a time with nothing left to hop over.
//   2. Farthest-piece (straggler) weight raised from 4 to 8.
//   Weights were tuned on seed-99 openings at depths 3-4 (separate from the seed-1 gate openings).
//   3. Speed only (search result unchanged): the engine keeps its own flat board (Int8Array) and generates moves
//      from a precomputed step/jump table instead of board.js getValidMoves (Sets, find, shift). Same move set
//      in the same order as board.js, so values, chosen moves and node counts are identical to the slow version.
//   Search, move ordering, win rule and the per-piece distance (v3's hole-aware distance) are unchanged.

const V4_WIN = 1000000;
const V4_TARGET_ZONE = { 1: 1, 2: 4 };
const V4_N = holes.length;
let v4Nodes = 0;

function v4Bfs(src) {
  const d = new Array(V4_N).fill(99);
  d[src] = 0;
  const q = [src];
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    for (const e of neighbors[c]) {
      if (d[e.index] === 99) { d[e.index] = d[c] + 1; q.push(e.index); }
    }
  }
  return d;
}
// All-pairs step distance on the empty board (121 x 121).
const V4_PAIR = holes.map((_, i) => v4Bfs(i));
const V4_TIP = { 1: holes.findIndex(h => h.row === 0), 2: holes.findIndex(h => h.row === 16) };
const V4_DIST = { 1: V4_PAIR[V4_TIP[1]], 2: V4_PAIR[V4_TIP[2]] };   // depth-to-tip, used for move ordering
const V4_TARGET_HOLES = { 1: [], 2: [] };
const V4_ZONE = new Int8Array(V4_N);
holes.forEach((h, i) => {
  V4_ZONE[i] = h.zone;
  if (h.zone === V4_TARGET_ZONE[1]) V4_TARGET_HOLES[1].push(i);
  if (h.zone === V4_TARGET_ZONE[2]) V4_TARGET_HOLES[2].push(i);
});

// Step/jump table, built exactly like board.js getValidMoves: for each hole, its neighbours in neighbors[] order,
// and for each neighbour the landing hole behind it in the same direction (first match), or -1.
const V4_NB = [], V4_LAND = [];
for (let i = 0; i < V4_N; i++) {
  const nb = [], land = [];
  for (const e of neighbors[i]) {
    nb.push(e.index);
    const le = neighbors[e.index].find(x => x.dirX === e.dirX && x.dirY === e.dirY);
    land.push(le ? le.index : -1);
  }
  V4_NB.push(Int16Array.from(nb)); V4_LAND.push(Int16Array.from(land));
}

// The engine's own board: 0 empty, 1, 2.
const v4B = new Int8Array(V4_N);
const v4Seen = new Int32Array(V4_N);
let v4Stamp = 0;
const v4Queue = new Int16Array(V4_N);

// All moves for p, same set and order as board.js getAllMovesForPlayer.
function v4Moves(p) {
  const moves = [];
  for (let s = 0; s < V4_N; s++) {
    if (v4B[s] !== p) continue;
    const st = ++v4Stamp;
    const nb = V4_NB[s];
    // 1. single steps
    for (let k = 0; k < nb.length; k++) {
      const t = nb[k];
      if (v4B[t] === 0 && v4Seen[t] !== st) { v4Seen[t] = st; moves.push({ from: s, to: t }); }
    }
    // 2. jump chains (BFS). The start hole stays occupied, as in board.js.
    // `visited` in board.js = start + landings; a landing is never a step target, so one stamp array serves both.
    let qh = 0, qt = 0;
    v4Queue[qt++] = s;
    const vs = st;                  // visited marker for start
    v4Seen[s] = vs;
    while (qh < qt) {
      const c = v4Queue[qh++];
      const cn = V4_NB[c], cl = V4_LAND[c];
      for (let k = 0; k < cn.length; k++) {
        if (v4B[cn[k]] === 0) continue;
        const l = cl[k];
        if (l >= 0 && v4B[l] === 0 && v4Seen[l] !== st) {
          v4Seen[l] = st; v4Queue[qt++] = l; moves.push({ from: s, to: l });
        }
      }
    }
  }
  return moves;
}

// Anti-spoiling win rule (same as board.js playerHasWon).
function v4HasWon(p) {
  const t = V4_TARGET_HOLES[p];
  let own = 0;
  for (let k = 0; k < t.length; k++) {
    const q = v4B[t[k]];
    if (q === 0) return false;
    if (q === p) own++;
  }
  return own > 0;
}

// Sum, max and sum of squares of per-piece costs for player p.
const v4Avail = [];
function v4Cost(p) {
  const t = V4_TARGET_HOLES[p], tip = V4_DIST[p], tz = V4_TARGET_ZONE[p];
  let n = 0;
  for (let k = 0; k < t.length; k++) if (v4B[t[k]] !== p) v4Avail[n++] = t[k];
  let sum = 0, max = 0, sq = 0;
  for (let i = 0; i < V4_N; i++) {
    if (v4B[i] !== p) continue;
    let c;
    if (V4_ZONE[i] === tz) {
      c = tip[i];
    } else {
      c = 99;
      const row = V4_PAIR[i];
      for (let k = 0; k < n; k++) { const h = v4Avail[k]; const v = row[h] + tip[h]; if (v < c) c = v; }
    }
    sum += c; sq += c * c; if (c > max) max = c;
  }
  return { sum, max, sq };
}

// + favours P1.
function v4Evaluate() {
  const a = v4Cost(1), b = v4Cost(2);
  return (b.sum - a.sum) * 10 + (b.max - a.max) * 8 + (b.sq - a.sq) * 0.5;
}

function v4OrderedMoves(p) {
  const moves = v4Moves(p);
  const D = V4_DIST[p];
  moves.sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
  return moves;
}

function v4Search(depth, alpha, beta, p, ply) {
  if (v4HasWon(1)) return V4_WIN - ply;
  if (v4HasWon(2)) return -V4_WIN + ply;
  if (depth === 0) { v4Nodes++; return v4Evaluate(); }

  const moves = v4OrderedMoves(p);
  if (moves.length === 0) return v4Evaluate();

  if (p === 1) {
    let best = -Infinity;
    for (const m of moves) {
      v4B[m.to] = 1; v4B[m.from] = 0;
      const v = v4Search(depth - 1, alpha, beta, 2, ply + 1);
      v4B[m.from] = 1; v4B[m.to] = 0;
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      v4B[m.to] = 2; v4B[m.from] = 0;
      const v = v4Search(depth - 1, alpha, beta, 1, ply + 1);
      v4B[m.from] = 2; v4B[m.to] = 0;
      if (v < best) best = v;
      if (v < beta) beta = v;
      if (beta <= alpha) break;
    }
    return best;
  }
}

var ENGINE = {
  version: 'v4',
  description: 'v3 + rear-piece pressure (sum of squared distances), stronger straggler penalty, fast internal move generator',
  searchRoot(pieceState, rootMoves, depth, player) {
    v4Nodes = 0;
    for (let i = 0; i < V4_N; i++) v4B[i] = pieceState[i] === null ? 0 : pieceState[i];

    const D = V4_DIST[player];
    const moves = rootMoves.slice().sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
    const isMax = player === 1;
    let alpha = -Infinity, beta = Infinity;
    let bestMove = null, bestScore = isMax ? -Infinity : Infinity;

    for (const m of moves) {
      v4B[m.to] = player; v4B[m.from] = 0;
      const v = v4Search(depth - 1, alpha, beta, 3 - player, 1);
      v4B[m.from] = player; v4B[m.to] = 0;
      if (isMax) {
        if (v > bestScore) { bestScore = v; bestMove = m; }
        if (v > alpha) alpha = v;
      } else {
        if (v < bestScore) { bestScore = v; bestMove = m; }
        if (v < beta) beta = v;
      }
    }
    return { bestMove, bestScore, nodes: v4Nodes };
  }
};
