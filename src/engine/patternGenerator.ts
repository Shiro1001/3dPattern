import type { GeneratedPatternMaps, StudioParams } from '../types/studio';

const TAU = Math.PI * 2;

function fract(x: number): number {
  return x - Math.floor(x);
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function smax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// Smooth analytical cross-section profile: roundness=0 -> flat beveled strip, roundness=1 -> semicircular dome
function strandProfile(dist: number, halfWidth: number, roundness: number): number {
  const hw = Math.max(0.04, halfWidth);
  if (dist >= hw) return 0;
  const t = dist / hw;
  // Exponent p transitions smoothly from 14 (flat beveled) to 2 (semicircular)
  const p = 2 + Math.pow(1 - clamp01(roundness), 2.1) * 14;
  const v = 1 - Math.pow(t, p);
  return v > 0 ? Math.pow(v, 0.52) : 0;
}

// Periodic deterministic hash for seamless procedural noise
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(x: number, y: number, px: number, py: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % px) + px) % px;
  const x1 = (x0 + 1) % px;
  const y0 = ((iy % py) + py) % py;
  const y1 = (y0 + 1) % py;

  const v00 = hash2(x0, y0, seed);
  const v10 = hash2(x1, y0, seed);
  const v01 = hash2(x0, y1, seed);
  const v11 = hash2(x1, y1, seed);

  const a = v00 + (v10 - v00) * ux;
  const b = v01 + (v11 - v01) * ux;
  return a + (b - a) * uy;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number,
  ridged = false
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let o = 0; o < octaves; o++) {
    let n = periodicValueNoise(u * px, v * py, px, py, seed + o * 97);
    if (ridged) {
      n = 1 - Math.abs(n * 2 - 1);
      n = n * n;
    }
    sum += n * amp;
    norm += amp;
    px *= 2;
    py *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

interface VoronoiResult {
  f1: number;
  f2: number;
  cellHash: number;
}

function periodicVoronoi(u: number, v: number, px: number, py: number, seed: number, jitter = 0.85): VoronoiResult {
  const gx = u * px;
  const gy = v * py;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;

  let f1 = 10;
  let f2 = 10;
  let cellHash = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ((ix + dx) % px + px) % px;
      const cy = ((iy + dy) % py + py) % py;
      const rx = 0.5 + (hash2(cx, cy, seed + 17) - 0.5) * jitter;
      const ry = 0.5 + (hash2(cx, cy, seed + 53) - 0.5) * jitter;
      const ddx = dx + rx - fx;
      const ddy = dy + ry - fy;
      const d = Math.hypot(ddx, ddy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellHash = hash2(cx, cy, seed + 131);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2, cellHash };
}

interface SampleOut {
  h: number;
  mix: number;
}

// Smooth woven cell evaluator for fabric & bamboo weave matrices
function evaluateWeaveMatrix(
  u: number,
  v: number,
  cols: number,
  rows: number,
  isWarpOver: (col: number, row: number) => number,
  params: StudioParams,
  options?: {
    houndstoothColors?: boolean;
    bambooGrain?: boolean;
    twistFactor?: number;
  }
): SampleOut {
  const gx = u * cols;
  const gy = v * rows;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  const fx = gx - cx;
  const fy = gy - cy;

  const halfW = clamp01(0.5 - params.gap * 0.65);

  // Warp runs vertically along Y (fixed col cx)
  const wCurr = isWarpOver(cx, cy);
  const wPrev = isWarpOver(cx, cy - 1);
  const wNext = isWarpOver(cx, cy + 1);
  let warpUndul: number;
  if (fy < 0.5) {
    const edgeVal = 0.5 * (wCurr + wPrev);
    const t = fy * 2; // 0 at boundary -> 1 at center
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t);
    warpUndul = edgeVal + (wCurr - edgeVal) * s;
  } else {
    const edgeVal = 0.5 * (wCurr + wNext);
    const t = (fy - 0.5) * 2; // 0 at center -> 1 at boundary
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t);
    warpUndul = wCurr + (edgeVal - wCurr) * s;
  }

  // Weft runs horizontally along X (fixed row cy)
  const fCurr = 1 - wCurr;
  const fPrev = 1 - isWarpOver(cx - 1, cy);
  const fNext = 1 - isWarpOver(cx + 1, cy);
  let weftUndul: number;
  if (fx < 0.5) {
    const edgeVal = 0.5 * (fCurr + fPrev);
    const t = fx * 2;
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t);
    weftUndul = edgeVal + (fCurr - edgeVal) * s;
  } else {
    const edgeVal = 0.5 * (fCurr + fNext);
    const t = (fx - 0.5) * 2;
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t);
    weftUndul = fCurr + (edgeVal - fCurr) * s;
  }

  const dx = Math.abs(fx - 0.5);
  const dy = Math.abs(fy - 0.5);

  const warpProf = strandProfile(dx, halfW, params.roundness);
  const weftProf = strandProfile(dy, halfW, params.roundness);

  const twist = options?.twistFactor ?? (options?.bambooGrain ? 0.0 : 0.75);
  const freq = params.fiberFrequency;
  const ti = params.threadIntensity;

  const warpPhase = (fx - 0.5) * freq * Math.PI + gy * twist * Math.PI;
  const weftPhase = (fy - 0.5) * freq * Math.PI + gx * twist * Math.PI;

  const warpFiber = options?.bambooGrain
    ? (0.5 + 0.5 * Math.sin(warpPhase * 1.8) * Math.cos(warpPhase * 0.7 + ((cx & 7) * 1.1)))
    : 0.5 + 0.5 * Math.sin(warpPhase * 2);
  const weftFiber = options?.bambooGrain
    ? (0.5 + 0.5 * Math.sin(weftPhase * 1.8) * Math.cos(weftPhase * 0.7 + ((cy & 7) * 1.3)))
    : 0.5 + 0.5 * Math.sin(weftPhase * 2);

  const warpZ =
    warpProf *
    (0.24 + 0.64 * warpUndul) *
    (1 - ti * 0.22 + ti * 0.22 * warpFiber);
  const weftZ =
    weftProf *
    (0.24 + 0.64 * weftUndul) *
    (1 - ti * 0.22 + ti * 0.22 * weftFiber);

  const h = clamp01(smax(warpZ, weftZ, 0.035));

  let mix: number;
  const warpWins = smoothstep(-0.04, 0.04, warpZ - weftZ);
  if (options?.houndstoothColors) {
    const warpColA = (((cx % 4) + 4) % 4) < 2 ? 0 : 1;
    const weftColA = (((cy % 4) + 4) % 4) < 2 ? 0 : 1;
    mix = weftColA * (1 - warpWins) + warpColA * warpWins;
  } else {
    mix = warpWins;
  }

  return { h, mix };
}

function sampleSubPattern(u: number, v: number, params: StudioParams): SampleOut {
  const id = params.subPattern;
  const gap = params.gap;
  const rnd = params.roundness;
  const ti = params.threadIntensity;
  const freq = params.fiberFrequency;
  const seed = params.seed;

  // ===================== 1. FABRIC =====================
  if (id === 'fabric_plain') {
    return evaluateWeaveMatrix(u, v, 2, 2, (c, r) => ((c + r) & 1) === 0 ? 1 : 0, params);
  }
  if (id === 'fabric_twill') {
    return evaluateWeaveMatrix(
      u,
      v,
      4,
      4,
      (c, r) => ((((c + r) % 4) + 4) % 4) < 2 ? 1 : 0,
      params
    );
  }
  if (id === 'fabric_houndstooth') {
    return evaluateWeaveMatrix(
      u,
      v,
      4,
      4,
      (c, r) => ((((c + r) % 4) + 4) % 4) < 2 ? 1 : 0,
      params,
      { houndstoothColors: true }
    );
  }
  if (id === 'fabric_herringbone') {
    return evaluateWeaveMatrix(
      u,
      v,
      8,
      4,
      (c, r) => {
        const cm = ((c % 8) + 8) % 8;
        const phase = cm < 4 ? cm + r : 7 - cm + r + 2;
        return (((phase % 4) + 4) % 4) < 2 ? 1 : 0;
      },
      params
    );
  }
  if (id === 'fabric_basket') {
    return evaluateWeaveMatrix(
      u,
      v,
      4,
      4,
      (c, r) => {
        const cg = Math.floor((((c % 4) + 4) % 4) / 2);
        const rg = Math.floor((((r % 4) + 4) % 4) / 2);
        return (cg + rg) % 2 === 0 ? 1 : 0;
      },
      params
    );
  }
  if (id === 'fabric_satin') {
    return evaluateWeaveMatrix(
      u,
      v,
      5,
      5,
      (c, r) => ((((c + r * 2) % 5) + 5) % 5) === 0 ? 0 : 1,
      params,
      { twistFactor: 0.35 }
    );
  }

  // ===================== 2. BRAIDED ROPE =====================
  if (id === 'rope_twist') {
    // Parallel twisted 2-strand ropes running vertically
    const ropeCount = 2;
    const rx = fract(u * ropeCount);
    const ropeIdx = Math.floor(u * ropeCount);
    const dx = Math.abs(rx - 0.5);
    const ropeHalfW = clamp01(0.49 - gap * 0.55);
    const body = strandProfile(dx, ropeHalfW, Math.max(0.35, rnd));

    // Helical ply modulation
    const dir = ropeIdx % 2 === 0 ? 1 : -1;
    const plyPhase = fract(v * 3 + dir * (rx - 0.5) * 1.15);
    const plyDist = Math.abs(plyPhase - 0.5);
    const ply = strandProfile(plyDist, clamp01(0.49 - gap * 0.28), rnd);

    const fiber = 0.5 + 0.5 * Math.sin((plyPhase * freq * 1.4 + v * 2) * TAU);
    const h = clamp01(body * (0.28 + 0.72 * ply) * (1 - ti * 0.25 + ti * 0.25 * fiber));
    const mix = smoothstep(0.3, 0.7, plyPhase);
    return { h, mix: ropeIdx % 2 === 0 ? mix : 1 - mix };
  }

  if (id === 'rope_braid3') {
    // True 3-strand Lissajous plait braid (alternating over-under-over)
    const braids = 1;
    const bu = fract(u * braids);
    const amp = 0.26 * (1 - gap * 0.35);
    const strandHalfW = clamp01(0.175 - gap * 0.2);
    const theta = v * TAU;

    let bestH = 0;
    let bestMix = 0;
    for (let k = 0; k < 3; k++) {
      const phi = theta + (k * TAU) / 3;
      const centerX = 0.5 + amp * Math.sin(phi);
      const zDepth = 0.5 + 0.5 * Math.sin(2 * phi);
      // Tangent slope for exact perpendicular distance
      const slope = amp * TAU * Math.cos(phi);
      const perpFactor = 1 / Math.sqrt(1 + slope * slope * 0.22);
      const d = Math.abs(bu - centerX) * perpFactor;
      const prof = strandProfile(d, strandHalfW, rnd);
      if (prof > 0) {
        const fiber = 0.5 + 0.5 * Math.sin(((bu - centerX) * freq * 3.5 + v * 4) * TAU);
        const hStrand = prof * (0.28 + 0.72 * zDepth) * (1 - ti * 0.24 + ti * 0.24 * fiber);
        if (hStrand > bestH) {
          bestH = hStrand;
          bestMix = k / 2;
        }
      }
    }
    return { h: clamp01(bestH), mix: bestMix };
  }

  if (id === 'rope_herringbone') {
    // Fishtail / chevron braided cord columns
    const cols = 2;
    const cu = fract(u * cols);
    const side = cu < 0.5 ? 0 : 1;
    const localX = side === 0 ? cu * 2 : (1 - cu) * 2; // 0 at outer edge -> 1 at spine
    const halfBand = clamp01(0.48 - gap * 0.45);
    const spineFade = strandProfile(Math.abs(cu - 0.5), halfBand, Math.max(0.4, rnd));

    const chevronY = fract(v * 3 - localX * 0.65 + (side === 1 ? 0.5 : 0));
    const rib = strandProfile(Math.abs(chevronY - 0.5), clamp01(0.47 - gap * 0.35), rnd);
    const fiber = 0.5 + 0.5 * Math.sin((chevronY * freq + localX * 2) * TAU);
    const h = clamp01(
      (0.18 + 0.82 * spineFade) * rib * (1 - ti * 0.24 + ti * 0.24 * fiber)
    );
    return { h, mix: side === 0 ? 0.15 : 0.85 };
  }

  if (id === 'rope_diamond') {
    // Diagonal interlaced diamond cord
    const du = fract(u + v);
    const dv = fract(u - v);
    return evaluateWeaveMatrix(
      du,
      dv,
      2,
      2,
      (c, r) => ((c + r) & 1) === 0 ? 1 : 0,
      params,
      { twistFactor: 1.6 }
    );
  }

  if (id === 'rope_celtic') {
    // Seamless interlaced sinusoidal knotwork ribbons
    const w = clamp01(0.18 - gap * 0.22);
    const amp = 0.24;
    let bestH = 0;
    let bestMix = 0;

    // Two horizontal waves + two vertical waves weaving over-under
    const strands: Array<{ d: number; z: number; along: number; mix: number }> = [];
    for (let s = 0; s < 2; s++) {
      const phase = s * Math.PI;
      // Horizontal strand
      const yTarget = 0.5 + amp * Math.sin(u * TAU + phase);
      let dy = Math.abs(v - yTarget);
      dy = Math.min(dy, 1 - dy);
      const zH = 0.5 + 0.5 * Math.cos(u * TAU * 2 + phase);
      strands.push({ d: dy, z: zH, along: u * 4, mix: 0.15 + s * 0.15 });

      // Vertical strand
      const xTarget = 0.5 + amp * Math.sin(v * TAU + phase);
      let dx = Math.abs(u - xTarget);
      dx = Math.min(dx, 1 - dx);
      const zV = 0.5 - 0.5 * Math.cos(v * TAU * 2 + phase);
      strands.push({ d: dx, z: zV, along: v * 4, mix: 0.85 - s * 0.15 });
    }

    for (const st of strands) {
      const prof = strandProfile(st.d, w, rnd);
      if (prof > 0) {
        const fiber = 0.5 + 0.5 * Math.sin((st.d * freq * 5 + st.along) * TAU);
        const h = prof * (0.3 + 0.7 * st.z) * (1 - ti * 0.22 + ti * 0.22 * fiber);
        if (h > bestH) {
          bestH = h;
          bestMix = st.mix;
        }
      }
    }
    return { h: clamp01(bestH), mix: bestMix };
  }

  // ===================== 3. BAMBOO WEAVE =====================
  if (id === 'bamboo_twill') {
    return evaluateWeaveMatrix(
      u,
      v,
      4,
      4,
      (c, r) => ((((c + r) % 4) + 4) % 4) < 2 ? 1 : 0,
      { ...params, roundness: params.roundness * 0.65 },
      { bambooGrain: true }
    );
  }
  if (id === 'bamboo_checker') {
    return evaluateWeaveMatrix(
      u,
      v,
      2,
      2,
      (c, r) => ((c + r) & 1) === 0 ? 1 : 0,
      { ...params, roundness: params.roundness * 0.55 },
      { bambooGrain: true }
    );
  }
  if (id === 'bamboo_chevron') {
    return evaluateWeaveMatrix(
      u,
      v,
      8,
      4,
      (c, r) => {
        const cm = ((c % 8) + 8) % 8;
        const phase = cm < 4 ? cm + r : 7 - cm + r + 2;
        return (((phase % 4) + 4) % 4) < 2 ? 1 : 0;
      },
      { ...params, roundness: params.roundness * 0.6 },
      { bambooGrain: true }
    );
  }
  if (id === 'bamboo_kagome') {
    // 3-axis tri-axial hexagonal bamboo basket weave (periodic on rectangular grid with 2:1 ratio)
    const halfW = clamp01(0.16 - gap * 0.16);
    const axes: Array<{ p: number; q: number; offset: number; mix: number }> = [
      { p: v * 2, q: u * 2, offset: 0, mix: 0.1 },
      { p: u * 2 + v * 2, q: u * 2 - v * 2, offset: 0.33, mix: 0.55 },
      { p: u * 2 - v * 2, q: u * 2 + v * 2, offset: 0.67, mix: 0.9 },
    ];
    let bestH = 0;
    let bestMix = 0;
    for (let i = 0; i < 3; i++) {
      const ax = axes[i];
      const cell = fract(ax.p + ax.offset);
      const d = Math.abs(cell - 0.5);
      const prof = strandProfile(d, halfW, rnd * 0.7);
      if (prof > 0) {
        const undul = 0.5 + 0.5 * Math.cos((ax.q + i * 0.5) * TAU);
        const grain = 0.5 + 0.5 * Math.sin(d * freq * 14);
        const hz = prof * (0.32 + 0.68 * undul) * (1 - ti * 0.2 + ti * 0.2 * grain);
        if (hz > bestH) {
          bestH = hz;
          bestMix = ax.mix;
        }
      }
    }
    return { h: clamp01(bestH), mix: bestMix };
  }

  // ===================== 4. RATTAN =====================
  if (id === 'rattan_cane') {
    // Classic 4-strand chair cane webbing (horizontal + vertical + two diagonals leaving octagonal holes)
    const halfW = clamp01(0.125 - gap * 0.14);
    const layers: Array<{ coord: number; along: number; baseZ: number; mix: number }> = [
      { coord: fract(u * 2), along: v * 2, baseZ: 0.45, mix: 0.15 },
      { coord: fract(v * 2), along: u * 2, baseZ: 0.55, mix: 0.35 },
      { coord: fract(u * 2 + v * 2 + 0.5), along: u * 2 - v * 2, baseZ: 0.65, mix: 0.72 },
      { coord: fract(u * 2 - v * 2 + 0.5), along: u * 2 + v * 2, baseZ: 0.75, mix: 0.92 },
    ];
    let bestH = 0;
    let bestMix = 0;
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i];
      const d = Math.abs(L.coord - 0.5);
      const prof = strandProfile(d, halfW, rnd);
      if (prof > 0) {
        const undul = 0.5 + 0.5 * Math.sin(L.along * TAU + i * 1.4);
        const grain = 0.5 + 0.5 * Math.sin(d * freq * 18);
        const hz =
          prof *
          (0.28 + 0.42 * L.baseZ + 0.3 * undul) *
          (1 - ti * 0.18 + ti * 0.18 * grain);
        if (hz > bestH) {
          bestH = hz;
          bestMix = L.mix;
        }
      }
    }
    return { h: clamp01(bestH), mix: bestMix };
  }

  if (id === 'rattan_diagonal') {
    const du = fract(u + v);
    const dv = fract(u - v);
    return evaluateWeaveMatrix(
      du,
      dv,
      4,
      4,
      (c, r) => ((((c + r) % 4) + 4) % 4) < 2 ? 1 : 0,
      { ...params, roundness: Math.max(0.55, rnd) },
      { bambooGrain: true }
    );
  }

  if (id === 'rattan_tight') {
    // Tightly packed alternating oval rattan reeds
    const rows = 4;
    const gy = v * rows;
    const row = Math.floor(gy);
    const fy = gy - row;
    const gx = u * 2 + (row % 2) * 0.5;
    const fx = fract(gx);

    const reedH = strandProfile(Math.abs(fy - 0.5), clamp01(0.49 - gap * 0.45), rnd);
    const arch = 0.38 + 0.62 * Math.pow(Math.sin(fx * Math.PI), 0.75);
    const fiber = 0.5 + 0.5 * Math.sin((fy * freq * 2.2) * TAU);
    const h = clamp01(reedH * arch * (1 - ti * 0.22 + ti * 0.22 * fiber));
    return { h, mix: row % 2 === 0 ? 0.25 : 0.8 };
  }

  if (id === 'rattan_fan') {
    // Interlocking curved rattan fan arches
    let bestH = 0;
    let bestMix = 0;
    for (let rowOff = -1; rowOff <= 1; rowOff++) {
      const gy = v * 2 + rowOff;
      const rowIdx = Math.floor(gy);
      const shift = (((rowIdx % 2) + 2) % 2) * 0.5;
      for (let colOff = -1; colOff <= 1; colOff++) {
        const cx = Math.floor(u * 2 + shift) + colOff + 0.5 - shift;
        const cy = rowIdx + 0.25;
        const dx = u * 2 - cx;
        const dy = v * 2 - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.78 && dy >= -0.05) {
          const angle = Math.atan2(dy, dx);
          const radialReed = fract((angle / Math.PI) * 5);
          const reedProf = strandProfile(
            Math.abs(radialReed - 0.5),
            clamp01(0.46 - gap * 0.45),
            rnd
          );
          const edgeSoft = smoothstep(0.78, 0.58, dist) * smoothstep(-0.05, 0.14, dy);
          const dome = Math.pow(clamp01(1 - dist / 0.82), 0.45);
          const h = reedProf * edgeSoft * (0.35 + 0.65 * dome);
          if (h > bestH) {
            bestH = h;
            bestMix = ((rowIdx & 1) === 0 ? 0.25 : 0.75);
          }
        }
      }
    }
    return { h: clamp01(bestH), mix: bestMix };
  }

  // ===================== 5. NATURE / ORGANIC =====================
  if (id === 'nature_bark') {
    // Vertically grooved deep tree bark
    const warpX = (periodicFbm(u, v, 3, 2, 3, seed + 11) - 0.5) * 0.18;
    const warpY = (periodicFbm(u, v, 2, 2, 2, seed + 29) - 0.5) * 0.08;
    const ridge = periodicFbm(fract(u + warpX), fract(v + warpY), 8, 2, 4, seed + 41, true);
    const coarse = periodicFbm(u, v, 4, 2, 3, seed + 73, false);
    const fineGrain = periodicFbm(u, v, Math.max(8, Math.round(freq * 2)), 4, 2, seed + 109);
    const gapCut = smoothstep(gap * 0.9, 0.92, ridge);
    const shaped = Math.pow(clamp01(gapCut), 1.35 - rnd * 0.7);
    const h = clamp01((shaped * 0.76 + coarse * 0.24) * (1 - ti * 0.25 + ti * 0.25 * fineGrain));
    return { h, mix: clamp01(shaped) };
  }

  if (id === 'nature_sand') {
    // Wind-sculpted asymmetric sand ripples
    const warp = (periodicFbm(u, v, 2, 2, 3, seed + 5) - 0.5) * 0.35;
    const phase = (v * 4 + warp) * TAU;
    // Asymmetric dune wave (steeper leeward face)
    const wave = 0.5 + 0.5 * Math.sin(phase + 0.38 * Math.sin(phase));
    const secondary = 0.5 + 0.5 * Math.sin((v * 8 + warp * 1.4 + u) * TAU);
    const micro = periodicFbm(u, v, Math.max(6, Math.round(freq)), Math.max(6, Math.round(freq)), 2, seed + 83);
    const shaped = Math.pow(clamp01(wave * (1 - gap * 0.35)), 1.25 - rnd * 0.65);
    const h = clamp01(shaped * 0.85 + secondary * 0.08 + micro * ti * 0.16);
    return { h, mix: clamp01(wave) };
  }

  if (id === 'nature_pebbles') {
    // Smooth periodic Voronoi river stones
    const cells = 3;
    const vor = periodicVoronoi(u, v, cells, cells, seed + 19, 0.82);
    const edgeDist = vor.f2 - vor.f1;
    const mortar = gap * 0.45 + 0.03;
    const stoneMask = smoothstep(mortar, mortar + 0.28 * (0.35 + rnd * 0.65), edgeDist);
    const dome = Math.pow(stoneMask, 0.55 + (1 - rnd) * 0.75);
    const heightVar = 0.72 + 0.28 * vor.cellHash;
    const micro = periodicFbm(u, v, Math.max(6, Math.round(freq)), Math.max(6, Math.round(freq)), 2, seed + 149);
    const h = clamp01(dome * heightVar * (1 - ti * 0.16 + ti * 0.16 * micro));
    return { h, mix: vor.cellHash };
  }

  if (id === 'nature_leather') {
    // Organic pebbled leather grain
    const cells = 6;
    const vor = periodicVoronoi(u, v, cells, cells, seed + 61, 0.9);
    const edge = vor.f2 - vor.f1;
    const crease = smoothstep(gap * 0.25 + 0.015, 0.24, edge);
    const puff = Math.pow(crease, 0.48 + (1 - rnd) * 0.65);
    const pores = periodicFbm(u, v, Math.max(8, Math.round(freq * 1.5)), Math.max(8, Math.round(freq * 1.5)), 2, seed + 173);
    const h = clamp01((0.15 + 0.85 * puff) * (0.9 + 0.1 * vor.cellHash) * (1 - ti * 0.18 + ti * 0.18 * pores));
    return { h, mix: clamp01(crease * 0.7 + vor.cellHash * 0.3) };
  }

  if (id === 'nature_water') {
    // Smooth periodic organic water wave interference
    const w1 = Math.sin((u * 2 + v * 1) * TAU + seed * 0.1);
    const w2 = Math.sin((-u * 1 + v * 3) * TAU + seed * 0.23);
    const w3 = Math.sin((u * 3 - v * 2) * TAU + seed * 0.37);
    const organic = periodicFbm(u, v, 4, 4, 3, seed + 91);
    const raw = clamp01(0.5 + 0.18 * w1 + 0.16 * w2 + 0.12 * w3 + (organic - 0.5) * 0.35);
    const shaped = Math.pow(raw, 1.3 - rnd * 0.6);
    const ripple = 0.5 + 0.5 * Math.sin((u * freq + v * 2) * TAU);
    const h = clamp01(shaped * (1 - ti * 0.12 + ti * 0.12 * ripple));
    return { h, mix: raw };
  }

  // ===================== 6. EMBOSSED / GEOMETRIC =====================
  if (id === 'embossed_tread') {
    // Classic alternating 90° diamond tread plate (ลายตีนไก่)
    const cells = 2;
    const gx = u * cells;
    const gy = v * cells;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix - 0.5;
    const fy = gy - iy - 0.5;
    const rot = ((ix + iy) & 1) === 0;
    const lx = rot ? (fx + fy) * 0.7071 : (fx - fy) * 0.7071;
    const ly = rot ? (-fx + fy) * 0.7071 : (fx + fy) * 0.7071;

    // Tapered lozenge / almond cleat
    const halfLen = clamp01(0.42 - gap * 0.35);
    const halfW = clamp01(0.14 - gap * 0.12);
    const nx = lx / halfLen;
    const taper = Math.max(0.001, 1 - nx * nx);
    const ny = ly / (halfW * Math.sqrt(taper));
    const d = Math.hypot(nx, ny);
    const cleat = d < 1 ? strandProfile(d, 1, rnd) : 0;
    const micro = 0.5 + 0.5 * Math.sin((lx * freq * 3) * TAU);
    const h = clamp01(0.08 + 0.92 * cleat * (1 - ti * 0.14 + ti * 0.14 * micro));
    return { h, mix: cleat > 0.05 ? 0.85 : 0.15 };
  }

  if (id === 'embossed_pyramid') {
    // Knurled 4-sided pyramids
    const cells = 2;
    const fx = fract(u * cells) - 0.5;
    const fy = fract(v * cells) - 0.5;
    const cheb = Math.max(Math.abs(fx), Math.abs(fy));
    const halfW = clamp01(0.49 - gap * 0.5);
    const base = clamp01(1 - cheb / halfW);
    // Roundness softens apex & base bevel
    const hRaw = rnd > 0.02
      ? Math.pow(base, 1 - rnd * 0.45) * smoothstep(0, 0.04 + rnd * 0.12, base)
      : base;
    const facet = 0.5 + 0.5 * Math.sin((Math.abs(fx) + Math.abs(fy)) * freq * TAU);
    const h = clamp01(hRaw * (1 - ti * 0.15 + ti * 0.15 * facet));
    const mix = Math.abs(fx) > Math.abs(fy) ? 0.3 : 0.75;
    return { h, mix };
  }

  if (id === 'embossed_hex') {
    // Seamless hexagonal honeycomb domes/cells
    const cols = 2;
    const rows = 2;
    // Standard periodic hex grid (pointy-top in rectangular tile)
    let minD = 10;
    let bestId = 0;
    const sx = u * cols;
    const sy = v * rows;
    for (let r = -1; r <= rows + 1; r++) {
      const shift = (r & 1) !== 0 ? 0.5 : 0;
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c + shift;
        const cy = r;
        const dx = Math.abs(sx - cx);
        const dy = Math.abs(sy - cy);
        // Hex distance approximation adapted to rectangular period
        const hexD = Math.max(dx * 1.15, dx * 0.575 + dy * 1.0);
        if (hexD < minD) {
          minD = hexD;
          bestId = ((c + r * 3) & 1);
        }
      }
    }
    const halfW = clamp01(0.54 - gap * 0.45);
    const prof = strandProfile(minD, halfW, rnd);
    const ring = 0.5 + 0.5 * Math.sin(minD * freq * 2.5 * TAU);
    const h = clamp01(prof * (1 - ti * 0.18 + ti * 0.18 * ring));
    return { h, mix: bestId === 0 ? 0.25 : 0.75 };
  }

  if (id === 'embossed_quilted') {
    // Diamond quilted upholstery cushions with button dimples
    const du = fract(u + v);
    const dv = fract(u - v);
    const dx = Math.abs(du - 0.5) * 2;
    const dy = Math.abs(dv - 0.5) * 2;
    const halfW = clamp01(1.0 - gap * 0.6);
    const px = strandProfile(dx, halfW, Math.max(0.25, rnd));
    const py = strandProfile(dy, halfW, Math.max(0.25, rnd));
    const pillow = Math.pow(px * py, 0.72);
    // Subtle stitch lines along crease
    const stitch = 0.5 + 0.5 * Math.sin((du + dv) * freq * 2 * TAU);
    const h = clamp01(pillow * (1 - ti * 0.14 + ti * 0.14 * stitch));
    return { h, mix: clamp01(pillow) };
  }

  if (id === 'embossed_fluted') {
    // Architectural fluted ribbing (half-round flutes with smooth cove)
    const flutes = 4;
    const fx = fract(u * flutes);
    const d = Math.abs(fx - 0.5);
    const halfW = clamp01(0.49 - gap * 0.55);
    const rib = strandProfile(d, halfW, rnd);
    const micro = 0.5 + 0.5 * Math.sin((v * freq * 2 + fx * 3) * TAU);
    const h = clamp01(rib * (1 - ti * 0.16 + ti * 0.16 * micro));
    return { h, mix: clamp01(rib) };
  }

  // ===================== 7. FISH SCALES =====================
  if (
    id === 'scales_classic' ||
    id === 'scales_dragon' ||
    id === 'scales_koi' ||
    id === 'scales_seigaiha'
  ) {
    // Staggered overlapping scale rows: higher row index (lower visually) overlaps behind/front cleanly
    const cols = 2;
    const rows = 4;
    const sx = u * cols;
    const sy = v * rows;
    const baseRow = Math.floor(sy);

    let outH = 0;
    let outMix = 0;

    // Evaluate rows from back (top) to front (bottom) so overlapping order is crisp
    for (let dr = -2; dr <= 1; dr++) {
      const r = baseRow + dr;
      const shift = (((r % 2) + 2) % 2) * 0.5;
      const baseCol = Math.floor(sx - shift);
      for (let dc = -1; dc <= 1; dc++) {
        const c = baseCol + dc;
        const cx = c + shift + 0.5;
        const cy = r;

        const dx = sx - cx;
        const dy = (sy - cy) * 0.52; // scale aspect ratio

        if (dy < 0 || dy > 1.05 || Math.abs(dx) > 0.65) continue;

        let shapeD: number;
        const scaleRadius = clamp01(0.54 - gap * 0.3);

        if (id === 'scales_dragon') {
          // Pointed ogive / gothic arch dragon scale
          const pinch = 1 + dy * 0.65;
          shapeD = Math.hypot(dx * pinch, dy * 0.78) / scaleRadius;
        } else {
          // Circular / scalloped fish scale
          shapeD = Math.hypot(dx, dy * 0.85) / scaleRadius;
        }

        if (shapeD < 1) {
          let hScale: number;
          if (id === 'scales_seigaiha') {
            // Concentric sculpted Japanese wave arcs
            const rings = Math.max(3, Math.round(freq * 0.45));
            const wave = 0.5 + 0.5 * Math.cos(shapeD * rings * TAU);
            const rim = strandProfile(shapeD, 1, Math.max(0.25, rnd));
            hScale = (0.28 + 0.72 * Math.pow(wave, 1.1 - rnd * 0.45)) * (0.4 + 0.6 * rim);
          } else {
            const dome = strandProfile(shapeD, 1, rnd);
            // Vertical gradient so exposed bottom tip stands higher than tucked top root
            const overlapRamp = smoothstep(0.0, 0.85, dy / scaleRadius);
            let detail = 1;
            if (id === 'scales_dragon') {
              // Central raised dragon spine keel
              const keel = strandProfile(Math.abs(dx), 0.12, 0.8) * (1 - shapeD * 0.5);
              detail = 0.78 + 0.22 * keel;
            } else if (id === 'scales_koi') {
              // Concentric lustrous rim lip
              const lip = Math.exp(-Math.pow((shapeD - 0.82) * 9, 2));
              detail = 0.86 + 0.14 * lip;
            }
            const angle = Math.atan2(dx, dy + 0.001);
            const striations = 0.5 + 0.5 * Math.sin(angle * freq * 2.2);
            hScale =
              dome *
              (0.22 + 0.78 * overlapRamp) *
              detail *
              (1 - ti * 0.2 + ti * 0.2 * striations);
          }

          // Painter's order: front rows naturally occlude back rows smoothly near boundary
          const edgeAlpha = smoothstep(1.0, 0.93, shapeD);
          outH = outH * (1 - edgeAlpha) + clamp01(hScale) * edgeAlpha;
          outMix = outMix * (1 - edgeAlpha) + ((((c + r) & 1) === 0 ? 0.25 : 0.78)) * edgeAlpha;
        }
      }
    }
    return { h: clamp01(outH), mix: outMix };
  }

  return { h: 0.5, mix: 0.5 };
}

/**
 * Generates seamless Float32Array height and materialMix maps at requested pixel resolution.
 */
export function generatePatternMaps(
  size: number,
  params: StudioParams
): GeneratedPatternMaps {
  const total = size * size;
  const height = new Float32Array(total);
  const materialMix = new Float32Array(total);

  const rep = Math.max(1, Math.round(params.repeat));
  const stretchY = params.stretchY;
  const offX = params.offsetX;
  const offY = params.offsetY;
  const rot45 = params.rotate45;

  const rad = (params.freeRotation * Math.PI) / 180;
  const hasFreeRot = Math.abs(params.freeRotation % 360) > 0.001;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const ny = y * invSize;
    const rowOffset = y * size;

    for (let x = 0; x < size; x++) {
      const nx = x * invSize;

      let u = nx;
      let v = ny;

      if (hasFreeRot) {
        const cx = u - 0.5;
        const cy = v - 0.5;
        u = cx * cosA - cy * sinA + 0.5;
        v = cx * sinA + cy * cosA + 0.5;
      }

      u += offX;
      v += offY;

      let su: number;
      let sv: number;
      if (rot45) {
        // Exact integer lattice 45° rotation: preserves 100% seamless tiling!
        su = (u + v) * rep;
        sv = (u - v) * rep * stretchY;
      } else {
        su = u * rep;
        sv = v * rep * stretchY;
      }

      const sample = sampleSubPattern(fract(su), fract(sv), params);
      const idx = rowOffset + x;
      height[idx] = sample.h;
      materialMix[idx] = sample.mix;
    }
  }

  return { size, height, materialMix };
}
