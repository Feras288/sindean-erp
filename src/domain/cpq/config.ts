import type {
  ArchitraveOption,
  DoorColorCode,
  DoorConfiguration,
  DoorLeafType,
  DoorModelCode,
  FrameOption,
  HingeSide,
  LockType,
  SwingDirection,
} from "./types";

/**
 * Centralized SINDEAN CPQ Factory Rules, Tolerances & Illustrative Pricing Registry.
 * Designed as a single editable source of truth for factory configuration updates.
 */
export const CPQ_LIMITS = {
  openingWidthMm: { min: 600, max: 1200, warnAbove: 1120 },
  doubleOpeningWidthMm: { min: 1200, max: 1800, warnAbove: 1700 },
  openingHeightMm: { min: 1900, max: 2600, warnAbove: 2450 },
  wallThicknessMm: { min: 1, max: 250, warnBelow: 80, warnAbove: 220 },
  quantity: { min: 1, max: 500 },
} as const;

export const CPQ_LEAF_TYPES: Record<
  DoorLeafType,
  {
    code: DoorLeafType;
    nameAr: string;
    shortAr: string;
    widthRangeAr: string;
    surchargeHalala: number;
  }
> = {
  single: {
    code: "single",
    nameAr: "باب ضلفة واحدة",
    shortAr: "ضلفة واحدة",
    widthRangeAr: "600–1200 مم",
    surchargeHalala: 0,
  },
  double: {
    code: "double",
    nameAr: "باب ضلفتين (Double Leaf)",
    shortAr: "ضلفتان",
    widthRangeAr: "1200–1800 مم",
    surchargeHalala: 78000, // +780.00 SAR illustrative 2nd leaf + astragal + flush bolts
  },
};

export function getEffectiveLeafType(config: DoorConfiguration): DoorLeafType {
  return config.leafType === "double" ? "double" : "single";
}

export const CPQ_GEOMETRY_ALLOWANCES = {
  /** Illustrative WPC jamb thickness per side (mm) */
  frameJambEachSideMm: 35,
  /** Illustrative top header jamb thickness (mm) */
  frameHeadMm: 35,
  /** Illustrative installation & expansion clearance per side (mm) */
  installationClearanceEachSideMm: 10,
  /** Illustrative bottom floor clearance / undercut (mm) */
  floorUndercutMm: 12,
  /** Center meeting astragal clearance between double leaves (mm) */
  centerMeetingGapMm: 4,
  /** Standard WPC leaf thickness (mm) */
  leafThicknessMm: 45,
  /** Standard architrave trim face width (mm) */
  architraveWidthMm: 70,
  /** Clearances when ordered without frame (leaf replacement only) */
  framelessClearanceWidthMm: 14,
  framelessClearanceHeightMm: 15,
} as const;

export const CPQ_VAT_RATE = 0.15;

export const VIEWING_REFERENCE_CONVENTION = {
  shortAr: "الوقوف خارج الغرفة والنظر باتجاه الباب",
  fullAr:
    "اصطلاح مرجع النظر المعتمد في سنديان: الوقوف خارج الغرفة والنظر مباشرة نحو واجهة الباب — «يمين/يسار» يحدد جهة المفصلات، و«دفع» يفتح للداخل بعيداً عن الناظر، و«سحب» يفتح للخارج نحو الناظر.",
} as const;

/**
 * Central Screen 04 (Review & Submit) connection registry.
 * Flip `implemented: true` and set `route` once Screen 04 is implemented.
 */
export const SCREEN_04_CONFIG = {
  implemented: true,
  route: "/order-review",
  screenCode: "04-order-review",
  labelAr: "مراجعة الطلب وإرساله",
} as const;

export interface ModelDefinition {
  code: DoorModelCode;
  nameAr: string;
  subtitleAr: string;
  descriptionAr: string;
  basePriceHalala: number;
  hasGlassInsert: boolean;
}

export const CPQ_MODELS: Record<DoorModelCode, ModelDefinition> = {
  FLAT: {
    code: "FLAT",
    nameAr: "سادة",
    subtitleAr: "سطح معماري نقي",
    descriptionAr: "باب WPC بتصميم مسطّح ونظيف خالٍ من الحفر، مثالي للغرف والمكاتب الحديثة.",
    basePriceHalala: 125000, // 1,250.00 SAR
    hasGlassInsert: false,
  },
  "LINE-H": {
    code: "LINE-H",
    nameAr: "خطوط أفقية",
    subtitleAr: "تحزيز CNC أفقي متوازن",
    descriptionAr: "باب يتضمن خطوطاً أفقية محفورة بدقة CNC تمنح اتساعاً بصرياً وأناقة هندسية.",
    basePriceHalala: 142000, // 1,420.00 SAR
    hasGlassInsert: false,
  },
  "GLASS-S": {
    code: "GLASS-S",
    nameAr: "زجاج مصنفر",
    subtitleAr: "شريحة زجاج أمان مصنفر",
    descriptionAr: "باب WPC مزود بشريحة زجاج أمان مصنفر تمرر الضوء الطبيعي مع الحفاظ على الخصوصية.",
    basePriceHalala: 168000, // 1,680.00 SAR
    hasGlassInsert: true,
  },
};

export const CPQ_MODEL_LIST: ModelDefinition[] = [
  CPQ_MODELS.FLAT,
  CPQ_MODELS["LINE-H"],
  CPQ_MODELS["GLASS-S"],
];

export interface ColorDefinition {
  code: DoorColorCode;
  nameAr: string;
  skuHint: string;
  available: boolean;
  /** Models explicitly incompatible under current factory rules */
  incompatibleModels: DoorModelCode[];
  incompatibilityReasonAr?: string;
  suggestedAlternatives?: DoorColorCode[];
  priceDeltaHalala: number;
  /** Visual styling tokens for realistic SVG woodgrain rendering */
  baseHex: string;
  grainHex: string;
  highlightHex: string;
  frameHex: string;
  isLightSurface: boolean;
}

export const CPQ_COLORS: Record<DoorColorCode, ColorDefinition> = {
  snow_white: {
    code: "snow_white",
    nameAr: "أبيض ثلجي",
    skuHint: "WPC-SW01",
    available: true,
    incompatibleModels: [],
    priceDeltaHalala: 0,
    baseHex: "#F5F3EE",
    grainHex: "#E3DDD2",
    highlightHex: "#FFFFFF",
    frameHex: "#EAE5DC",
    isLightSurface: true,
  },
  light_oak: {
    code: "light_oak",
    nameAr: "بلوط فاتح",
    skuHint: "WPC-LO02",
    available: true,
    incompatibleModels: [],
    priceDeltaHalala: 6500, // +65.00 SAR
    baseHex: "#D4B185",
    grainHex: "#B8905E",
    highlightHex: "#E6C9A2",
    frameHex: "#C6A072",
    isLightSurface: true,
  },
  natural_teak: {
    code: "natural_teak",
    nameAr: "ساج طبيعي",
    skuHint: "WPC-NT03",
    available: true,
    incompatibleModels: [],
    priceDeltaHalala: 9500, // +95.00 SAR
    baseHex: "#A87444",
    grainHex: "#87572C",
    highlightHex: "#C18D5C",
    frameHex: "#966537",
    isLightSurface: false,
  },
  charcoal_gray: {
    code: "charcoal_gray",
    nameAr: "رمادي فحمي",
    skuHint: "WPC-CG04",
    available: true,
    incompatibleModels: [],
    priceDeltaHalala: 8000, // +80.00 SAR
    baseHex: "#494C52",
    grainHex: "#36383D",
    highlightHex: "#62666E",
    frameHex: "#3E4046",
    isLightSurface: false,
  },
  dark_walnut: {
    code: "dark_walnut",
    nameAr: "جوز داكن",
    skuHint: "WPC-DW05",
    available: true,
    incompatibleModels: ["GLASS-S"],
    incompatibilityReasonAr:
      "تشطيب الجوز الداكن غير متوافق حالياً مع موديل الزجاج المصنفر (GLASS-S) وفق قواعد التلبيس وقناة تثبيت الزجاج التجريبية.",
    suggestedAlternatives: ["natural_teak", "charcoal_gray", "snow_white"],
    priceDeltaHalala: 11000, // +110.00 SAR
    baseHex: "#543726",
    grainHex: "#3C2518",
    highlightHex: "#6E4B36",
    frameHex: "#462D1E",
    isLightSurface: false,
  },
};

export const CPQ_COLOR_LIST: ColorDefinition[] = [
  CPQ_COLORS.snow_white,
  CPQ_COLORS.light_oak,
  CPQ_COLORS.natural_teak,
  CPQ_COLORS.charcoal_gray,
  CPQ_COLORS.dark_walnut,
];

export interface FrameOptionDef {
  code: FrameOption;
  nameAr: string;
  descriptionAr: string;
  priceHalala: number;
}

export const CPQ_FRAME_OPTIONS: Record<FrameOption, FrameOptionDef> = {
  with_frame: {
    code: "with_frame",
    nameAr: "مع حلق WPC متكامل",
    descriptionAr: "حلق قياسي مقاوم للرطوبة مع مجرى ربر مانع للاهتزاز.",
    priceHalala: 24000, // 240.00 SAR
  },
  without_frame: {
    code: "without_frame",
    nameAr: "بدون حلق (درفة فقط)",
    descriptionAr: "للتركيب على حلق قائم مسبقاً بعد مطابقة المقاسات.",
    priceHalala: 0,
  },
};

export interface ArchitraveOptionDef {
  code: ArchitraveOption;
  nameAr: string;
  descriptionAr: string;
  priceHalala: number;
  piecesPerDoor: number;
}

export const CPQ_ARCHITRAVE_OPTIONS: Record<ArchitraveOption, ArchitraveOptionDef> = {
  none: {
    code: "none",
    nameAr: "بدون برواز",
    descriptionAr: "تشطيب جداري مباشر دون براويز جانبية أو علوية.",
    priceHalala: 0,
    piecesPerDoor: 0,
  },
  one_side: {
    code: "one_side",
    nameAr: "برواز من جهة واحدة",
    descriptionAr: "تغطية واجهة واحدة (3 قطع: قائمان ورأس علوي).",
    priceHalala: 8500, // 85.00 SAR
    piecesPerDoor: 3,
  },
  both_sides: {
    code: "both_sides",
    nameAr: "براويز من جهتين",
    descriptionAr: "تغطية مزدوجة للواجهتين (5 قطع وفق التقدير المرجعي للمصنع).",
    priceHalala: 15000, // 150.00 SAR
    piecesPerDoor: 5,
  },
};

export interface LockOptionDef {
  code: LockType;
  nameAr: string;
  shortAr: string;
  descriptionAr: string;
  priceDeltaHalala: number;
  requiresCoordinatorNote: boolean;
}

export const CPQ_LOCK_OPTIONS: Record<LockType, LockOptionDef> = {
  standard: {
    code: "standard",
    nameAr: "قفل داخلي قياسي",
    shortAr: "قياسي بمفتاح",
    descriptionAr: "مقبض مريح مع قفل أسطواني قياسي للغرف والمكاتب.",
    priceDeltaHalala: 0,
    requiresCoordinatorNote: false,
  },
  privacy: {
    code: "privacy",
    nameAr: "قفل خصوصية",
    shortAr: "قفل خصوصية داخلي",
    descriptionAr: "قفل دوران داخلي بدون مفتاح مع فتح طوارئ خارجي للغرف ودورات المياه.",
    priceDeltaHalala: 5500, // +55.00 SAR
    requiresCoordinatorNote: false,
  },
  special_heavy: {
    code: "special_heavy",
    nameAr: "قفل بمواصفات خاصة للعرض",
    shortAr: "مواصفات خاصة / خدمة شاقة",
    descriptionAr: "قفل مغناطيسي معزز بمقبض طويل ومفصلة إضافية للاستخدام التجاري المكثف.",
    priceDeltaHalala: 16500, // +165.00 SAR
    requiresCoordinatorNote: true,
  },
};

export const CPQ_LOCK_LIST: LockOptionDef[] = [
  CPQ_LOCK_OPTIONS.standard,
  CPQ_LOCK_OPTIONS.privacy,
  CPQ_LOCK_OPTIONS.special_heavy,
];

export interface SwingPreset {
  hingeSide: HingeSide;
  swingDirection: SwingDirection;
  labelAr: string;
  shortAr: string;
}

export const CPQ_SWING_PRESETS: SwingPreset[] = [
  {
    hingeSide: "right",
    swingDirection: "push",
    labelAr: "يمين دفع",
    shortAr: "مفصلات يمين • يفتح للداخل",
  },
  {
    hingeSide: "left",
    swingDirection: "push",
    labelAr: "يسار دفع",
    shortAr: "مفصلات يسار • يفتح للداخل",
  },
  {
    hingeSide: "right",
    swingDirection: "pull",
    labelAr: "يمين سحب",
    shortAr: "مفصلات يمين • يفتح للخارج",
  },
  {
    hingeSide: "left",
    swingDirection: "pull",
    labelAr: "يسار سحب",
    shortAr: "مفصلات يسار • يفتح للخارج",
  },
];

export const QUICK_SIZE_PRESETS = [
  { labelAr: "800 × 2000 مم", widthMm: 800, heightMm: 2000, hintAr: "غرف مساندة" },
  { labelAr: "900 × 2100 مم", widthMm: 900, heightMm: 2100, hintAr: "قياسي شائع" },
  { labelAr: "1000 × 2200 مم", widthMm: 1000, heightMm: 2200, hintAr: "مشاريع ومكاتب" },
] as const;

export const QUICK_SIZE_PRESETS_DOUBLE = [
  { labelAr: "1400 × 2100 مم", widthMm: 1400, heightMm: 2100, hintAr: "مدخل داخلي" },
  { labelAr: "1600 × 2200 مم", widthMm: 1600, heightMm: 2200, hintAr: "مجالس وصالات" },
  { labelAr: "1800 × 2400 مم", widthMm: 1800, heightMm: 2400, hintAr: "قاعات كبرى" },
] as const;

export const DEFAULT_DOOR_CONFIG: DoorConfiguration = {
  leafType: "single",
  openingWidthMm: 900,
  openingHeightMm: 2100,
  wallThicknessMm: 150,
  model: "FLAT",
  color: "light_oak",
  hingeSide: "right",
  swingDirection: "push",
  frameOption: "with_frame",
  architraveOption: "both_sides",
  lockType: "standard",
};

export function isColorCompatibleWithModel(
  color: DoorColorCode,
  model: DoorModelCode
): boolean {
  const def = CPQ_COLORS[color];
  return !def.incompatibleModels.includes(model);
}

export function formatSarFromHalala(halala: number): string {
  const sar = halala / 100;
  return `${sar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatSarDeltaFromHalala(halala: number): string {
  if (halala === 0) return "مشمول";
  const sign = halala > 0 ? "+" : "-";
  const sar = Math.abs(halala) / 100;
  return `${sign}${sar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}
