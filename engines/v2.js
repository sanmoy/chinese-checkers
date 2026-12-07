// Engine v2 — candidate. Based on v1. Becomes FROZEN once benchmarked and registered with a sha256.
// Changes vs v1 (docs/ENGINE_LOG.md):
//   1. Win detection at every node, scored WIN - ply → prefers the fastest win / slowest loss (fixes v1 postponing wins).
//   2. Evaluation = true step distance (BFS on the hex grid) of every piece to its target tip,
//      plus a straggler penalty on the farthest piece. Replaces v1's row-progress score.
//   3. Move ordering by distance gained (better alpha-beta pruning) and an alpha-beta window
//      carried across root moves inside a worker chunk.

const V2_WIN = 1000000;
const V2_TARGET_ZONE = { 1: 1, 2: 4 };
let v2Nodes = 0;

// Step distance from every hole to a player's target tip (P1 → row 0, P2 → row 16), empty board.
function v2Bfs(src) {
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
const V2_DIST = {
  1: v2Bfs(holes.findIndex(h => h.row === 0)),
  2: v2Bfs(holes.findIndex(h => h.row === 16))
};

function v2HasWon(p) {
  const z = V2_TARGET_ZONE[p];
  let c = 0;
  for (let i = 0; i < holes.length; i++) if (holes[i].piece === p && holes[i].zone === z) c++;
  return c === 10;
}

// + favours P1. Lower total distance = better; the farthest piece (straggler) is penalised extra.
function v2Evaluate() {
  let s1 = 0, s2 = 0, m1 = 0, m2 = 0;
  for (let i = 0; i < holes.length; i++) {
    const p = holes[i].piece;
    if (p === 1) { const d = V2_DIST[1][i]; s1 += d; if (d > m1) m1 = d; }
    else if (p === 2) { const d = V2_DIST[2][i]; s2 += d; if (d > m2) m2 = d; }
  }
  return (s2 - s1) * 10 + (m2 - m1) * 4;
}

function v2OrderedMoves(p) {
  const moves = getAllMovesForPlayer(p, holes);
  const D = V2_DIST[p];
  moves.sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
  return moves;
}

// Returns score (+ favours P1). `ply` = distance from the root, used for win distance.
function v2Search(depth, alpha, beta, p, ply) {
  if (v2HasWon(1)) return V2_WIN - ply;
  if (v2HasWon(2)) return -V2_WIN + ply;
  if (depth === 0) { v2Nodes++; return v2Evaluate(); }

  const moves = v2OrderedMoves(p);
  if (moves.length === 0) return v2Evaluate();

  if (p === 1) {
    let best = -Infinity;
    for (const m of moves) {
      holes[m.to].piece = 1; holes[m.from].piece = null;
      const v = v2Search(depth - 1, alpha, beta, 2, ply + 1);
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
      const v = v2Search(depth - 1, alpha, beta, 1, ply + 1);
      holes[m.from].piece = 2; holes[m.to].piece = null;
      if (v < best) best = v;
      if (v < beta) beta = v;
      if (beta <= alpha) break;
    }
    return best;
  }
}

var ENGINE = {
  version: 'v2',
  description: 'v1 + win-distance fix, BFS distance eval with straggler penalty, move ordering',
  searchRoot(pieceState, rootMoves, depth, player) {
    v2Nodes = 0;
    for (let i = 0; i < holes.length; i++) holes[i].piece = pieceState[i];

    const D = V2_DIST[player];
    const moves = rootMoves.slice().sort((a, b) => (D[b.from] - D[b.to]) - (D[a.from] - D[a.to]));
    const isMax = player === 1;
    let alpha = -Infinity, beta = Infinity;
    let bestMove = null, bestScore = isMax ? -Infinity : Infinity;

    for (const m of moves) {
      holes[m.to].piece = player; holes[m.from].piece = null;
      const v = v2Search(depth - 1, alpha, beta, 3 - player, 1);
      holes[m.from].piece = player; holes[m.to].piece = null;
      if (isMax) {
        if (v > bestScore) { bestScore = v; bestMove = m; }
        if (v > alpha) alpha = v;
      } else {
        if (v < bestScore) { bestScore = v; bestMove = m; }
        if (v < beta) beta = v;
      }
    }
    return { bestMove, bestScore, nodes: v2Nodes };
  }
};
