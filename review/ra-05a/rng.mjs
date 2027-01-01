// Rootbound After - RA-05A seeded RNG.
// Mulberry32. Wall-clock time and unseeded RNG are forbidden.

export function seedToUint32(seed) {
  if (typeof seed === 'number' && Number.isInteger(seed) && Number.isSafeInteger(seed)) {
    return seed >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  throw new TypeError('seed must be a safe integer or a non-empty string');
}

export function nextRng(state) {
  if (typeof state !== 'number' || !Number.isInteger(state)) {
    throw new TypeError('rng state must be an integer');
  }
  let t = (state + 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const next = t >>> 0;
  return { state: next, value: ((next ^ (next >>> 14)) >>> 0) / 4294967296 };
}
