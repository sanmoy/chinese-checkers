// AI Web Worker for parallel Chinese Checkers Minimax search

importScripts('board.js');

let aiNodesEvaluated = 0;

function evaluateBoard() {
  let score = 0;
  let p1InTarget = 0, p2InTarget = 0;
  for (let i = 0; i < holes.length; i++) {
    const p = holes[i].piece;
    if (p === null) continue;
    
    const distToCenter = Math.abs(holes[i].x - CX) / HX;
    
    if (p === 1) {
      // P1 (Blue) progresses from bottom (16) to top (0)
      score += (16 - holes[i].row) * 10;
      score -= distToCenter * 0.5;
      if (holes[i].zone === 1) { score += 50; p1InTarget++; }
      if (holes[i].zone === 4) { score -= 10; }
    } else if (p === 2) {
      // P2 (Yellow) progresses from top (0) to bottom (16)
      score -= (holes[i].row) * 10;
      score += distToCenter * 0.5;
      if (holes[i].zone === 4) { score -= 50; p2InTarget++; }
      if (holes[i].zone === 1) { score += 10; }
    }
  }
  if (p1InTarget === 10) return 999999;
  if (p2InTarget === 10) return -999999;
  return score;
}

function minimax(depth, alpha, beta, isMaximizingPlayer) {
  if (depth === 0) {
    aiNodesEvaluated++;
    return { score: evaluateBoard() };
  }
  
  const player = isMaximizingPlayer ? 1 : 2;
  const moves = getAllMovesForPlayer(player, holes);
  
  if (moves.length === 0) {
    return { score: evaluateBoard() };
  }
  
  let bestMove = moves[0];
  
  if (isMaximizingPlayer) {
    let maxEval = -Infinity;
    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      holes[move.to].piece = 1;
      holes[move.from].piece = null;
      
      const evalResult = minimax(depth - 1, alpha, beta, false).score;
      
      holes[move.from].piece = 1;
      holes[move.to].piece = null;
      
      if (evalResult > maxEval) {
        maxEval = evalResult;
        bestMove = move;
      }
      alpha = Math.max(alpha, evalResult);
      if (beta <= alpha) break;
    }
    return { score: maxEval, move: bestMove };
  } else {
    let minEval = Infinity;
    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      holes[move.to].piece = 2;
      holes[move.from].piece = null;
      
      const evalResult = minimax(depth - 1, alpha, beta, true).score;
      
      holes[move.from].piece = 2;
      holes[move.to].piece = null;
      
      if (evalResult < minEval) {
        minEval = evalResult;
        bestMove = move;
      }
      beta = Math.min(beta, evalResult);
      if (beta <= alpha) break;
    }
    return { score: minEval, move: bestMove };
  }
}

self.onmessage = function(e) {
  const { type, pieceState, chunkMoves, depth, isMaximizing, player } = e.data;
  
  if (type === 'CALCULATE') {
    aiNodesEvaluated = 0;
    
    // Sync internal holes array with current game state
    for (let i = 0; i < holes.length; i++) {
      holes[i].piece = pieceState[i];
    }
    
    let bestMove = null;
    let bestEval = isMaximizing ? -Infinity : Infinity;
    
    // Search chunk moves in parallel worker thread
    for (let i = 0; i < chunkMoves.length; i++) {
      const move = chunkMoves[i];
      
      holes[move.to].piece = player;
      holes[move.from].piece = null;
      
      const evalResult = minimax(depth - 1, -Infinity, Infinity, !isMaximizing).score;
      
      holes[move.from].piece = player;
      holes[move.to].piece = null;
      
      if (isMaximizing) {
        if (evalResult > bestEval) {
          bestEval = evalResult;
          bestMove = move;
        }
      } else {
        if (evalResult < bestEval) {
          bestEval = evalResult;
          bestMove = move;
        }
      }
    }
    
    self.postMessage({
      type: 'RESULT',
      bestMove: bestMove,
      bestScore: bestEval,
      evaluatedNodes: aiNodesEvaluated
    });
  }
};
