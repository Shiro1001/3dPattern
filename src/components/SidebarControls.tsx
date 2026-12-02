import React, { useState } from 'react';
import { Shuffle } from 'lucide-react';
import {
  PATTERN_CATEGORIES,
  SUB_PATTERNS,
  type FalloffCurve,
  type MaskBackgroundLevel,
  type PatternCategory,
  type StudioParams,
} from '../types/studio';
import { AccordionSection } from './AccordionSection';
import { SliderControl } from './SliderControl';

interface SidebarControlsProps {
  params: StudioParams;
  onChange: <K extends keyof StudioParams>(key: K, value: StudioParams[K]) => void;
  onBatchChange: (patch: Partial<StudioParams>) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

export const SidebarControls: React.FC<SidebarControlsProps> = ({
  params,
  onChange,
  onBatchChange,
  onDragStart,
  onDragEnd,
}) => {
  const [openSections, setOpenSections] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: false,
    5: false,
  });

  const toggleSection = (idx: number) => {
    setOpenSections((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCategorySelect = (cat: PatternCategory) => {
    const firstSub = SUB_PATTERNS[cat][0];
    onBatchChange({
      category: cat,
      subPattern: firstSub.id,
    });
  };

  const handleRandomSeed = () => {
    const nextSeed = Math.floor(Math.random() * 99999) + 1;
    onChange('seed', nextSeed);
  };

  const currentSubPatterns = SUB_PATTERNS[params.category];

  return (
    <aside className="w-[330px] xl:w-[360px] shrink-0 h-full bg-[#13161c] border-r border-white/10 flex flex-col select-none">
      {/* Studio Brand Header */}
      <div className="px-4 py-3.5 border-b border-white/10 shrink-0">
        <h1 className="text-[15px] font-bold text-[#f4f6f9] tracking-tight whitespace-nowrap">
          Pattern Bump Studio
        </h1>
        <p className="text-[11px] text-[#8c96a6] mt-0.5 truncate">
          สร้างแผนที่ความสูง 16-bit และโมเดลนูนต่ำ 3D
        </p>
      </div>

      {/* Scrollable 5 Accordion Sections */}
      <div className="flex-1 overflow-y-auto studio-scroll">
        {/* 1 · เลือกลาย */}
        <AccordionSection
          title="1 · เลือกลาย"
          isOpen={openSections[1]}
          onToggle={() => toggleSection(1)}
        >
          {/* Category interactive filter buttons */}
          <div className="flex flex-wrap gap-1.5">
            {PATTERN_CATEGORIES.map((cat) => {
              const active = params.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleCategorySelect(cat.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e59a3c] ${
                    active
                      ? 'bg-[#e59a3c] text-[#111318] font-semibold'
                      : 'bg-[#1b2029] text-[#b8c1d0] hover:bg-[#232936] hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Sub-pattern dropdown */}
          <div className="space-y-1.5">
            <label
              htmlFor="sub-pattern-select"
              className="block text-xs text-[#b4bdcc]"
            >
              รูปแบบลายย่อย
            </label>
            <select
              id="sub-pattern-select"
              value={params.subPattern}
              onChange={(e) => onChange('subPattern', e.target.value)}
              className="w-full px-2.5 py-2 text-xs text-[#f1f3f5] bg-[#1a1f28] border border-white/10 rounded-md focus:outline-none focus:border-[#e59a3c]"
            >
              {currentSubPatterns.map((sp) => (
                <option key={sp.id} value={sp.id} className="bg-[#1a1f28]">
                  {sp.label}
                </option>
              ))}
            </select>
          </div>

          {/* Procedural sliders */}
          <SliderControl
            label="ร่อง / ช่องว่างระหว่างเส้น"
            value={params.gap}
            min={0}
            max={0.45}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('gap', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความกลมของเส้น"
            value={params.roundness}
            min={0}
            max={1}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('roundness', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความเข้มลายเส้นด้าย"
            value={params.threadIntensity}
            min={0}
            max={1}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('threadIntensity', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความถี่เส้นใย"
            value={params.fiberFrequency}
            min={1}
            max={24}
            step={1}
            decimals={0}
            onChange={(v) => onChange('fiberFrequency', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        </AccordionSection>

        {/* 2 · ขนาด / ระยะลาย */}
        <AccordionSection
          title="2 · ขนาด / ระยะลาย"
          isOpen={openSections[2]}
          onToggle={() => toggleSection(2)}
        >
          <SliderControl
            label="จำนวนลายต่อภาพ (ต่อลายอัตโนมัติ)"
            value={params.repeat}
            min={1}
            max={16}
            step={1}
            decimals={0}
            unit="รอบ"
            onChange={(v) => onChange('repeat', Math.round(v))}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ยืดลายแนวตั้ง"
            value={params.stretchY}
            min={0.25}
            max={4.0}
            step={0.05}
            decimals={2}
            unit="×"
            onChange={(v) => onChange('stretchY', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="หมุนอิสระ"
            value={params.freeRotation}
            min={0}
            max={360}
            step={1}
            decimals={0}
            unit="°"
            onChange={(v) => onChange('freeRotation', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="เลื่อนลายแนวนอน (Offset X)"
            value={params.offsetX}
            min={-1}
            max={1}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('offsetX', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="เลื่อนลายแนวตั้ง (Offset Y)"
            value={params.offsetY}
            min={-1}
            max={1}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('offsetY', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />

          <div className="flex items-center justify-between pt-1 gap-2">
            <label className="flex items-center gap-2 text-xs text-[#d6dce6] cursor-pointer">
              <input
                type="checkbox"
                checked={params.rotate45}
                onChange={(e) => onChange('rotate45', e.target.checked)}
                className="w-3.5 h-3.5 rounded border-white/20 bg-[#1a1f28] accent-[#e59a3c]"
              />
              <span>หมุนลาย 45° (ต่อลายไร้รอยต่อ)</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleRandomSeed}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#e9edf5] bg-[#1c212b] hover:bg-[#252c39] border border-white/10 rounded-md transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#e59a3c]" />
            <span>สุ่มลายใหม่ (Seed #{params.seed})</span>
          </button>
        </AccordionSection>

        {/* 3 · ปรับแต่งบั๊มแมพ */}
        <AccordionSection
          title="3 · ปรับแต่งบั๊มแมพ"
          isOpen={openSections[3]}
          onToggle={() => toggleSection(3)}
        >
          <SliderControl
            label="ความคมชัด / คอนทราสต์ (Gamma)"
            value={params.gamma}
            min={0.3}
            max={3.0}
            step={0.02}
            decimals={2}
            onChange={(v) => onChange('gamma', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความนุ่ม / เบลอ"
            value={params.blur}
            min={0}
            max={8}
            step={0.1}
            decimals={1}
            unit="px"
            onChange={(v) => onChange('blur', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ผิวหยาบ (Grain)"
            value={params.grain}
            min={0}
            max={0.5}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('grain', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />

          <label className="flex items-center gap-2 text-xs text-[#d6dce6] cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={params.invert}
              onChange={(e) => onChange('invert', e.target.checked)}
              className="w-3.5 h-3.5 rounded border-white/20 bg-[#1a1f28] accent-[#e59a3c]"
            />
            <span>กลับค่า สูง↔ต่ำ (Invert)</span>
          </label>

          {/* Circular Mask (ZBrush Alpha) */}
          <div className="pt-2.5 border-t border-white/8 space-y-3">
            <label className="flex items-center justify-between text-xs font-medium text-[#e9edf5] cursor-pointer">
              <span>หน้ากากวงกลมไล่ขอบ (ZBrush Alpha)</span>
              <input
                type="checkbox"
                checked={params.maskEnabled}
                onChange={(e) => onChange('maskEnabled', e.target.checked)}
                className="w-3.5 h-3.5 rounded border-white/20 bg-[#1a1f28] accent-[#e59a3c]"
              />
            </label>

            {params.maskEnabled && (
              <div className="space-y-3 pl-0.5">
                <p className="text-[11px] text-[#8c96a6]">
                  คลิกและลากบนภาพ 2D เพื่อย้ายจุดศูนย์กลางหน้ากากได้โดยตรง
                </p>
                <SliderControl
                  label="ตำแหน่ง X"
                  value={params.maskX}
                  min={0}
                  max={1}
                  step={0.01}
                  decimals={2}
                  onChange={(v) => onChange('maskX', v)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                />
                <SliderControl
                  label="ตำแหน่ง Y"
                  value={params.maskY}
                  min={0}
                  max={1}
                  step={0.01}
                  decimals={2}
                  onChange={(v) => onChange('maskY', v)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                />
                <SliderControl
                  label="รัศมีวงกลม (Radius)"
                  value={params.maskRadius}
                  min={0.05}
                  max={0.7}
                  step={0.01}
                  decimals={2}
                  onChange={(v) => onChange('maskRadius', v)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                />
                <SliderControl
                  label="ความกว้างไล่ขอบ (Falloff)"
                  value={params.maskFalloff}
                  min={0.01}
                  max={0.5}
                  step={0.01}
                  decimals={2}
                  onChange={(v) => onChange('maskFalloff', v)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                />

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[#9aa4b5]">
                      เส้นโค้งไล่ขอบ
                    </label>
                    <select
                      value={params.maskCurve}
                      onChange={(e) =>
                        onChange('maskCurve', e.target.value as FalloffCurve)
                      }
                      className="w-full px-2 py-1.5 text-xs text-[#f1f3f5] bg-[#1a1f28] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
                    >
                      <option value="smooth" className="bg-[#1a1f28]">
                        นุ่ม (Smooth)
                      </option>
                      <option value="linear" className="bg-[#1a1f28]">
                        เส้นตรง (Linear)
                      </option>
                      <option value="dome" className="bg-[#1a1f28]">
                        โดม (Dome)
                      </option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[#9aa4b5]">
                      ระดับพื้นหลัง
                    </label>
                    <select
                      value={params.maskBgLevel}
                      onChange={(e) =>
                        onChange(
                          'maskBgLevel',
                          e.target.value as MaskBackgroundLevel
                        )
                      }
                      className="w-full px-2 py-1.5 text-xs text-[#f1f3f5] bg-[#1a1f28] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
                    >
                      <option value="black" className="bg-[#1a1f28]">
                        ดำ = ต่ำสุด
                      </option>
                      <option value="midgray" className="bg-[#1a1f28]">
                        เทากลาง 50%
                      </option>
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Export Resolution dropdown */}
          <div className="pt-2 border-t border-white/8 space-y-1.5">
            <label
              htmlFor="export-res-select"
              className="block text-xs text-[#b4bdcc]"
            >
              ความละเอียดภาพส่งออก
            </label>
            <select
              id="export-res-select"
              value={params.exportResolution}
              onChange={(e) =>
                onChange(
                  'exportResolution',
                  Number(e.target.value) as 1024 | 2048 | 4096
                )
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular text-[#f1f3f5] bg-[#1a1f28] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
            >
              <option value={1024} className="bg-[#1a1f28]">
                1024 × 1024 px
              </option>
              <option value={2048} className="bg-[#1a1f28]">
                2048 × 2048 px (มาตรฐาน)
              </option>
              <option value={4096} className="bg-[#1a1f28]">
                4096 × 4096 px (คมชัดสูง)
              </option>
            </select>
          </div>
        </AccordionSection>

        {/* 4 · โมเดลนูนต่ำ 3D */}
        <AccordionSection
          title="4 · โมเดลนูนต่ำ 3D"
          isOpen={openSections[4]}
          onToggle={() => toggleSection(4)}
        >
          <SliderControl
            label="ขนาดกว้าง × ยาว"
            value={params.sizeMm}
            min={20}
            max={400}
            step={1}
            decimals={0}
            unit="mm"
            editable
            onChange={(v) => onChange('sizeMm', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความนูนสูง"
            value={params.reliefHeightMm}
            min={0.2}
            max={25.0}
            step={0.1}
            decimals={1}
            unit="mm"
            editable
            onChange={(v) => onChange('reliefHeightMm', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
          <SliderControl
            label="ความหนาฐาน"
            value={params.baseThicknessMm}
            min={0.5}
            max={20.0}
            step={0.1}
            decimals={1}
            unit="mm"
            editable
            onChange={(v) => onChange('baseThicknessMm', v)}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />

          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="mesh-res-select"
              className="block text-xs text-[#b4bdcc]"
            >
              ความละเอียดเมชส่งออก
            </label>
            <select
              id="mesh-res-select"
              value={params.exportMeshRes}
              onChange={(e) =>
                onChange(
                  'exportMeshRes',
                  Number(e.target.value) as 128 | 256 | 512
                )
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular text-[#f1f3f5] bg-[#1a1f28] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
            >
              <option value={128} className="bg-[#1a1f28]">
                128 × 128 (~33k หน้า)
              </option>
              <option value={256} className="bg-[#1a1f28]">
                256 × 256 (~132k หน้า · มาตรฐาน)
              </option>
              <option value={512} className="bg-[#1a1f28]">
                512 × 512 (~526k หน้า · ละเอียดมาก)
              </option>
            </select>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-[#d6dce6] cursor-pointer">
              <input
                type="checkbox"
                checked={params.watertightBase}
                onChange={(e) => onChange('watertightBase', e.target.checked)}
                className="w-3.5 h-3.5 rounded border-white/20 bg-[#1a1f28] accent-[#e59a3c]"
              />
              <span>ฐานทึบปิดสนิท (Watertight solid base)</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-[#d6dce6] cursor-pointer">
              <input
                type="checkbox"
                checked={params.embedMapsInGlb}
                onChange={(e) => onChange('embedMapsInGlb', e.target.checked)}
                className="w-3.5 h-3.5 rounded border-white/20 bg-[#1a1f28] accent-[#e59a3c]"
              />
              <span>ฝังสี + Normal map ลงใน GLB</span>
            </label>
          </div>
        </AccordionSection>

        {/* 5 · มุมกล้อง / แสง / สี */}
        <AccordionSection
          title="5 · มุมกล้อง / แสง / สี"
          isOpen={openSections[5]}
          onToggle={() => toggleSection(5)}
        >
          <SliderControl
            label="ระยะกล้อง (Zoom)"
            value={params.cameraZoom}
            min={0.65}
            max={2.8}
            step={0.02}
            decimals={2}
            unit="×"
            onChange={(v) => onChange('cameraZoom', v)}
          />
          <SliderControl
            label="ทิศแสง (Light Azimuth)"
            value={params.lightAzimuth}
            min={0}
            max={360}
            step={1}
            decimals={0}
            unit="°"
            onChange={(v) => onChange('lightAzimuth', v)}
          />
          <SliderControl
            label="มุมยกแสง (Light Elevation)"
            value={params.lightElevation}
            min={5}
            max={85}
            step={1}
            decimals={0}
            unit="°"
            onChange={(v) => onChange('lightElevation', v)}
          />
          <SliderControl
            label="ความเงา (Specular)"
            value={params.specular}
            min={0}
            max={1}
            step={0.01}
            decimals={2}
            onChange={(v) => onChange('specular', v)}
          />

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="block text-xs text-[#b4bdcc]">สีวัสดุ A</label>
              <label className="flex items-center gap-2 px-2 py-1.5 bg-[#1a1f28] border border-white/10 rounded cursor-pointer hover:border-white/25 transition-colors">
                <input
                  type="color"
                  value={params.colorA}
                  onChange={(e) => onChange('colorA', e.target.value)}
                  className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="text-xs font-mono-tabular text-[#d9e0ea]">
                  {params.colorA.toUpperCase()}
                </span>
              </label>
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#b4bdcc]">สีวัสดุ B</label>
              <label className="flex items-center gap-2 px-2 py-1.5 bg-[#1a1f28] border border-white/10 rounded cursor-pointer hover:border-white/25 transition-colors">
                <input
                  type="color"
                  value={params.colorB}
                  onChange={(e) => onChange('colorB', e.target.value)}
                  className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                />
                <span className="text-xs font-mono-tabular text-[#d9e0ea]">
                  {params.colorB.toUpperCase()}
                </span>
              </label>
            </div>
          </div>
        </AccordionSection>
      </div>
    </aside>
  );
};
