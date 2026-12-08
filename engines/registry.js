// Engine registry — see docs/ENGINE_VERSIONING.md.
// status: 'champion' | 'retired' (former champion) | 'rejected' | 'candidate' (work in progress; not frozen, may still change)
// sha256: set when a version is frozen (champion/retired/rejected). tools/bench.js refuses to run on mismatch.
var ENGINE_REGISTRY = {
  champion: 'v3',
  versions: {
    v1: { status: 'retired', sha256: '9f7669c9cf281e6264733dbee567427782dbd30ea3da4d786f883f735ab27321',
          description: 'Original engine: alpha-beta, row-progress eval' },
    v2: { status: 'retired', sha256: '601d691baa8e9dbf4f4953fe94afd0436e37f1e6634c94d11e45cc2282ccdd17',
          description: 'v1 + win-distance fix, BFS distance eval with straggler penalty, move ordering' },
    v3: { status: 'champion', sha256: '9c1103432a6f7826c8707c3685e8753d25010bb3aa284c41db4153556a4953dc',
          description: 'v2 + anti-spoiling win rule, hole-aware distance to usable target holes' },
    v4: { status: 'candidate',
          description: 'WORK IN PROGRESS (not frozen): v3 + rear-piece pressure, stronger straggler penalty, fast internal move generator. Test with ?engine=v4' }
  }
};
