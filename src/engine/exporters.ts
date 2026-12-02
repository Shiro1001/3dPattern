import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { zlibSync } from 'fflate';
import type { StudioParams } from '../types/studio';
import { generatePatternMaps } from './patternGenerator';
import { postProcessHeightMap, renderHeightToRGBA } from './postProcess';
import { buildBinarySTLBuffer, buildReliefPreviewGeometry } from './geometryBuilder';

// Precompute IEEE 802.3 CRC32 table for PNG chunk integrity
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Encodes a Float32Array [0,1] heightmap into a true 16-bit grayscale PNG (Color Type 0, Bit Depth 16).
 */
export function encodePNG16Grayscale(height: Float32Array, width: number, heightPx: number): Blob {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, heightPx, false);
  ihdrData[8] = 16; // 16-bit depth
  ihdrData[9] = 0;  // Grayscale
  ihdrData[10] = 0; // Deflate
  ihdrData[11] = 0; // Adaptive filter
  ihdrData[12] = 0; // No interlace

  const rowStride = 1 + width * 2;
  const raw = new Uint8Array(rowStride * heightPx);

  for (let y = 0; y < heightPx; y++) {
    const rawRow = y * rowStride;
    raw[rawRow] = 0; // Filter type 0 (None)
    const srcRow = y * width;
    for (let x = 0; x < width; x++) {
      const h = height[srcRow + x];
      const clamped = h < 0 ? 0 : h > 1 ? 1 : h;
      const val16 = Math.round(clamped * 65535);
      const dst = rawRow + 1 + x * 2;
      raw[dst] = (val16 >>> 8) & 0xff; // Big-endian high byte
      raw[dst + 1] = val16 & 0xff;     // Big-endian low byte
    }
  }

  const compressed = zlibSync(raw, { level: 3 });

  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', compressed);
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(signature.length + ihdr.length + idat.length + iend.length);
  let pos = 0;
  out.set(signature, pos); pos += signature.length;
  out.set(ihdr, pos); pos += ihdr.length;
  out.set(idat, pos); pos += idat.length;
  out.set(iend, pos);

  return new Blob([out], { type: 'image/png' });
}

/**
 * Encodes a Float32Array [0,1] heightmap into a standard 8-bit indexed grayscale Windows BMP.
 * Compatible with ArtCAM, Aspire, Mach3, and CNC relief software.
 */
export function encodeBMP8Grayscale(height: Float32Array, width: number, heightPx: number): Blob {
  const rowPadded = (width + 3) & ~3;
  const pixelBytes = rowPadded * heightPx;
  const headerSize = 14 + 40;
  const paletteSize = 256 * 4;
  const fileSize = headerSize + paletteSize + pixelBytes;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // BITMAPFILEHEADER (14 bytes)
  bytes[0] = 0x42; // 'B'
  bytes[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(6, 0, true);
  view.setUint32(10, headerSize + paletteSize, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, heightPx, true); // Positive = bottom-up
  view.setUint16(26, 1, true);       // Planes
  view.setUint16(28, 8, true);       // 8-bit indexed
  view.setUint32(30, 0, true);       // BI_RGB
  view.setUint32(34, pixelBytes, true);
  view.setInt32(38, 2835, true);     // 72 DPI
  view.setInt32(42, 2835, true);
  view.setUint32(46, 256, true);     // Colors used
  view.setUint32(50, 256, true);     // Important colors

  // 256-entry Grayscale Color Palette (B, G, R, 0)
  let pOff = headerSize;
  for (let i = 0; i < 256; i++) {
    bytes[pOff++] = i;
    bytes[pOff++] = i;
    bytes[pOff++] = i;
    bytes[pOff++] = 0;
  }

  // Pixel data (bottom-up scanlines)
  const dataOffset = headerSize + paletteSize;
  for (let y = 0; y < heightPx; y++) {
    const srcRow = (heightPx - 1 - y) * width;
    const dstRow = dataOffset + y * rowPadded;
    for (let x = 0; x < width; x++) {
      const h = height[srcRow + x];
      const clamped = h < 0 ? 0 : h > 1 ? 1 : h;
      bytes[dstRow + x] = Math.round(clamped * 255);
    }
  }

  return new Blob([buffer], { type: 'image/bmp' });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function rgbaToCanvasTexture(
  rgba: Uint8ClampedArray,
  size: number,
  isColor: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export async function exportBumpPNG16(params: StudioParams): Promise<void> {
  const res = params.exportResolution;
  const raw = generatePatternMaps(res, params);
  const processed = postProcessHeightMap(raw.height, res, params);
  const blob = encodePNG16Grayscale(processed, res, res);
  triggerDownload(blob, `${params.subPattern}_${res}px_16bit.png`);
}

export async function exportBumpBMP8(params: StudioParams): Promise<void> {
  const res = params.exportResolution;
  const raw = generatePatternMaps(res, params);
  const processed = postProcessHeightMap(raw.height, res, params);
  const blob = encodeBMP8Grayscale(processed, res, res);
  triggerDownload(blob, `${params.subPattern}_${res}px_8bit.bmp`);
}

export async function exportReliefSTL(params: StudioParams): Promise<void> {
  const gridN = params.exportMeshRes;
  const mapRes = Math.min(1024, Math.max(512, gridN * 2));
  const raw = generatePatternMaps(mapRes, params);
  const processed = postProcessHeightMap(raw.height, mapRes, params);
  const stlBuffer = buildBinarySTLBuffer({
    height: processed,
    mapSize: mapRes,
    gridN,
    sizeMm: params.sizeMm,
    reliefHeightMm: params.reliefHeightMm,
    baseThicknessMm: params.baseThicknessMm,
    watertight: params.watertightBase,
  });
  const blob = new Blob([stlBuffer], { type: 'application/octet-stream' });
  triggerDownload(
    blob,
    `${params.subPattern}_${params.sizeMm}mm_H${params.reliefHeightMm}mm_${gridN}.stl`
  );
}

export async function exportReliefGLB(params: StudioParams): Promise<void> {
  const gridN = params.exportMeshRes;
  const texRes = Math.min(1024, Math.max(512, gridN * 2));
  const raw = generatePatternMaps(texRes, params);
  const processed = postProcessHeightMap(raw.height, texRes, params);

  // glTF standard unit is meters (1 mm = 0.001 m)
  const geometry = buildReliefPreviewGeometry({
    height: processed,
    mapSize: texRes,
    gridN,
    sizeMm: params.sizeMm,
    reliefHeightMm: params.reliefHeightMm,
    baseThicknessMm: params.baseThicknessMm,
    watertight: params.watertightBase,
    scaleToUnit: 0.001,
  });

  let albedoTex: THREE.CanvasTexture | null = null;
  let normalTex: THREE.CanvasTexture | null = null;

  const matOptions: THREE.MeshStandardMaterialParameters = {
    roughness: Math.max(0.08, 1 - params.specular * 0.85),
    metalness: params.specular * 0.35,
  };

  if (params.embedMapsInGlb) {
    const albedoRgba = renderHeightToRGBA(processed, raw.materialMix, texRes, 'albedo', params);
    const normalRgba = renderHeightToRGBA(processed, raw.materialMix, texRes, 'normal', params);
    albedoTex = rgbaToCanvasTexture(albedoRgba, texRes, true);
    normalTex = rgbaToCanvasTexture(normalRgba, texRes, false);
    matOptions.map = albedoTex;
    matOptions.normalMap = normalTex;
    matOptions.normalScale = new THREE.Vector2(0.85, 0.85);
    matOptions.color = new THREE.Color(0xffffff);
  } else {
    matOptions.color = new THREE.Color(params.colorA);
  }

  const material = new THREE.MeshStandardMaterial(matOptions);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `Relief_${params.subPattern}`;

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      mesh,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          reject(new Error('GLTFExporter did not return binary ArrayBuffer'));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });

  geometry.dispose();
  material.dispose();
  albedoTex?.dispose();
  normalTex?.dispose();

  const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
  triggerDownload(
    blob,
    `${params.subPattern}_${params.sizeMm}mm_H${params.reliefHeightMm}mm_${gridN}.glb`
  );
}
