// Draws the extension icons and the store promo tile (Wood & Brass colours).
// tools/build-extension.sh --art loads tools/store-art.html in headless Chrome with --dump-dom and decodes
// the JSON {name: dataURL} this script writes into <pre id="out">.
const WOOD = { plate: '#c98d4f', edge: '#8a5a2b', hole: '#7a4a1f' };
const BLUE = { fill: '#2f6bff', stroke: '#1a3fa8', light: '#9cc0ff' };
const YELLOW = { fill: '#ffc21a', stroke: '#b07a00', light: '#fff1a8' };
const SQ3 = Math.sqrt(3) / 2;

// Holes of a star with n rows per point: rows 1..n, then 3n+1 down to 2n+1 and back, then n..1.
function starHoles(n) {
  const lens = [];
  for (let k = 1; k <= n; k++) lens.push(k);
  for (let k = 3 * n + 1; k >= 2 * n + 1; k--) lens.push(k);
  for (let k = 2 * n + 2; k <= 3 * n + 1; k++) lens.push(k);
  for (let k = n; k >= 1; k--) lens.push(k);
  const holes = [];
  lens.forEach((len, r) => {
    for (let i = 0; i < len; i++) {
      const zone = r < n ? 'top' : r >= lens.length - n ? 'bottom' : 'mid';
      holes.push({ x: i - (len - 1) / 2, y: (r - 2 * n) * SQ3, zone });
    }
  });
  return holes;
}

function marble(c, x, y, r, col) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, col.light); g.addColorStop(0.45, col.fill); g.addColorStop(1, col.stroke);
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = g; c.fill();
  c.lineWidth = Math.max(0.6, r * 0.12); c.strokeStyle = col.stroke; c.stroke();
}

// Star board centred at (cx, cy), n rows per point, spacing d. fill(hole) -> 'blue' | 'yellow' | null
function drawStar(c, cx, cy, n, d, fill, holeR = 0.3, marbleR = 0.42) {
  const tip = 2 * n * SQ3 * d, side = 1.5 * n * d, low = n * SQ3 * d;
  const tri = (ys) => { c.beginPath(); c.moveTo(cx, cy + ys * tip); c.lineTo(cx - side, cy - ys * low); c.lineTo(cx + side, cy - ys * low); c.closePath(); };
  c.lineJoin = 'round';
  for (const [w, col] of [[d * 1.45, WOOD.edge], [d * 1.1, WOOD.plate]]) {
    c.lineWidth = w; c.strokeStyle = col; c.fillStyle = col;
    tri(-1); c.fill(); c.stroke(); tri(1); c.fill(); c.stroke();
  }
  for (const h of starHoles(n)) {
    const x = cx + h.x * d, y = cy + h.y * d, who = fill(h);
    if (who) marble(c, x, y, marbleR * d, who === 'blue' ? BLUE : YELLOW);
    else { c.beginPath(); c.arc(x, y, holeR * d, 0, Math.PI * 2); c.fillStyle = WOOD.hole; c.fill(); }
  }
}

const homes = (h) => (h.zone === 'bottom' ? 'blue' : h.zone === 'top' ? 'yellow' : null);

function icon(size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d');
  // Fewer, bigger holes at small sizes so the marbles stay readable.
  const n = size >= 96 ? 3 : size >= 40 ? 2 : 1;
  const pad = size >= 96 ? size * 0.06 : size * 0.02;   // Chrome draws 128 px icons with some breathing room
  const d = (size - 2 * pad) / (4 * n * SQ3 + 1.5);
  drawStar(c, size / 2, size / 2, n, d, homes, n === 1 ? 0.28 : 0.3, n === 1 ? 0.48 : 0.44);
  return cv.toDataURL('image/png');
}

function promo() {
  const W = 440, H = 280;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#3b2414'); bg.addColorStop(1, '#6b4223');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  // Mid-game look: two marbles of each colour have left the front row of home for the centre.
  const key = (h) => h.x.toFixed(1).replace('.0', '') + ',' + h.y.toFixed(2);
  const out = new Set(['-0.5,4.33', '0.5,4.33', '-0.5,-4.33', '0.5,-4.33']);
  const blue = new Set(['0.5,0.87', '-1,1.73']), yellow = new Set(['-1.5,-0.87', '1,-1.73']);
  const fill = (h) => {
    const k = key(h);
    if (out.has(k)) return null;
    if (blue.has(k)) return 'blue';
    if (yellow.has(k)) return 'yellow';
    return homes(h);
  };
  drawStar(c, 128, H / 2, 4, 15.2, fill);
  // Text column right of the board; each line shrinks to fit if needed.
  const X = 255, MAXW = W - X - 16;
  const line = (text, weight, size, y, colour) => {
    c.font = weight + ' ' + size + 'px Fredoka, sans-serif';
    while (c.measureText(text).width > MAXW && size > 10) c.font = weight + ' ' + --size + 'px Fredoka, sans-serif';
    c.fillStyle = colour; c.fillText(text, X, y);
  };
  line('Chinese', 700, 40, 122, '#fff3e0');
  line('Checkers', 700, 40, 166, '#fff3e0');
  line('Beat the computer', 500, 17, 198, '#f3c98f');
  return cv.toDataURL('image/png');
}

document.fonts.load('700 40px Fredoka').finally(() => {
  const out = {};
  for (const s of [16, 32, 48, 128]) out['icon' + s] = icon(s);
  out.promo = promo();
  const pre = document.createElement('pre'); pre.id = 'out'; pre.textContent = JSON.stringify(out);
  document.body.appendChild(pre);
});
