import { add, AMBER, ASSETS, BLACK, bolts, BRASS, corners, CREAM, CYAN, DARK, dim, GLASS, GREEN, HOT, lampDot, metal, PAPER, RED, STEEL, WHITE, YELLOW } from './assets';
import { cloth, concrete, earth, flesh, glass, leaves, painted, planks, plated, ribbed, rubber, screen, steel, tiled, wood } from './materials';
import type { Look } from './scene';
import { bar, blend, disc, join, oval, poly, rect, rgb, ring, rough, scale, type Brush, type Fill, type Material, type RGB } from './tile';

/**
 * Furniture for places where everything is bolted down and wood is a luxury from another world: ships, stations,
 * and shelters. It takes its colors and corners from whoever built them. Living ships grow their own.
 */

/** Corners as each people cuts them */
const CORNER: Record<Look['style'], number> = { machined: 0.02, built: 0.07, plated: 0.03, winged: 0.17, carved: 0.02, grown: 0.2 };
const shell = (l: Look): RGB => (l.style === 'winged' ? blend(l.metal, WHITE, 0.55) : l.style === 'machined' ? blend(l.metal, DARK, 0.35) : l.style === 'carved' ? blend(l.metal, l.stone, 0.5) : blend(l.metal, WHITE, 0.22));
const skin = (l: Look): Material => (l.style === 'carved' ? concrete : painted);
const pad = (l: Look): RGB => blend(scale(l.tint, 0.62), rgb('#3d4249'), 0.35);
/** A cabinet, top, or frame of the usual make, with a line of light or rivets along it where they like that */
const slab = (b: Brush, l: Look, x: number, y: number, w: number, h: number, z: number, more: Partial<Fill> = {}) => {
  b.fill(rect(x, y, w, h, Math.min(CORNER[l.style], w / 3, h / 3)), metal(shell(l), z, { mat: skin(l), edge: 0.035, ...more }));
};
const seamlight = (b: Brush, l: Look, x: number, y: number, w: number, z: number) => { if (l.style === 'machined' || l.style === 'winged') b.fill(rect(x, y, w, 0.03, 0.01), { color: l.light, z, glow: dim(l.light, 0.4) }); };

add('cot', 1.1, [1, 2], 0.3, (b, p, l, q) => {
  // A tray with a mattress in it, drawers under the foot, and a lamp to read by
  slab(b, l, 0, 0, 0.96, 1.94, 0.46);
  b.fill(rect(0, 0.02, 0.78, 1.72, 0.1), metal(DARK, 0.34, { cut: true }));
  b.fill(rect(0, 0.02, 0.74, 1.68, 0.1), { color: rgb('#b9bfc2'), z: 0.44, edge: 0.09, round: true, mat: cloth });
  b.fill(rough(rect(0, 0.4, 0.76, 0.94, 0.07), 0.015, 0.25, p.seed), { color: pad(l), z: 0.49, edge: 0.1, round: true, mat: cloth });
  b.fill(rect(0, -0.02, 0.76, 0.14, 0.04), { color: scale(pad(l), 1.5), z: 0.51, edge: 0.05, round: true, mat: cloth });
  b.fill(rect((q(2) - 0.5) * 0.06, -0.62, 0.56, 0.3, 0.12), { color: WHITE, z: 0.55, edge: 0.12, round: true, mat: cloth });
  b.fill(rect(0, -0.9, 0.44, 0.05, 0.02), { color: WHITE, z: 0.62, glow: dim([1, 0.86, 0.62], 0.7) });
  if (l.style === 'plated') bolts(b, corners(0.42, 0.9), 0.48);
});
add('berth', 1.1, [1, 2], 0.8, (b, p, l, q) => {
  ASSETS.cot.draw(b, p, l, q);
  // The bed above, folded up against its rail, and the rungs that lead to it
  b.fill(rect(-0.34, 0.02, 0.26, 1.8, 0.05), metal(scale(shell(l), 0.85), 1.05, { edge: 0.05 }));
  b.fill(rect(-0.34, 0.02, 0.13, 1.62, 0.04), { color: scale(pad(l), 1.1), z: 1.09, edge: 0.05, round: true, mat: cloth });
  for (const y of [-0.92, 0.92]) b.fill(rect(0, y, 0.94, 0.06, 0.02), metal(STEEL, 1.08, { edge: 0.02 }));
  for (let i = 0; i < 4; i++) b.fill(rect(0.46, 0.18 + i * 0.17, 0.1, 0.035), metal(STEEL, 0.9));
});
add('messtable', 1, [2, 1], 0.5, (b, _p, l, q) => {
  b.fill(rect(0, 0, 0.7, 0.24, 0.05), metal(DARK, 0.2));
  slab(b, l, 0, 0, 1.92, 0.8, 0.5);
  b.fill(rect(0, 0, 1.78, 0.66, 0.06), { color: blend(shell(l), WHITE, 0.35), z: 0.505, mat: steel, second: WHITE, shine: 0.35 });
  // Trays and mugs, one to a place
  for (const [x, y] of corners(0.45, 0.17)) { if (q(x * 7 + y * 31 + 9) > 0.62) continue; b.fill(rect(x, y, 0.36, 0.24, 0.03), metal(scale(l.metal, 0.75), 0.535, { edge: 0.015 })); b.fill(disc(x - 0.07, y, 0.075), { color: CREAM, z: 0.545, cut: true }); b.fill(rect(x + 0.1, y - 0.04, 0.08, 0.09), { color: [GREEN, AMBER, rgb('#a4563c')][Math.floor(q(x + y * 5 + 40) * 3)], z: 0.55, a: 0.7 }); b.fill(disc(x + 0.24, y, 0.04), { color: l.tint, z: 0.61, edge: 0.012, shine: 0.6 }); }
});
add('pedestal', 0.75, [2, 2], 0.5, (b, _p, l, q) => {
  b.fill(disc(0, 0, 0.3), metal(DARK, 0.2));
  b.fill(disc(0, 0, 0.64), metal(shell(l), 0.5, { mat: skin(l) }));
  b.fill(ring(0, 0, 0.52, 0.018), { color: l.light, z: 0.505, glow: dim(l.light, 0.35) });
  b.fill(disc(0, 0, 0.16), { color: scale(l.light, 0.4), z: 0.51, glow: dim(l.light, 0.2) });
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5 + q(i) * 0.6; b.fill(disc(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.05), { color: i % 2 ? CREAM : GLASS, z: 0.62, edge: 0.02, shine: 0.7 }); }
});
add('seat', 0.42, [1, 1], 0, (b, p, l) => {
  // On a post in the floor, with a head rest
  const c = p.tint ?? pad(l);
  b.fill(disc(0, 0, 0.17), metal(DARK, 0.12)); b.fill(rect(0, 0, 0.52, 0.5, 0.13), metal(scale(l.metal, 0.62), 0.27, { edge: 0.05 }));
  b.fill(rect(0, -0.03, 0.4, 0.38, 0.1), { color: scale(c, 1.15), z: 0.34, edge: 0.08, round: true, mat: cloth });
  for (const s of [-0.26, 0.26]) b.fill(rect(s, -0.02, 0.07, 0.32, 0.03), metal(scale(l.metal, 0.5), 0.46, { edge: 0.02 }));
  b.fill(rect(0, 0.22, 0.44, 0.13, 0.06), { color: c, z: 0.66, edge: 0.06, round: true, mat: cloth }); b.fill(rect(0, 0.25, 0.24, 0.08, 0.03), { color: scale(c, 1.4), z: 0.72, edge: 0.03, round: true, mat: cloth });
});
add('metalbench', 0.95, [2, 1], 0.2, (b, _p, l) => { for (const s of [-0.62, 0.62]) b.fill(rect(s, 0, 0.1, 0.34), metal(DARK, 0.2)); slab(b, l, 0, 0, 1.8, 0.38, 0.32); for (const s of [-0.43, 0.43]) b.fill(rect(s, 0, 0.8, 0.27, 0.06), { color: pad(l), z: 0.37, edge: 0.06, round: true, mat: rubber }); });
add('benchrow', 1.1, [2, 1], 0.4, (b, _p, l) => { slab(b, l, 0, -0.02, 1.95, 0.5, 0.26); for (const s of [-0.63, 0, 0.63]) { b.fill(rect(s, -0.06, 0.55, 0.36, 0.08), { color: pad(l), z: 0.34, edge: 0.07, round: true, mat: cloth }); b.fill(rect(s, 0.2, 0.55, 0.11, 0.05), { color: scale(pad(l), 1.25), z: 0.6, edge: 0.05, round: true, mat: cloth }); } });
add('couch', 1.05, [2, 1], 0.4, (b, _p, l) => {
  const c = scale(pad(l), 1.25);
  slab(b, l, 0, 0.04, 1.94, 0.84, 0.3); for (const x of [-0.6, 0, 0.6]) b.fill(rect(x, -0.08, 0.57, 0.5, 0.09), { color: c, z: 0.4, edge: 0.1, round: true, mat: cloth });
  b.fill(rect(0, 0.29, 1.78, 0.2, 0.08), { color: scale(c, 0.85), z: 0.64, edge: 0.08, round: true, mat: cloth }); seamlight(b, l, 0, 0.44, 1.7, 0.34);
});
add('workdesk', 0.95, [2, 1], 0.5, (b, _p, l, q) => {
  slab(b, l, 0, 0, 1.9, 0.78, 0.5); slab(b, l, 0.7, 0.02, 0.42, 0.66, 0.54, { color: scale(shell(l), 0.85) });
  b.fill(rect(-0.12, -0.27, 0.86, 0.07, 0.02), metal(DARK, 0.85, { edge: 0.02 })); b.fill(rect(-0.12, -0.21, 0.8, 0.035), { color: l.light, z: 0.8, glow: dim(l.light, 0.6) });
  b.fill(rect(-0.12, 0.1, 0.54, 0.16, 0.03), { color: DARK, z: 0.525, edge: 0.01, mat: (u, v, _d, _s, o) => { o.m = Math.sin(u * 95) > -0.4 && Math.sin(v * 95) > -0.4 ? 2 : 0.7; } });
  for (let i = 0; i < 2; i++) { const x = 0.68 + (q(i) - 0.5) * 0.1, y = -0.14 + i * 0.28; b.fill(rect(x, y, 0.22, 0.18, 0.02), metal(BLACK, 0.57)); b.fill(rect(x, y, 0.18, 0.14, 0.01), { color: scale(l.light, 0.4), z: 0.575, glow: dim(l.light, 0.22), mat: screen(q(i + 6)) }); }
  b.fill(disc(-0.76, 0.14, 0.05), { color: l.tint, z: 0.62, edge: 0.015, shine: 0.6 });
});
add('datarack', 1.05, [2, 1], 1.1, (b, _p, l, q) => {
  slab(b, l, 0, 0, 1.94, 0.52, 1.1);
  for (let i = 0; i < 20; i++) { const x = -0.86 + i * 0.0905, c = [l.light, l.tint, CREAM, STEEL, AMBER][Math.floor(q(i) * 5)]; if (q(i + 40) < 0.1) continue; b.fill(rect(x, 0.02, 0.062, 0.32, 0.01), metal(scale(c, 0.55), 1.14 + q(i + 20) * 0.03, { edge: 0.015 })); if (q(i + 60) > 0.55) b.fill(rect(x, 0.14, 0.035, 0.03), { color: c, z: 1.18, glow: dim(c, 0.45) }); }
});
add('barunit', 1.1, [2, 1], 0.7, (b, _p, l, q) => {
  slab(b, l, 0, 0, 2, 0.72, 0.7, { color: scale(shell(l), 0.6) }); b.fill(rect(0, 0, 1.94, 0.5, 0.02), { color: scale(blend(l.tint, BLACK, 0.55), 1.1), z: 0.71, mat: glass, second: WHITE, shine: 0.6 });
  b.fill(rect(0, -0.31, 2, 0.035), { color: l.light, z: 0.72, glow: dim(l.light, 0.6) });
  for (let i = 0; i < 4; i++) { const x = -0.8 + i * 0.5 + q(i) * 0.2; b.fill(disc(x, (q(i + 5) - 0.5) * 0.26, 0.045), { color: q(i + 9) > 0.5 ? AMBER : GLASS, z: 0.85, edge: 0.015, shine: 0.9 }); }
});
add('dispenser', 1, [2, 1], 1, (b, _p, l, q) => {
  slab(b, l, 0, 0, 1.94, 0.5, 1.05);
  for (let i = 0; i < 7; i++) { const x = -0.78 + i * 0.26, c = [GREEN, AMBER, CYAN, RED, rgb('#b68aff')][Math.floor(q(i) * 5)]; b.fill(rect(x, -0.06, 0.17, 0.24, 0.04), { color: scale(c, 0.6), z: 1.12, edge: 0.05, round: true, shine: 1, mat: glass, glow: dim(c, 0.14) }); b.fill(rect(x, 0.15, 0.08, 0.06, 0.01), metal(DARK, 1.12)); }
});
add('toolbench', 1.05, [2, 1], 0.6, (b, _p, l, q) => {
  slab(b, l, 0, 0, 1.94, 0.82, 0.58); b.fill(rect(0, 0.06, 1.8, 0.58, 0.02), { color: rgb('#3a4148'), z: 0.585, mat: rubber });
  b.fill(rect(-0.62, 0.02, 0.4, 0.36, 0.03), metal(scale(l.tint, 0.7), 0.82)); b.fill(rect(-0.62, 0.02, 0.24, 0.05), metal(STEEL, 0.88)); b.fill(rect(0, -0.34, 1.86, 0.07, 0.01), metal(DARK, 0.95));
  for (let i = 0; i < 6; i++) b.fill(rect(-0.2 + i * 0.18, -0.29, 0.05, 0.13 + q(i) * 0.06, 0.01), metal([RED, STEEL, YELLOW][i % 3], 0.92));
  for (let i = 0; i < 4; i++) { const x = -0.2 + i * 0.27, y = 0.05 + q(i + 9) * 0.18, a = q(i + 14) * 3; b.fill(bar(x - Math.cos(a) * 0.1, y - Math.sin(a) * 0.1, x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.022), metal(i % 2 ? STEEL : RED, 0.63, { edge: 0.015 })); }
  b.fill(ring(0.72, 0.1, 0.12, 0.03), metal(DARK, 0.68));
});
add('growtube', 0.5, [1, 1], 0.7, (b, p, l, q) => {
  slab(b, l, 0, 0, 0.62, 0.62, 0.4); b.fill(disc(0, 0, 0.24), { color: rgb('#33291f'), z: 0.36, cut: true, mat: earth });
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + q(i), r = 0.09 + q(i + 9) * 0.1; b.fill(oval(Math.cos(a) * r, Math.sin(a) * r, 0.14, 0.09), { color: scale(p.tint ?? l.leaf, 1 + q(i + 20) * 0.5), z: 0.6 + q(i + 30) * 0.25, edge: 0.09, drop: 0.1, mat: leaves(16), second: l.leaf2 }); }
  b.fill(ring(0, 0, 0.28, 0.018), { color: rgb('#e3b6ff'), z: 0.45, glow: [0.5, 0.35, 0.6] });
});
add('lumen', 0.4, [1, 1], 0.6, (b, _p, l) => { b.fill(disc(0, 0, 0.32), metal(shell(l), 0.2, { mat: skin(l) })); b.fill(disc(0, 0, 0.2), { color: [1, 0.93, 0.78], z: 0.95, edge: 0.18, round: true, glow: [0.95, 0.72, 0.42] }); }, { color: rgb('#ffd9a0'), r: 5, power: 1 });

/* ---------------------------------------------------------------- What was missing everywhere */

const porcelain = (z: number, more: Partial<Fill> = {}): Fill => ({ color: rgb('#dfe5e6'), z, edge: 0.06, round: true, shine: 0.7, ...more });
add('toilet', 0.75, [1, 1], 0.4, (b, _p, l) => {
  // A low screen on either side of it
  for (const s of [-0.47, 0.47]) b.fill(rect(s, 0.06, 0.05, 0.96, 0.01), metal(scale(l.metal, 0.95), 0.95, { edge: 0.015 }));
  b.fill(rect(0, -0.36, 0.46, 0.2, 0.04), porcelain(0.62)); b.fill(oval(0, -0.02, 0.21, 0.27), porcelain(0.36)); b.fill(oval(0, -0.01, 0.13, 0.18), { color: rgb('#8fb0b8'), z: 0.22, cut: true, shine: 1 }); b.fill(rect(0.12, -0.36, 0.07, 0.05, 0.02), metal(STEEL, 0.66));
});
add('basin', 0.5, [1, 1], 0.5, (b, _p, l) => { slab(b, l, 0, -0.12, 0.9, 0.62, 0.5); b.fill(oval(0, -0.08, 0.28, 0.19), porcelain(0.53, { edge: 0.04 })); b.fill(oval(0, -0.08, 0.22, 0.14), { color: rgb('#b9cdd2'), z: 0.42, cut: true, shine: 0.9 }); b.fill(bar(0, -0.32, 0, -0.16, 0.025), { color: STEEL, z: 0.68, edge: 0.02, round: true, shine: 0.9 }); b.fill(rect(0, -0.42, 0.8, 0.05, 0.01), { color: rgb('#b9e4ee'), z: 1.1, shine: 1, glow: [0.12, 0.17, 0.19] }); });
add('shower', 0.75, [1, 1], 0, (b, _p, l) => {
  b.fill(rect(0, 0, 0.96, 0.96, 0.04), porcelain(0.05, { edge: 0.03, mat: (u, v, _d, _s, o) => { o.m = Math.abs(((u * 8 + 40) % 1) - 0.5) < 0.09 || Math.abs(((v * 8 + 40) % 1) - 0.5) < 0.09 ? 0.86 : 1; } }));
  for (const s of [-0.46, 0.46]) b.fill(rect(s, 0, 0.045, 0.94), { color: rgb('#a9d4de'), z: 1.1, a: 0.6, shine: 1 });
  b.fill(disc(0, 0.05, 0.07), metal(DARK, 0.06)); b.fill(rect(0, -0.44, 0.3, 0.06), metal(scale(l.metal, 0.9), 1.2)); b.fill(bar(0, -0.42, 0, -0.24, 0.02), metal(STEEL, 1.3)); b.fill(disc(0, -0.22, 0.1), metal(STEEL, 1.32, { shine: 0.8 }));
});
add('bathtub', 1.1, [1, 2], 0.4, (b, _p) => { b.fill(rect(0, 0, 0.9, 1.86, 0.26), porcelain(0.5)); b.fill(rect(0, 0.02, 0.66, 1.58, 0.24), { color: rgb('#8ec4cf'), second: WHITE, z: 0.38, cut: true, edge: 0.05, shine: 1, mat: glass }); b.fill(bar(0, -0.9, 0, -0.68, 0.03), { color: STEEL, z: 0.68, edge: 0.02, round: true, shine: 0.9 }); });
add('sinkunit', 1.05, [2, 1], 0.6, (b, _p, l) => { slab(b, l, 0, 0, 2, 0.74, 0.58); b.fill(rect(0, 0, 1.92, 0.62, 0.02), { color: STEEL, z: 0.6, mat: steel, shine: 0.6 }); for (const x of [-0.5, 0.02]) { b.fill(rect(x, 0.03, 0.42, 0.38, 0.06), { color: scale(STEEL, 0.6), z: 0.44, cut: true, edge: 0.05, shine: 0.8 }); } b.fill(join(bar(-0.24, -0.27, -0.24, -0.08, 0.025), bar(-0.34, -0.27, -0.14, -0.27, 0.025)), { color: WHITE, z: 0.82, edge: 0.02, round: true, shine: 0.9 }); for (let i = 0; i < 5; i++) b.fill(disc(0.48 + i * 0.09, 0.02, 0.13), { color: i % 2 ? CREAM : WHITE, z: 0.64 + i * 0.015, edge: 0.03, shine: 0.6 }); });
add('fridge', 0.65, [1, 1], 1.2, (b, _p, l) => { slab(b, l, 0, -0.02, 0.94, 0.8, 1.25, { color: blend(shell(l), WHITE, 0.45) }); b.fill(rect(0, 0.34, 0.9, 0.05, 0.01), metal(DARK, 1.2)); b.fill(rect(0.3, 0.4, 0.05, 0.05), metal(STEEL, 1.26)); lampDot(b, -0.3, 0.33, CYAN, 1.27, 0.03); for (let i = 0; i < 4; i++) b.fill(rect(-0.18 + i * 0.12, -0.2, 0.05, 0.22), { color: BLACK, a: 0.45 }); });
add('foodunit', 0.6, [1, 1], 1.1, (b, _p, l) => { slab(b, l, 0, -0.06, 0.94, 0.72, 1.15); b.fill(rect(0, 0.16, 0.5, 0.16, 0.03), { color: [1, 0.86, 0.62], z: 1, cut: true, glow: [0.55, 0.38, 0.2] }); b.fill(rect(-0.2, -0.16, 0.34, 0.2, 0.02), { color: scale(l.light, 0.5), z: 1.17, glow: dim(l.light, 0.3), mat: screen(0.3) }); for (let i = 0; i < 3; i++) lampDot(b, 0.16 + i * 0.1, -0.16, [GREEN, AMBER, l.light][i], 1.18, 0.028); });
add('washer', 0.6, [1, 1], 0.7, (b, _p, l) => { slab(b, l, 0, -0.04, 0.92, 0.8, 0.8, { color: blend(shell(l), WHITE, 0.4) }); b.fill(ring(0, 0.02, 0.24, 0.035), metal(STEEL, 0.84)); b.fill(disc(0, 0.02, 0.2), { color: rgb('#3f7486'), second: WHITE, z: 0.82, shine: 1, mat: glass }); lampDot(b, 0.32, -0.32, GREEN, 0.83, 0.025); });
add('suitrack', 0.65, [1, 1], 0.9, (b, p, l) => {
  // A pressure suit on its stand, helmet above the shoulders
  slab(b, l, 0, -0.3, 0.94, 0.3, 1.1, { color: scale(shell(l), 0.7) }); const c = p.tint ?? blend(WHITE, l.tint, 0.18);
  for (const s of [-1, 1]) b.fill(bar(s * 0.2, -0.05, s * 0.33, 0.12, 0.09, 0.07), { color: scale(c, 0.9), z: 0.85, edge: 0.08, round: true, mat: cloth });
  b.fill(rect(0, -0.05, 0.46, 0.28, 0.12), { color: c, z: 1, edge: 0.12, round: true, mat: cloth }); b.fill(rect(0, 0.08, 0.2, 0.05, 0.01), metal(l.tint, 1.02)); b.fill(disc(0, -0.05, 0.15), { color: WHITE, z: 1.2, edge: 0.13, round: true, shine: 0.6 }); b.fill(oval(0, 0.02, 0.1, 0.065), { color: rgb('#c48a2e'), z: 1.24, edge: 0.04, round: true, shine: 1 });
});
add('podhatch', 1.1, [2, 1], 0.4, (b, _p, l) => { slab(b, l, 0, -0.18, 1.96, 0.58, 0.3); b.fill(rect(0, 0.18, 1.9, 0.16), { color: YELLOW, second: BLACK, z: 0.04, mat: (u, v, _d, _s, o) => { const f = (u + v) * 3.2; o.t = Math.abs((f - Math.floor(f)) * 2 - 1) > 0.5 ? 1 : 0; } }); b.fill(disc(0, -0.16, 0.34), metal(rgb('#c8632b'), 0.42, { mat: plated(0.3) })); b.fill(disc(0, -0.16, 0.18), { color: GLASS, z: 0.46, edge: 0.05, round: true, shine: 1 }); for (const s of [-0.72, 0.72]) lampDot(b, s, -0.12, GREEN, 0.34, 0.05); }, { color: GREEN, r: 2.4, power: 0.35 });
add('wallscreen', 1.05, [2, 1], 0, (b, _p, l, q) => { b.fill(rect(0, -0.42, 1.9, 0.12, 0.02), metal(DARK, 1.2, { edge: 0.02 })); b.fill(rect(0, -0.35, 1.8, 0.04), { color: l.light, z: 1.1, glow: dim(l.light, 0.8 + q(1) * 0.3) }); }, { color: 'light', r: 3.2, power: 0.55 });
add('helm', 1.05, [2, 1], 0.6, (b, _p, l, q) => {
  // A flight station: screens around the pilot, and two levers
  b.fill(poly([[-0.98, -0.44], [0.98, -0.44], [0.98, 0.32], [0.66, 0.32], [0.5, -0.02], [-0.5, -0.02], [-0.66, 0.32], [-0.98, 0.32]], 0.02), metal(scale(shell(l), 0.72), 0.6, { edge: 0.045, mat: skin(l) }));
  for (const [x, w, k] of [[-0.52, 0.42, 0.2], [0, 0.52, 0.8], [0.52, 0.42, 0.5]] as const) { b.fill(rect(x, -0.24, w + 0.05, 0.29, 0.03), { color: BLACK, z: 0.76, edge: 0.02 }); b.at2(x, -0.24, () => b.fill(rect(0, 0, w, 0.23, 0.02), { color: scale(l.light, 0.5), z: 0.77, glow: dim(l.light, 0.4), mat: screen(k) })); }
  for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) { const c = [CYAN, AMBER, GREEN, RED][Math.floor(q(i + s * 3 + 9) * 4)]; b.fill(rect(s * (0.74 + (i % 2) * 0.12), 0.02 + Math.floor(i / 2) * 0.09, 0.07, 0.05, 0.01), { color: scale(c, 0.6), z: 0.62, glow: dim(c, 0.35) }); } }
  for (const s of [-0.11, 0.11]) b.fill(bar(s, -0.03, s, 0.06, 0.03), metal(DARK, 0.75, { edge: 0.025, round: true }));
}, { color: 'light', r: 2.6, power: 0.5 });
add('scrubber', 1.1, [2, 1], 1, (b, _p, l, q) => { slab(b, l, 0, -0.02, 1.94, 0.82, 1.05); for (const x of [-0.56, 0.16]) { b.fill(disc(x, -0.02, 0.31), metal(DARK, 0.98, { cut: true })); for (let i = 0; i < 6; i++) { const a = i * 1.047 + q(1); b.fill(bar(x, -0.02, x + Math.cos(a) * 0.27, -0.02 + Math.sin(a) * 0.27, 0.05, 0.03), metal(STEEL, 1, { edge: 0.03 })); } b.fill(ring(x, -0.02, 0.31, 0.025), metal(l.tint, 1.09)); } b.fill(rect(0.72, -0.02, 0.26, 0.6, 0.03), { color: rgb('#3f7d58'), z: 1.1, mat: ribbed(0.1, true), glow: [0.03, 0.14, 0.06] }); lampDot(b, 0.72, 0.33, GREEN, 1.12, 0.03); });
add('monitor', 0.45, [1, 1], 0.7, (b, _p, l) => { for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.78; b.fill(bar(0, 0, Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.025), metal(DARK, 0.1)); } b.fill(rect(0, 0, 0.46, 0.34, 0.04), metal(WHITE, 0.9)); b.fill(rect(0, 0.02, 0.38, 0.22, 0.02), { color: scale(GREEN, 0.45), z: 0.92, glow: dim(GREEN, 0.34), mat: screen(0.5) }); b.fill(disc(0.2, -0.28, 0.07), { color: GLASS, z: 1.2, edge: 0.03, round: true, shine: 1 }); b.fill(bar(0.2, -0.28, 0.2, -0.1, 0.012), metal(l.metal, 1.1)); });
add('cabinet', 0.65, [1, 1], 1.1, (b, _p, l, q) => { slab(b, l, 0, -0.1, 0.94, 0.56, 1.1, { color: blend(shell(l), WHITE, 0.5) }); b.fill(rect(0, -0.06, 0.8, 0.36, 0.02), { color: rgb('#27343a'), z: 1.02, cut: true }); for (let i = 0; i < 10; i++) b.fill(rect(-0.32 + (i % 5) * 0.16, i < 5 ? -0.15 : 0.02, 0.09, 0.1, 0.03), { color: [WHITE, CYAN, AMBER, GREEN, RED][Math.floor(q(i) * 5)], z: 1.08, edge: 0.03, round: true, shine: 0.8 }); b.fill(rect(0, -0.06, 0.8, 0.36), { color: GLASS, z: 1.12, a: 0.22, shine: 1 }); });
add('labbench', 1.05, [2, 1], 0.6, (b, _p, l, q) => { slab(b, l, 0, 0, 1.96, 0.78, 0.58, { color: blend(shell(l), WHITE, 0.5) }); b.fill(rect(0, 0.04, 1.86, 0.62, 0.02), { color: rgb('#2f363c'), z: 0.585, shine: 0.5, mat: rubber }); b.fill(rect(-0.62, -0.04, 0.34, 0.36, 0.05), metal(WHITE, 0.86)); b.fill(disc(-0.62, 0.02, 0.09), { color: BLACK, z: 0.9, shine: 1 }); for (let i = 0; i < 6; i++) { const c = [GREEN, CYAN, AMBER, RED, rgb('#b68aff')][Math.floor(q(i) * 5)]; b.fill(disc(-0.16 + i * 0.13, -0.16 + q(i + 9) * 0.08, 0.045), { color: scale(c, 0.75), z: 0.78, edge: 0.03, round: true, shine: 1, glow: dim(c, 0.12) }); } b.fill(rect(0.7, 0.02, 0.34, 0.24, 0.02), { color: scale(l.light, 0.45), z: 0.62, glow: dim(l.light, 0.28), mat: screen(q(30)) }); b.fill(rect(0.12, 0.16, 0.24, 0.17), { color: PAPER, z: 0.59 }); });

/* ---------------------------------------------------------------- Grown, not built */

// ---------------------------------------------------------------- and from long before any of it

add('woodtop', 1.05, [2, 1], 0.6, (b, _p, l, q) => {
  // A plank counter with a bowl of water, a board, and a knife
  b.fill(rect(0, 0, 1.96, 0.76, 0.02), { color: scale(l.wood, 0.95), second: scale(l.wood, 0.5), z: 0.55, edge: 0.03, mat: (u, v, d, s, o) => planks(0.22)(v, u, d, s, o) });
  b.fill(disc(-0.55, -0.02, 0.25), { color: rgb('#9a6a48'), z: 0.68, edge: 0.05, round: true, mat: concrete });
  b.fill(disc(-0.55, -0.02, 0.19), q(1) > 0.4 ? { color: rgb('#5f8d99'), z: 0.63, cut: true, shine: 0.9 } : { color: rgb('#6d7f3c'), z: 0.64, cut: true, mat: leaves(12) });
  b.fill(rect(0.3, 0.02, 0.46, 0.34, 0.03), { color: scale(l.wood, 1.35), second: l.wood, z: 0.6, edge: 0.02, mat: wood });
  b.fill(oval(0.24, 0.02, 0.14, 0.08), { color: rgb('#b9793e'), z: 0.68, edge: 0.07, round: true, mat: earth });
  b.fill(bar(0.42, 0.12, 0.5, -0.12, 0.018), { color: STEEL, z: 0.63, shine: 0.8 });
  b.fill(disc(0.8, -0.16, 0.12), { color: scale(l.tint, 0.7), z: 0.8, edge: 0.08, round: true, mat: concrete });
});
add('clayoven', 0.6, [1, 1], 0.7, (b, p) => {
  b.fill(rough(rect(0, 0, 0.96, 0.92, 0.12), 0.03, 0.2, p.seed), { color: rgb('#a5674a'), second: rgb('#5d3626'), z: 0.55, edge: 0.06, mat: tiled(0.24, 0.12) });
  b.fill(ring(0, -0.08, 0.27, 0.06), { color: rgb('#8a5038'), z: 0.66, edge: 0.05, round: true, mat: earth });
  b.fill(disc(0, -0.08, 0.23), { color: HOT, z: 0.4, cut: true, glow: dim(HOT, 0.8) });
  b.fill(disc(0, -0.08, 0.2), metal(DARK, 0.72, { edge: 0.05, round: true })); b.fill(disc(0, -0.08, 0.15), { color: rgb('#7c4a22'), z: 0.68, cut: true, shine: 0.5 });
  b.fill(rect(0, 0.42, 0.34, 0.12, 0.03), { color: HOT, z: 0.3, cut: true, glow: dim(HOT, 0.9) });
}, { color: rgb('#ff9a45'), r: 3, power: 0.7 });

const hide = (l: Look, k = 1): RGB => scale(blend(l.flesh, blend(l.metal, l.tint, 0.3), 0.55), k);
add('cocoon', 1.1, [1, 2], 0.5, (b, p, l) => { b.fill(rough(oval(0, 0, 0.48, 0.97), 0.03, 0.25, p.seed), { color: hide(l, 0.8), second: scale(l.flesh, 1.3), z: 0.62, edge: 0.3, round: true, mat: flesh }); b.fill(oval(0, 0.02, 0.31, 0.76), { color: hide(l, 0.45), z: 0.36, cut: true, edge: 0.1, mat: flesh }); b.fill(oval(0, 0.08, 0.27, 0.66), { color: scale(blend(l.flesh, CREAM, 0.45), 1), z: 0.44, edge: 0.16, round: true, mat: cloth }); b.fill(oval(0, -0.5, 0.2, 0.13), { color: CREAM, z: 0.5, edge: 0.1, round: true, mat: cloth }); });
add('bud', 0.42, [1, 1], 0, (b, p, l) => { b.fill(rough(disc(0, 0, 0.29), 0.03, 0.15, p.seed), { color: hide(l, 0.9), second: l.flesh, z: 0.34, edge: 0.16, round: true, mat: flesh }); b.fill(disc(0, -0.02, 0.16), { color: scale(blend(l.flesh, CREAM, 0.3), 1), z: 0.3, cut: true, edge: 0.08, round: true, mat: cloth }); });
add('shelltable', 1, [2, 1], 0.5, (b, p, l) => { b.fill(rough(oval(0, 0, 0.94, 0.42), 0.02, 0.4, p.seed), { color: blend(BRASS, CREAM, 0.55), second: hide(l), z: 0.5, edge: 0.1, round: true, shine: 0.6, mat: (u, v, _d, _s, o) => { const r = Math.hypot(u * 0.5, v) * 16; o.m = 0.9 + Math.sin(r) * 0.07; o.t = Math.sin(r) > 0.8 ? 0.35 : 0; } }); });
add('nervebank', 0.95, [2, 1], 0.6, (b, p, l, q) => { b.fill(rough(rect(0, -0.06, 1.86, 0.66, 0.28), 0.04, 0.3, p.seed), { color: hide(l, 0.75), second: scale(l.flesh, 1.3), z: 0.66, edge: 0.18, round: true, mat: flesh }); for (let i = 0; i < 12; i++) { const x = -0.74 + (i % 6) * 0.3 + q(i) * 0.06, y = i < 6 ? -0.18 : 0.06, c = q(i + 20) > 0.75 ? AMBER : l.light; b.fill(disc(x, y, 0.07 + q(i + 9) * 0.045), { color: scale(c, 0.7), z: 0.78, edge: 0.07, round: true, shine: 1, glow: dim(c, 0.4) }); } for (let i = 0; i < 5; i++) b.fill(bar(-0.6 + i * 0.3, 0.05, -0.6 + i * 0.3 + (q(i + 40) - 0.5) * 0.2, 0.3, 0.02), { color: scale(l.flesh, 1.4), z: 0.6, edge: 0.02, round: true }); }, { color: 'light', r: 2.6, power: 0.5 });
add('gland', 0.55, [1, 1], 1, (b, p, l) => { b.fill(rough(rect(0, 0, 0.84, 0.72, 0.28), 0.03, 0.2, p.seed), { color: hide(l, 0.85), second: scale(l.flesh, 1.2), z: 1.1, edge: 0.24, round: true, mat: flesh }); b.fill(oval(0, 0.1, 0.05, 0.22), { color: hide(l, 0.35), z: 1.02, cut: true }); });
add('cyst', 0.6, [1, 1], 0.8, (b, p, l) => { b.fill(rough(disc(0, 0, 0.42), 0.04, 0.2, p.seed), { color: blend(hide(l), AMBER, 0.25), second: l.flesh, z: 0.8, edge: 0.36, round: true, shine: 0.6, mat: flesh }); b.fill(disc(-0.08, -0.08, 0.13), { color: AMBER, z: 0.84, edge: 0.12, round: true, a: 0.6, glow: [0.16, 0.09, 0.02] }); });
add('comb', 1.05, [2, 1], 1.1, (b, p, l, q) => { b.fill(rough(rect(0, 0, 1.9, 0.6, 0.12), 0.03, 0.3, p.seed), { color: hide(l, 0.9), second: l.flesh, z: 1.1, edge: 0.08, round: true, mat: flesh }); for (let i = 0; i < 14; i++) { const x = -0.78 + (i % 7) * 0.26 + (i < 7 ? 0 : 0.13), y = i < 7 ? -0.12 : 0.11, full = q(i) > 0.35; if (x > 0.86) continue; b.fill(disc(x, y, 0.1), { color: full ? scale(AMBER, 0.75) : hide(l, 0.35), z: full ? 1.13 : 0.95, cut: !full, edge: 0.05, round: true, shine: 0.7 }); } });
type Swap = Record<string, string>;
/** What takes the place of household furniture aboard. All of a size with what it stands in for. */
export const FITTED: Swap = {
  bed: 'cot', bunk: 'berth', table: 'messtable', roundtable: 'pedestal', chair: 'seat', bench: 'metalbench', pew: 'benchrow', sofa: 'couch', desk: 'workdesk', books: 'datarack', barcounter: 'barunit', bottles: 'dispenser', workbench: 'toolbench',
  plant: 'growtube', brazier: 'lumen', woodcrate: 'crate', campfire: 'lumen', haystack: 'barrels', woodpile: 'pipes', log: 'metalbench', jar: 'barrel',
};
export const GROWN: Swap = {
  ...FITTED, bed: 'cocoon', bunk: 'cocoon', table: 'shelltable', chair: 'bud', stool: 'bud', console: 'nervebank', helm: 'nervebank', desk: 'nervebank', workbench: 'shelltable', locker: 'gland', cabinet: 'gland', crate: 'cyst', woodcrate: 'cyst', shelf: 'comb', books: 'comb', bottles: 'comb',
};
