/// <reference types="vite/client" />
import exo2 from '@fontsource-variable/exo-2/files/exo-2-latin-wght-normal.woff2?inline';

/**
 * The app's own typeface, carried in the bundle so that maps look the same on every device. The CSS,
 * the canvas, and exported SVG files all use this one copy.
 */
const FAMILY = 'Exo 2';

/** Resolves once text can be drawn in the font. Never rejects: fallback fonts still work. */
export const fontReady: Promise<void> =
  typeof FontFace === 'undefined'
    ? Promise.resolve()
    : new FontFace(FAMILY, `url(${exo2})`, { weight: '100 900' })
        .load()
        .then((face) => void document.fonts.add(face))
        .catch(() => undefined);

/** Style element for an SVG file, which cannot rely on the reader having the font. */
export const svgFontStyle = (stack: string): string =>
  stack.includes(FAMILY)
    ? `<style>@font-face{font-family:"${FAMILY}";src:url(${exo2}) format("woff2");font-weight:100 900}</style>`
    : '';
