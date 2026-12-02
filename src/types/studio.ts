export type PatternCategory =
  | 'fabric'
  | 'rope'
  | 'bamboo'
  | 'rattan'
  | 'nature'
  | 'embossed'
  | 'scales';

export type FalloffCurve = 'smooth' | 'linear' | 'dome';
export type MaskBackgroundLevel = 'black' | 'midgray';
export type View2DMode = 'bump' | 'normal' | 'albedo';
export type CameraPreset = 'top' | 'threeQuarter' | 'raking';

export interface SubPatternDef {
  id: string;
  label: string;
  category: PatternCategory;
}

export interface CategoryDef {
  id: PatternCategory;
  label: string;
}

export const PATTERN_CATEGORIES: CategoryDef[] = [
  { id: 'fabric', label: 'ผ้า' },
  { id: 'rope', label: 'เชือกถัก' },
  { id: 'bamboo', label: 'ไม้ไผ่สาน' },
  { id: 'rattan', label: 'หวายสาน' },
  { id: 'nature', label: 'ธรรมชาติ' },
  { id: 'embossed', label: 'บั๊มนูน' },
  { id: 'scales', label: 'เกล็ดปลา' },
];

export const SUB_PATTERNS: Record<PatternCategory, SubPatternDef[]> = {
  fabric: [
    { id: 'fabric_plain', label: 'ผ้าทอลายขัด (Plain)', category: 'fabric' },
    { id: 'fabric_twill', label: 'ผ้าทวิล 2/2 (Twill)', category: 'fabric' },
    { id: 'fabric_houndstooth', label: 'ฮาวด์สทูธ (Houndstooth)', category: 'fabric' },
    { id: 'fabric_herringbone', label: 'ผ้าก้างปลา (Herringbone)', category: 'fabric' },
    { id: 'fabric_basket', label: 'ผ้าตะกร้า 2×2 (Basket)', category: 'fabric' },
    { id: 'fabric_satin', label: 'ผ้าซาติน 5 เส้น (Satin)', category: 'fabric' },
  ],
  rope: [
    { id: 'rope_twist', label: 'เชือกเกลียวคู่ (2-Strand Twist)', category: 'rope' },
    { id: 'rope_braid3', label: 'เปียสามเส้น (3-Strand Braid)', category: 'rope' },
    { id: 'rope_herringbone', label: 'เชือกถักก้างปลา (Herringbone Rope)', category: 'rope' },
    { id: 'rope_diamond', label: 'เชือกถักลายเพชร (Diamond Paracord)', category: 'rope' },
    { id: 'rope_celtic', label: 'ลายถักสานต่อเนื่อง (Celtic Interlace)', category: 'rope' },
  ],
  bamboo: [
    { id: 'bamboo_twill', label: 'ไม้ไผ่สานลายสอง (Twill Weave)', category: 'bamboo' },
    { id: 'bamboo_checker', label: 'ไม้ไผ่สานลายขัด (Checker Weave)', category: 'bamboo' },
    { id: 'bamboo_kagome', label: 'ไม้ไผ่ลายเฉลวหกเหลี่ยม (Hexagonal)', category: 'bamboo' },
    { id: 'bamboo_chevron', label: 'ไม้ไผ่ลายก้างปลา (Bamboo Chevron)', category: 'bamboo' },
  ],
  rattan: [
    { id: 'rattan_cane', label: 'หวายตาโปร่งแปดเหลี่ยม (Cane Webbing)', category: 'rattan' },
    { id: 'rattan_diagonal', label: 'หวายสานทแยง (Diagonal Rattan)', category: 'rattan' },
    { id: 'rattan_tight', label: 'หวายสานถี่ (Tight Loom)', category: 'rattan' },
    { id: 'rattan_fan', label: 'หวายลายพัดซ้อน (Rattan Fan)', category: 'rattan' },
  ],
  nature: [
    { id: 'nature_bark', label: 'เปลือกไม้ร่องลึก (Tree Bark)', category: 'nature' },
    { id: 'nature_sand', label: 'ระลอกคลื่นทราย (Sand Ripples)', category: 'nature' },
    { id: 'nature_pebbles', label: 'หินกรวดมน (River Pebbles)', category: 'nature' },
    { id: 'nature_leather', label: 'ลายหนังธรรมชาติ (Pebbled Leather)', category: 'nature' },
    { id: 'nature_water', label: 'ระลอกน้ำนูนต่ำ (Water Ripples)', category: 'nature' },
  ],
  embossed: [
    { id: 'embossed_tread', label: 'ลายตีนไก่ / เหล็กลาย (Tread Plate)', category: 'embossed' },
    { id: 'embossed_pyramid', label: 'พีระมิดนูน (Knurled Pyramids)', category: 'embossed' },
    { id: 'embossed_hex', label: 'รังผึ้งหกเหลี่ยม (Honeycomb)', category: 'embossed' },
    { id: 'embossed_quilted', label: 'ลายบุนวมโดมเพชร (Quilted Domes)', category: 'embossed' },
    { id: 'embossed_fluted', label: 'ลอนลูกฟูกนูน (Fluted Ribbing)', category: 'embossed' },
  ],
  scales: [
    { id: 'scales_classic', label: 'เกล็ดปลาโค้งคลาสสิก (Classic Scallop)', category: 'scales' },
    { id: 'scales_dragon', label: 'เกล็ดมังกรปลายแหลม (Dragon Scale)', category: 'scales' },
    { id: 'scales_koi', label: 'เกล็ดปลาคาร์ปซ้อนชั้น (Layered Koi)', category: 'scales' },
    { id: 'scales_seigaiha', label: 'คลื่นเกล็ดญี่ปุ่น (Seigaiha)', category: 'scales' },
  ],
};

export interface StudioParams {
  // 1. Pattern Selection
  category: PatternCategory;
  subPattern: string;
  gap: number;             // 0.00 - 0.45
  roundness: number;       // 0.00 - 1.00
  threadIntensity: number; // 0.00 - 1.00
  fiberFrequency: number;  // 1 - 24

  // 2. Scale & Transform
  repeat: number;          // 1 - 16 (integer snapped)
  stretchY: number;        // 0.25 - 4.00
  freeRotation: number;    // 0 - 360 deg
  offsetX: number;         // -1.00 - 1.00
  offsetY: number;         // -1.00 - 1.00
  rotate45: boolean;
  seed: number;

  // 3. Bump Map Adjustments
  gamma: number;           // 0.30 - 3.00
  blur: number;            // 0.0 - 8.0
  grain: number;           // 0.00 - 0.50
  invert: boolean;
  maskEnabled: boolean;
  maskX: number;           // 0.00 - 1.00
  maskY: number;           // 0.00 - 1.00
  maskRadius: number;      // 0.05 - 0.70
  maskFalloff: number;     // 0.01 - 0.50
  maskCurve: FalloffCurve;
  maskBgLevel: MaskBackgroundLevel;
  exportResolution: 1024 | 2048 | 4096;

  // 4. Relief Model Specs (mm)
  sizeMm: number;          // default 100
  reliefHeightMm: number;  // default 3.0
  baseThicknessMm: number; // default 2.0
  exportMeshRes: 128 | 256 | 512;
  watertightBase: boolean;
  embedMapsInGlb: boolean;

  // 5. Camera, Lighting & Color
  cameraZoom: number;      // 0.6 - 2.8 (1.35 default)
  lightAzimuth: number;    // 0 - 360 deg
  lightElevation: number;  // 5 - 85 deg
  specular: number;        // 0.00 - 1.00
  colorA: string;
  colorB: string;
}

export const DEFAULT_STUDIO_PARAMS: StudioParams = {
  category: 'fabric',
  subPattern: 'fabric_twill',
  gap: 0.14,
  roundness: 0.72,
  threadIntensity: 0.38,
  fiberFrequency: 10,

  repeat: 4,
  stretchY: 1.0,
  freeRotation: 0,
  offsetX: 0,
  offsetY: 0,
  rotate45: false,
  seed: 1042,

  gamma: 1.0,
  blur: 0.5,
  grain: 0.04,
  invert: false,
  maskEnabled: false,
  maskX: 0.5,
  maskY: 0.5,
  maskRadius: 0.44,
  maskFalloff: 0.16,
  maskCurve: 'smooth',
  maskBgLevel: 'black',
  exportResolution: 2048,

  sizeMm: 100,
  reliefHeightMm: 3.0,
  baseThicknessMm: 2.0,
  exportMeshRes: 256,
  watertightBase: true,
  embedMapsInGlb: true,

  cameraZoom: 1.35,
  lightAzimuth: 42,
  lightElevation: 40,
  specular: 0.35,
  colorA: '#d4b896',
  colorB: '#7a5f43',
};

export interface GeneratedPatternMaps {
  size: number;
  height: Float32Array;
  materialMix: Float32Array;
}
