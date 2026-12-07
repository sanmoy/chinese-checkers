// Engine v3. Copy of v2 with the changes below. FROZEN once registered with a sha256 (docs/ENGINE_VERSIONING.md).
// Changes vs v2 (docs/ENGINE_LOG.md):
//   1. Internal win detection uses the anti-spoiling rule (target full and >= 1 own piece), matching board.js.
//      v2 knew only the strict rule.
//   2. Hole-aware distance: a piece OUTSIDE its target is scored by the cheapest route to a target hole it can
//      still use (not occupied by its own pieces): min over those holes h of (steps to h + depth of h to tip).
//      A piece INSIDE the target keeps its depth-to-tip. Fixes v2's last pieces wandering at the mouth
//      when only one specific target hole is left.
//   Search, move ordering and the straggler penalty are unchanged from v2.

const V3_WIN = 1000000;
const V3_TARGET_ZONE = { 1: 1, 2: 4 };
let v3Nodes = 0;

function v3Bfs(src) {
  const d = new Array(holes.length).fill(99);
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
const V3_PAIR = holes.map((_, i) => v3Bfs(i));
const V3_TIP = { 1: holes.findIndex(h => h.row === 0), 2: holes.findIndex(h => h.row === 16) };
const V3_DIST = { 1: V3_PAIR[V3_TIP[1]], 2: V3_PAIR[V3_TIP[2]] };   // depth-to-tip, used for move ordering
const V3_TARGET_HOLES = { 1: [], 2: [] };
holes.forEach((h, i) => {
  if (h.zone === V3_TARGET_ZONE[1]) V3_TARGET_HOLES[1].push(i);
  if (h.zone === V3_TARGET_ZONE[2]) V3_TARGET_HOLES[2].push(i);
});

// Anti-spoiling win rule (same as board.js playerHasWon).
function v3HasWon(p) {
  const t = V3_TARGET_HOLES[p];
  let own = 0;
  for (let k = 0; k < t.length; k++) {
    const q = holes[t[k]].piece;
    if (q === null) return false;
    if (q === p) own++;
  }
  return own > 0;
}

// Sum and max of per-piece costs for player p.
const v3Avail = [];
function v3Cost(p) {
  const t = V3_TARGET_HOLES[p], tip = V3_DIST[p];
  let n = 0;
  for (let k = 0; k < t.length; k++) if (holes[t[k]].piece !== p) v3Avail[n++] = t[k];
  let sum = 0, max = 0;
  for (let i = 0; i < holes.length; i++) {
    if (holes[i].piece !== p) continue;
    let c;
    if (holes[i].zone === V3_TARGET_ZONE[p]) {
      c = tip[i];
    } else {
      c = 99;
      const row = V3_PAIR[i];
      for (let k = 0; k < n; k++) { const h = v3Avail[k]; const v = row[h] + tip[h]; if (v < c) c = v; }
    }
    sum += c; if (c > max) max = c;
  }
  return { sum, max };
}

// + favours P1.
function v3Evaluate() {
  const a = v3Cost(1), b = v3Cost(2);
  return (b.sum - a.sum) * 10 + (b.max - a.max) * 4;
}

function v3OrderedMoves(p) {
  const moves = getAllMovesForPlayer(p, holes);
  const D = V3_DIST[p];
  moves.sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
  return moves;
}

function v3Search(depth, alpha, beta, p, ply) {
  if (v3HasWon(1)) return V3_WIN - ply;
  if (v3HasWon(2)) return -V3_WIN + ply;
  if (depth === 0) { v3Nodes++; return v3Evaluate(); }

  const moves = v3OrderedMoves(p);
  if (moves.length === 0) return v3Evaluate();

  if (p === 1) {
    let best = -Infinity;
    for (const m of moves) {
      holes[m.to].piece = 1; holes[m.from].piece = null;
      const v = v3Search(depth - 1, alpha, beta, 2, ply + 1);
      holes[m.from].piece = 1; holes[m.to].piece = null;
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      holes[m.to].piece = 2; holes[m.from].piece = null;
      const v = v3Search(depth - 1, alpha, beta, 1, ply + 1);
      holes[m.from].piece = 2; holes[m.to].piece = null;
      if (v < best) best = v;
      if (v < beta) beta = v;
      if (beta <= alpha) break;
    }
    return best;
  }
}

var ENGINE = {
  version: 'v3',
  description: 'v2 + anti-spoiling win rule, hole-aware distance to usable target holes',
  searchRoot(pieceState, rootMoves, depth, player) {
    v3Nodes = 0;
    for (let i = 0; i < holes.length; i++) holes[i].piece = pieceState[i];

    const D = V3_DIST[player];
    const moves = rootMoves.slice().sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
    const isMax = player === 1;
    let alpha = -Infinity, beta = Infinity;
    let bestMove = null, bestScore = isMax ? -Infinity : Infinity;

    for (const m of moves) {
      holes[m.to].piece = player; holes[m.from].piece = null;
      const v = v3Search(depth - 1, alpha, beta, 3 - player, 1);
      holes[m.from].piece = player; holes[m.to].piece = null;
      if (isMax) {
        if (v > bestScore) { bestScore = v; bestMove = m; }
        if (v > alpha) alpha = v;
      } else {
        if (v < bestScore) { bestScore = v; bestMove = m; }
        if (v < beta) beta = v;
      }
    }
    return { bestMove, bestScore, nodes: v3Nodes };
  }
};
