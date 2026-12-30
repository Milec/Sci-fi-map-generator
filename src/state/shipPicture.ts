import type { PartyShip } from '../types/galaxy';
import { FINE, hasPicture, keepPicture, packBits, pictureOf, type Picture } from '../battle/own';
import { guessColumns, readVtt, shipId, type Trimmed, type VttMap } from '../battle/ownPlan';

/** Turns files into ships, and ships back into pictures to paint from. Everything happens in this browser. */

const LARGEST = 80_000_000;
/** Kept small enough to be saved with the galaxy, and held in memory by every painter at once */
const DOTS = 5_000_000;

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('This picture could not be read.')); i.src = src; });
const paper = (w: number, h: number) => { const c = document.createElement('canvas'); [c.width, c.height] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))]; const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.imageSmoothingQuality = 'high'; return ctx; };
const pixels = (ctx: CanvasRenderingContext2D): Picture => { const { width: w, height: h } = ctx.canvas; return { w, h, data: ctx.getImageData(0, 0, w, h).data }; };

/** A file that was opened, before anybody has said what in it is the ship. */
export interface Draft { name: string; image: HTMLImageElement; columns: number; vtt: VttMap | null; /** It has a transparent background */ clear: boolean }

export async function openShipFile(file: File): Promise<Draft> {
  if (file.size > LARGEST) throw new Error('This file is too large. The limit is 80 MB.');
  const name = file.name.replace(/\.[^.]+$/, ''), title = name.replace(/\d{1,3}\s?[x×]\s?\d{1,3}/gi, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'The ship';
  const picture = /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
  if (!picture && !/\.(dd2vtt|uvtt|df2vtt|json)$/i.test(file.name)) throw new Error('Choose a PNG, JPEG, or WebP picture, or a Universal VTT file.');
  let image: HTMLImageElement, vtt: VttMap | null = null;
  if (picture) { const url = URL.createObjectURL(file); try { image = await load(url); await image.decode?.().catch(() => {}); } finally { setTimeout(() => URL.revokeObjectURL(url), 60_000); } }
  else { vtt = readVtt(await file.text()); image = await load(vtt.picture); }
  if (image.naturalWidth < 60 || image.naturalHeight < 60) throw new Error('This picture is too small to be a battle map.');
  const k = Math.min(1, 300 / Math.max(image.naturalWidth, image.naturalHeight)), ctx = paper(image.naturalWidth * k, image.naturalHeight * k);
  ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const small = pixels(ctx);
  let empty = 0;
  for (let i = 3; i < small.data.length; i += 4) if (small.data[i] < 40) empty++;
  return { name: title.slice(0, 80), image, columns: vtt ? vtt.w : guessColumns(name, image.naturalWidth, image.naturalHeight), vtt, clear: empty > small.w * small.h * 0.03 };
}

/** Where the grid lies on the picture: squares across, and how far the first line is from the left and the top, in squares. */
export interface Grid { columns: number; right: number; down: number }
const spread = ({ image }: Draft, { columns, right, down }: Grid) => { const rows = (columns * image.naturalHeight) / image.naturalWidth, x = right ? 1 - right : 0, y = down ? 1 - down : 0; return { x, y, rows, w: Math.ceil(columns + x - 1e-3), h: Math.ceil(rows + y - 1e-3) }; };
/** The whole picture on its grid, small enough to work on quickly. */
export function onGrid(draft: Draft, grid: Grid): { w: number; h: number; unit: number; canvas: HTMLCanvasElement; picture: Picture } {
  const { x, y, rows, w, h } = spread(draft, grid), unit = Math.max(FINE, Math.min(draft.image.naturalWidth / grid.columns, 1000 / Math.max(w, h))), ctx = paper(w * unit, h * unit);
  ctx.drawImage(draft.image, x * unit, y * unit, grid.columns * unit, rows * unit);
  return { w, h, unit, canvas: ctx.canvas, picture: pixels(ctx) };
}

const hex = (v: number[]) => `#${v.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')).join('')}`;
/** The color of the ship along its sides, which is what its plating looks like. */
function plateOf(picture: Picture, w: number, h: number, part: Trimmed): string {
  const sum = [0, 0, 0], W = part.w * FINE, H = part.h * FINE, near = FINE;
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!part.outline[y * W + x] || (x >= near && y >= near && x < W - near && y < H - near && part.outline[y * W + x - near] && part.outline[y * W + x + near] && part.outline[(y - near) * W + x] && part.outline[(y + near) * W + x])) continue;
    const i = (Math.min(picture.h - 1, Math.floor(((y / FINE + part.y) / h) * picture.h)) * picture.w + Math.min(picture.w - 1, Math.floor(((x / FINE + part.x) / w) * picture.w))) * 4;
    if (picture.data[i + 3] < 128) continue;
    for (let c = 0; c < 3; c++) sum[c] += picture.data[i + c];
    n++;
  }
  // Wreckage in near black would not be seen on dark ground
  const at = sum.map((v) => v / Math.max(1, n)), top = Math.max(...at, 1);
  return n ? hex(at.map((v) => v * Math.max(1, 95 / top))) : '#8a93a0';
}

/** Cuts the ship out of its picture, ready to be saved with the party. */
export async function shipFrom(draft: Draft, grid: Grid, part: Trimmed, name: string, bow: PartyShip['bow']): Promise<PartyShip> {
  const { x, y, rows, w, h } = spread(draft, grid), whole = onGrid(draft, grid), unit = Math.min(140, draft.image.naturalWidth / grid.columns, Math.sqrt(DOTS / (part.w * part.h)), 4000 / Math.max(part.w, part.h));
  const ctx = paper(part.w * unit, part.h * unit), plate = plateOf(whole.picture, w, h, part);
  ctx.fillStyle = plate;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(draft.image, (x - part.x) * unit, (y - part.y) * unit, grid.columns * unit, rows * unit);
  let picture = ctx.canvas.toDataURL('image/webp', 0.88);
  if (!picture.startsWith('data:image/webp')) picture = ctx.canvas.toDataURL('image/jpeg', 0.88);
  const outline = packBits(part.outline), here = (a: number, b: number): [number, number] => [a + x - part.x, b + y - part.y], inside = (a: number, b: number) => a > -0.5 && b > -0.5 && a < part.w + 0.5 && b < part.h + 0.5;
  const walls = (draft.vtt?.walls ?? []).map((v) => ({ kind: v.kind, line: [...here(v.line[0], v.line[1]), ...here(v.line[2], v.line[3])].map((n) => Math.round(n * 1000) / 1000) as [number, number, number, number] })).filter((v) => inside((v.line[0] + v.line[2]) / 2, (v.line[1] + v.line[3]) / 2));
  const lights = (draft.vtt?.lights ?? []).map((l) => { const [a, b] = here(l.x, l.y); return { ...l, x: a, y: b }; }).filter((l) => inside(l.x, l.y));
  return { id: shipId(picture, `${outline}|${part.w}|${walls.length}`), name: name.trim().slice(0, 80) || 'The ship', w: part.w, h: part.h, bow, picture, outline, plate, walls, lights };
}

const sources = new Map<string, string>(), loading = new Map<string, Promise<void>>();
/** Says where the picture of a ship is, before a map with it is asked for. */
export const offerShip = (ship: PartyShip) => { sources.set(ship.id, ship.picture); };
/** The pixels of a ship, or nothing if its picture is not there or cannot be read: it is then painted in its color alone. */
export async function shipPixels(id: string): Promise<Picture | undefined> {
  const src = sources.get(id);
  if (!hasPicture(id) && src) {
    if (!loading.has(id)) loading.set(id, load(src).then((i) => { const ctx = paper(i.naturalWidth, i.naturalHeight); ctx.drawImage(i, 0, 0); keepPicture(id, pixels(ctx)); }).catch(() => {}).finally(() => loading.delete(id)));
    await loading.get(id);
  }
  return pictureOf(id);
}
