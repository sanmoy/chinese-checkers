// Visual themes. The 🎨 button cycles them (saved in localStorage); ?theme=<name> forces one.
// Order here = cycle order. The default is CC_DEFAULT_THEME.
// A theme only changes colours, fonts and drawing style. Board geometry and game logic are untouched.
//
// Board drawing:
//   plate     colour of the star-shaped board under the holes
//   zone      tint per triangle: 1 = top (Yellow's home), 4 = bottom (Blue's home), 2/3/5/6 = the side
//             triangles of the unused players, tinted so they read as other players' homes
//   marble    'glossy' (3D gradient) | 'glow' (gradient + soft halo)

var CC_DEFAULT_THEME = 'wood';

var CC_THEMES = {
  // A: warm wooden board, brass holes, rounded friendly font
  wood: {
    label: 'A · Wood & Brass',
    font: { family: 'Fredoka', css: 'family=Fredoka:wght@400;500;600;700' },
    plate: '#c98d4f', plateEdge: '#8a5a2b',
    hole: '#7a4a1f', holeEdge: 'rgba(0,0,0,0.25)', holeShade: 'rgba(0,0,0,0.45)', holeLight: 'rgba(255,220,170,0.25)',
    zone: { 1: 'rgba(250,204,21,0.55)', 4: 'rgba(37,99,235,0.45)',
            2: 'rgba(120,130,150,0.55)', 3: 'rgba(34,160,80,0.5)', 5: 'rgba(240,110,30,0.5)', 6: 'rgba(40,24,12,0.55)' },
    p: {
      1: { fill: '#2f6bff', stroke: '#1a3fa8', light: '#9cc0ff', text: '#1d4ed8' },
      2: { fill: '#ffc21a', stroke: '#b07a00', light: '#fff1a8', text: '#a86f00' },
    },
    marble: 'glossy',
    hint: 'rgba(255,248,200,0.95)', select: 'rgba(255,255,255,0.75)',
    lastFrom: 'rgba(60,30,0,0.45)', lastTo: 'rgba(255,255,255,0.9)',
  },

  // B: dark night board with glowing marbles, techy font
  neon: {
    label: 'B · Neon Night',
    font: { family: 'Chakra Petch', css: 'family=Chakra+Petch:wght@400;500;600;700' },
    plate: '#1b2140', plateEdge: '#3b4a8a',
    hole: '#0d1126', holeEdge: 'rgba(120,140,255,0.35)', holeShade: 'rgba(0,0,0,0.5)', holeLight: 'rgba(120,140,255,0.12)',
    zone: { 1: 'rgba(255,200,40,0.35)', 4: 'rgba(60,140,255,0.4)',
            2: 'rgba(168,85,247,0.35)', 3: 'rgba(34,197,94,0.32)', 5: 'rgba(249,115,22,0.35)', 6: 'rgba(236,72,153,0.32)' },
    p: {
      1: { fill: '#38bdf8', stroke: '#0284c7', light: '#e0f6ff', text: '#5cc8ff', glow: 'rgba(56,189,248,0.35)' },
      2: { fill: '#facc15', stroke: '#ca8a04', light: '#fff9d6', text: '#ffd84a', glow: 'rgba(250,204,21,0.35)' },
    },
    marble: 'glow',
    hint: 'rgba(120,255,200,0.95)', select: 'rgba(255,255,255,0.35)',
    lastFrom: 'rgba(255,255,255,0.35)', lastTo: 'rgba(120,255,200,0.9)',
  },

  // C: bright candy colours, bubbly font
  candy: {
    label: 'C · Candy Pop',
    font: { family: 'Baloo 2', css: 'family=Baloo+2:wght@500;600;700;800' },
    plate: '#ffffff', plateEdge: '#ffc9e3',
    hole: '#f3e8ff', holeEdge: 'rgba(168,85,247,0.25)', holeShade: 'rgba(124,58,237,0.18)', holeLight: 'rgba(255,255,255,0.6)',
    zone: { 1: 'rgba(253,186,116,0.6)', 4: 'rgba(125,211,252,0.6)',
            2: 'rgba(196,181,253,0.6)', 3: 'rgba(134,239,172,0.6)', 5: 'rgba(253,164,175,0.6)', 6: 'rgba(148,163,184,0.5)' },
    p: {
      1: { fill: '#4f7dff', stroke: '#2f4fd6', light: '#d6e2ff', text: '#3a5ee8' },
      2: { fill: '#ffbf1f', stroke: '#e08a00', light: '#fff3c4', text: '#d97f00' },
    },
    marble: 'glossy',
    hint: 'rgba(236,72,153,0.85)', select: 'rgba(236,72,153,0.25)',
    lastFrom: 'rgba(124,58,237,0.35)', lastTo: 'rgba(236,72,153,0.8)',
  },
};
