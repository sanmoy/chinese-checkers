#!/usr/bin/env node
// Parallel promotion gate: runs tools/bench.js once per opening (sharded with --opening-start) on all cores
// and sums the results. Same seed + openings as a plain bench.js run, so results are identical, only faster.
// Used for the v4 gate (docs/ENGINE_LOG.md). One depth per run; loop over depths for the matrix.
//
//   node tools/bench-parallel.js --a v4 --b v3 --depth 5 --openings 20 [--seed 1] [--jobs N] [--random-plies 4]
//                                [--games file.txt]
//
// Prints one JSON line: wins per side and colour, draws, ms/move (contended: N games run at once, so use
// tools/speed-test.js for timing claims). --games writes one line per game (opening, colours, winner, plies).
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!a.a || !a.b || !a.depth || !a.openings) {
  console.error('usage: node tools/bench-parallel.js --a vN --b vM --depth D --openings N [--seed 1] [--jobs N] [--games file]');
  process.exit(2);
}
const root = path.resolve(__dirname, '..');
const N = +a.openings, jobs = +(a.jobs || Math.max(1, os.cpus().length - 1));
const res = { aW: 0, bW: 0, d: 0, aW1: 0, aW2: 0, bW1: 0, bW2: 0, games: [], aMs: 0, bMs: 0 };
let next = 0, running = 0;
const t0 = Date.now();

function launch() {
  while (running < jobs && next < N) {
    const k = next++; running++;
    const p = spawn('node', [path.join(root, 'tools/bench.js'), '--a', a.a, '--b', a.b, '--depths', a.depth, '--openings', '1',
      '--opening-start', String(k), '--seed', a.seed || '1', '--random-plies', a['random-plies'] || '4'], { cwd: root });
    let err = '', out = '';
    p.stderr.on('data', d => err += d); p.stdout.on('data', d => out += d);
    p.on('close', code => {
      running--;
      if (code !== 0) { console.error('shard', k, 'failed', err); process.exit(1); }
      for (const line of err.split('\n')) {
        const m = line.match(/opening (\d+) (\S+)=P(\d): (?:(\S+) wins|draw) in (\d+) plies/);
        if (!m) continue;
        const aCol = +m[3], w = m[4];
        if (!w) res.d++; else if (w === a.a) { res.aW++; res['aW' + aCol]++; } else { res.bW++; res['bW' + (3 - aCol)]++; }
        res.games.push(`o${m[1]} ${a.a}=P${aCol}: ${w || 'draw'} ${m[5]}`);
      }
      const ms = out.match(/\| \*\*Total\*\* \| \*\*\d+\*\* \| \*\*\d+\*\* \| \d+ \| ([\d.]+) \| ([\d.]+) \|/);
      if (ms) { res.aMs += +ms[1]; res.bMs += +ms[2]; }
      if (next >= N && running === 0) done(); else launch();
    });
  }
}

function done() {
  if (a.games) require('fs').writeFileSync(a.games, res.games.sort().join('\n') + '\n');
  console.log(JSON.stringify({ a: a.a, b: a.b, depth: a.depth, seed: a.seed || '1', openings: N, jobs,
    aWins: res.aW, aAsP1: res.aW1, aAsP2: res.aW2, bWins: res.bW, bAsP1: res.bW1, bAsP2: res.bW2, draws: res.d,
    aMsPerMove: +(res.aMs / N).toFixed(1), bMsPerMove: +(res.bMs / N).toFixed(1), secs: Math.round((Date.now() - t0) / 1000) }));
}
launch();
