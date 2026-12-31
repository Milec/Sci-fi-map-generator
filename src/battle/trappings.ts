import { add, AMBER, BLACK, BONE, BRASS, CREAM, CYAN, DARK, dim, GREEN, metal, PAPER, RED, STEEL, WHITE, YELLOW } from './assets';
import { cloth, glass, painted, plated, screen, steel } from './materials';
import { bar, blend, disc, poly, rect, rgb, ring, rough, scale } from './tile';

/** What banks, embassies, markets, and border posts put out to be seen: flags, safes, glass cases, and barriers. */

/** Cloth on a pole, blown to one side */
add('flag', 1.3, [1, 1], 0, (b, p, l, q) => {
  const c = p.tint ?? l.tint, wave = q(1) * 2;
  b.fill(disc(0, 0, 0.2), metal(scale(l.stone, 0.9), 0.14, { edge: 0.06 }));
  b.fill(poly([[0, -0.06], [0.42, -0.16], [0.84, -0.06], [1.24, -0.14], [1.24, 0.42], [0.84, 0.5], [0.42, 0.4], [0, 0.5]], 0.02), {
    color: c, second: blend(c, WHITE, 0.75), z: 2.3, edge: 0.05, drop: 0.1,
    mat: (u, v, d, s, o) => { cloth(u, v, d, s, o); o.m *= 0.88 + Math.sin(u * 7 + wave) * 0.22; o.bump = Math.sin(u * 7 + wave) * 0.05; o.t = Math.abs(v - 0.17 + Math.sin(u * 7.5) * 0.04) < 0.055 ? 0.9 : 0; },
  });
  b.fill(disc(0, 0, 0.055), { color: BRASS, z: 2.5, edge: 0.05, round: true, shine: 0.9 });
});
/** Cloth hung flat against a wall, over the street */
add('pennant', 0.7, [1, 1], 0, (b, p, l, q) => {
  const c = p.tint ?? l.tint;
  b.fill(bar(-0.42, -0.42, 0.42, -0.42, 0.03), metal(BRASS, 1.9, { edge: 0.03, shine: 0.7 }));
  b.fill(poly([[-0.36, -0.42], [0.36, -0.42], [0.36, -0.04], [0, 0.12], [-0.36, -0.04]], 0.01), { color: c, second: blend(c, CREAM, 0.8), z: 1.75, edge: 0.05, mat: (u, v, d, s, o) => { cloth(u, v, d, s, o); o.m *= 0.9 + Math.sin(u * 16 + q(1) * 6) * 0.1; o.t = Math.hypot(u, v + 0.2) < 0.1 || Math.abs(d + 0.05) < 0.014 ? 0.9 : 0; } });
});
/** A line of lamps from one side of the street to the other */
add('festoon', 2.2, [1, 4], 0, (b, p, _l, q) => {
  const h = p.h ?? 4, c = p.tint ?? AMBER, sag = (v: number) => 0.32 * (1 - ((v * 2) / h) ** 2), n = Math.max(3, Math.round(h / 0.62));
  for (let i = 0; i < 8; i++) { const v = -h / 2 + (i * h) / 8, w = v + h / 8; b.fill(bar(sag(v), v, sag(w), w, 0.014), { color: BLACK, z: 2.15 }); }
  for (let i = 0; i < n; i++) {
    const v = -h / 2 + ((i + 0.5) * h) / n, x = sag(v), k = [c, blend(c, CREAM, 0.6), blend(c, RED, 0.35)][Math.floor(q(i) * 3)];
    b.fill(disc(x, v, 0.12), { color: scale(k, 1.05), z: 2.12, edge: 0.11, round: true, glow: dim(k, 0.55) });
    b.fill(rect(x, v, 0.05, 0.05), { color: BRASS, z: 2.2 });
  }
}, { color: 'own', r: 4.2, power: 0.55 });
/** A door as thick as an arm, with a wheel on it */
add('safe', 0.65, [1, 1], 1.2, (b, p, l) => {
  const c = p.tint ?? blend(l.metal, DARK, 0.45);
  b.fill(rect(0, -0.06, 0.94, 0.8, 0.05), metal(c, 1.25, { mat: plated(0.3) }));
  b.fill(rect(0, -0.06, 0.74, 0.6, 0.03), metal(scale(c, 1.25), 1.29, { edge: 0.03 }));
  b.fill(rect(0, 0.36, 0.8, 0.09, 0.02), metal(scale(c, 1.5), 1.1, { shine: 0.5 }));
  b.fill(ring(0, 0.42, 0.13, 0.025), metal(BRASS, 1.18, { shine: 0.9, mat: steel }));
  for (const a of [0.5, 2.6, 4.7]) b.fill(bar(0, 0.42, Math.cos(a) * 0.13, 0.42 + Math.sin(a) * 0.13, 0.015), metal(BRASS, 1.2));
  b.fill(rect(0.3, -0.3, 0.07, 0.05), { color: GREEN, z: 1.31, glow: dim(GREEN, 0.7) });
});
/** A counter with a pane of glass between those who have money and those who want it */
add('teller', 1.05, [2, 1], 0.9, (b, _p, l, q) => {
  b.fill(rect(0, 0.04, 1.98, 0.66, 0.03), metal(blend(l.metal, DARK, 0.3), 0.62, { mat: painted }));
  b.fill(rect(0, 0.04, 1.9, 0.56, 0.02), { color: blend(l.stone, WHITE, 0.35), z: 0.65, edge: 0.02, shine: 0.6 });
  b.fill(rect(0, 0.14, 1.94, 0.05), { color: scale(CYAN, 0.55), z: 1.25, mat: glass, shine: 1, a: 0.75 });
  for (const x of [-0.97, 0, 0.97]) b.fill(rect(x, 0.14, 0.06, 0.1, 0.01), metal(BRASS, 1.3, { shine: 0.8 }));
  for (const x of [-0.5, 0.48]) {
    b.fill(rect(x, 0.22, 0.3, 0.1, 0.02), { color: DARK, z: 0.6, cut: true });
    b.fill(rect(x - 0.12, -0.1, 0.34, 0.2, 0.02), { color: scale(l.light, 0.5), z: 0.75, glow: dim(l.light, 0.4), mat: screen(0.3) });
    if (q(x * 3 + 5) > 0.3) b.fill(rect(x + 0.2, -0.08, 0.16, 0.22), { color: PAPER, z: 0.67 });
  }
});
/** Something worth money, under glass and lit from below */
add('showcase', 1.05, [2, 1], 0.7, (b, p, l, q) => {
  const what = Math.floor(q(3) * 3);
  b.fill(rect(0, 0, 1.94, 0.86, 0.05), metal(blend(l.metal, DARK, 0.5), 0.7));
  b.fill(rect(0, 0, 1.74, 0.66, 0.02), { color: scale(p.tint ?? l.tint, 0.4), z: 0.72, mat: cloth, glow: dim(l.light, 0.12) });
  for (let i = 0; i < 3; i++) {
    const x = -0.55 + i * 0.55;
    if (what === 0) { b.fill(bar(x - 0.16, 0.05, x + 0.17, -0.03, 0.05, 0.025), metal(DARK, 0.82, { edge: 0.03, shine: 0.6 })); b.fill(bar(x - 0.12, 0.05, x - 0.15, 0.17, 0.035), metal(scale(l.metal, 0.6), 0.8)); b.fill(disc(x + 0.02, 0, 0.025), { color: CYAN, z: 0.86, glow: dim(CYAN, 0.8) }); }
    else if (what === 1) b.fill(poly([[x - 0.12, 0.06], [x - 0.02, -0.15], [x + 0.12, -0.05], [x + 0.08, 0.13]], 0.02), { color: [rgb('#7ad0c0'), rgb('#c994e8'), rgb('#e8c46a')][i], z: 0.95, edge: 0.12, shine: 1, mat: glass, glow: [0.1, 0.12, 0.12] });
    else { b.fill(disc(x, 0, 0.14), { color: [BRASS, BONE, scale(RED, 0.9)][i], z: 0.95, edge: 0.13, round: true, shine: 0.6 }); b.fill(disc(x, 0, 0.06), { color: DARK, z: 0.9, cut: true }); }
  }
  b.fill(rect(0, 0, 1.8, 0.72, 0.02), { color: WHITE, z: 1.02, a: 0.09, shine: 1, mat: glass });
}, { color: 'light', r: 2.2, power: 0.35 });
/** A pole across the road, striped, with a weight at the near end */
add('boom', 2.4, [4, 1], 0, (b, p, _l) => {
  const w = p.w ?? 4;
  b.fill(rect(-w / 2 + 0.2, 0, 0.5, 0.5, 0.05), metal(scale(YELLOW, 0.85), 1.1, { mat: plated(0.4) }));
  b.fill(rect(0.1, 0, w - 0.4, 0.13, 0.05), { color: WHITE, second: RED, z: 1.3, edge: 0.05, mat: (u, _v, _d, _s, o) => { const f = u / 0.8; o.t = f - Math.floor(f) > 0.5 ? 1 : 0; } });
  b.fill(disc(-w / 2 + 0.2, 0, 0.09), { color: RED, z: 1.42, glow: dim(RED, 1.3) });
  b.fill(rect(w / 2 - 0.12, 0, 0.16, 0.24, 0.02), metal(STEEL, 1.05));
}, { color: rgb('#ff6a55'), r: 2.6, power: 0.5 });
/** Other people's things, in the order they were thrown down */
add('loot', 1.15, [2, 2], 0.7, (b, p, l, q) => {
  b.fill(rough(disc(0, 0.05, 0.85), 0.1, 0.4, p.seed), { color: scale(l.metal, 0.35), z: 0.08, a: 0.6 });
  const at = (i: number): [number, number] => [(q(i) - 0.5) * 1.15, (q(i + 9) - 0.5) * 1.1];
  for (let i = 0; i < 4; i++) { const [x, y] = at(i); const a = (q(i + 4) - 0.5) * 1.2, r = 0.23 + q(i + 20) * 0.1; b.fill(bar(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.17), metal([scale(l.metal, 0.8), rgb('#6f7a4d'), rgb('#8a5a3c'), scale(l.tint, 0.8)][i], 0.4 + i * 0.13, { mat: plated(0.25) })); }
  for (let i = 0; i < 4; i++) { const [x, y] = at(i + 30); b.fill(rough(disc(x, y, 0.2), 0.05, 0.2, p.seed + i), { color: scale(rgb('#a5946c'), 0.8 + q(i + 50) * 0.4), z: 0.6, edge: 0.19, round: true, mat: cloth }); }
  for (let i = 0; i < 16; i++) { const [x, y] = at(i + 60); b.fill(disc(x * 1.2, y * 1.2, 0.03 + q(i + 80) * 0.02), { color: i % 3 ? BRASS : CYAN, z: 0.72, edge: 0.03, shine: 1 }); }
});
