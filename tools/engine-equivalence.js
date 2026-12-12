#!/usr/bin/env node
// Proves a speed-only change did not change play: two engine FILES must return the identical bestMove,
// bestScore and node count for every root-move chunk, on seeded random-playout positions at depths 1-4.
// Used for v4's internal move generator (docs/ENGINE_LOG.md, 6,400 identical chunk searches).
//
//   node tools/engine-equivalence.js engines/v4.js path/to/v4-faster.js [--games 40] [--seed 7] [--max-depth 4]
//
// Exit code 1 if any search differs. Pair it with tools/speed-test.js to show the gain.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const [fileA, fileB, ...rest] = process.argv.slice(2);
if (!fileA || !fileB) { console.error('usage: node tools/engine-equivalence.js <engineA.js> <engineB.js> [--games 40] [--seed 7] [--max-depth 4]'); process.exit(2); }
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1];
const ROOT = path.resolve(__dirname, '..');

function context(file) {
  const c = { Math, Infinity, Array, Set, Map, Object, Number, JSON, console, Int8Array, Int16Array, Int32Array, Uint8Array,
              performance: { now: () => 0 } };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'board.js'), 'utf8') + ';this.H=holes;this.all=getAllMovesForPlayer;', c);
  if (file) vm.runInContext(fs.readFileSync(path.resolve(file), 'utf8'), c);
  return c;
}
const REF = context(null), EA = context(fileA), EB = context(fileB), H = REF.H;
let seed = +(args.seed || 7);
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const GAMES = +(args.games || 40), MAXD = +(args['max-depth'] || 4);

let checks = 0, bad = 0;
for (let g = 0; g < GAMES; g++) {
  H.forEach(h => { h.piece = h.zone === 4 ? 1 : h.zone === 1 ? 2 : null; });
  let p = 1;
  for (let ply = 0; ply < 120; ply++) {
    const all = REF.all(p, H);
    if (!all.length) break;
    if (ply % 3 === 0) {
      const depth = 1 + ((ply / 3) % MAXD | 0), st = H.map(h => h.piece);
      const chunks = [[], [], [], []];
      all.forEach((x, i) => chunks[i % 4].push({ from: x.from, to: x.to }));
      for (const c of chunks) {
        if (!c.length) continue;
        const a = EA.ENGINE.searchRoot(st.slice(), c, depth, p), b = EB.ENGINE.searchRoot(st.slice(), c, depth, p);
        checks++;
        const differs = a.bestScore !== b.bestScore || a.nodes !== b.nodes ||
          (a.bestMove && b.bestMove ? a.bestMove.from !== b.bestMove.from || a.bestMove.to !== b.bestMove.to : a.bestMove !== b.bestMove);
        if (differs) { bad++; if (bad <= 5) console.log('DIFF game', g, 'ply', ply, 'depth', depth, a, b); }
      }
    }
    const m = all[Math.floor(rnd() * all.length)];
    H[m.to].piece = p; H[m.from].piece = null; p = 3 - p;
  }
}
console.log(JSON.stringify({ chunkSearches: checks, differences: bad }));
process.exit(bad ? 1 : 0);
