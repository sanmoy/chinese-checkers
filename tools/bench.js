#!/usr/bin/env node
// Engine benchmark / promotion gate. See docs/ENGINE_VERSIONING.md.
//
//   node tools/bench.js --a v2 --b v1 [--depths 1,2,3] [--openings 10] [--random-plies 4]
//                       [--max-plies 400] [--seed 1] [--opening-start 0] [--out file.md]
//
// Each engine runs in its own isolated VM context (own board.js copy), exactly as in a Web Worker.
// Root moves are split round-robin into 4 chunks and combined like main.js does.
// Each opening is played twice with colours swapped. Both engines search at the same depth.

const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const WORKER_COUNT = 4;

// ---------- args ----------
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const A = args.a, B = args.b;
if (!A || !B) { console.error('usage: node tools/bench.js --a vN --b vM [--depths 1,2,3] [--openings 10] ...'); process.exit(2); }
const depths = (args.depths || '1,2,3').split(',').map(Number);
const OPENINGS = +(args.openings || 10);
const RANDOM_PLIES = +(args['random-plies'] || 4);
const MAX_PLIES = +(args['max-plies'] || 400);
const SEED = +(args.seed || 1);
const OPENING_START = +(args['opening-start'] || 0); // shard long runs: same seed, play openings [start, start+openings)

// ---------- registry + frozen check ----------
function loadRegistry() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'engines/registry.js'), 'utf8'), ctx);
  return ctx.ENGINE_REGISTRY;
}
const REG = loadRegistry();
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function checkFrozen() {
  let ok = true;
  for (const [v, meta] of Object.entries(REG.versions)) {
    if (!meta.sha256) continue;
    const actual = sha256(path.join(ROOT, 'engines', v + '.js'));
    if (actual !== meta.sha256) {
      console.error(`FROZEN ENGINE MODIFIED: engines/${v}.js (expected ${meta.sha256.slice(0, 12)}…, got ${actual.slice(0, 12)}…). ` +
        `Frozen engines must never change — put the change in a new version.`);
      ok = false;
    }
  }
  if (!ok) process.exit(3);
}
checkFrozen();

// ---------- loaders ----------
function newContext() {
  const ctx = { Math, Infinity, Array, Set, Map, Object, Number, JSON, console, performance: { now: () => Number(process.hrtime.bigint()) / 1e6 } };
  vm.createContext(ctx);
  return ctx;
}
const BOARD_SRC = fs.readFileSync(path.join(ROOT, 'board.js'), 'utf8');
const EXPORT_BOARD = '\n;this.__holes = holes; this.__getAllMovesForPlayer = getAllMovesForPlayer; this.__playerHasWon = playerHasWon;';
function loadEngine(v) {
  const file = path.join(ROOT, 'engines', v + '.js');
  if (!fs.existsSync(file)) { console.error('No such engine: ' + file); process.exit(2); }
  const ctx = newContext();
  vm.runInContext(BOARD_SRC + EXPORT_BOARD, ctx, { filename: 'board.js' });
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: v + '.js' });
  if (!ctx.ENGINE || typeof ctx.ENGINE.searchRoot !== 'function') { console.error(v + ': ENGINE.searchRoot missing'); process.exit(2); }
  return ctx;
}
// Referee: independent board.js copy used for legality and win detection
const REF = newContext();
vm.runInContext(BOARD_SRC + EXPORT_BOARD, REF, { filename: 'board.js' });
const H = REF.__holes;
const legalMoves = p => REF.__getAllMovesForPlayer(p, H);
const TARGET_ZONE = { 1: 1, 2: 4 };
const inTarget = p => H.reduce((c, h) => c + (h.piece === p && h.zone === TARGET_ZONE[p] ? 1 : 0), 0);
const hasWon = p => REF.__playerHasWon(p, H); // game rule from board.js (anti-spoiling)
const resetBoard = () => H.forEach(h => { h.piece = h.zone === 4 ? 1 : h.zone === 1 ? 2 : null; });

// ---------- engine move, combined exactly like main.js ----------
function engineMove(eng, player, depth) {
  const all = legalMoves(player);
  if (!all.length) return { move: null, ms: 0, nodes: 0 };
  const state = H.map(h => h.piece);
  const chunks = Array.from({ length: WORKER_COUNT }, () => []);
  all.forEach((m, i) => chunks[i % WORKER_COUNT].push({ from: m.from, to: m.to }));
  const isMax = player === 1;
  let best = null, bestScore = isMax ? -Infinity : Infinity, nodes = 0;
  const t0 = process.hrtime.bigint();
  for (const ch of chunks) {
    if (!ch.length) continue;
    const r = eng.ENGINE.searchRoot(state.slice(), ch, depth, player);
    nodes += r.nodes || 0;
    if (r.bestMove && (isMax ? r.bestScore > bestScore : r.bestScore < bestScore)) { bestScore = r.bestScore; best = r.bestMove; }
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return { move: best, ms, nodes };
}

// ---------- seeded openings ----------
function makeOpenings() {
  let s = SEED;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const list = [];
  for (let o = 0; o < OPENING_START + OPENINGS; o++) {
    resetBoard();
    const seq = [];
    let p = 1;
    for (let k = 0; k < RANDOM_PLIES; k++) {
      const ms = legalMoves(p);
      const m = ms[Math.floor(rnd() * ms.length)];
      seq.push({ from: m.from, to: m.to });
      H[m.to].piece = p; H[m.from].piece = null; p = 3 - p;
    }
    list.push(seq);
  }
  return list.slice(OPENING_START);
}

// ---------- play ----------
function play(engines, opening, depth) {
  // engines: {1: {name, ctx}, 2: {name, ctx}}
  resetBoard();
  let p = 1;
  for (const m of opening) { H[m.to].piece = p; H[m.from].piece = null; p = 3 - p; }
  const stats = { 1: { ms: 0, moves: 0, nodes: 0 }, 2: { ms: 0, moves: 0, nodes: 0 } };
  let ply = opening.length, winner = 0;
  while (ply < MAX_PLIES) {
    const r = engineMove(engines[p].ctx, p, depth);
    if (!r.move) { p = 3 - p; ply++; continue; } // no legal move: pass
    const legal = legalMoves(p).some(m => m.from === r.move.from && m.to === r.move.to);
    if (!legal) throw new Error(`${engines[p].name} played illegal move ${JSON.stringify(r.move)}`);
    H[r.move.to].piece = p; H[r.move.from].piece = null;
    stats[p].ms += r.ms; stats[p].moves++; stats[p].nodes += r.nodes;
    ply++;
    // mover first; a move can (rarely) complete the opponent's target
    if (hasWon(p)) { winner = p; break; }
    if (hasWon(3 - p)) { winner = 3 - p; break; }
    p = 3 - p;
  }
  return { winner, ply, stats, home: { 1: inTarget(1), 2: inTarget(2) } };
}

// ---------- run ----------
const RULES_SHA = sha256(path.join(ROOT, 'board.js')).slice(0, 12);
const ctxA = loadEngine(A), ctxB = loadEngine(B);
const openings = makeOpenings();
const rows = [];
const total = { aW: 0, bW: 0, d: 0, aMs: 0, aMoves: 0, bMs: 0, bMoves: 0 };
console.error(`Bench ${A} vs ${B}: depths ${depths.join(',')}, ${OPENINGS} openings x 2 colours, ${RANDOM_PLIES} random plies, cap ${MAX_PLIES}, seed ${SEED}`);
for (const d of depths) {
  const row = { d, aW1: 0, aW2: 0, bW1: 0, bW2: 0, draw: 0, aMs: 0, aMoves: 0, bMs: 0, bMoves: 0, aNodes: 0, bNodes: 0, plies: 0, games: 0 };
  openings.forEach((op, i) => {
    for (const aColour of [1, 2]) {
      const bColour = 3 - aColour;
      const eng = { [aColour]: { name: A, ctx: ctxA }, [bColour]: { name: B, ctx: ctxB } };
      const g = play(eng, op, d);
      if (g.winner === aColour) row['aW' + aColour]++;
      else if (g.winner === bColour) row['bW' + bColour]++;
      else row.draw++;
      row.aMs += g.stats[aColour].ms; row.aMoves += g.stats[aColour].moves; row.aNodes += g.stats[aColour].nodes;
      row.bMs += g.stats[bColour].ms; row.bMoves += g.stats[bColour].moves; row.bNodes += g.stats[bColour].nodes;
      row.plies += g.ply; row.games++;
      console.error(`  d${d} opening ${OPENING_START + i + 1} ${A}=P${aColour}: ${g.winner ? (g.winner === aColour ? A : B) + ' wins' : 'draw'} in ${g.ply} plies (home P1 ${g.home[1]}, P2 ${g.home[2]})`);
    }
  });
  rows.push(row);
  total.aW += row.aW1 + row.aW2; total.bW += row.bW1 + row.bW2; total.d += row.draw;
  total.aMs += row.aMs; total.aMoves += row.aMoves; total.bMs += row.bMs; total.bMoves += row.bMoves;
}

const f1 = x => x.toFixed(1);
const lines = [];
lines.push(`### ${A} vs ${B} — ${new Date().toISOString().slice(0, 10)}`);
lines.push(`Settings: depths ${depths.join(',')}; ${OPENINGS} openings × 2 colours; ${RANDOM_PLIES} random opening plies; cap ${MAX_PLIES} plies (draw); seed ${SEED}; rules board.js sha256 ${RULES_SHA}… (anti-spoiling win).`);
lines.push('');
lines.push(`| Depth | ${A} wins (as P1 / P2) | ${B} wins (as P1 / P2) | Draws | ${A} ms/move | ${B} ms/move | ${A} nodes/move | ${B} nodes/move | Avg plies |`);
lines.push('|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  lines.push(`| ${r.d} | ${r.aW1 + r.aW2} (${r.aW1} / ${r.aW2}) | ${r.bW1 + r.bW2} (${r.bW1} / ${r.bW2}) | ${r.draw} | ${f1(r.aMs / Math.max(1, r.aMoves))} | ${f1(r.bMs / Math.max(1, r.bMoves))} | ${Math.round(r.aNodes / Math.max(1, r.aMoves))} | ${Math.round(r.bNodes / Math.max(1, r.bMoves))} | ${f1(r.plies / r.games)} |`);
}
const aAvg = total.aMs / Math.max(1, total.aMoves), bAvg = total.bMs / Math.max(1, total.bMoves);
lines.push(`| **Total** | **${total.aW}** | **${total.bW}** | ${total.d} | ${f1(aAvg)} | ${f1(bAvg)} | | | |`);
let verdict;
if (total.aW > total.bW) verdict = `PROMOTE ${A}: more wins (${total.aW} vs ${total.bW}).`;
else if (total.aW === total.bW && aAvg < bAvg * 0.9) verdict = `PROMOTE ${A}: equal wins, faster (${f1(aAvg)} vs ${f1(bAvg)} ms/move, ≥10% faster).`;
else verdict = `REJECT ${A}: ${total.aW} wins vs ${total.bW}${total.aW === total.bW ? ', not ≥10% faster' : ''}.`;
lines.push('');
lines.push(`**Gate verdict:** ${verdict}`);
const out = lines.join('\n');
console.log(out);
if (args.out) fs.writeFileSync(args.out, out + '\n');
