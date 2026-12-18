// Chinese Checkers: UI, turn flow, AI orchestration, game log and share.

const canvas = document.getElementById('cc-canvas');
const ctx = canvas.getContext('2d');
const turnEl = document.getElementById('cc-turn');
const statusEl = document.getElementById('cc-status');
const uiEl = document.getElementById('cc-ui');
const topEl = document.getElementById('cc-top');
const modeSel = document.getElementById('ctrl-mode');
const playerSel = document.getElementById('ctrl-player');
const diffSel = document.getElementById('ctrl-difficulty');

// Player names. Colours come from the theme (themes.js).
const PLAYERS2 = {
  1: { name: 'Blue (Player 1)', short: 'Blue' },
  2: { name: 'Yellow (Player 2)', short: 'Yellow' },
};

// Difficulty = search depth. Engines are depth-based (docs/ENGINE_VERSIONING.md).
const DIFFICULTY_NAMES = { 1: 'Beginner', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Expert' };

let selectedIdx = null;
let validMoves = [];
let currentPlayer = 1;
let gameMode = 'pvai';
let humanPlayer = 1;
let lastAiMove = null;    // {from, to, path}: markers + hop trail of the computer's last move
let anim = null;          // computer move in flight: {player, path, t0, segMs, done}
let gameOver = false;
let gameId = 0;          // bumps on restart; stale worker results are ignored
let gameLog = null;
let turnStartedAt = 0;

// Asset version from this script's own URL (main.js?v=...), forwarded to workers for cache-busting
const ASSET_VERSION = new URL(document.currentScript.src).searchParams.get('v') || '';
const URL_PARAMS = new URLSearchParams(location.search);
// Engine is always the champion. Hidden override for testing: ?engine=vN (must be registered).
const ENGINE_VERSION = ENGINE_REGISTRY.versions[URL_PARAMS.get('engine')] ? URL_PARAMS.get('engine') : ENGINE_REGISTRY.champion;
const DEBUG = URL_PARAMS.get('debug') === '1';

// ---------- theme ----------
// Themes live in themes.js. The 🎨 button cycles them; the choice is remembered. ?theme=<name> forces one.
const THEME_ORDER = Object.keys(CC_THEMES);
const loadedFonts = new Set();
let THEME_NAME, THEME;

function savedTheme() {
  try { return localStorage.getItem('cc-theme'); } catch (e) { return null; }
}

function applyTheme(name) {
  THEME_NAME = CC_THEMES[name] ? name : CC_DEFAULT_THEME;
  THEME = CC_THEMES[THEME_NAME];
  THEME_ORDER.forEach(t => document.body.classList.toggle('theme-' + t, t === THEME_NAME));
  if (THEME.font && !loadedFonts.has(THEME.font.family) && document.fonts) {
    // Bundled font (fonts/fonts.css), non-blocking (display=swap): the game is usable before it arrives.
    // Re-layout once it has loaded, since the title height changes the board size.
    loadedFonts.add(THEME.font.family);
    document.fonts.load('700 20px "' + THEME.font.family + '"').then(() => layout(), () => {});
  }
}
applyTheme(URL_PARAMS.get('theme') || savedTheme());

function nextTheme() {
  const name = THEME_ORDER[(THEME_ORDER.indexOf(THEME_NAME) + 1) % THEME_ORDER.length];
  applyTheme(name);
  try { localStorage.setItem('cc-theme', name); } catch (e) {}
  track('theme_change', { theme: name });
  // Recolour: turn text, board layer, marbles
  if (gameOver && gameLog && gameLog.winner) turnEl.style.color = THEME.p[skin(gameLog.winner)].text;
  else turnEl.style.color = THEME.p[skin(currentPlayer)].text;
  boardLayer = null;
  layout();
  statusEl.textContent = 'Theme: ' + THEME.label.replace(/^[A-Z] · /, '');
}
document.getElementById('ctrl-theme').addEventListener('click', nextTheme);

// ---------- worker pool ----------
const WORKER_COUNT = 4;
let workers = [];
function startWorkers() {
  // Terminating the old pool also discards any search still running for the previous game
  workers.forEach(w => w.terminate());
  workers = [];
  for (let i = 0; i < WORKER_COUNT; i++) {
    workers.push(new Worker('worker.js?engine=' + encodeURIComponent(ENGINE_VERSION) + '&v=' + encodeURIComponent(ASSET_VERSION)));
  }
}

function aiDepth() { return parseInt(diffSel.value, 10); }

// ---------- device detection + responsive canvas ----------
// Board space is the original 660x580 canvas. Holes span x 126..534, y 45..525 (centre x 330).
// Phones: the turn/status line sits above the board and the controls below it, so the board gets the
// screen height. The view always shows both home triangles top to bottom and fills the screen width,
// cropping only the unused side triangles (never narrower than the centre hexagon).
// Tablets and desktops: the view is the whole star with no empty canvas margin, scaled to fill the space.
// Portrait: header / board / controls in a column, board as wide as the screen allows.
// Landscape ("wide"): header and controls move to a side panel, so the board gets the full height.
const VIEW_DESKTOP = { x: 0, y: 0, w: 660, h: 580 };
const MOBILE_Y = 26, MOBILE_H = 518;           // y 26..544: both home triangles plus selection halo
const MOBILE_MIN_W = 320, MOBILE_MAX_W = 436;  // 320 = centre hexagon + margin; 436 = whole star
const VIEW_STAR = { x: 100, y: MOBILE_Y, w: 460, h: MOBILE_H };   // x 100..560: whole star incl. its rim
const SIDE_PANEL_W = 290, SIDE_GAP = 28;       // keep in sync with body.cc-wide in style.css
let view = VIEW_DESKTOP, viewScale = 1, dpr = 1;

function isMobileDevice() {
  const narrow = window.matchMedia('(max-width: 700px)').matches;
  const touchPhone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  return narrow || touchPhone;
}

function layout() {
  const mobile = isMobileDevice();
  const wide = !mobile && window.innerWidth > window.innerHeight * 1.1;
  document.body.classList.toggle('cc-mobile', mobile);
  document.body.classList.toggle('cc-wide', wide);
  dpr = window.devicePixelRatio || 1;
  let cssW, cssH;
  if (mobile) {
    const availW = document.getElementById('cc-board').clientWidth;
    // Height left for the board after the status line above it and the page padding
    const availH = Math.max(240, window.innerHeight - topEl.offsetHeight - 24);
    viewScale = Math.min(availW / MOBILE_MIN_W, availH / MOBILE_H);
    const w = Math.min(MOBILE_MAX_W, availW / viewScale);
    view = { x: 330 - w / 2, y: MOBILE_Y, w, h: MOBILE_H };
  } else if (wide) {
    view = VIEW_STAR;
    const availW = window.innerWidth - SIDE_PANEL_W - SIDE_GAP - 32;
    const availH = window.innerHeight - 24;
    viewScale = Math.max(0.5, Math.min(availW / view.w, availH / view.h));
  } else {
    view = VIEW_STAR;
    const availW = document.getElementById('cc-board').clientWidth;
    const controlsH = document.getElementById('cc-controls').offsetHeight;
    const availH = window.innerHeight - topEl.offsetHeight - controlsH - 60;   // paddings + margins
    viewScale = Math.max(0.5, Math.min(availW / view.w, availH / view.h));
  }
  cssW = Math.floor(view.w * viewScale);
  cssH = Math.round(view.h * viewScale);
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  boardLayer = null; // re-render the static layer at the new size
  draw();
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', layout);

// ---------- game log ----------
function newGameLog() {
  const meta = ENGINE_REGISTRY.versions[ENGINE_VERSION];
  return {
    format: 'cc-game-log/1',
    site: location.origin + location.pathname,
    asset: ASSET_VERSION,
    engine: gameMode === 'pvai' ? ENGINE_VERSION : null,
    engineSha256: gameMode === 'pvai' ? meta.sha256 : null,
    mode: gameMode,
    human: gameMode === 'pvai' ? humanPlayer : null,
    difficultyAtStart: gameMode === 'pvai' ? aiDepth() : null,
    startedAt: new Date().toISOString(),
    endedAt: null,
    result: null,        // human_win | ai_win | p1_win | p2_win
    winner: null,
    simulated: false,    // true when the hidden test trigger ended the game
    device: {
      mobile: isMobileDevice(),
      cores: navigator.hardwareConcurrency || null,
      screen: screen.width + 'x' + screen.height + '@' + (window.devicePixelRatio || 1),
      ua: navigator.userAgent,
    },
    // n: ply number from 1; p: player; by: human|ai; from/to: hole indices (board.js order)
    moves: [],
  };
}

function logMove(player, from, to, extra) {
  const isAi = gameMode === 'pvai' && player !== humanPlayer;
  gameLog.moves.push(Object.assign({
    n: gameLog.moves.length + 1, p: player, by: isAi ? 'ai' : 'human', from, to,
  }, extra));
  syncControls();
}

function logFileName() {
  const d = new Date(gameLog.startedAt);
  const pad = n => String(n).padStart(2, '0');
  const stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  const diff = (DIFFICULTY_NAMES[gameLog.difficultyAtStart] || 'pvp').toLowerCase();
  // .txt on purpose: Android's Web Share only accepts certain file types and .json is not one of them.
  return 'chinese-checkers-' + stamp + '-' + (gameLog.engine || 'pvp') + '-' + diff + (gameLog.simulated ? '-sim' : '') + '.txt';
}

// Compact one-line form for the WhatsApp text fallback (tools/replay.js reads it too)
function compactLog() {
  const L = gameLog;
  return 'CC1;e=' + L.engine + ';d=' + L.difficultyAtStart + ';h=' + L.human + ';r=' + L.result +
    ';sim=' + (L.simulated ? 1 : 0) + ';a=' + L.asset + ';t=' + L.startedAt +
    ';m=' + L.moves.map(m => m.from + '-' + m.to).join('.');
}

// ---------- analytics (Google Analytics 4, own "Chinese Checkers" property) ----------
// index.html loads gtag.js only on nascentsoftware.com; elsewhere events just go to window.dataLayer.
// ?analytics=debug also logs them to the console. Event and parameter list: docs/ANALYTICS.md (keep in sync).
// A game "starts" on the human's first move, so page loads, setting changes and the computer's opening
// move (when the human plays second) are not counted. Simulated wins (test trigger) are never reported.
const GAME_NAME = 'Chinese Checkers';
// web = the website (gtag.js); extension = Chrome Web Store build (extension/analytics.js, Measurement Protocol)
const PLATFORM = location.protocol === 'chrome-extension:' ? 'extension' : 'web';
const ANALYTICS_DEBUG = /[?&]analytics=debug/.test(location.search);
let stats = null;   // {startedAt, ctx, gamesPlayed, reported}; null until the human's first move

function track(name, params) {
  const p = Object.assign({ game_name: GAME_NAME, platform: PLATFORM, player_id: window.CC_PLAYER_ID || 'none' }, params);
  try { if (typeof gtag === 'function') gtag('event', name, p); } catch (e) { /* analytics must never break the game */ }
  if (ANALYTICS_DEBUG) console.log('[analytics]', name, p);
}

// Lifetime games started in this browser (stays on the device; not personal data).
function bumpGamesPlayed() {
  let n = 1;
  try { n = (parseInt(localStorage.getItem('cc-games') || '0', 10) || 0) + 1; localStorage.setItem('cc-games', String(n)); } catch (e) {}
  return n;
}

// Settings frozen at game_start. Mode and side lock once the human moves; difficulty may still change.
function gameContext() {
  const pvai = gameMode === 'pvai';
  return {
    mode: pvai ? 'vs_computer' : 'vs_human',
    difficulty: pvai ? DIFFICULTY_NAMES[aiDepth()].toLowerCase() : 'none',
    player_side: pvai ? (humanPlayer === 1 ? 'first' : 'second') : 'both',
    engine: pvai ? ENGINE_VERSION : 'none',
    theme: THEME_NAME,
  };
}

// Move counts and timings, derived from the game log.
function gameNumbers() {
  const ms = gameLog.moves.filter(m => m.by === 'ai').map(m => m.ms);
  const n = {
    moves: gameLog.moves.length,                                     // plies, both sides
    player_moves: gameLog.moves.filter(m => m.by === 'human').length,
    duration_sec: Math.round((Date.now() - stats.startedAt) / 1000),
    games_played: stats.gamesPlayed,
  };
  if (gameMode === 'pvai') {
    n.ai_avg_ms = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0;
    n.difficulty_changed = DIFFICULTY_NAMES[aiDepth()].toLowerCase() === stats.ctx.difficulty ? 'no' : 'yes';
  }
  return n;
}

function trackGameStart() {
  stats = { startedAt: Date.now(), ctx: gameContext(), gamesPlayed: bumpGamesPlayed(), reported: false };
  // games_started / wins / losses / abandons: per-event counts, custom metrics for the per-player table
  track('game_start', Object.assign({}, stats.ctx, { games_played: stats.gamesPlayed, games_started: 1 }));
}

function trackGameEnd(winner) {
  if (!stats || stats.reported) return;
  stats.reported = true;
  const result = gameMode === 'pvai' ? (winner === humanPlayer ? 'win' : 'loss') : 'p' + winner + '_win';
  const pvai = gameMode === 'pvai';
  track('game_end', Object.assign({}, stats.ctx, { result }, gameNumbers(),
    { wins: pvai && result === 'win' ? 1 : 0, losses: pvai && result === 'loss' ? 1 : 0 }));
}

// A game left unfinished: Restart / mode or side change ('new_game'), or leaving the page ('page_closed').
function trackAbandoned(how) {
  if (!stats || stats.reported || gameOver) return;
  stats.reported = true;
  const p = Object.assign({}, stats.ctx, { how }, gameNumbers(), { abandons: 1 });
  if (how === 'page_closed') p.transport_type = 'beacon'; // still delivered while the page unloads
  track('game_abandoned', p);
}
window.addEventListener('pagehide', () => trackAbandoned('page_closed'));

// ---------- game flow ----------
function resetGame() {
  trackAbandoned('new_game');
  stats = null;
  holes.forEach(h => {
    h.piece = null;
    if (h.zone === 4) h.piece = 1; // blue bottom
    if (h.zone === 1) h.piece = 2; // yellow top
  });
  currentPlayer = 1;
  selectedIdx = null;
  validMoves = [];
  lastAiMove = null;
  anim = null;
  gameOver = false;
  gameId++;
  hideResult();
  document.getElementById('ctrl-share-again').hidden = true;

  gameMode = modeSel.value;
  humanPlayer = parseInt(playerSel.value, 10);
  flipView = gameMode === 'pvai' && humanPlayer === 2;
  boardLayer = null; // zone tints depend on the view
  startWorkers();
  gameLog = newGameLog();
  turnStartedAt = performance.now();

  setTurnText();
  statusEl.textContent = gameMode === 'pvai' && humanPlayer === 2 ? 'Computer moves first.' : 'Game started. Select a piece.';
  syncControls();
  draw();
  checkAiTurn();
}

function setTurnText() {
  const p = PLAYERS2[skin(currentPlayer)];
  if (gameMode === 'pvai') {
    turnEl.textContent = currentPlayer === humanPlayer ? `Your turn (${p.short})` : `Computer's turn (${p.short})`;
  } else {
    turnEl.textContent = `${p.name}'s turn`;
  }
  turnEl.style.color = THEME.p[skin(currentPlayer)].text;
}

document.getElementById('ctrl-reset').addEventListener('click', resetGame);
// Mode and "You play" apply immediately (they start a fresh game), so choosing "Second" makes the
// computer open right away. They lock once the human has made a move, until the game ends or Restart.
// (Locking on the computer's opening move would trap "Second": Restart would re-lock it at once.)
// Difficulty stays changeable: it applies from the computer's next move.
function syncControls() {
  const pvp = modeSel.value === 'pvp';
  const inProgress = !!gameLog && !gameOver && gameLog.moves.some(m => m.by === 'human');
  modeSel.disabled = inProgress;
  playerSel.disabled = pvp || inProgress;
  diffSel.disabled = pvp;
}
modeSel.addEventListener('change', resetGame);
playerSel.addEventListener('change', resetGame);
diffSel.addEventListener('change', () => {
  if (gameMode === 'pvai' && !gameOver) statusEl.textContent = 'Difficulty: ' + DIFFICULTY_NAMES[aiDepth()] + ' (from the computer\'s next move).';
});

// ---------- drawing ----------
// Static parts (board plate + holes) and the two marble images are rendered once per layout into
// offscreen canvases. Each frame is then one image copy plus ~20 marble copies, which keeps phones fast.
const PR = 13; // piece radius
const HR = 11; // hole radius
const SPRITE_R = PR + 6;
let boardLayer = null;
const marbleSprite = {};
const TAU = Math.PI * 2;

// First-person view: vs Computer the human's pieces are always at the bottom and always Blue.
// If the human moves second (internal Player 2, starting at the top) the board is shown rotated 180°
// and the colours swapped. Rules, engines and logs keep the internal numbering (Player 1 moves first).
let flipView = false;
const OPPOSITE_ZONE = { 0: 0, 1: 4, 4: 1, 2: 5, 5: 2, 3: 6, 6: 3 };
const sx = h => flipView ? 660 - h.x : h.x;   // board centre is (330, 285); the star is point-symmetric
const sy = h => flipView ? 570 - h.y : h.y;
const skin = p => flipView ? 3 - p : p;        // colour slot used to draw internal player p

function circle(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); }

function drawPlate(c) {
  // The star-shaped board = union of overlapping discs under every hole
  holes.forEach(h => circle(c, sx(h), sy(h) + 4, 24, 'rgba(0,0,0,0.18)'));
  holes.forEach(h => circle(c, sx(h), sy(h), 24, THEME.plateEdge));
  holes.forEach(h => circle(c, sx(h), sy(h), 21, THEME.plate));
  // Tint each triangle: the two homes plus the unused players' triangles
  // (zones are looked up by where they appear on screen, so the board looks the same when rotated)
  holes.forEach(h => {
    const tint = THEME.zone[flipView ? OPPOSITE_ZONE[h.zone] : h.zone];
    if (tint) circle(c, sx(h), sy(h), 19, tint);
  });
}

function drawHole(c, h) {
  const x = sx(h), y = sy(h);
  circle(c, x, y, HR, THEME.hole);
  const g = c.createRadialGradient(x - 3, y - 3, 1, x, y, HR);
  g.addColorStop(0, THEME.holeLight);
  g.addColorStop(1, THEME.holeShade);
  circle(c, x, y, HR, g);
  c.strokeStyle = THEME.holeEdge;
  c.lineWidth = 0.6;
  c.stroke();
}

function drawMarbleShape(c, x, y, player) {
  const p = THEME.p[player];
  if (THEME.marble === 'glow') circle(c, x, y, PR + 5, p.glow);
  circle(c, x + 0.5, y + 2.5, PR, 'rgba(0,0,0,0.3)');
  const g = c.createRadialGradient(x - PR * 0.35, y - PR * 0.4, PR * 0.1, x, y, PR);
  g.addColorStop(0, p.light);
  g.addColorStop(0.45, p.fill);
  g.addColorStop(1, p.stroke);
  circle(c, x, y, PR, g);
  c.beginPath();
  c.ellipse(x - PR * 0.3, y - PR * 0.45, PR * 0.38, PR * 0.22, -0.5, 0, TAU);
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.fill();
}

function buildLayers() {
  const k = viewScale * dpr;
  boardLayer = document.createElement('canvas');
  boardLayer.width = canvas.width;
  boardLayer.height = canvas.height;
  const b = boardLayer.getContext('2d');
  b.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
  drawPlate(b);
  holes.forEach(h => drawHole(b, h));
  [1, 2].forEach(pl => {
    const sc = document.createElement('canvas');
    sc.width = sc.height = Math.ceil(SPRITE_R * 2 * k);
    const m = sc.getContext('2d');
    m.setTransform(k, 0, 0, k, 0, 0);
    drawMarbleShape(m, SPRITE_R, SPRITE_R, pl);
    marbleSprite[pl] = sc;
  });
}

// ---------- computer move animation ----------
// A move is stored as {from, to}; the hop path is rebuilt here (BFS over jumps on the board BEFORE the move,
// same jump rule as board.js getValidMoves). Single steps are a one-segment path.
function movePath(from, to) {
  if (neighbors[from].some(e => e.index === to)) return [from, to];
  const prev = new Map([[from, -1]]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift();
    if (c === to) break;
    for (const e of neighbors[c]) {
      if (holes[e.index].piece === null) continue;
      const land = neighbors[e.index].find(le => le.dirX === e.dirX && le.dirY === e.dirY);
      if (land && holes[land.index].piece === null && !prev.has(land.index)) { prev.set(land.index, c); queue.push(land.index); }
    }
  }
  if (!prev.has(to)) return [from, to];
  const path = [];
  for (let c = to; c !== -1; c = prev.get(c)) path.unshift(c);
  return path;
}

const REDUCED_MOTION = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);

// Slides the marble along its hop path, then commits the move and calls done().
// Swift: 140 ms per hop, total capped at ~650 ms however long the chain.
function animateMove(player, from, to, done) {
  const path = movePath(from, to);
  const segs = path.length - 1;
  if (REDUCED_MOTION || segs < 1) { holes[to].piece = player; holes[from].piece = null; done(path); return; }
  holes[from].piece = null;   // drawn by the animation until it lands
  anim = { player, path, t0: performance.now(), segMs: Math.max(80, Math.min(140, 650 / segs)), done, game: gameId };
  const tick = () => {
    if (!anim || anim.game !== gameId) { anim = null; return; }   // restart mid-flight
    const t = (performance.now() - anim.t0) / anim.segMs;
    if (t >= segs) {
      const a = anim; anim = null;
      holes[to].piece = player;
      a.done(path);
      return;
    }
    draw();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function drawAnim() {
  const segs = anim.path.length - 1;
  const t = Math.min(segs, (performance.now() - anim.t0) / anim.segMs);
  const i = Math.min(segs - 1, Math.floor(t)), u = ease(t - i);
  const a = holes[anim.path[i]], b = holes[anim.path[i + 1]];
  const x = sx(a) + (sx(b) - sx(a)) * u, y = sy(a) + (sy(b) - sy(a)) * u;
  const hop = anim.path.length > 2 || Math.hypot(a.x - b.x, a.y - b.y) > 40;
  const lift = hop ? Math.sin(Math.PI * u) : 0;            // jumps rise a little over the piece they cross
  const r = SPRITE_R * (1 + 0.18 * lift);
  circle(ctx, x, y + 3 + 4 * lift, PR * (1 - 0.15 * lift), 'rgba(0,0,0,0.18)');   // ground shadow
  ctx.drawImage(marbleSprite[skin(anim.player)], x - r, y - r - 5 * lift, r * 2, r * 2);
}

function drawTrail(path) {
  ctx.save();
  ctx.beginPath();
  path.forEach((idx, k) => { const h = holes[idx]; k ? ctx.lineTo(sx(h), sy(h)) : ctx.moveTo(sx(h), sy(h)); });
  ctx.strokeStyle = THEME.lastTo;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.setLineDash([2, 6]);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  if (!boardLayer || boardLayer.width !== canvas.width || boardLayer.height !== canvas.height) buildLayers();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(boardLayer, 0, 0);
  // Board space -> device pixels
  const k = viewScale * dpr;
  ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);

  if (selectedIdx !== null) {
    const s = holes[selectedIdx];
    circle(ctx, sx(s), sy(s), PR + 5, THEME.select);
    validMoves.forEach(i => circle(ctx, sx(holes[i]), sy(holes[i]), 5, THEME.hint));
  }

  // Hop trail of the computer's last move (under the marbles, so it shows between holes)
  if (lastAiMove && lastAiMove.path && !anim) drawTrail(lastAiMove.path);

  holes.forEach(h => {
    if (h.piece !== null) ctx.drawImage(marbleSprite[skin(h.piece)], sx(h) - SPRITE_R, sy(h) - SPRITE_R, SPRITE_R * 2, SPRITE_R * 2);
  });

  if (anim) { drawAnim(); return; }

  // Highlight the last move done by computer
  if (lastAiMove) {
    const f = holes[lastAiMove.from], t = holes[lastAiMove.to];
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx(f), sy(f), HR + 4, 0, TAU);
    ctx.strokeStyle = THEME.lastFrom;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(sx(t), sy(t), PR + 4, 0, TAU);
    ctx.strokeStyle = THEME.lastTo;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function getHoleAt(px, py) {
  let best = null, bestD = Infinity;
  holes.forEach((h, i) => {
    const d = Math.hypot(sx(h) - px, sy(h) - py);
    if (d < 20 && d < bestD) { bestD = d; best = i; }
  });
  return best;
}

// Win rule lives in board.js (playerHasWon, anti-spoiling).
function checkWinner() {
  if (playerHasWon(1, holes)) return 1;
  if (playerHasWon(2, holes)) return 2;
  return null;
}

function checkAiTurn() {
  if (gameOver || gameMode !== 'pvai' || currentPlayer === humanPlayer) return;
  const depth = aiDepth();
  const myGame = gameId;
  statusEl.textContent = 'Computer is thinking (' + DIFFICULTY_NAMES[depth] + ')...';
  draw();

  setTimeout(() => {
    if (myGame !== gameId || gameOver) return;
    const isMaximizing = (currentPlayer === 1);
    const allMoves = getAllMovesForPlayer(currentPlayer, holes);
    if (allMoves.length === 0) {
      statusEl.textContent = 'Computer has no valid moves!';
      return;
    }

    const pieceState = holes.map(h => h.piece);
    // Split top-level moves round-robin across the Web Workers
    const chunks = Array.from({ length: WORKER_COUNT }, () => []);
    for (let i = 0; i < allMoves.length; i++) chunks[i % WORKER_COUNT].push(allMoves[i]);

    // Combine in chunk order with strict comparison (same as tools/bench.js)
    const results = new Array(WORKER_COUNT).fill(null);
    let pending = 0;
    const t0 = performance.now();

    const finish = () => {
      if (myGame !== gameId || gameOver) return;
      let best = null, bestScore = isMaximizing ? -Infinity : Infinity, nodes = 0;
      for (const r of results) {
        if (!r) continue;
        nodes += r.evaluatedNodes;
        if (r.bestMove && (isMaximizing ? r.bestScore > bestScore : r.bestScore < bestScore)) {
          bestScore = r.bestScore; best = r.bestMove;
        }
      }
      const ms = Math.round(performance.now() - t0);
      console.log(`AI ${ENGINE_VERSION} depth ${depth}: ${nodes} nodes, ${ms} ms, score ${bestScore}`);
      if (!best) { statusEl.textContent = 'Computer has no valid moves!'; return; }
      lastAiMove = null;
      const mover = currentPlayer;
      animateMove(mover, best.from, best.to, (path) => {
        if (myGame !== gameId || gameOver) return;
        lastAiMove = { from: best.from, to: best.to, path };
        logMove(mover, best.from, best.to, { depth, score: bestScore, nodes, ms });
        switchTurn();
      });
    };

    for (let i = 0; i < WORKER_COUNT; i++) {
      if (!chunks[i].length) continue;
      pending++;
      workers[i].onmessage = (e) => {
        workers[i].onmessage = null;
        results[i] = e.data;
        if (--pending === 0) finish();
      };
      workers[i].postMessage({ type: 'CALCULATE', pieceState, chunkMoves: chunks[i], depth, player: currentPlayer });
    }
  }, 50);
}

function switchTurn() {
  selectedIdx = null;
  validMoves = [];
  currentPlayer = currentPlayer === 1 ? 2 : 1;
  turnStartedAt = performance.now();
  setTurnText();
  statusEl.textContent = 'Select a piece.';

  const winner = checkWinner();
  draw();
  if (winner) endGame(winner, false);
  else checkAiTurn();
}

function endGame(winner, simulated) {
  // A computer move still in flight (only possible with the simulated win) is put back, not played
  if (anim) { holes[anim.path[0]].piece = anim.player; anim = null; }
  gameOver = true;
  gameId++; // drop any in-flight AI search
  selectedIdx = null;
  validMoves = [];
  gameLog.endedAt = new Date().toISOString();
  gameLog.winner = winner;
  gameLog.simulated = simulated;
  gameLog.result = gameMode === 'pvai' ? (winner === humanPlayer ? 'human_win' : 'ai_win') : 'p' + winner + '_win';
  if (simulated) { if (stats) stats.reported = true; } else trackGameEnd(winner);
  turnEl.textContent = gameMode === 'pvai' ? (winner === humanPlayer ? 'You win!' : 'Computer wins!') : `${PLAYERS2[winner].name} wins!`;
  turnEl.style.color = THEME.p[skin(winner)].text;
  statusEl.textContent = 'Game over. Press Restart to play again.';
  draw();
  syncControls();
  showResult();
}

function handleInput(px, py) {
  if (gameOver) return;
  if (gameMode === 'pvai' && currentPlayer !== humanPlayer) return;

  const idx = getHoleAt(px, py);
  if (idx === null) { selectedIdx = null; validMoves = []; draw(); return; }
  const h = holes[idx];

  if (selectedIdx === null) {
    if (h.piece === currentPlayer) {
      selectedIdx = idx;
      validMoves = getValidMoves(idx, holes);
      statusEl.textContent = 'Piece selected. Tap a highlighted hole to move.';
    } else if (h.piece) {
      statusEl.textContent = "That's not your piece!";
    }
  } else {
    if (idx === selectedIdx) {
      selectedIdx = null;
      validMoves = [];
      statusEl.textContent = 'Deselected';
    } else if (h.piece === currentPlayer) {
      selectedIdx = idx;
      validMoves = getValidMoves(idx, holes);
      statusEl.textContent = 'Piece selected. Tap a highlighted hole to move.';
    } else if (validMoves.includes(idx)) {
      const from = selectedIdx;
      holes[idx].piece = holes[from].piece;
      holes[from].piece = null;
      logMove(currentPlayer, from, idx, { ms: Math.round(performance.now() - turnStartedAt) });
      if (!stats) trackGameStart();
      switchTurn();
      return;
    } else {
      statusEl.textContent = 'Invalid move!';
    }
  }
  draw();
}

// Click only (fires on tap too). No touchstart handler, so the page can still scroll over the board on phones.
canvas.addEventListener('click', e => {
  const r = canvas.getBoundingClientRect();
  handleInput(view.x + (e.clientX - r.left) / viewScale, view.y + (e.clientY - r.top) / viewScale);
});

// ---------- result panel + share ----------
const resultEl = document.getElementById('cc-result');

const movesText = n => n + (n === 1 ? ' move' : ' moves');

function showResult() {
  const humanWon = gameLog.result === 'human_win';
  const plies = gameLog.moves.length;
  const title = document.getElementById('cc-result-title');
  const text = document.getElementById('cc-result-text');
  if (gameMode === 'pvai') {
    title.textContent = humanWon ? 'You win! 🎉' : 'Computer wins';
    text.textContent = humanWon
      ? `You beat the computer on ${DIFFICULTY_NAMES[gameLog.difficultyAtStart]} in ${movesText(Math.ceil(plies / 2))}. ` +
        'Share the game log so the AI can learn where it went wrong.'
      : `Better luck next time. The computer won in ${movesText(Math.ceil(plies / 2))}.`;
  } else {
    title.textContent = `${PLAYERS2[gameLog.winner].short} wins! 🎉`;
    text.textContent = `Game over in ${plies} plies.`;
  }
  if (gameLog.simulated) text.textContent += ' (Test: simulated win.)';
  document.getElementById('cc-share-actions').hidden = !humanWon;
  document.getElementById('cc-share-hint').textContent = '';
  const fileShare = canShareFile();
  document.getElementById('btn-share').textContent = fileShare ? 'Share log (WhatsApp…)' : 'Download log';
  document.getElementById('btn-download').hidden = !fileShare; // when sharing works, still offer a plain download
  resultEl.hidden = false;
}

function hideResult() { resultEl.hidden = true; }

function logFile() {
  const body = JSON.stringify(gameLog, null, 1);
  return new File([body], logFileName(), { type: 'text/plain' });
}

function canShareFile() {
  try {
    return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [logFile()] }));
  } catch (e) { return false; }
}

function downloadLog() {
  const f = logFile();
  const url = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  document.getElementById('cc-share-hint').textContent = 'Saved ' + f.name + '. Attach it in WhatsApp, or use "Send as WhatsApp text".';
}

async function shareLog() {
  const hint = document.getElementById('cc-share-hint');
  if (!canShareFile()) { downloadLog(); return; }
  // Must run straight from the click (user gesture): no awaits before navigator.share.
  const f = logFile();
  try {
    await navigator.share({ files: [f], title: 'Chinese Checkers game log', text: 'I beat the Chinese Checkers AI. Game log attached.' });
    hint.textContent = 'Thanks! Log shared.';
  } catch (e) {
    if (e && e.name === 'AbortError') { hint.textContent = 'Share cancelled.'; return; }
    hint.textContent = 'Sharing failed (' + (e && e.message || e) + '). Downloading instead.';
    downloadLog();
  }
}

function shareAsWhatsAppText() {
  const msg = 'I beat the Chinese Checkers AI! Game log:\n' + compactLog();
  window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

// log_share is skipped for simulated wins (test trigger)
const trackShare = method => { if (!gameLog.simulated) track('log_share', { method, difficulty: DIFFICULTY_NAMES[gameLog.difficultyAtStart].toLowerCase() }); };
document.getElementById('btn-share').addEventListener('click', () => { trackShare(canShareFile() ? 'share_file' : 'download'); shareLog(); });
document.getElementById('btn-download').addEventListener('click', () => { trackShare('download'); downloadLog(); });
document.getElementById('btn-wa-text').addEventListener('click', () => { trackShare('whatsapp_text'); shareAsWhatsAppText(); });
document.getElementById('btn-again').addEventListener('click', resetGame);
document.getElementById('btn-close').addEventListener('click', () => {
  hideResult();
  document.getElementById('ctrl-share-again').hidden = gameLog.result !== 'human_win';
});
document.getElementById('ctrl-share-again').addEventListener('click', showResult);

// ---------- hidden test trigger: simulate a human win ----------
// Tap the turn/status text 5 times within 3 seconds (vs Computer, game in progress).
// The log keeps the real moves played so far and is marked "simulated": true.
// With ?debug=1 a visible "Simulate win" button appears as well.
function simulateHumanWin() {
  if (gameOver || gameMode !== 'pvai') return;
  endGame(humanPlayer, true);
}
let secretTaps = [];
uiEl.addEventListener('click', () => {
  const now = performance.now();
  secretTaps = secretTaps.filter(t => now - t < 3000);
  secretTaps.push(now);
  if (secretTaps.length >= 5) { secretTaps = []; simulateHumanWin(); }
});
if (DEBUG) {
  const b = document.getElementById('ctrl-simwin');
  b.hidden = false;
  b.addEventListener('click', simulateHumanWin);
}

resetGame();
layout();
// Re-measure once fonts/viewport have settled (the first pass can see a stale window height)
window.addEventListener('load', layout);
requestAnimationFrame(layout);
