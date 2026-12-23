/**
 * Just enough of a canvas context to turn the atlas drawing code into SVG, so that the exported map
 * is the same picture as the one on screen.
 */
export class SvgCanvas {
  readonly out: string[] = [];
  fillStyle = '#000000';
  strokeStyle = '#000000';
  lineWidth = 1;
  lineJoin = 'miter';
  lineCap = 'butt';
  font = '10px sans-serif';
  textAlign = 'left';
  textBaseline = 'alphabetic';
  private d: string[] = [];
  private stack: Partial<SvgCanvas>[] = [];

  save() {
    const { fillStyle, strokeStyle, lineWidth, lineJoin, lineCap, font, textAlign, textBaseline } = this;
    this.stack.push({ fillStyle, strokeStyle, lineWidth, lineJoin, lineCap, font, textAlign, textBaseline });
  }
  restore() {
    Object.assign(this, this.stack.pop());
  }
  beginPath() {
    this.d = [];
  }
  moveTo(x: number, y: number) {
    this.d.push(`M${n(x)} ${n(y)}`);
  }
  lineTo(x: number, y: number) {
    this.d.push(`L${n(x)} ${n(y)}`);
  }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) {
    this.d.push(`C${n(a)} ${n(b)} ${n(c)} ${n(d)} ${n(x)} ${n(y)}`);
  }
  closePath() {
    this.d.push('Z');
  }
  rect(x: number, y: number, w: number, h: number) {
    this.d.push(`M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`);
  }
  /** Full circles only, which is all the atlas draws */
  arc(x: number, y: number, r: number) {
    this.d.push(`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`);
  }
  fill(rule: 'nonzero' | 'evenodd' = 'nonzero') {
    this.out.push(`<path d="${this.d.join('')}" ${paint('fill', this.fillStyle)}${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`);
  }
  stroke() {
    this.out.push(`<path d="${this.d.join('')}" fill="none" ${this.pen()}/>`);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${paint('fill', this.fillStyle)}/>`);
  }
  measureText(text: string) {
    // Nothing to measure with outside a browser; half an em suits the narrow faces used here
    return { width: text.length * this.face().size * 0.54 };
  }
  fillText(text: string, x: number, y: number) {
    this.text(text, x, y, paint('fill', this.fillStyle));
  }
  strokeText(text: string, x: number, y: number) {
    this.text(text, x, y, `fill="none" ${this.pen()}`);
  }

  private face() {
    const [, weight = '400', size = '10', family = 'sans-serif'] = /^(\d+)?\s*([\d.]+)px (.*)$/.exec(this.font) ?? [];
    return { weight, size: Number(size), family };
  }
  private pen() {
    return `${paint('stroke', this.strokeStyle)} stroke-width="${n(this.lineWidth)}" stroke-linejoin="${this.lineJoin}" stroke-linecap="${this.lineCap}"`;
  }
  private text(text: string, x: number, y: number, style: string) {
    const { weight, size, family } = this.face();
    const anchor = this.textAlign === 'center' ? 'middle' : 'start';
    // Baseline keywords are ignored by several vector editors, so the shift is worked out here
    const drop = this.textBaseline === 'middle' ? size * 0.35 : 0;
    this.out.push(
      `<text x="${n(x)}" y="${n(y + drop)}" text-anchor="${anchor}" font-weight="${weight}" font-size="${n(size)}" font-family="${esc(family)}" ${style}>${esc(text)}</text>`
    );
  }
}

const n = (v: number) => String(Math.round(v * 10) / 10);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Colours with opacity written the old way, which every SVG reader understands. */
function paint(kind: 'fill' | 'stroke', color: string): string {
  const hex = /^(#[0-9a-f]{6})([0-9a-f]{2})$/i.exec(color);
  if (hex) return `${kind}="${hex[1]}" ${kind}-opacity="${(parseInt(hex[2], 16) / 255).toFixed(2)}"`;
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  if (rgba) return `${kind}="rgb(${rgba[1]},${rgba[2]},${rgba[3]})" ${kind}-opacity="${rgba[4]}"`;
  return `${kind}="${esc(color)}"`;
}
