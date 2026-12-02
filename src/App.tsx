import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_STUDIO_PARAMS,
  type StudioParams,
  type View2DMode,
} from './types/studio';
import { generatePatternMaps } from './engine/patternGenerator';
import { postProcessHeightMap } from './engine/postProcess';
import { SidebarControls } from './components/SidebarControls';
import { Viewport2D } from './components/Viewport2D';
import { Viewport3D } from './components/Viewport3D';
import { ExportBar } from './components/ExportBar';

export default function App() {
  const [params, setParams] = useState<StudioParams>(DEFAULT_STUDIO_PARAMS);
  const [isDragging, setIsDragging] = useState(false);
  const [settled, setSettled] = useState(true);

  const [view2DMode, setView2DMode] = useState<View2DMode>('bump');
  const [tile2x2, setTile2x2] = useState(false);
  const [zoom100, setZoom100] = useState(false);

  // Resizable split ratio between top 2D viewport and bottom 3D viewport
  const [splitPct, setSplitPct] = useState(45);
  const rightColRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);

  const settleTimerRef = useRef<number | null>(null);

  const scheduleSettle = useCallback(() => {
    setSettled(false);
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      setSettled(true);
      settleTimerRef.current = null;
    }, 110);
  }, []);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const handleParamChange = useCallback(
    <K extends keyof StudioParams>(key: K, value: StudioParams[K]) => {
      setParams((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
      // Only defer high-res map rebuild for map-affecting parameters
      if (
        key !== 'cameraZoom' &&
        key !== 'lightAzimuth' &&
        key !== 'lightElevation' &&
        key !== 'specular' &&
        key !== 'exportResolution' &&
        key !== 'exportMeshRes' &&
        key !== 'embedMapsInGlb'
      ) {
        scheduleSettle();
      }
    },
    [scheduleSettle]
  );

  const handleBatchChange = useCallback(
    (patch: Partial<StudioParams>) => {
      setParams((prev) => ({ ...prev, ...patch }));
      scheduleSettle();
    },
    [scheduleSettle]
  );

  const handleDragStart = useCallback(() => {
    setIsDragging(true);
    setSettled(false);
  }, []);

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
    scheduleSettle();
  }, [scheduleSettle]);

  const handleMaskCenterChange = useCallback((x: number, y: number) => {
    setParams((prev) => ({ ...prev, maskX: x, maskY: y }));
  }, []);

  const handlePresetLighting = useCallback((azimuth: number, elevation: number) => {
    setParams((prev) => ({
      ...prev,
      lightAzimuth: azimuth,
      lightElevation: elevation,
    }));
  }, []);

  const handleCameraZoomSync = useCallback((zoom: number) => {
    setParams((prev) =>
      Math.abs(prev.cameraZoom - zoom) > 0.02 ? { ...prev, cameraZoom: zoom } : prev
    );
  }, []);

  // Responsive preview resolution: 256px while actively dragging sliders, 512px (or 1024px for 100% zoom) when settled
  const previewSize = isDragging || !settled ? 256 : zoom100 ? 1024 : 512;

  // Stage 1: Raw procedural pattern Float32Array (recomputed only when pattern/transform changes)
  const rawMaps = useMemo(
    () => generatePatternMaps(previewSize, params),
    [
      previewSize,
      params.category,
      params.subPattern,
      params.gap,
      params.roundness,
      params.threadIntensity,
      params.fiberFrequency,
      params.repeat,
      params.stretchY,
      params.freeRotation,
      params.offsetX,
      params.offsetY,
      params.rotate45,
      params.seed,
    ]
  );

  // Stage 2: Post-processed Float32Array heightmap (blur, grain, gamma, invert, circular ZBrush mask)
  const processedHeight = useMemo(
    () => postProcessHeightMap(rawMaps.height, rawMaps.size, params),
    [
      rawMaps,
      params.blur,
      params.grain,
      params.gamma,
      params.invert,
      params.seed,
      params.maskEnabled,
      params.maskX,
      params.maskY,
      params.maskRadius,
      params.maskFalloff,
      params.maskCurve,
      params.maskBgLevel,
    ]
  );

  // Horizontal splitter drag handler between 2D & 3D viewports
  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingSplitRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSplitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current || !rightColRef.current) return;
    const rect = rightColRef.current.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const pct = (relY / Math.max(1, rect.height)) * 100;
    setSplitPct(Math.max(25, Math.min(72, pct)));
  };

  const handleSplitPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingSplitRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#0d0f12] text-[#f1f3f5]">
      {/* Left Scrollable Sidebar Controls */}
      <SidebarControls
        params={params}
        onChange={handleParamChange}
        onBatchChange={handleBatchChange}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      />

      {/* Right Main Area: Stacked 2D + 3D Viewports + Bottom Export Bar */}
      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        <div ref={rightColRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Top Viewport: 2D Preview */}
          <div style={{ height: `${splitPct}%` }} className="min-h-0 shrink-0">
            <Viewport2D
              heightMap={processedHeight}
              materialMix={rawMaps.materialMix}
              mapSize={rawMaps.size}
              params={params}
              viewMode={view2DMode}
              onViewModeChange={setView2DMode}
              tile2x2={tile2x2}
              onTile2x2Change={setTile2x2}
              zoom100={zoom100}
              onZoom100Change={setZoom100}
              onMaskCenterChange={handleMaskCenterChange}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            />
          </div>

          {/* Interactive Splitter Handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="ปรับสัดส่วนมุมมอง 2D และ 3D"
            onPointerDown={handleSplitPointerDown}
            onPointerMove={handleSplitPointerMove}
            onPointerUp={handleSplitPointerUp}
            onPointerCancel={handleSplitPointerUp}
            className="h-1.5 shrink-0 bg-[#1a1f28] hover:bg-[#e59a3c]/60 border-y border-white/10 cursor-row-resize transition-colors flex items-center justify-center"
          >
            <div className="w-10 h-0.5 rounded-full bg-white/25" />
          </div>

          {/* Bottom Viewport: 3D Relief Preview */}
          <div className="flex-1 min-h-0">
            <Viewport3D
              heightMap={processedHeight}
              materialMix={rawMaps.materialMix}
              mapSize={rawMaps.size}
              isInteracting={isDragging || !settled}
              params={params}
              onPresetLighting={handlePresetLighting}
              onCameraZoomSync={handleCameraZoomSync}
            />
          </div>
        </div>

        {/* Bottom Export Bar */}
        <ExportBar params={params} />
      </main>
    </div>
  );
}
