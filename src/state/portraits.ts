import { portraitUrl, type PortraitSpec } from '../render/portrait/sitter';

/** A portrait as a picture, `width` pixels across. Many of these take far less room in a file than the drawings do. */
async function pictureOf(spec: PortraitSpec, width: number): Promise<string | null> {
  try {
    const img = new Image(), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = img.width = width;
    canvas.height = img.height = Math.round(width * 1.1);
    img.src = portraitUrl(spec);
    await img.decode();
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

/** Turns many portraits into pictures, for a book. Those that fail are missing from the answer. */
export async function drawPortraits(list: { spec: PortraitSpec; width: number }[], onProgress: (n: number) => void, stop: AbortSignal): Promise<(string | null)[]> {
  const urls: (string | null)[] = [];
  for (const { spec, width } of list) {
    urls.push(await pictureOf(spec, width));
    onProgress(urls.length);
    // Leaves the page free to answer in between
    await new Promise((r) => setTimeout(r, 0));
    if (stop.aborted) throw new DOMException('Stopped', 'AbortError');
  }
  return urls;
}
