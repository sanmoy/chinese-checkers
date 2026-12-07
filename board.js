// Chinese Checkers shared board logic and representation

const HX = 34; // horizontal spacing
const HY = 30; // vertical spacing (row height)
const CX = 330, CY = 285; // center of canvas

// Compute row layout (from top to bottom, 17 rows total)
const rowData = [
  {count:1},  {count:2},  {count:3},  {count:4},
  {count:13}, {count:12}, {count:11}, {count:10}, {count:9}, {count:10}, {count:11}, {count:12}, {count:13},
  {count:4},  {count:3},  {count:2},  {count:1}
];

function getZone(row, col) {
  if (row <= 3) return 1; // TOP — player 2
  if (row >= 13) return 4; // BOTTOM — player 1
  
  const cnt = rowData[row].count;
  const armSize = cnt - 9; 
  if (row <= 8) {
    if (col < armSize) return 6; // TOP-LEFT
    if (col >= cnt - armSize) return 2; // TOP-RIGHT
    return 0; // center
  } else {
    if (col < armSize) return 5; // BOT-LEFT
    if (col >= cnt - armSize) return 3; // BOT-RIGHT
    return 0; // center
  }
}

// Generate holes
const holes = [];
for (let row = 0; row < 17; row++) {
  const cnt = rowData[row].count;
  const startX = CX - ((cnt - 1) / 2) * HX;
  const y = CY + (row - 8) * HY;
  
  for (let col = 0; col < cnt; col++) {
    const x = startX + col * HX;
    const zone = getZone(row, col);
    holes.push({ x, y, zone, piece: null, row, col });
  }
}

// Precompute adjacency list for all holes
const neighbors = Array(holes.length).fill(null).map(() => []);
for (let i = 0; i < holes.length; i++) {
  for (let j = 0; j < holes.length; j++) {
    if (i === j) continue;
    const dist = Math.hypot(holes[i].x - holes[j].x, holes[i].y - holes[j].y);
    if (dist > 30 && dist < 38) {
      const dx = holes[j].x - holes[i].x;
      const dy = holes[j].y - holes[i].y;
      
      let dirX = 0;
      if (dx > 25) dirX = 1;
      else if (dx < -25) dirX = -1;
      else if (dx > 10) dirX = 0.5;
      else if (dx < -10) dirX = -0.5;
      
      let dirY = 0;
      if (dy > 25) dirY = 1;
      else if (dy < -25) dirY = -1;
      
      neighbors[i].push({
        index: j,
        dirX: dirX,
        dirY: dirY
      });
    }
  }
}

// Function to find all valid move destinations for a selected marble on a specific board layout
function getValidMoves(startIdx, boardHoles = holes) {
  const valid = new Set();
  
  // 1. Single-step moves: adjacent empty holes
  neighbors[startIdx].forEach(edge => {
    if (boardHoles[edge.index].piece === null) {
      valid.add(edge.index);
    }
  });
  
  // 2. Jump moves (BFS to find all reachable empty holes via jumping over occupied holes)
  const visited = new Set();
  visited.add(startIdx);
  const queue = [startIdx];
  
  while (queue.length > 0) {
    const curr = queue.shift();
    
    neighbors[curr].forEach(edge => {
      const midIdx = edge.index;
      if (boardHoles[midIdx].piece !== null) {
        // Find the hole directly behind midIdx in the same direction
        const landingEdge = neighbors[midIdx].find(
          le => le.dirX === edge.dirX && le.dirY === edge.dirY
        );
        if (landingEdge) {
          const landIdx = landingEdge.index;
          if (boardHoles[landIdx].piece === null && !visited.has(landIdx)) {
            visited.add(landIdx);
            queue.push(landIdx);
            valid.add(landIdx);
          }
        }
      }
    });
  }
  
  return Array.from(valid);
}

// Generate all possible valid moves for a player
function getAllMovesForPlayer(player, boardHoles = holes) {
  const moves = [];
  for (let i = 0; i < boardHoles.length; i++) {
    if (boardHoles[i].piece === player) {
      const dests = getValidMoves(i, boardHoles);
      for (let j = 0; j < dests.length; j++) {
        moves.push({ from: i, to: dests[j] });
      }
    }
  }
  return moves;
}

// Win rule (docs/GAME_RULES.md, anti-spoiling): a player wins when every hole of their
// target triangle is occupied and at least one of those pieces is their own.
// Player 1 targets zone 1 (top); player 2 targets zone 4 (bottom).
const TARGET_ZONE = { 1: 1, 2: 4 };
function playerHasWon(player, boardHoles = holes) {
  const zone = TARGET_ZONE[player];
  let filled = 0, own = 0;
  for (let i = 0; i < boardHoles.length; i++) {
    if (boardHoles[i].zone !== zone) continue;
    const p = boardHoles[i].piece;
    if (p === null) return false;
    filled++;
    if (p === player) own++;
  }
  return filled === 10 && own > 0;
}
