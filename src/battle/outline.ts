export type Line = [x0: number, y0: number, x1: number, y1: number];

/** The line along which a field changes sign, with needless corners left out. */
export function outline(w: number, h: number, field: (x: number, y: number) => number, slack: number, longest = Infinity): Line[] {
  const N = 2, W = w * N, H = h * N, v = new Float32Array((W + 1) * (H + 1)), next = new Map<string, [number, number][]>(), key = (p: [number, number]) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) v[j * (W + 1) + i] = field(i / N, j / N) || 1e-6;
  const join = (a: [number, number], b: [number, number]) => { for (const [p, q] of [[a, b], [b, a]]) { const k = key(p), l = next.get(k); if (l) l.push(q); else next.set(k, [q]); } };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = v[j * (W + 1) + i], b = v[j * (W + 1) + i + 1], c = v[(j + 1) * (W + 1) + i + 1], d = v[(j + 1) * (W + 1) + i], hits: [number, number][] = [];
    if (a > 0 !== b > 0) hits.push([(i + a / (a - b)) / N, j / N]);
    if (b > 0 !== c > 0) hits.push([(i + 1) / N, (j + b / (b - c)) / N]);
    if (c > 0 !== d > 0) hits.push([(i + d / (d - c)) / N, (j + 1) / N]);
    if (d > 0 !== a > 0) hits.push([i / N, (j + a / (a - d)) / N]);
    for (let k = 0; k + 1 < hits.length; k += 2) join(hits[k], hits[k + 1]);
  }
  const used = new Set<string>(), out: Line[] = [];
  const follow = (start: string) => {
    const path = [start.split(',').map(Number) as [number, number]];
    let at = start;
    for (;;) {
      const to = next.get(at)!.find((q) => !used.has(`${at}|${key(q)}`));
      if (!to) break;
      const k = key(to);
      used.add(`${at}|${k}`).add(`${k}|${at}`);
      path.push(to);
      at = k;
    }
    return path;
  };
  const thin = (p: [number, number][]): [number, number][] => {
    if (p.length < 3) return p;
    const [ax, ay] = p[0], [bx, by] = p[p.length - 1], len = Math.hypot(bx - ax, by - ay);
    let far = 0, at = 0;
    for (let i = 1; i < p.length - 1; i++) { const d = len < 1e-6 ? Math.hypot(p[i][0] - ax, p[i][1] - ay) : Math.abs((bx - ax) * (p[i][1] - ay) - (by - ay) * (p[i][0] - ax)) / len; if (d > far) [far, at] = [d, i]; }
    return far > slack ? [...thin(p.slice(0, at + 1)).slice(0, -1), ...thin(p.slice(at))] : [p[0], p[p.length - 1]];
  };
  // Lines that end at the border first, then the closed ones
  for (const loose of [true, false]) for (const [k, l] of next) {
    if (loose && l.length !== 1) continue;
    const path = follow(k);
    if (path.length < 6) continue;
    const t = thin(path);
    for (let i = 0; i + 1 < t.length; i++) {
      const [ax, ay] = t[i], [bx, by] = t[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / longest));
      for (let m = 0; m < n; m++) out.push([ax + ((bx - ax) * m) / n, ay + ((by - ay) * m) / n, ax + ((bx - ax) * (m + 1)) / n, ay + ((by - ay) * (m + 1)) / n]);
    }
  }
  return out;
}
