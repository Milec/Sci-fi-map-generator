/** Small helpers used all over the simulation and the screens. This file imports nothing. */

export const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** Capitalizes the first letter. */
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A share as a whole percentage. */
export const percent = (n: number) => (n > 0 && n < 0.01 ? '<1%' : `${Math.round(n * 100)}%`);
/** The same key for two nations or systems whichever comes first. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A number of people given in billions, such as 640M, 7.2B, or 9.38T. */
export const formatPeople = (billions: number): string =>
  billions >= 1000
    ? `${(billions / 1000).toFixed(2)}T`
    : billions >= 10
    ? `${Math.round(billions)}B`
    : billions >= 1 || billions <= 0
    ? `${Number(billions.toFixed(1))}B`
    : `${Math.max(1, Math.round(billions * 1000))}M`;
