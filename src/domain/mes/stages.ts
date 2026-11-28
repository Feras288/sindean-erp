import type { LocalizedText } from "@/domain/wpc/types";

export const MES_STAGES_ORDER = [
  "ORDER_CONFIRMED",
  "EXTRUSION",
  "CNC_MACHINING",
  "LASER_QC",
  "PACKAGING",
  "DISPATCHED",
  "INSTALLED",
] as const;

export type MesStageId = (typeof MES_STAGES_ORDER)[number];

export interface MesStageMeta {
  id: MesStageId;
  stepNumber: number;
  progressPct: number;
  title: LocalizedText;
  shortTitle: LocalizedText;
  description: LocalizedText;
  defaultStation: string;
}

export const MES_STAGE_METADATA: Record<MesStageId, MesStageMeta> = {
  ORDER_CONFIRMED: {
    id: "ORDER_CONFIRMED",
    stepNumber: 1,
    progressPct: 14,
    title: {
      ar: "تأكيد الطلب ومطابقة المقاسات (ERP)",
      en: "Order Confirmed & Laser Survey Locked",
    },
    shortTitle: { ar: "تأكيد الطلب", en: "Confirmed" },
    description: {
      ar: "اعتماد جدول الكميات والمقاسات الهندسية وجدولة نافذة الإنتاج في مصنع الرياض.",
      en: "BOQ specs and laser dimensions approved; production slot reserved in Riyadh.",
    },
    defaultStation: "Riyadh ERP Planning Desk",
  },
  EXTRUSION: {
    id: "EXTRUSION",
    stepNumber: 2,
    progressPct: 28,
    title: {
      ar: "بثق مركب WPC عالي الكثافة",
      en: "High-Density WPC Extrusion",
    },
    shortTitle: { ar: "البثق WPC", en: "Extrusion" },
    description: {
      ar: "بثق ألياف الخشب الطبيعي مع بوليمر PVC النقي بكثافة 680–760 كجم/م³ لمقاومة الماء 100%.",
      en: "Composite extrusion of natural wood fibers & virgin PVC at 680–760 kg/m³.",
    },
    defaultStation: "Riyadh Extrusion Line 02",
  },
  CNC_MACHINING: {
    id: "CNC_MACHINING",
    stepNumber: 3,
    progressPct: 45,
    title: {
      ar: "التشكيل والحفر الرقمي CNC والتلبيس",
      en: "Multi-Axis CNC Routing & Film Lamination",
    },
    shortTitle: { ar: "الحفر CNC", en: "CNC Routing" },
    description: {
      ar: "حفر النقوش المعمارية ومجاري الأقفال المغناطيسية والمفصلات المخفية وتثبيت القشرة السطحية.",
      en: "Precision CNC carving, magnetic lock mortising, concealed hinge pockets & lamination.",
    },
    defaultStation: "CNC Cell 04 • Lamination Bay",
  },
  LASER_QC: {
    id: "LASER_QC",
    stepNumber: 4,
    progressPct: 64,
    title: {
      ar: "الفحص الليزري للأبعاد واختبار SASO",
      en: "Optical Laser QC & SASO Verification",
    },
    shortTitle: { ar: "الفحص الليزري", en: "Laser QC" },
    description: {
      ar: "فحص الاستقامة والأبعاد بالليزر بدقة ±0.15 مم والتحقق من الكثافة ومقاومة الرطوبة.",
      en: "Optical laser flatness verification (±0.15mm tolerance), density & moisture checks.",
    },
    defaultStation: "Optical Metrology Station QC-1",
  },
  PACKAGING: {
    id: "PACKAGING",
    stepNumber: 5,
    progressPct: 78,
    title: {
      ar: "التغليف الصناعي ووسم رمز MES QR",
      en: "Protective Packaging & MES QR Tagging",
    },
    shortTitle: { ar: "التغليف و QR", en: "Packaging" },
    description: {
      ar: "تغليف الدرفة والحلق بحماية زوايا صناعية ووسم كل وحدة برمز QR ورقم الغرفة/الشقة.",
      en: "Corner-armored packaging with laser-etched MES QR serial & room/suite label.",
    },
    defaultStation: "Dispatch Packing Bay B",
  },
  DISPATCHED: {
    id: "DISPATCHED",
    stepNumber: 6,
    progressPct: 90,
    title: {
      ar: "الشحن والتوريد المرحلي للموقع",
      en: "Dispatched to Site (KSA Logistics)",
    },
    shortTitle: { ar: "الشحن للموقع", en: "Dispatched" },
    description: {
      ar: "خروج الشحنة عبر أسطول سنديان اللوجستي متجهة إلى موقع المشروع أو العميل.",
      en: "Loaded on SINDEAN dedicated KSA fleet en route to site or distributor warehouse.",
    },
    defaultStation: "KSA Logistics Gate 03",
  },
  INSTALLED: {
    id: "INSTALLED",
    stepNumber: 7,
    progressPct: 100,
    title: {
      ar: "التركيب المعتمد وتفعيل ضمان 15 سنة",
      en: "Certified Installation & 15-Year Warranty Active",
    },
    shortTitle: { ar: "التركيب والضمان", en: "Installed" },
    description: {
      ar: "اكتمال التركيب والمعايرة الميدانية وتسليم شهادة الضمان الرقمية لمدة 15 سنة.",
      en: "On-site installation signed off; 15-year digital factory warranty activated.",
    },
    defaultStation: "Certified Field Install Crew",
  },
};

export function getStageIndex(stage: MesStageId): number {
  return MES_STAGES_ORDER.indexOf(stage);
}

export function getNextStage(stage: MesStageId): MesStageId | null {
  const idx = getStageIndex(stage);
  if (idx === -1 || idx >= MES_STAGES_ORDER.length - 1) return null;
  return MES_STAGES_ORDER[idx + 1] ?? null;
}

export function isValidStageId(value: string): value is MesStageId {
  return (MES_STAGES_ORDER as readonly string[]).includes(value);
}
