import type { LocalizedText } from "@/domain/wpc/types";

export interface WpcLayer {
  id: string;
  step: string;
  title: LocalizedText;
  metric: LocalizedText;
  description: LocalizedText;
  color: string;
}

export interface ComparisonRow {
  feature: LocalizedText;
  sindeanWpc: LocalizedText;
  naturalWoodMdf: LocalizedText;
  sindeanAdvantage: boolean;
}

export interface FactoryKpi {
  value: string;
  label: LocalizedText;
  sublabel: LocalizedText;
}

export interface KsaProjectRef {
  name: LocalizedText;
  city: LocalizedText;
  sector: LocalizedText;
  doorCount: string;
  series: LocalizedText;
}

export const WPC_LAYERS: WpcLayer[] = [
  {
    id: "surface-film",
    step: "01",
    title: {
      ar: "طبقة الحماية السطحية الفاخرة (Architectural Film)",
      en: "Architectural Protective Surface Skin",
    },
    metric: { ar: "مقاوم للخدش والأشعة UV", en: "Scratch & UV Resistant" },
    description: {
      ar: "قشرة أوروبية عالية المقاومة للخدوش ومواد التنظيف المنزلية، تحاكي عروق خشب السنديان الطبيعي بدقة لمسية فائقة دون بهتان.",
      en: "High-resilience matte architectural skin replicating natural oak texture while resisting scratches, household detergents, and UV fading.",
    },
    color: "#C49A6C",
  },
  {
    id: "wpc-shield",
    step: "02",
    title: {
      ar: "قشرة مركب WPC المبثوقة عالية الكثافة",
      en: "High-Density Extruded WPC Composite Shell",
    },
    metric: { ar: "كثافة 680–760 كجم/م³", en: "680–760 kg/m³ Density" },
    description: {
      ar: "مزيج هندسي متجانس من ألياف الخشب الطبيعي وبوليمر PVC النقي بنسبة امتصاص ماء أقل من 0.4%، مما يمنع الانتفاخ أو التقشر نهائياً.",
      en: "Homogeneous extrusion of natural wood fibers and virgin PVC polymer delivering <0.4% water absorption — eliminating swelling or delamination.",
    },
    color: "#8E633B",
  },
  {
    id: "acoustic-core",
    step: "03",
    title: {
      ar: "الهيكل الداخلي المعزز للعزل الصوتي والحراري",
      en: "Reinforced Acoustic & Thermal Core Matrix",
    },
    metric: { ar: "عزل حتى 39 ديسيبل", en: "Up to 39 dB Acoustic Rating" },
    description: {
      ar: "تصميم خلوي هندسي مترابط مع خيار الحشوة الصوتية الكثيفة يمنح استقراراً أبعادياً كاملاً في حرارة صيف المملكة وعزلاً صوتياً مريحاً.",
      en: "Engineered cellular truss with optional high-density acoustic core ensuring dimensional stability in Saudi heat and serene room privacy.",
    },
    color: "#4B3B31",
  },
  {
    id: "waterproof-frame",
    step: "04",
    title: {
      ar: "حلق وبراويز WPC متكاملة + ربل مانع للغبار",
      en: "Integrated WPC Frame + Perimeter Dust Gasket",
    },
    metric: { ar: "مرونة سماكة 10–24 سم", en: "10–24 cm Wall Adaptability" },
    description: {
      ar: "حلق مصنّع من نفس مادة الباب مقاوم تماماً للغسيل المباشر بالماء ومزود بربل EPDM يغلق الباب بهدوء ويمنع تسرب الغبار والصوت.",
      en: "Matching 100% waterproof WPC frame with EPDM acoustic gasket ensuring whisper-quiet closing and desert dust sealing.",
    },
    color: "#2C2520",
  },
  {
    id: "italian-hardware",
    step: "05",
    title: {
      ar: "إكسسوارات ومفصلات إيطالية + تتبع MES QR",
      en: "Italian Magnetic Hardware + MES QR Traceability",
    },
    metric: { ar: "+200,000 دورة تشغيل", en: "200,000+ Cycle Tested" },
    description: {
      ar: "أقفال مغناطيسية صامتة ومفصلات مخفية ثلاثية الأبعاد، مع رقم تسلسلي محفور لكل باب يربطه بسجل الجودة والضمان في مصنع سنديان.",
      en: "Silent magnetic mortise locks and 3D concealed hinges, paired with a laser-etched MES serial code tied to factory QC & warranty.",
    },
    color: "#0E6B4E",
  },
];

export const WPC_COMPARISON: ComparisonRow[] = [
  {
    feature: { ar: "مقاومة الماء والرطوبة والغسيل المباشر", en: "Water, Humidity & Direct Wash Resistance" },
    sindeanWpc: { ar: "100% مقاوم للماء (امتصاص < 0.4%)", en: "100% Waterproof (<0.4% absorption)" },
    naturalWoodMdf: { ar: "ينتفخ ويتقشر مع الرطوبة ودورات المياه", en: "Swells, warps & delaminates near moisture" },
    sindeanAdvantage: true,
  },
  {
    feature: { ar: "مقاومة النمل الأبيض (الأرضة) والحشرات", en: "Termite & Pest Immunity" },
    sindeanWpc: { ar: "محصن بالكامل — لا يجذب الحشرات", en: "100% Immune — non-organic barrier" },
    naturalWoodMdf: { ar: "عرضة للتآكل وتلف النمل الأبيض", en: "Vulnerable to termites & rot" },
    sindeanAdvantage: true,
  },
  {
    feature: { ar: "الثبات في مناخ المملكة (الحرارة والجفاف)", en: "Stability in Saudi Heat & Coastal Climate" },
    sindeanWpc: { ar: "ثبات أبعادي كامل بدون تشقق أو انكماش", en: "Zero cracking, shrinking, or warping" },
    naturalWoodMdf: { ar: "يتمدد وينكمش مع تغير الفصول", en: "Expands & cracks across seasons" },
    sindeanAdvantage: true,
  },
  {
    feature: { ar: "مثبط للهب وسلامة المنشآت", en: "Flame Retardancy & Facility Safety" },
    sindeanWpc: { ar: "ذاتي الإطفاء (تصنيف B1) بدون انتشار للهب", en: "Self-extinguishing (Class B1)" },
    naturalWoodMdf: { ar: "سريع الاشتعال ويساعد على انتشار النار", en: "Combustible unless costly-treated" },
    sindeanAdvantage: true,
  },
  {
    feature: { ar: "التسعير للمشاريع والكميات (B2B)", en: "Bulk Project Pricing & Consistency" },
    sindeanWpc: { ar: "تسعير مصنعي متدرج + تطابق لوني 100%", en: "Tiered factory pricing + 100% batch color match" },
    naturalWoodMdf: { ar: "تفاوت في العروق واللون وتكلفة صيانة عالية", en: "Inconsistent grain & recurring repainting" },
    sindeanAdvantage: true,
  },
  {
    feature: { ar: "الضمان المصنعي الرسمي", en: "Official Factory Warranty" },
    sindeanWpc: { ar: "15 سنة ضمان شامل موثق برقم MES", en: "15-Year MES-tracked comprehensive warranty" },
    naturalWoodMdf: { ar: "1 إلى 3 سنوات محدودة", en: "Limited 1–3 year coverage" },
    sindeanAdvantage: true,
  },
];

export const FACTORY_KPIS: FactoryKpi[] = [
  {
    value: "12,000+",
    label: { ar: "باب WPC شهرياً", en: "WPC Doors / Month" },
    sublabel: { ar: "طاقة خطوط البثق و CNC بالمملكة", en: "Automated KSA Extrusion & CNC Capacity" },
  },
  {
    value: "100%",
    label: { ar: "ضد الماء والنمل الأبيض", en: "Water & Termite Proof" },
    sublabel: { ar: "اختبارات غمر ورطوبة ساحلية", en: "Immersion & Coastal Humidity Tested" },
  },
  {
    value: "15",
    label: { ar: "سنة ضمان مصنعي", en: "Year Factory Warranty" },
    sublabel: { ar: "موثق برقم تتبع QR لكل باب", en: "Verified via per-door MES QR code" },
  },
  {
    value: "13",
    label: { ar: "منطقة تغطية بالمملكة", en: "Saudi Regions Covered" },
    sublabel: { ar: "توريد مباشر وفرق تركيب معتمدة", en: "Direct logistics & certified install teams" },
  },
];

export const CERTIFICATIONS = [
  {
    code: "SASO",
    title: { ar: "مطابقة الهيئة السعودية للمواصفات", en: "SASO Quality Compliant" },
  },
  {
    code: "MADE IN KSA",
    title: { ar: "صُنع في المملكة العربية السعودية", en: "Made in Saudi Arabia" },
  },
  {
    code: "ISO 9001",
    title: { ar: "نظام إدارة الجودة الصناعية 9001:2015", en: "ISO 9001:2015 Certified" },
  },
  {
    code: "ZATCA",
    title: { ar: "فوترة إلكترونية معتمدة المرحلة الثانية", en: "ZATCA Phase 2 E-Invoicing" },
  },
] as const;

export const KSA_PROJECTS: KsaProjectRef[] = [
  {
    name: { ar: "مجمع تلال النرجس السكني", en: "Tilal Al-Narjis Residential Compound" },
    city: { ar: "الرياض", en: "Riyadh" },
    sector: { ar: "تطوير عقاري — 48 فيلا", en: "Real Estate — 48 Villas" },
    doorCount: "620",
    series: { ar: "سلسلة نجد + نيوم", en: "Najd + NEOM Series" },
  },
  {
    name: { ar: "أجنحة واجهة أبحر الفندقية", en: "Obhur Waterfront Boutique Suites" },
    city: { ar: "جدة", en: "Jeddah" },
    sector: { ar: "ضيافة ساحلية مقاومة للرطوبة", en: "Coastal Hospitality" },
    doorCount: "340",
    series: { ar: "سلسلة السروات + العلا", en: "Al-Sarawat + AlUla" },
  },
  {
    name: { ar: "أبراج الواحة الإدارية والتجارية", en: "Al-Waha Executive Towers" },
    city: { ar: "الخبر", en: "Al-Khobar" },
    sector: { ar: "مقاولات تجارية ومكاتب", en: "Commercial Contracting" },
    doorCount: "480",
    series: { ar: "سلسلة طويق المخفية", en: "Tuwaiq Frameless" },
  },
];
