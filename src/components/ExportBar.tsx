import React, { useState } from 'react';
import { Download, Box, Image as ImageIcon, Loader2 } from 'lucide-react';
import type { StudioParams } from '../types/studio';
import {
  exportBumpBMP8,
  exportBumpPNG16,
  exportReliefGLB,
  exportReliefSTL,
} from '../engine/exporters';

interface ExportBarProps {
  params: StudioParams;
}

type ExportKey = 'png16' | 'bmp8' | 'stl' | 'glb' | null;

export const ExportBar: React.FC<ExportBarProps> = ({ params }) => {
  const [busy, setBusy] = useState<ExportKey>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const runExport = async (key: Exclude<ExportKey, null>, fn: () => Promise<void>, doneText: string) => {
    if (busy) return;
    setBusy(key);
    setLastMessage(null);
    // Yield a frame so UI displays busy state before heavy CPU encoding
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 25)));
    try {
      await fn();
      setLastMessage(doneText);
      window.setTimeout(() => setLastMessage(null), 3500);
    } catch (err) {
      console.error('Export failed:', err);
      setLastMessage('เกิดข้อผิดพลาดในการส่งออกไฟล์');
    } finally {
      setBusy(null);
    }
  };

  return (
    <footer className="shrink-0 bg-[#13161c] border-t border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-6">
        {/* Bump Map Downloads */}
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#9aa4b5] whitespace-nowrap shrink-0">
            <ImageIcon className="w-3.5 h-3.5 text-[#e59a3c]" />
            <span>บันทึกภาพบั๊ม</span>
          </span>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runExport(
                'png16',
                () => exportBumpPNG16(params),
                `บันทึก PNG 16-bit (${params.exportResolution}×${params.exportResolution}) สำเร็จ`
              )
            }
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#111318] bg-[#e59a3c] hover:bg-[#f0ad54] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {busy === 'png16' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>PNG 16-bit</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runExport(
                'bmp8',
                () => exportBumpBMP8(params),
                `บันทึก BMP 8-bit (${params.exportResolution}×${params.exportResolution}) สำเร็จ`
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e6eaf2] bg-[#1e2430] hover:bg-[#272f3e] border border-white/10 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {busy === 'bmp8' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#9aa4b5]" />
            )}
            <span>BMP 8-bit</span>
          </button>
        </div>

        {/* Hairline separator */}
        <div className="hidden sm:block h-5 w-px bg-white/10" aria-hidden="true" />

        {/* 3D Relief Model Downloads */}
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#9aa4b5] whitespace-nowrap shrink-0">
            <Box className="w-3.5 h-3.5 text-[#e59a3c]" />
            <span>บันทึกโมเดล</span>
          </span>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runExport(
                'stl',
                () => exportReliefSTL(params),
                `บันทึก STL (${params.sizeMm}mm · เมช ${params.exportMeshRes}×${params.exportMeshRes}) สำเร็จ`
              )
            }
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#e6eaf2] bg-[#1e2430] hover:bg-[#272f3e] border border-white/10 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {busy === 'stl' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e59a3c]" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#e59a3c]" />
            )}
            <span>STL (mm)</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runExport(
                'glb',
                () => exportReliefGLB(params),
                `บันทึก GLB (เมช ${params.exportMeshRes}×${params.exportMeshRes}) สำเร็จ`
              )
            }
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#e6eaf2] bg-[#1e2430] hover:bg-[#272f3e] border border-white/10 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {busy === 'glb' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e59a3c]" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#e59a3c]" />
            )}
            <span>GLB</span>
          </button>
        </div>
      </div>

      {/* Quiet feedback / current export spec readout */}
      <div className="text-[11px] font-mono-tabular text-[#8c96a6] whitespace-nowrap">
        {busy ? (
          <span className="text-[#f0ad54]">กำลังประมวลผลไฟล์ความละเอียดสูง...</span>
        ) : lastMessage ? (
          <span className="text-[#d9e0ea]">{lastMessage}</span>
        ) : (
          <span>
            {params.exportResolution}×{params.exportResolution} px · {params.sizeMm}×{params.sizeMm}×
            {(params.baseThicknessMm + params.reliefHeightMm).toFixed(1)} mm · เมช {params.exportMeshRes}
          </span>
        )}
      </div>
    </footer>
  );
};
