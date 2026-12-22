// Small shared helpers.
export const N = 30; // the plot is N x N tiles, one tile = 1 world unit

export const tileCenter = (i) => i - N / 2 + 0.5;
export const toTile = (x) => Math.floor(x + N / 2);
export const inMap = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
export const idx = (i, j) => j * N + i;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length) % arr.length];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const chance = (p) => Math.random() < p;

export const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
