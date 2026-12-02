import * as THREE from 'three';

/**
 * Bilinearly samples a Float32Array heightmap at normalized coordinates (u, v) in [0, 1].
 */
function sampleBilinear(height: Float32Array, size: number, u: number, v: number): number {
  const fx = Math.max(0, Math.min(1, u)) * (size - 1);
  const fy = Math.max(0, Math.min(1, v)) * (size - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const h00 = height[y0 * size + x0];
  const h10 = height[y0 * size + x1];
  const h01 = height[y1 * size + x0];
  const h11 = height[y1 * size + x1];

  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * ty;
}

export interface ReliefMeshOptions {
  height: Float32Array;
  mapSize: number;
  gridN: number;           // e.g. 128, 256, 512
  sizeMm: number;          // width & length in mm
  reliefHeightMm: number;  // relief amplitude in mm
  baseThicknessMm: number; // solid base thickness in mm
  watertight: boolean;     // include 4 side walls + solid bottom cap
  scaleToUnit?: number;    // e.g. 1/sizeMm * 2 for normalized preview, or 0.001 for GLB meters
}

/**
 * Builds a Three.js Y-up BufferGeometry for real-time 3D preview & GLB export.
 * Top surface uses smooth vertex normals; side walls & bottom use crisp flat normals
 * so machined edges look razor-sharp while remaining geometrically closed.
 */
export function buildReliefPreviewGeometry(opts: ReliefMeshOptions): THREE.BufferGeometry {
  const {
    height,
    mapSize,
    gridN,
    sizeMm,
    reliefHeightMm,
    baseThicknessMm,
    watertight,
    scaleToUnit = 2.0 / Math.max(1, sizeMm),
  } = opts;

  const N = gridN;
  const cols = N + 1;
  const topVertCount = cols * cols;
  const half = (sizeMm * 0.5) * scaleToUnit;
  const baseH = baseThicknessMm * scaleToUnit;
  const reliefH = reliefHeightMm * scaleToUnit;

  // Sample heights onto (N+1)x(N+1) grid once
  const gridH = new Float32Array(topVertCount);
  for (let r = 0; r <= N; r++) {
    const v = r / N;
    for (let c = 0; c <= N; c++) {
      const u = c / N;
      gridH[r * cols + c] = baseH + sampleBilinear(height, mapSize, u, v) * reliefH;
    }
  }

  // Vertex counts:
  // Top surface: cols * cols
  // If watertight:
  //   4 side walls (each needs 2 * cols vertices for crisp edge normals) = 8 * cols
  //   Bottom cap (4 corners + center, or 4*N perimeter + 1 center = 4*N + 1)
  const wallVertCount = watertight ? 8 * cols : 0;
  const bottomVertCount = watertight ? 4 * N + 1 : 0;
  const totalVerts = topVertCount + wallVertCount + bottomVertCount;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  // Triangle counts:
  // Top: N * N * 2
  // 4 Walls: 4 * N * 2
  // Bottom: 4 * N
  const topTriCount = N * N * 2;
  const wallTriCount = watertight ? 4 * N * 2 : 0;
  const bottomTriCount = watertight ? 4 * N : 0;
  const totalIndices = (topTriCount + wallTriCount + bottomTriCount) * 3;
  const indices = new Uint32Array(totalIndices);

  // 1. Top surface vertices (X = -half..+half, Z = -half..+half, Y = height)
  for (let r = 0; r <= N; r++) {
    const v = r / N;
    const z = -half + v * (half * 2);
    for (let c = 0; c <= N; c++) {
      const u = c / N;
      const x = -half + u * (half * 2);
      const vi = r * cols + c;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = gridH[vi];
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = 1 - v; // Three.js CanvasTexture flipY=true
    }
  }

  let idxPtr = 0;
  // Top surface triangles (CCW looking from +Y)
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices[idxPtr++] = a;
      indices[idxPtr++] = d;
      indices[idxPtr++] = b;
      indices[idxPtr++] = b;
      indices[idxPtr++] = d;
      indices[idxPtr++] = e;
    }
  }

  if (watertight) {
    let vPtr = topVertCount;

    const addWall = (
      getCoord: (i: number) => { x: number; yTop: number; z: number; u: number; v: number },
      flipWinding: boolean
    ) => {
      const start = vPtr;
      for (let i = 0; i <= N; i++) {
        const pt = getCoord(i);
        // Top vertex of wall
        positions[vPtr * 3] = pt.x;
        positions[vPtr * 3 + 1] = pt.yTop;
        positions[vPtr * 3 + 2] = pt.z;
        uvs[vPtr * 2] = pt.u;
        uvs[vPtr * 2 + 1] = 1 - pt.v;
        vPtr++;
        // Bottom vertex of wall (y = 0)
        positions[vPtr * 3] = pt.x;
        positions[vPtr * 3 + 1] = 0;
        positions[vPtr * 3 + 2] = pt.z;
        uvs[vPtr * 2] = pt.u;
        uvs[vPtr * 2 + 1] = 1 - pt.v;
        vPtr++;
      }
      for (let i = 0; i < N; i++) {
        const t0 = start + i * 2;
        const b0 = t0 + 1;
        const t1 = start + (i + 1) * 2;
        const b1 = t1 + 1;
        if (!flipWinding) {
          indices[idxPtr++] = t0;
          indices[idxPtr++] = t1;
          indices[idxPtr++] = b0;
          indices[idxPtr++] = t1;
          indices[idxPtr++] = b1;
          indices[idxPtr++] = b0;
        } else {
          indices[idxPtr++] = t0;
          indices[idxPtr++] = b0;
          indices[idxPtr++] = t1;
          indices[idxPtr++] = t1;
          indices[idxPtr++] = b0;
          indices[idxPtr++] = b1;
        }
      }
    };

    // North wall (r = 0, z = -half, outward normal -Z)
    addWall((i) => {
      const u = i / N;
      return { x: -half + u * half * 2, yTop: gridH[i], z: -half, u, v: 0 };
    }, false);

    // South wall (r = N, z = +half, outward normal +Z)
    addWall((i) => {
      const u = i / N;
      return { x: -half + u * half * 2, yTop: gridH[N * cols + i], z: half, u, v: 1 };
    }, true);

    // West wall (c = 0, x = -half, outward normal -X)
    addWall((i) => {
      const v = i / N;
      return { x: -half, yTop: gridH[i * cols], z: -half + v * half * 2, u: 0, v };
    }, true);

    // East wall (c = N, x = +half, outward normal +X)
    addWall((i) => {
      const v = i / N;
      return { x: half, yTop: gridH[i * cols + N], z: -half + v * half * 2, u: 1, v };
    }, false);

    // Bottom cap (y = 0, outward normal -Y)
    const centerIdx = vPtr;
    positions[vPtr * 3] = 0;
    positions[vPtr * 3 + 1] = 0;
    positions[vPtr * 3 + 2] = 0;
    uvs[vPtr * 2] = 0.5;
    uvs[vPtr * 2 + 1] = 0.5;
    vPtr++;

    const perimStart = vPtr;
    // Perimeter loop clockwise from +Y (CCW from -Y): North -> East -> South -> West
    for (let i = 0; i < N; i++) {
      const t = i / N;
      positions[vPtr * 3] = -half + t * half * 2;
      positions[vPtr * 3 + 1] = 0;
      positions[vPtr * 3 + 2] = -half;
      uvs[vPtr * 2] = t;
      uvs[vPtr * 2 + 1] = 1;
      vPtr++;
    }
    for (let i = 0; i < N; i++) {
      const t = i / N;
      positions[vPtr * 3] = half;
      positions[vPtr * 3 + 1] = 0;
      positions[vPtr * 3 + 2] = -half + t * half * 2;
      uvs[vPtr * 2] = 1;
      uvs[vPtr * 2 + 1] = 1 - t;
      vPtr++;
    }
    for (let i = 0; i < N; i++) {
      const t = i / N;
      positions[vPtr * 3] = half - t * half * 2;
      positions[vPtr * 3 + 1] = 0;
      positions[vPtr * 3 + 2] = half;
      uvs[vPtr * 2] = 1 - t;
      uvs[vPtr * 2 + 1] = 0;
      vPtr++;
    }
    for (let i = 0; i < N; i++) {
      const t = i / N;
      positions[vPtr * 3] = -half;
      positions[vPtr * 3 + 1] = 0;
      positions[vPtr * 3 + 2] = half - t * half * 2;
      uvs[vPtr * 2] = 0;
      uvs[vPtr * 2 + 1] = t;
      vPtr++;
    }

    const perimCount = 4 * N;
    for (let i = 0; i < perimCount; i++) {
      const p0 = perimStart + i;
      const p1 = perimStart + ((i + 1) % perimCount);
      // Outward normal is -Y: (center, p0, p1) -> cross(p0-c, p1-c) points -Y
      indices[idxPtr++] = centerIdx;
      indices[idxPtr++] = p0;
      indices[idxPtr++] = p1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Generates an exact Z-up millimeter Binary STL buffer with 100% watertight manifold topology.
 * Every edge in the solid mesh is shared by exactly 2 triangles with consistent outward normals.
 */
export function buildBinarySTLBuffer(opts: {
  height: Float32Array;
  mapSize: number;
  gridN: number;
  sizeMm: number;
  reliefHeightMm: number;
  baseThicknessMm: number;
  watertight: boolean;
}): ArrayBuffer {
  const { height, mapSize, gridN, sizeMm, reliefHeightMm, baseThicknessMm, watertight } = opts;
  const N = gridN;
  const cols = N + 1;
  const half = sizeMm * 0.5;

  // Precompute top surface Z in millimeters (Z-up, Y flipped so image top = +Y in CNC space)
  const topZ = new Float32Array(cols * cols);
  for (let r = 0; r <= N; r++) {
    const v = r / N;
    for (let c = 0; c <= N; c++) {
      const u = c / N;
      topZ[r * cols + c] = baseThicknessMm + sampleBilinear(height, mapSize, u, v) * reliefHeightMm;
    }
  }

  const topTriCount = N * N * 2;
  const wallTriCount = watertight ? 4 * N * 2 : 0;
  const bottomTriCount = watertight ? 4 * N : 0;
  const totalTriangles = topTriCount + wallTriCount + bottomTriCount;

  const bufferLength = 84 + totalTriangles * 50;
  const buffer = new ArrayBuffer(bufferLength);
  const view = new DataView(buffer);

  // 80-byte ASCII header
  const header = `Pattern Bump Studio Binary STL | ${sizeMm.toFixed(1)}x${sizeMm.toFixed(1)}mm Z-up`;
  for (let i = 0; i < Math.min(header.length, 80); i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, totalTriangles, true);

  let offset = 84;

  const writeTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len;
      ny /= len;
      nz /= len;
    }

    view.setFloat32(offset, nx, true); offset += 4;
    view.setFloat32(offset, ny, true); offset += 4;
    view.setFloat32(offset, nz, true); offset += 4;

    view.setFloat32(offset, ax, true); offset += 4;
    view.setFloat32(offset, ay, true); offset += 4;
    view.setFloat32(offset, az, true); offset += 4;

    view.setFloat32(offset, bx, true); offset += 4;
    view.setFloat32(offset, by, true); offset += 4;
    view.setFloat32(offset, bz, true); offset += 4;

    view.setFloat32(offset, cx, true); offset += 4;
    view.setFloat32(offset, cy, true); offset += 4;
    view.setFloat32(offset, cz, true); offset += 4;

    view.setUint16(offset, 0, true); offset += 2;
  };

  const getX = (c: number) => -half + (c / N) * sizeMm;
  const getY = (r: number) => half - (r / N) * sizeMm; // r=0 -> +half, r=N -> -half

  // 1. Top relief surface (outward normal +Z)
  for (let r = 0; r < N; r++) {
    const y0 = getY(r);
    const y1 = getY(r + 1);
    for (let c = 0; c < N; c++) {
      const x0 = getX(c);
      const x1 = getX(c + 1);
      const z00 = topZ[r * cols + c];
      const z10 = topZ[r * cols + c + 1];
      const z01 = topZ[(r + 1) * cols + c];
      const z11 = topZ[(r + 1) * cols + c + 1];

      // CCW from +Z: (x0,y0) -> (x0,y1) -> (x1,y0)
      writeTri(x0, y0, z00, x0, y1, z01, x1, y0, z10);
      writeTri(x1, y0, z10, x0, y1, z01, x1, y1, z11);
    }
  }

  if (watertight) {
    // 2. Four watertight side walls (outward normals)
    // North edge (r = 0, y = +half, normal +Y)
    for (let c = 0; c < N; c++) {
      const x0 = getX(c);
      const x1 = getX(c + 1);
      const z0 = topZ[c];
      const z1 = topZ[c + 1];
      writeTri(x0, half, z0, x1, half, z1, x0, half, 0);
      writeTri(x1, half, z1, x1, half, 0, x0, half, 0);
    }
    // South edge (r = N, y = -half, normal -Y)
    for (let c = 0; c < N; c++) {
      const x0 = getX(c);
      const x1 = getX(c + 1);
      const z0 = topZ[N * cols + c];
      const z1 = topZ[N * cols + c + 1];
      writeTri(x0, -half, z0, x0, -half, 0, x1, -half, z1);
      writeTri(x1, -half, z1, x0, -half, 0, x1, -half, 0);
    }
    // West edge (c = 0, x = -half, normal -X)
    for (let r = 0; r < N; r++) {
      const y0 = getY(r);
      const y1 = getY(r + 1);
      const z0 = topZ[r * cols];
      const z1 = topZ[(r + 1) * cols];
      writeTri(-half, y0, z0, -half, y0, 0, -half, y1, z1);
      writeTri(-half, y1, z1, -half, y0, 0, -half, y1, 0);
    }
    // East edge (c = N, x = +half, normal +X)
    for (let r = 0; r < N; r++) {
      const y0 = getY(r);
      const y1 = getY(r + 1);
      const z0 = topZ[r * cols + N];
      const z1 = topZ[(r + 1) * cols + N];
      writeTri(half, y0, z0, half, y1, z1, half, y0, 0);
      writeTri(half, y1, z1, half, y1, 0, half, y0, 0);
    }

    // 3. Bottom cap at z = 0 (outward normal -Z), sharing exact perimeter vertices
    // North edge: x0 -> x1 at y = +half
    for (let c = 0; c < N; c++) {
      writeTri(0, 0, 0, getX(c), half, 0, getX(c + 1), half, 0);
    }
    // East edge: y0 -> y1 at x = +half
    for (let r = 0; r < N; r++) {
      writeTri(0, 0, 0, half, getY(r), 0, half, getY(r + 1), 0);
    }
    // South edge: x1 -> x0 at y = -half
    for (let c = N - 1; c >= 0; c--) {
      writeTri(0, 0, 0, getX(c + 1), -half, 0, getX(c), -half, 0);
    }
    // West edge: y1 -> y0 at x = -half
    for (let r = N - 1; r >= 0; r--) {
      writeTri(0, 0, 0, -half, getY(r + 1), 0, -half, getY(r), 0);
    }
  }

  return buffer;
}
