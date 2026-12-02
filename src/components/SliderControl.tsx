import React from 'react';

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  editable?: boolean;
  onChange: (value: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

export const SliderControl: React.FC<SliderControlProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  decimals = 2,
  editable = false,
  onChange,
  onDragStart,
  onDragEnd,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  const handleNumberInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const parsed = parseFloat(e.target.value);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      onChange(clamped);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs text-[#b4bdcc] select-none truncate">{label}</label>
        {editable ? (
          <div className="flex items-center gap-1 shrink-0">
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              value={Number(value.toFixed(decimals))}
              onChange={handleNumberInput}
              className="w-16 px-1.5 py-0.5 text-right text-xs font-mono-tabular text-[#f1f3f5] bg-[#1a1f27] border border-white/10 rounded focus:outline-none focus:border-[#e59a3c]"
            />
            {unit && <span className="text-[11px] font-mono-tabular text-[#8c96a6]">{unit}</span>}
          </div>
        ) : (
          <span className="text-xs font-mono-tabular text-[#e5e9f0] shrink-0">
            {decimals === 0 ? Math.round(value) : value.toFixed(decimals)}
            {unit ? ` ${unit}` : ''}
          </span>
        )}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--slider-pct': `${pct}%` } as React.CSSProperties}
        className="studio-slider"
        onChange={(e) => onChange(parseFloat(e.target.value))}
        onPointerDown={() => onDragStart?.()}
        onPointerUp={() => onDragEnd?.()}
        onPointerCancel={() => onDragEnd?.()}
        onBlur={() => onDragEnd?.()}
      />
    </div>
  );
};
