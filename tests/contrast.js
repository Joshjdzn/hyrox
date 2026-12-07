// WCAG contrast of the palette's text colours on every surface they appear on.
const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] };
const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) };
const bgs = {bg: '#0a0b0a', s1: '#121412', s2: '#181b18', s3: '#20241f', s4: '#2a2f29'};
const inks = {ink: '#ebe8df', ink2: '#bdbab0', ink3: '#9a978d', yellow: '#ffe600', warn: '#ff8a66'};
let worst = 99;
for (const [n, c] of Object.entries(inks)) console.log(n.padEnd(6), Object.entries(bgs).map(([b, v]) => { const r = cr(c, v); worst = Math.min(worst, r); return `${b} ${r.toFixed(1)}` }).join('  '));
console.log('on-yellow text', cr('#0a0b0a', '#ffe600').toFixed(1));
console.log(worst >= 4.5 ? `PASS: every text colour ≥ 4.5:1 (worst ${worst.toFixed(1)})` : `FAIL: worst ${worst.toFixed(1)}`);
process.exitCode = worst >= 4.5 ? 0 : 1;
