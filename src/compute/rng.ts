/**
 * Seeded pseudo-random numbers. Every random step in Likelihood-rat (data splits,
 * pair sampling, simulation, bootstrap) draws from an Rng created from a
 * recorded seed, so results are reproducible from the configuration alone.
 */
export interface Rng {
  /** Uniform on [0, 1). */
  next(): number;
  int(n: number): number;
  normal(mean?: number, sd?: number): number;
  gamma(shape: number, scale?: number): number;
  poisson(lambda: number): number;
  dirichlet(alpha: ArrayLike<number>): Float64Array;
  shuffle<T>(xs: T[]): T[];
}

/** mulberry32: small, fast, good enough for simulation and resampling (not cryptographic). */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare: number | null = null;
  const normal = (mean = 0, sd = 1) => {
    if (spare !== null) { const s = spare; spare = null; return mean + sd * s; }
    let u = 0, v = 0, s = 0;
    do { u = next() * 2 - 1; v = next() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const m = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * m;
    return mean + sd * u * m;
  };
  // Marsaglia & Tsang (2000); shape < 1 handled by the standard boost.
  const gamma = (shape: number, scale = 1): number => {
    if (shape <= 0) return 0;
    if (shape < 1) return gamma(shape + 1, scale) * Math.pow(next() || 1e-300, 1 / shape);
    const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x = 0, v = 0;
      do { x = normal(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = next();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v * scale;
      if (Math.log(u || 1e-300) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * scale;
    }
  };
  // Knuth for small means; for large means, a rounded normal approximation (documented in docs/limitations.md).
  const poisson = (lambda: number) => {
    if (lambda <= 0) return 0;
    if (lambda < 30) {
      const L = Math.exp(-lambda);
      let k = 0, p = 1;
      do { k++; p *= next(); } while (p > L);
      return k - 1;
    }
    return Math.max(0, Math.round(normal(lambda, Math.sqrt(lambda))));
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    normal,
    gamma,
    poisson,
    dirichlet(alpha) {
      const g = new Float64Array(alpha.length);
      let sum = 0;
      for (let i = 0; i < alpha.length; i++) { g[i] = gamma(alpha[i]); sum += g[i]; }
      for (let i = 0; i < g.length; i++) g[i] = sum > 0 ? g[i] / sum : 1 / g.length;
      return g;
    },
    shuffle(xs) {
      for (let i = xs.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [xs[i], xs[j]] = [xs[j], xs[i]];
      }
      return xs;
    },
  };
}
