import React, { useEffect, useRef } from 'react';
import type { StudioParams, View2DMode } from '../types/studio';
import { renderHeightToRGBA } from '../engine/postProcess';

interface Viewport2DProps {
  heightMap: Float32Array;
  materialMix: Float32Array;
  mapSize: number;
  params: StudioParams;
  viewMode: View2DMode;
  onViewModeChange: (mode: View2DMode) => void;
  tile2x2: boolean;
  onTile2x2Change: (tile: boolean) => void;
  zoom100: boolean;
  onZoom100Change: (zoom: boolean) => void;
  onMaskCenterChange: (x: number, y: number) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

export const Viewport2D: React.FC<Viewport2DProps> = ({
  heightMap,
  materialMix,
  mapSize,
  params,
  viewMode,
  onViewModeChange,
  tile2x2,
  onTile2x2Change,
  zoom100,
  onZoom100Change,
  onMaskCenterChange,
  onDragStart,
  onDragEnd,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const draggingMaskRef = useRef(false);

  // Render 2D preview whenever map, mode, tiling, or mask overlay changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement('canvas');
    }
    const off = offscreenRef.current;
    if (off.width !== mapSize || off.height !== mapSize) {
      off.width = mapSize;
      off.height = mapSize;
    }

    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    const rgba = renderHeightToRGBA(heightMap, materialMix, mapSize, viewMode, params);
    const imgData = offCtx.createImageData(mapSize, mapSize);
    imgData.data.set(rgba);
    offCtx.putImageData(imgData, 0, 0);

    const outSize = tile2x2 ? mapSize * 2 : mapSize;
    if (canvas.width !== outSize || canvas.height !== outSize) {
      canvas.width = outSize;
      canvas.height = outSize;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, outSize, outSize);
    if (tile2x2) {
      ctx.drawImage(off, 0, 0);
      ctx.drawImage(off, mapSize, 0);
      ctx.drawImage(off, 0, mapSize);
      ctx.drawImage(off, mapSize, mapSize);

      // Subtle hairline seam guide so user can inspect seamless tiling
      ctx.save();
      ctx.strokeStyle = 'rgba(229, 154, 60, 0.28)';
      ctx.lineWidth = Math.max(1, outSize / 512);
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(mapSize, 0);
      ctx.lineTo(mapSize, outSize);
      ctx.moveTo(0, mapSize);
      ctx.lineTo(outSize, mapSize);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.drawImage(off, 0, 0);
    }

    // Draw interactive Circular Mask reticle overlay (preview only, never exported)
    if (params.maskEnabled) {
      const tileSpan = tile2x2 ? mapSize : outSize;
      const cx = params.maskX * tileSpan;
      const cy = params.maskY * tileSpan;
      const outerR = params.maskRadius * tileSpan;
      const innerR = Math.max(0, (params.maskRadius - params.maskFalloff) * tileSpan);

      ctx.save();
      const lw = Math.max(1.25, outSize / 420);
      ctx.lineWidth = lw;

      // Outer radius ring
      ctx.strokeStyle = 'rgba(229, 154, 60, 0.85)';
      ctx.setLineDash([5 * lw, 4 * lw]);
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // Inner falloff ring
      if (innerR > 2) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.setLineDash([3 * lw, 4 * lw]);
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Precision center crosshair
      ctx.setLineDash([]);
      ctx.strokeStyle = '#f0ad54';
      const arm = 8 * lw;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy + arm);
      ctx.stroke();

      ctx.fillStyle = '#f0ad54';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5 * lw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, [heightMap, materialMix, mapSize, viewMode, tile2x2, params]);

  const updateMaskFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let nx = (e.clientX - rect.left) / rect.width;
    let ny = (e.clientY - rect.top) / rect.height;

    if (tile2x2) {
      nx = (nx * 2) % 1;
      ny = (ny * 2) % 1;
    }

    nx = Math.max(0, Math.min(1, nx));
    ny = Math.max(0, Math.min(1, ny));
    onMaskCenterChange(Number(nx.toFixed(3)), Number(ny.toFixed(3)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!params.maskEnabled) return;
    draggingMaskRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onDragStart();
    updateMaskFromPointer(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingMaskRef.current || !params.maskEnabled) return;
    updateMaskFromPointer(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingMaskRef.current) return;
    draggingMaskRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onDragEnd();
  };

  const displayDim = tile2x2 ? mapSize * 2 : mapSize;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d0f12]">
      {/* 2D Viewport Header Bar */}
      <div className="shrink-0 h-10 px-3.5 bg-[#141820] border-b border-white/8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-[#eef1f6] whitespace-nowrap">
            ตัวอย่าง 2D
          </span>
          <span className="text-[11px] font-mono-tabular text-[#828c9e] whitespace-nowrap truncate">
            {mapSize}×{mapSize} px{params.maskEnabled ? ' · ลากบนภาพเพื่อย้ายหน้ากาก' : ''}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <select
            aria-label="โหมดการแสดงผล 2D"
            value={viewMode}
            onChange={(e) => onViewModeChange(e.target.value as View2DMode)}
            className="px-2 py-1 text-xs text-[#e8ecf4] bg-[#1b2029] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
          >
            <option value="bump" className="bg-[#1b2029]">
              Bump ระดับเทา
            </option>
            <option value="normal" className="bg-[#1b2029]">
              Normal map
            </option>
            <option value="albedo" className="bg-[#1b2029]">
              สี Albedo
            </option>
          </select>

          <label className="flex items-center gap-1.5 text-xs text-[#c7d0de] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={tile2x2}
              onChange={(e) => onTile2x2Change(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-white/20 bg-[#1b2029] accent-[#e59a3c]"
            />
            <span>ปูต่อเนื่อง 2×2</span>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[#c7d0de] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={zoom100}
              onChange={(e) => onZoom100Change(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-white/20 bg-[#1b2029] accent-[#e59a3c]"
            />
            <span>ดู 100%</span>
          </label>
        </div>
      </div>

      {/* 2D Canvas Stage */}
      <div
        className={`flex-1 min-h-0 relative bg-[#0a0c0f] ${
          zoom100
            ? 'overflow-auto studio-scroll p-3 flex items-start justify-center'
            : 'overflow-hidden p-3 flex items-center justify-center'
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={
            zoom100
              ? { width: `${displayDim}px`, height: `${displayDim}px` }
              : undefined
          }
          className={`border border-white/12 shadow-[0_8px_28px_rgba(0,0,0,0.6)] bg-[#08090c] ${
            zoom100 ? 'shrink-0' : 'max-w-full max-h-full aspect-square object-contain'
          } ${params.maskEnabled ? 'cursor-crosshair' : 'cursor-default'}`}
        />
      </div>
    </div>
  );
};
