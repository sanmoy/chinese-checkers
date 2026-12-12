#!/usr/bin/env node
// Controlled speed test: two engines search the SAME positions at the SAME depth, sequentially, one thread,
// no contention. Use this (not bench ms, which is contended when sharded) for speed claims in docs/ENGINE_LOG.md.
//
//   node tools/speed-test.js --a v4 --b v3 --depth 5 [--positions 48] [--seed 5] [--logs DIR]
//
// Positions: by default seeded random playouts (every 4th ply of 12-ply-apart samples, plies 0-95), so the
// test reproduces on any machine. --logs DIR instead takes every 4th ply (< 96) of each game log in DIR
// (JSON cc-game-log/1 or the CC1;... text), like the v4 measurements of 2026-12-08 (2 human games, 48 positions).
// Root moves are split round-robin into 4 chunks like main.js. Reports ms/move single-thread (sum of chunks),
// estimated browser wall time (slowest chunk), nodes/move, nodes/ms, and how often both pick the same move.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const A = args.a, B = args.b, D = +(args.depth || 5);
if (!A || !B) { console.error('usage: node tools/speed-test.js --a vN --b vM [--depth 5] [--positions 48] [--seed 5] [--logs DIR]'); process.exit(2); }
const ROOT = path.resolve(__dirname, '..');

function context(engine) {
  const c = { Math, Infinity, Array, Set, Map, Object, Number, JSON, console, Int8Array, Int16Array, Int32Array, Uint8Array,
              performance: { now: () => 0 } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'board.js'), 'utf8') + ';this.H=holes;this.all=getAllMovesForPlayer;', c);
  if (engine) vm.runInContext(fs.readFileSync(path.join(ROOT, 'engines', engine + '.js'), 'utf8'), c);
  return c;
}
const REF = context(null), E = { [A]: context(A), [B]: context(B) }, H = REF.H;
const reset = () => H.forEach(h => { h.piece = h.zone === 4 ? 1 : h.zone === 1 ? 2 : null; });

const positions = [];
if (args.logs) {
  for (const f of fs.readdirSync(args.logs).filter(f => f.endsWith('.txt'))) {
    const raw = fs.readFileSync(path.join(args.logs, f), 'utf8').trim();
    const moves = raw.startsWith('{') ? JSON.parse(raw).moves.map(m => [m.from, m.to])
      : raw.match(/;m=([\d.\-]+)/)[1].split('.').map(s => s.split('-').map(Number));
    reset(); let p = 1;
    moves.forEach(([from, to], i) => {
      if (i % 4 === 0 && i < 96) positions.push({ st: H.map(h => h.piece), p });
      H[to].piece = p; H[from].piece = null; p = 3 - p;
    });
  }
} else {
  let seed = +(args.seed || 5);
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const want = +(args.positions || 48);
  while (positions.length < want) {
    reset(); let p = 1;
    for (let ply = 0; ply < 96 && positions.length < want; ply++) {
      const all = REF.all(p, H);
      if (!all.length) break;
      if (ply % 4 === 0) positions.push({ st: H.map(h => h.piece), p });
      const m = all[Math.floor(rnd() * all.length)];
      H[m.to].piece = p; H[m.from].piece = null; p = 3 - p;
    }
  }
}

const tot = { [A]: { ms: 0, wall: 0, nodes: 0, max: 0 }, [B]: { ms: 0, wall: 0, nodes: 0, max: 0 } };
let same = 0;
for (const { st, p } of positions) {
  H.forEach((h, i) => { h.piece = st[i]; });
  const chunks = [[], [], [], []];
  REF.all(p, H).forEach((x, i) => chunks[i % 4].push({ from: x.from, to: x.to }));
  const pick = {};
  for (const k of [A, B]) {
    const t0 = process.hrtime.bigint();
    let nodes = 0, best = null, bestScore = p === 1 ? -Infinity : Infinity, slow = 0;
    for (const c of chunks) {
      if (!c.length) continue;
      const c0 = process.hrtime.bigint();
      const r = E[k].ENGINE.searchRoot(st.slice(), c, D, p);
      slow = Math.max(slow, Number(process.hrtime.bigint() - c0) / 1e6);
      nodes += r.nodes;
      if (r.bestMove && (p === 1 ? r.bestScore > bestScore : r.bestScore < bestScore)) { bestScore = r.bestScore; best = r.bestMove; }
    }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    Object.assign(tot[k], { ms: tot[k].ms + ms, wall: tot[k].wall + slow, nodes: tot[k].nodes + nodes, max: Math.max(tot[k].max, slow) });
    pick[k] = best;
  }
  if (pick[A] && pick[B] && pick[A].from === pick[B].from && pick[A].to === pick[B].to) same++;
}
const N = positions.length, f = x => x.toFixed(0);
console.log(`${N} positions (${args.logs ? 'logs ' + args.logs : 'random playouts, seed ' + (args.seed || 5)}), depth ${D}`);
for (const k of [A, B]) {
  const t = tot[k];
  console.log(`${k}: ${f(t.ms / N)} ms/move single-thread, ~${f(t.wall / N)} ms browser wall (slowest of 4 chunks), ` +
    `max ${f(t.max)} ms, ${f(t.nodes / N)} nodes/move, ${(t.nodes / t.ms).toFixed(0)} nodes/ms`);
}
console.log(`same move chosen: ${same}/${N}`);
