/** Packs a few files into a zip without compressing them, which pictures would not gain from anyway. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(files: { name: string; data: Uint8Array | string }[]): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder(), list = files.map((f) => ({ name: text.encode(f.name), data: typeof f.data === 'string' ? text.encode(f.data) : f.data })).map((f) => ({ ...f, crc: crc32(f.data), at: 0 }));
  const out = new Uint8Array(list.reduce((n, f) => n + 76 + f.name.length * 2 + f.data.length, 22)), view = new DataView(out.buffer);
  let at = 0;
  const put = (size: 2 | 4, ...values: number[]) => { for (const v of values) { if (size === 2) view.setUint16(at, v, true); else view.setUint32(at, v, true); at += size; } };
  const add = (b: Uint8Array) => { out.set(b, at); at += b.length; };
  // Names are UTF-8, nothing is compressed, and every file is dated 1 January 1980, so that equal maps make equal files
  const common = (f: (typeof list)[number]) => { put(2, 20, 0x0800, 0, 0, 0x21); put(4, f.crc, f.data.length, f.data.length); put(2, f.name.length, 0); };
  for (const f of list) { f.at = at; put(4, 0x04034b50); common(f); add(f.name); add(f.data); }
  const start = at;
  for (const f of list) { put(4, 0x02014b50); put(2, 20); common(f); put(2, 0, 0, 0); put(4, 0, f.at); add(f.name); }
  const size = at - start;
  put(4, 0x06054b50); put(2, 0, 0, list.length, list.length); put(4, size, start); put(2, 0);
  return out;
}
