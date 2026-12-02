import type { StudioParams } from '../types/studio';

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function hashGrain(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Separable seamless wrap-around Gaussian blur on a Float32Array heightmap.
 * Scales blur radius proportionally to resolution so 512px preview matches 2048px export.
 */
function applySeamlessGaussianBlur(
  data: Float32Array,
  size: number,
  blurPxAt512: number
): Float32Array {
  if (blurPxAt512 <= 0.01) return data;

  const sigma = Math.max(0.4, (blurPxAt512 * size) / 512);
  const radius = Math.min(Math.ceil(sigma * 2.5), Math.floor(size / 4));
  if (radius < 1) return data;

  const kernelSize = radius * 2 + 1;
  const kernel = new Float32Array(kernelSize);
  let sum = 0;
  const inv2Sig2 = 1 / (2 * sigma * sigma);
  for (let i = -radius; i <= radius; i++) {
    const w = Math.exp(-i * i * inv2Sig2);
    kernel[i + radius] = w;
    sum += w;
  }
  for (let i = 0; i < kernelSize; i++) kernel[i] /= sum;

  const temp = new Float32Array(data.length);
  const out = new Float32Array(data.length);

  // Horizontal pass (periodic wrap)
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        let sx = x + k;
        if (sx < 0) sx += size;
        else if (sx >= size) sx -= size;
        acc += data[rowOff + sx] * kernel[k + radius];
      }
      temp[rowOff + x] = acc;
    }
  }

  // Vertical pass (periodic wrap)
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        let sy = y + k;
        if (sy < 0) sy += size;
        else if (sy >= size) sy -= size;
        acc += temp[sy * size + x] * kernel[k + radius];
      }
      out[rowOff + x] = acc;
    }
  }

  return out;
}

/**
 * Applies blur, seamless micro-grain, gamma/contrast, invert, and ZBrush-style circular alpha mask.
 * Returns a fresh Float32Array in [0, 1] with full floating-point precision.
 */
export function postProcessHeightMap(
  rawHeight: Float32Array,
  size: number,
  params: StudioParams
): Float32Array {
  let working =
    params.blur > 0.01
      ? applySeamlessGaussianBlur(rawHeight, size, params.blur)
      : new Float32Array(rawHeight);

  const grain = params.grain;
  const gamma = Math.max(0.1, params.gamma);
  const invGamma = 1 / gamma;
  const invert = params.invert;
  const seed = params.seed;

  const maskOn = params.maskEnabled;
  const mx = params.maskX;
  const my = params.maskY;
  const mRad = Math.max(0.01, params.maskRadius);
  const mFall = Math.max(0.005, Math.min(params.maskFalloff, mRad));
  const innerR = Math.max(0, mRad - mFall);
  const curve = params.maskCurve;
  const bgLevel = params.maskBgLevel === 'midgray' ? 0.5 : 0.0;

  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) * invSize;
    const rowOff = y * size;

    for (let x = 0; x < size; x++) {
      const idx = rowOff + x;
      let h = working[idx];

      // Seamless surface micro-grain
      if (grain > 0.001) {
        const g = (hashGrain(x, y, seed + 503) - 0.5) * 2 * grain * 0.45;
        h = clamp01(h + g);
      }

      // Gamma / contrast shaping
      if (Math.abs(gamma - 1.0) > 0.001) {
        h = Math.pow(clamp01(h), invGamma);
      }

      // Invert high <-> low
      if (invert) {
        h = 1 - h;
      }

      // Circular ZBrush Alpha Mask
      if (maskOn) {
        const nx = (x + 0.5) * invSize;
        const d = Math.hypot(nx - mx, ny - my);
        let weight: number;
        if (d <= innerR) {
          weight = 1;
        } else if (d >= mRad) {
          weight = 0;
        } else {
          const t = clamp01(1 - (d - innerR) / mFall);
          if (curve === 'linear') {
            weight = t;
          } else if (curve === 'dome') {
            const u = 1 - t;
            weight = Math.sqrt(Math.max(0, 1 - u * u));
          } else {
            // Smootherstep for artifact-free ZBrush alpha transition
            weight = t * t * t * (t * (t * 6 - 15) + 10);
          }
        }
        h = bgLevel + (h - bgLevel) * weight;
      }

      working[idx] = clamp01(h);
    }
  }

  return working;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Renders Bump (grayscale), Normal map (OpenGL tangent-space), or Albedo RGBA ImageData.
 */
export function renderHeightToRGBA(
  height: Float32Array,
  materialMix: Float32Array,
  size: number,
  mode: 'bump' | 'normal' | 'albedo',
  params: StudioParams
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size * size * 4);

  if (mode === 'bump') {
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(clamp01(height[i]) * 255);
      const o = i * 4;
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
    return rgba;
  }

  if (mode === 'albedo') {
    const [rA, gA, bA] = hexToRgb(params.colorA);
    const [rB, gB, bB] = hexToRgb(params.colorB);
    for (let i = 0; i < size * size; i++) {
      const m = clamp01(materialMix[i]);
      // Subtle ambient occlusion in valleys so albedo reads clearly
      const ao = 0.62 + 0.42 * height[i];
      const o = i * 4;
      rgba[o] = Math.min(255, Math.round((rA + (rB - rA) * m) * ao));
      rgba[o + 1] = Math.min(255, Math.round((gA + (gB - gA) * m) * ao));
      rgba[o + 2] = Math.min(255, Math.round((bA + (bB - bA) * m) * ao));
      rgba[o + 3] = 255;
    }
    return rgba;
  }

  // Normal map (tangent-space OpenGL: +X right, +Y up, +Z out)
  const wrap = !params.maskEnabled;
  const physicalSlopeScale = (params.reliefHeightMm / Math.max(1, params.sizeMm)) * size * 0.55;

  for (let y = 0; y < size; y++) {
    const yPrev = wrap ? (y === 0 ? size - 1 : y - 1) : Math.max(0, y - 1);
    const yNext = wrap ? (y === size - 1 ? 0 : y + 1) : Math.min(size - 1, y + 1);
    const rowPrev = yPrev * size;
    const rowCurr = y * size;
    const rowNext = yNext * size;

    for (let x = 0; x < size; x++) {
      const xPrev = wrap ? (x === 0 ? size - 1 : x - 1) : Math.max(0, x - 1);
      const xNext = wrap ? (x === size - 1 ? 0 : x + 1) : Math.min(size - 1, x + 1);

      // Sobel kernel for clean anti-aliased tangent normals
      const tl = height[rowPrev + xPrev];
      const t = height[rowPrev + x];
      const tr = height[rowPrev + xNext];
      const l = height[rowCurr + xPrev];
      const r = height[rowCurr + xNext];
      const bl = height[rowNext + xPrev];
      const b = height[rowNext + x];
      const br = height[rowNext + xNext];

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * 0.25 * physicalSlopeScale;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * 0.25 * physicalSlopeScale;

      let nx = -dX;
      let ny = dY; // OpenGL normal green = +Y up
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const o = (rowCurr + x) * 4;
      rgba[o] = Math.round((nx * 0.5 + 0.5) * 255);
      rgba[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      rgba[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      rgba[o + 3] = 255;
    }
  }

  return rgba;
}
