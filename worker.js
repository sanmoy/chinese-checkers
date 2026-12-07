// Generic AI Web Worker host. Loads the shared rules (board.js) and ONE engine version.
// Engine is chosen by URL: new Worker('worker.js?engine=v2'). Engines live in engines/vN.js.

const engineVersion = (new URLSearchParams(self.location.search).get('engine') || '').trim();
if (!/^v\d+$/.test(engineVersion)) throw new Error('worker.js: invalid engine version "' + engineVersion + '"');

const assetVersion = new URLSearchParams(self.location.search).get('v') || '';
const __assetQuery = assetVersion ? '?v=' + encodeURIComponent(assetVersion) : '';
importScripts('board.js' + __assetQuery, 'engines/' + engineVersion + '.js' + __assetQuery);

self.onmessage = function(e) {
  const { type, pieceState, chunkMoves, depth, player } = e.data;
  if (type !== 'CALCULATE') return;
  const r = ENGINE.searchRoot(pieceState, chunkMoves, depth, player);
  self.postMessage({
    type: 'RESULT',
    bestMove: r.bestMove,
    bestScore: r.bestScore,
    evaluatedNodes: r.nodes
  });
};
