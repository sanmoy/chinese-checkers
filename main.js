// Chinese Checkers Game Orchestration and UI logic

const canvas = document.getElementById('cc-canvas');
const ctx = canvas.getContext('2d');
const turnEl = document.getElementById('cc-turn');
const statusEl = document.getElementById('cc-status');

const PLAYERS2 = {
  1: { fill: '#2563eb', stroke: '#1d4ed8', shine: 'rgba(255,255,255,0.5)', name: 'Blue (Player 1)' },
  2: { fill: '#eab308', stroke: '#a16207', shine: 'rgba(255,255,255,0.5)', name: 'Yellow (Player 2)' },
};

const ZONE_BG = {
  0: null,         // center: no tint
  1: '#fbbf24',    // top: YELLOW (player 2)
  2: '#9ca3af',    // top-right: GRAY
  3: '#22c55e',    // bot-right: GREEN
  4: '#3b82f6',    // bottom: BLUE
  5: '#f97316',    // bot-left: ORANGE
  6: '#111111',    // top-left: BLACK
};

let selectedIdx = null;
let validMoves = [];
let currentPlayer = 1;

let gameMode = 'pvai';
let humanPlayer = 1;
let aiDepth = 4;

// Asset version from this script's own URL (main.js?v=...), forwarded to workers for cache-busting
const ASSET_VERSION = new URL(document.currentScript.src).searchParams.get('v') || '';
let lastAiMove = null;

// Engine selector (versions from engines/registry.js; default = champion)
const engineSelect = document.getElementById('ctrl-engine');
Object.keys(ENGINE_REGISTRY.versions).forEach(v => {
  const meta = ENGINE_REGISTRY.versions[v];
  const opt = document.createElement('option');
  opt.value = v;
  opt.textContent = v + (v === ENGINE_REGISTRY.champion ? ' (champion)' : ' (' + meta.status + ')');
  opt.title = meta.description;
  engineSelect.appendChild(opt);
});
engineSelect.value = ENGINE_REGISTRY.champion;

// Worker pool, rebuilt whenever the engine version changes
const WORKER_COUNT = 4;
let workers = [];
let workerEngine = null;
function ensureWorkers(version) {
  if (workerEngine === version && workers.length) return;
  workers.forEach(w => w.terminate());
  workers = [];
  for (let i = 0; i < WORKER_COUNT; i++) {
    workers.push(new Worker('worker.js?engine=' + encodeURIComponent(version) + '&v=' + encodeURIComponent(ASSET_VERSION)));
  }
  workerEngine = version;
}

function resetGame() {
  holes.forEach(h => {
    h.piece = null;
    if (h.zone === 4) h.piece = 1; // blue bottom
    if (h.zone === 1) h.piece = 2; // yellow top
  });
  currentPlayer = 1;
  selectedIdx = null;
  validMoves = [];
  lastAiMove = null;
  
  gameMode = document.getElementById('ctrl-mode').value;
  humanPlayer = parseInt(document.getElementById('ctrl-player').value, 10);
  aiDepth = parseInt(document.getElementById('ctrl-depth').value, 10);
  // Terminating the old pool also discards any search still running for the previous game
  workers.forEach(w => w.terminate());
  workers = [];
  ensureWorkers(engineSelect.value);

  turnEl.textContent = `${PLAYERS2[1].name}'s turn`;
  turnEl.style.color = PLAYERS2[1].fill;
  statusEl.textContent = 'Game started. Select a piece.';
  
  // Terminate any running calculations in workers by terminating/recreating them or just drawing
  // Reset event listener triggers
  for (let i = 0; i < WORKER_COUNT; i++) {
    workers[i].onmessage = null;
  }
  
  draw();
  checkAiTurn();
}

document.getElementById('ctrl-reset').addEventListener('click', resetGame);
document.getElementById('ctrl-mode').addEventListener('change', () => {
  document.getElementById('ctrl-player').disabled = (document.getElementById('ctrl-mode').value === 'pvp');
});

const PR = 13; // piece radius
const HR = 11; // hole radius

function drawMarble(x, y, player, selected) {
  const p = PLAYERS2[player];
  if (selected) {
    ctx.beginPath();
    ctx.arc(x, y, PR + 5, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
  }
  
  // Shadow
  ctx.beginPath();
  ctx.arc(x+1, y+2, PR, 0, Math.PI*2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();
  
  // Main marble
  ctx.beginPath();
  ctx.arc(x, y, PR, 0, Math.PI*2);
  ctx.fillStyle = p.fill;
  ctx.fill();
  ctx.strokeStyle = p.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  
  // Shine
  ctx.beginPath();
  ctx.arc(x - PR*0.28, y - PR*0.3, PR*0.35, 0, Math.PI*2);
  ctx.fillStyle = p.shine;
  ctx.fill();
}

function drawHole(x, y, zone, highlight) {
  const bg = ZONE_BG[zone];
  if (bg) {
    ctx.beginPath();
    ctx.arc(x, y, HR + 3, 0, Math.PI*2);
    ctx.fillStyle = bg;
    ctx.fill();
  }
  
  // Hole depression
  ctx.beginPath();
  ctx.arc(x, y, HR, 0, Math.PI*2);
  ctx.fillStyle = '#c0a060';
  ctx.fill();
  
  // Inner shadow
  ctx.beginPath();
  ctx.arc(x, y, HR, 0, Math.PI*2);
  const grad = ctx.createRadialGradient(x-3, y-3, 1, x, y, HR);
  grad.addColorStop(0, 'rgba(255,255,255,0.3)');
  grad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  
  if (highlight) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(255,230,0,0.9)';
    ctx.fill();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#e8ddb5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  holes.forEach((h, idx) => {
    const isHighlight = selectedIdx !== null && validMoves.includes(idx);
    drawHole(h.x, h.y, h.zone, isHighlight);
  });

  holes.forEach((h, idx) => {
    if (h.piece !== null) {
      drawMarble(h.x, h.y, h.piece, idx === selectedIdx);
    }
  });

  // Highlight the last move done by computer
  if (lastAiMove) {
    ctx.save();
    
    // Draw dashed circle around the starting position
    const fromHole = holes[lastAiMove.from];
    ctx.beginPath();
    ctx.arc(fromHole.x, fromHole.y, HR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    
    // Draw solid ring around the ending position
    const toHole = holes[lastAiMove.to];
    ctx.beginPath();
    ctx.arc(toHole.x, toHole.y, PR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)'; // Subtle green highlight
    ctx.lineWidth = 2;
    ctx.stroke();
    
    ctx.restore();
  }
}

function getHoleAt(px, py) {
  let best = null, bestD = Infinity;
  holes.forEach((h, i) => {
    const d = Math.hypot(h.x-px, h.y-py);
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
  if (gameMode === 'pvai' && currentPlayer !== humanPlayer) {
    if (checkWinner()) return;
    
    statusEl.textContent = 'Computer (' + workerEngine + ') is thinking (depth ' + aiDepth + ')...';
    draw();
    
    setTimeout(() => {
      const isMaximizing = (currentPlayer === 1);
      const allMoves = getAllMovesForPlayer(currentPlayer, holes);
      
      if (allMoves.length === 0) {
        statusEl.textContent = 'Computer has no valid moves!';
        return;
      }
      
      // Lightweight representation of board state
      const pieceState = holes.map(h => h.piece);
      
      // Split top-level moves across the Web Workers
      const chunks = Array.from({ length: WORKER_COUNT }, () => []);
      for (let i = 0; i < allMoves.length; i++) {
        chunks[i % WORKER_COUNT].push(allMoves[i]);
      }
      
      let pendingWorkers = 0;
      let globalBestMove = null;
      let globalBestScore = isMaximizing ? -Infinity : Infinity;
      let totalNodesEvaluated = 0;
      const t0 = performance.now();
      
      const onWorkerResult = (e) => {
        const { bestMove, bestScore, evaluatedNodes } = e.data;
        totalNodesEvaluated += evaluatedNodes;
        
        if (bestMove) {
          if (isMaximizing) {
            if (bestScore > globalBestScore) {
              globalBestScore = bestScore;
              globalBestMove = bestMove;
            }
          } else {
            if (bestScore < globalBestScore) {
              globalBestScore = bestScore;
              globalBestMove = bestMove;
            }
          }
        }
        
        pendingWorkers--;
        if (pendingWorkers === 0) {
          const t1 = performance.now();
          console.log(`Parallel AI ${workerEngine} (depth ${aiDepth}) evaluated ${totalNodesEvaluated} nodes in ${(t1-t0).toFixed(0)}ms. Best score: ${globalBestScore}`);
          
          // Clear callbacks
          for (let w of workers) w.onmessage = null;
          
          if (globalBestMove) {
            lastAiMove = { from: globalBestMove.from, to: globalBestMove.to };
            holes[globalBestMove.to].piece = currentPlayer;
            holes[globalBestMove.from].piece = null;
            switchTurn();
          } else {
            statusEl.textContent = 'Computer has no valid moves!';
          }
        }
      };
      
      // Dispatch tasks
      for (let i = 0; i < WORKER_COUNT; i++) {
        if (chunks[i].length > 0) {
          pendingWorkers++;
          workers[i].onmessage = onWorkerResult;
          workers[i].postMessage({
            type: 'CALCULATE',
            pieceState: pieceState,
            chunkMoves: chunks[i],
            depth: aiDepth,
            player: currentPlayer
          });
        }
      }
    }, 50);
  }
}

function switchTurn() {
  selectedIdx = null;
  validMoves = [];
  currentPlayer = currentPlayer === 1 ? 2 : 1;
  const p = PLAYERS2[currentPlayer];
  turnEl.textContent = `${p.name}'s turn`;
  turnEl.style.color = p.fill;
  statusEl.textContent = 'Select a piece.';
  
  const winner = checkWinner();
  if (winner) {
    turnEl.textContent = `${PLAYERS2[winner].name} WINS!`;
    statusEl.textContent = 'Game Over. Click Restart to play again.';
  }
  
  draw();
  if (!winner) checkAiTurn();
}

function handleInput(px, py) {
  if (checkWinner()) return;
  if (gameMode === 'pvai' && currentPlayer !== humanPlayer) return;

  const idx = getHoleAt(px, py);
  if (idx === null) { selectedIdx = null; validMoves = []; draw(); return; }
  const h = holes[idx];

  if (selectedIdx === null) {
    if (h.piece === currentPlayer) {
      selectedIdx = idx;
      validMoves = getValidMoves(idx, holes);
      statusEl.textContent = 'Piece selected — click a highlighted hole to move';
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
      statusEl.textContent = 'Piece selected — click a highlighted hole to move';
    } else if (validMoves.includes(idx)) {
      holes[idx].piece = holes[selectedIdx].piece;
      holes[selectedIdx].piece = null;
      switchTurn();
      return;
    } else {
      statusEl.textContent = 'Invalid move!';
    }
  }
  draw();
}

canvas.addEventListener('click', e => {
  const r = canvas.getBoundingClientRect();
  handleInput((e.clientX-r.left)*(canvas.width/r.width), (e.clientY-r.top)*(canvas.height/r.height));
});
canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const t = e.touches[0];
  handleInput((t.clientX-r.left)*(canvas.width/r.width), (t.clientY-r.top)*(canvas.height/r.height));
}, {passive:false});

resetGame();
