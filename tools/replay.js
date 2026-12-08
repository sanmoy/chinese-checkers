#!/usr/bin/env node
// Replay and check a shared game log (the .txt/.json file, or the "CC1;..." WhatsApp text).
//
//   node tools/replay.js <log-file> [--engine vN] [--depth D]
//
// Checks every move is legal (board.js is the referee) and that the logged result matches the board.
// Prints each ply with the AI's logged depth / score / nodes / time.
// With --engine, re-searches each position before a HUMAN move and shows what that engine would
// have played there, plus its score. Engine scores are + for Blue (P1), - for Yellow (P2).

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORKER_COUNT = 4;

const argv = process.argv.slice(2);
const file = argv.find(a => !a.startsWith('--') && !/^v\d+$|^\d+$/.test(a));
const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : undefined; };
if (!file) { console.error('usage: node tools/replay.js <log-file> [--engine vN] [--depth D]'); process.exit(2); }

// ---------- parse ----------
function parseLog(raw) {
  const t = raw.trim();
  const ci = t.indexOf('CC1;');
  if (!t.startsWith('{') && ci >= 0) {
    const kv = {};
    t.slice(ci).split(/\s/)[0].split(';').slice(1).forEach(p => { const j = p.indexOf('='); kv[p.slice(0, j)] = p.slice(j + 1); });
    const moves = (kv.m ? kv.m.split('.') : []).map((s, i) => { const [from, to] = s.split('-').map(Number); return { n: i + 1, from, to }; });
    return { format: 'CC1 (compact)', engine: kv.e, difficultyAtStart: +kv.d, human: +kv.h, result: kv.r,
      simulated: kv.sim === '1', asset: kv.a, startedAt: kv.t, mode: 'pvai', moves };
  }
  return JSON.parse(t.slice(t.indexOf('{')));
}
const log = parseLog(fs.readFileSync(file, 'utf8'));

// ---------- board ----------
function newContext() {
  const ctx = { Math, Infinity, Array, Set, Map, Object, Number, JSON, console, performance: { now: () => Number(process.hrtime.bigint()) / 1e6 } };
  vm.createContext(ctx);
  return ctx;
}
const BOARD_SRC = fs.readFileSync(path.join(ROOT, 'board.js'), 'utf8');
const EXPORT = '\n;this.__holes = holes; this.__getValidMoves = getValidMoves; this.__getAllMovesForPlayer = getAllMovesForPlayer; this.__playerHasWon = playerHasWon;';
const REF = newContext();
vm.runInContext(BOARD_SRC + EXPORT, REF, { filename: 'board.js' });
const H = REF.__holes;
H.forEach(h => { h.piece = h.zone === 4 ? 1 : h.zone === 1 ? 2 : null; });

let eng = null;
const engineV = opt('engine');
if (engineV) {
  eng = newContext();
  vm.runInContext(BOARD_SRC + EXPORT, eng, { filename: 'board.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'engines', engineV + '.js'), 'utf8'), eng, { filename: engineV + '.js' });
}
const engineDepth = +(opt('depth') || log.difficultyAtStart || 4);

// Same split/combine as main.js and tools/bench.js
function engineBest(player) {
  const all = REF.__getAllMovesForPlayer(player, H);
  const state = H.map(h => h.piece);
  const chunks = Array.from({ length: WORKER_COUNT }, () => []);
  all.forEach((m, i) => chunks[i % WORKER_COUNT].push({ from: m.from, to: m.to }));
  const isMax = player === 1;
  let best = null, score = isMax ? -Infinity : Infinity;
  for (const ch of chunks) {
    if (!ch.length) continue;
    const r = eng.ENGINE.searchRoot(state.slice(), ch, engineDepth, player);
    if (r.bestMove && (isMax ? r.bestScore > score : r.bestScore < score)) { score = r.bestScore; best = r.bestMove; }
  }
  return { best, score };
}

const where = i => `r${H[i].row}c${H[i].col}`;
const name = p => (p === 1 ? 'Blue' : 'Yellow');

console.log(`Log: ${path.basename(file)}  format=${log.format}  engine=${log.engine}  difficulty(depth)=${log.difficultyAtStart}  ` +
  `human=${log.human ? name(log.human) : '-'}  result=${log.result}${log.simulated ? '  SIMULATED' : ''}  asset=${log.asset}  started=${log.startedAt}`);
if (log.device) console.log(`Device: mobile=${log.device.mobile} cores=${log.device.cores} screen=${log.device.screen}`);
if (eng) console.log(`Analysis: ${engineV} at depth ${engineDepth} before each human move`);
console.log('');

let player = 1, errors = 0, humanMatches = 0, humanMoves = 0;
for (const m of log.moves) {
  const p = m.p || player;
  const by = m.by || (log.human ? (p === log.human ? 'human' : 'ai') : '?');
  let note = '';
  if (eng && by === 'human') {
    const r = engineBest(p);
    humanMoves++;
    const same = r.best && r.best.from === m.from && r.best.to === m.to;
    if (same) humanMatches++;
    note = same ? `  [${engineV}: same, score ${r.score}]` : `  [${engineV} prefers ${where(r.best.from)}→${where(r.best.to)}, score ${r.score}]`;
  }
  const legal = H[m.from] && H[m.from].piece === p && REF.__getValidMoves(m.from, H).includes(m.to);
  if (!legal) { errors++; note += '  ILLEGAL'; }
  const ai = by === 'ai' && m.depth !== undefined ? `  d${m.depth} score ${m.score} nodes ${m.nodes} ${m.ms}ms` : '';
  const hum = by === 'human' && m.ms !== undefined ? `  ${(m.ms / 1000).toFixed(1)}s` : '';
  console.log(`${String(m.n).padStart(3)} ${name(p).padEnd(6)} ${by.padEnd(5)} ${String(m.from).padStart(3)}→${String(m.to).padEnd(3)} ` +
    `${where(m.from)}→${where(m.to)}${ai}${hum}${note}`);
  if (legal) { H[m.to].piece = p; H[m.from].piece = null; }
  player = 3 - p;
}

const winner = REF.__playerHasWon(1, H) ? 1 : REF.__playerHasWon(2, H) ? 2 : null;
console.log('');
console.log(`Plies: ${log.moves.length}. Illegal moves: ${errors}. Board winner: ${winner ? name(winner) : 'none'}.`);
const expected = log.result === 'human_win' ? log.human : log.result === 'ai_win' ? 3 - log.human : null;
if (log.simulated) console.log('Result was SIMULATED (test trigger), so the board is not expected to show a win.');
else if (expected && expected !== winner) console.log(`WARNING: log says ${log.result} but the board shows ${winner ? name(winner) + ' won' : 'no winner'}.`);
else console.log('Result matches the board.');
if (eng && humanMoves) console.log(`Human played ${engineV}'s choice in ${humanMatches}/${humanMoves} moves.`);
process.exit(errors ? 1 : 0);
