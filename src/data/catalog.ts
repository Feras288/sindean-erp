import type {
  ConfigOption,
  CoreOptionId,
  DimensionOptionId,
  DoorModel,
  FinishSwatch,
  FrameOptionId,
  HandleOption,
  PricingTier,
  WallThicknessOptionId,
} from "@/domain/wpc/types";

export const KSA_VAT_RATE = 0.15;

export const SAUDI_CITIES = [
  { id: "riyadh", ar: "الرياض", en: "Riyadh" },
  { id: "jeddah", ar: "جدة", en: "Jeddah" },
  { id: "dammam", ar: "الدمام والخبر", en: "Dammam & Al-Khobar" },
  { id: "makkah", ar: "مكة المكرمة", en: "Makkah" },
  { id: "madinah", ar: "المدينة المنورة", en: "Madinah" },
  { id: "qassim", ar: "القصيم", en: "Al-Qassim" },
  { id: "abha", ar: "أبها وعسير", en: "Abha & Asir" },
  { id: "tabuk", ar: "تبوك ونيوم", en: "Tabuk & NEOM" },
  { id: "alula", ar: "العلا", en: "AlUla" },
  { id: "jubail", ar: "الجبيل", en: "Jubail" },
] as const;

export const SHARED_FINISHES: Record<string, FinishSwatch> = {
  naturalOak: {
    id: "natural-oak",
    name: { ar: "سنديان طبيعي", en: "Natural Oak" },
    hex: "#C49A6C",
    grainHex: "#9A7147",
    code: "SND-01",
  },
  smokedWalnut: {
    id: "smoked-walnut",
    name: { ar: "جوز مدخن فاخر", en: "Smoked Walnut" },
    hex: "#5A3D2B",
    grainHex: "#3C2619",
    code: "SND-02",
  },
  stoneGreige: {
    id: "stone-greige",
    name: { ar: "رمادي حجري مطفي", en: "Stone Greige" },
    hex: "#A89F94",
    grainHex: "#877E73",
    code: "SND-03",
  },
  desertTeak: {
    id: "desert-teak",
    name: { ar: "تيك صحراوي", en: "Desert Teak" },
    hex: "#A87444",
    grainHex: "#7E522B",
    code: "SND-04",
  },
  alabasterWhite: {
    id: "alabaster-white",
    name: { ar: "أبيض معماري دافئ", en: "Warm Alabaster" },
    hex: "#ECE8E1",
    grainHex: "#D4CEC4",
    code: "SND-05",
  },
  espressoCharcoal: {
    id: "espresso-charcoal",
    name: { ar: "سنديان فحمي", en: "Espresso Charcoal" },
    hex: "#322B27",
    grainHex: "#1E1916",
    code: "SND-06",
  },
};

export const ALL_FINISHES_LIST: FinishSwatch[] = Object.values(SHARED_FINISHES);

export const PRICING_TIERS: PricingTier[] = [
  {
    id: "retail",
    minQty: 1,
    maxQty: 9,
    discountRate: 0,
    installationUnitSar: 180,
    name: {
      ar: "شريحة الأفراد والمنازل (B2C)",
      en: "Retail & Homeowners Tier (B2C)",
    },
    shortLabel: { ar: "1 – 9 أبواب", en: "1 – 9 Doors" },
    audience: {
      ar: "الفلل السكنية، الشقق، والتجديد المنزلي",
      en: "Private villas, apartments & home renovations",
    },
    perks: {
      ar: [
        "تسليم سريع خلال 3–5 أيام عمل",
        "معاينة فنية ورفع مقاسات داخل المدن الرئيسية",
        "ضمان مصنعي 15 سنة ضد الماء والنمل الأبيض",
      ],
      en: [
        "Fast 3–5 business day dispatch",
        "Professional site measurement in major KSA cities",
        "15-year factory warranty against water & termites",
      ],
    },
  },
  {
    id: "projects",
    minQty: 10,
    maxQty: 49,
    discountRate: 0.12,
    installationUnitSar: 145,
    name: {
      ar: "شريحة المشاريع الخاصة والفلل المتعددة",
      en: "Private Projects & Small Contractors",
    },
    shortLabel: { ar: "10 – 49 بابًا", en: "10 – 49 Doors" },
    audience: {
      ar: "المقاولون، المكاتب الهندسية، والفلل المتكاملة",
      en: "Contractors, design studios & full-villa builds",
    },
    perks: {
      ar: [
        "خصم مصنعي فوري 12% + خفض تكلفة التركيب",
        "رفع مقاسات مجاني لكامل المشروع",
        "فاتورة ضريبية إلكترونية ZATCA وإدارة مهندس مبيعات",
      ],
      en: [
        "12% factory-direct discount + reduced install rate",
        "Complimentary full-project site measurement",
        "ZATCA e-invoice & dedicated sales engineer",
      ],
    },
  },
  {
    id: "contractors",
    minQty: 50,
    maxQty: 199,
    discountRate: 0.22,
    installationUnitSar: 120,
    name: {
      ar: "شريحة شركات المقاولات والتطوير العقاري",
      en: "Contractors & Real Estate Developers",
    },
    shortLabel: { ar: "50 – 199 بابًا", en: "50 – 199 Doors" },
    audience: {
      ar: "المجمعات السكنية، الفنادق البوتيك، والأبراج الإدارية",
      en: "Residential compounds, boutique hotels & towers",
    },
    perks: {
      ar: [
        "خصم مصنعي متدرج 22% مباشرة من خط الإنتاج",
        "تخصيص عرض الحلق وألوان RAL/الأخشاب حسب جدول الكميات BOQ",
        "جدولة توريد مرحلية ووسم كل باب برقم الشقة والغرفة (MES QR)",
      ],
      en: [
        "22% direct-from-factory tiered volume discount",
        "Custom frame widths & finishes matched to BOQ specs",
        "Phased site delivery & room-tagged MES QR labels",
      ],
    },
  },
  {
    id: "distributors",
    minQty: 200,
    maxQty: null,
    discountRate: 0.31,
    installationUnitSar: 95,
    name: {
      ar: "شريحة الموزعين والوكلاء والمشاريع الكبرى",
      en: "Distributors, Dealers & Mega Projects",
    },
    shortLabel: { ar: "200+ باب", en: "200+ Doors" },
    audience: {
      ar: "الموزعون المعتمدون، الوكلاء الإقليميون، والمشاريع الوطنية الكبرى",
      en: "Authorized distributors, regional dealers & mega projects",
    },
    perks: {
      ar: [
        "أعلى خصم مصنعي 31% مع أولوية حجز خطوط البثق و CNC",
        "تسهيلات ائتمانية للشركات المؤهلة + عينات عرض مجانية للمعارض",
        "تكامل تتبع الإنتاج والدفعات عبر منصة سنديان ERP/MES",
      ],
      en: [
        "Maximum 31% factory discount & priority extrusion/CNC slots",
        "Trade credit terms for qualified accounts + showroom displays",
        "Live batch tracking via SINDEAN ERP/MES portal",
      ],
    },
  },
];

export const CORE_OPTIONS: ConfigOption<CoreOptionId>[] = [
  {
    id: "standard-45",
    name: { ar: "قلب WPC القياسي 45 مم", en: "Standard WPC Core 45mm" },
    description: {
      ar: "هيكل شبكي مقوى 100% مقاوم للماء والرطوبة للمنازل والمشاريع",
      en: "Reinforced cellular WPC structure, 100% waterproof for homes & projects",
    },
    priceDeltaSar: 0,
    extraLeadDays: 0,
  },
  {
    id: "acoustic-45",
    name: {
      ar: "قلب عازل للصوت 45 مم (38 dB)",
      en: "Acoustic Dense Core 45mm (38 dB)",
    },
    description: {
      ar: "حشوة صوتية عالية الكثافة مثالية لغرف النوم، المكاتب، والأجنحة الفندقية",
      en: "High-density acoustic infill engineered for bedrooms, offices & hotel suites",
    },
    priceDeltaSar: 190,
    extraLeadDays: 2,
    badge: { ar: "الأكثر طلباً للمشاريع", en: "Popular for Projects" },
  },
  {
    id: "project-50",
    name: {
      ar: "قلب مشاريع شاق 50 مم (مقاوم للهب B1)",
      en: "Heavy-Duty 50mm Core (B1 Flame Retardant)",
    },
    description: {
      ar: "سماكة معمارية 50 مم بكثافة معززة ومعالجة مثبطة للهب للمنشآت والفنادق",
      en: "Architectural 50mm reinforced density with B1 flame-retardant formulation",
    },
    priceDeltaSar: 340,
    extraLeadDays: 4,
    badge: { ar: "معيار فندقي", en: "Hospitality Grade" },
  },
];

export const DIMENSION_OPTIONS: ConfigOption<DimensionOptionId>[] = [
  {
    id: "90x210",
    name: { ar: "90 × 210 سم (قياسي)", en: "90 × 210 cm (Standard)" },
    description: {
      ar: "المقاس السعودي القياسي لغرف النوم والمداخل الداخلية",
      en: "Standard Saudi architectural interior door dimension",
    },
    priceDeltaSar: 0,
    extraLeadDays: 0,
  },
  {
    id: "100x220",
    name: { ar: "100 × 220 سم (عريض معماري)", en: "100 × 220 cm (Architectural Wide)" },
    description: {
      ar: "إطلالة أوسع للفلل الحديثة والمجالس والمكاتب التنفيذية",
      en: "Generous proportion for modern villas, majlis & executive suites",
    },
    priceDeltaSar: 160,
    extraLeadDays: 1,
  },
  {
    id: "100x240",
    name: { ar: "100 × 240 سم (ارتفاع كامل للفلل)", en: "100 × 240 cm (Full-Height Villa)" },
    description: {
      ar: "ارتفاع ممتد يعزز الفخامة المعمارية في المشاريع السكنية الراقية",
      en: "Extended gallery height for contemporary luxury residences",
    },
    priceDeltaSar: 320,
    extraLeadDays: 3,
    badge: { ar: "تصميم فاخر", en: "Architectural" },
  },
];

export const FRAME_OPTIONS: ConfigOption<FrameOptionId>[] = [
  {
    id: "wpc-standard",
    name: {
      ar: "حلق WPC متكامل + بروازين مقاومة للماء",
      en: "Integrated WPC Waterproof Frame + Dual Architraves",
    },
    description: {
      ar: "مشمول في السعر مع ربل عازل للصوت والغبار مناسب للمناخ السعودي",
      en: "Included with dust & acoustic perimeter gasket tailored for KSA climate",
    },
    priceDeltaSar: 0,
    extraLeadDays: 0,
  },
  {
    id: "aluminum-concealed",
    name: {
      ar: "حلق ألمنيوم معماري مخفي (Frameless)",
      en: "Concealed Architectural Aluminum Frame",
    },
    description: {
      ar: "حلق مخفي بالكامل داخل اللياسة لمظهر معماري انسيابي بمفصلات 3D",
      en: "Flush plaster-in concealed aluminum frame with Italian 3D hidden hinges",
    },
    priceDeltaSar: 280,
    extraLeadDays: 3,
    badge: { ar: "مخفي 3D", en: "Concealed 3D" },
  },
];

export const HANDLE_OPTIONS: HandleOption[] = [
  {
    id: "matte-black-mag",
    name: { ar: "أسود مطفي مغناطيسي إيطالي", en: "Italian Matte Black Magnetic" },
    description: {
      ar: "قفل مغناطيسي صامت بمقبض أسود مطفي مقاوم لبصمات الأصابع",
      en: "Silent magnetic mortise lock with fingerprint-resistant matte black lever",
    },
    priceDeltaSar: 0,
    extraLeadDays: 0,
    hex: "#1E1D1B",
    accentHex: "#3A3734",
    materialCode: "HW-BLK-01",
  },
  {
    id: "brushed-bronze-mag",
    name: { ar: "برونز معماري مصقول", en: "Brushed Architectural Bronze" },
    description: {
      ar: "مقبض برونز دافئ مصقول ينسجم مع درجات الجوز والسنديان الطبيعي",
      en: "Warm brushed bronze hardware paired seamlessly with walnut & oak finishes",
    },
    priceDeltaSar: 95,
    extraLeadDays: 0,
    hex: "#9B6D3F",
    accentHex: "#C99A66",
    materialCode: "HW-BRZ-02",
    badge: { ar: "اختيار المصممين", en: "Architect Choice" },
  },
  {
    id: "champagne-gold-mag",
    name: { ar: "ذهبي شامبين مطفي", en: "Satin Champagne Gold" },
    description: {
      ar: "طلاء PVD عالي المتانة للمجالس والقصور والمشاريع الفندقية الفاخرة",
      en: "High-durability PVD champagne coating for luxury villas & hospitality",
    },
    priceDeltaSar: 120,
    extraLeadDays: 1,
    hex: "#CBB07A",
    accentHex: "#E3CCA0",
    materialCode: "HW-CHP-03",
  },
  {
    id: "satin-chrome-316",
    name: { ar: "ستانلس 316 مقاوم للرطوبة الساحلية", en: "Marine 316 Satin Stainless" },
    description: {
      ar: "مقاوم تام للصدأ والأملاح مثالي لدورات المياه ومدن جدة والخبر",
      en: "Corrosion-immune 316 stainless ideal for wet suites & coastal KSA cities",
    },
    priceDeltaSar: 110,
    extraLeadDays: 0,
    hex: "#BFC3C7",
    accentHex: "#E2E5E8",
    materialCode: "HW-SS316-04",
    badge: { ar: "مضاد للصدأ 316", en: "Marine 316" },
  },
];

export const WALL_THICKNESS_OPTIONS: ConfigOption<WallThicknessOptionId>[] = [
  {
    id: "10-14cm",
    name: { ar: "10 – 14 سم (قياسي)", en: "10 – 14 cm (Standard)" },
    description: {
      ar: "حلق قياسي مناسب لقواطع البلوك 10 سم مع اللياسة",
      en: "Standard WPC frame profile for interior 10cm plastered partitions",
    },
    priceDeltaSar: 0,
    extraLeadDays: 0,
  },
  {
    id: "15-20cm",
    name: { ar: "15 – 20 سم (جدار عريض)", en: "15 – 20 cm (Wide Wall)" },
    description: {
      ar: "حلق موسّع بتوصيلة WPC مخفية لجدران البلوك 15–20 سم المعزولة",
      en: "Extended WPC jamb system for 15–20cm insulated structural walls",
    },
    priceDeltaSar: 85,
    extraLeadDays: 1,
  },
  {
    id: "21-26cm",
    name: { ar: "21 – 26 سم (سماكة معمارية)", en: "21 – 26 cm (Deep Architectural)" },
    description: {
      ar: "تخصيص مصنعي للجدران العميقة في الفلل الفاخرة والأبراج التجارية",
      en: "Factory-tailored deep architectural jambs for villas & towers",
    },
    priceDeltaSar: 165,
    extraLeadDays: 2,
    badge: { ar: "تخصيص BOQ", en: "Custom BOQ" },
  },
];

export const DOOR_CATALOG: DoorModel[] = [
  {
    id: "najd-classic",
    sku: "SND-NJD-45",
    slug: "najd-classic-oak",
    name: { ar: "سلسلة نجد — كلاسيك مودرن", en: "Najd Series — Neo-Classic" },
    subtitle: {
      ar: "توازن هندسي بحشوات غائرة وملمس سنديان طبيعي",
      en: "Symmetrical recessed panels with authentic natural oak grain",
    },
    description: {
      ar: "أيقونة مصنع سنديان للفلل والمنازل السعودية؛ يجمع بين هيبة التصميم الكلاسيكي المتزن وصلابة مركب WPC المقاوم للماء والرطوبة 100%.",
      en: "SINDEAN's flagship Saudi residential icon combining neo-classic recessed geometry with 100% waterproof WPC engineering.",
    },
    category: "classic",
    secondaryTags: ["projects"],
    badge: { ar: "الأكثر مبيعاً", en: "Best Seller" },
    baseRetailPriceSar: 1180,
    image: "/images/door-najd.jpg",
    defaultFinishId: "natural-oak",
    defaultHandleId: "matte-black-mag",
    finishes: [
      SHARED_FINISHES.naturalOak!,
      SHARED_FINISHES.desertTeak!,
      SHARED_FINISHES.alabasterWhite!,
      SHARED_FINISHES.smokedWalnut!,
    ],
    specs: {
      thicknessMm: 45,
      densityKgM3: 680,
      waterAbsorptionPct: 0.4,
      acousticRatingDb: 34,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "10 – 26 cm",
      cycleTestRating: "200,000+ cycles",
      thermalConductivity: "0.14 W/m·K",
    },
    idealFor: {
      ar: "الفلل، المجالس، وغرف النوم الرئيسية",
      en: "Villas, formal majlis & master bedrooms",
    },
    recommendedSpaces: {
      ar: ["غرف النوم الرئيسية", "المجالس الداخلية", "ممرات الفلل السكنية", "المجمعات السكنية"],
      en: ["Master Bedrooms", "Formal Majlis", "Villa Hallways", "Residential Compounds"],
    },
    engineeringHighlights: {
      ar: [
        "حشوات غائرة مقولبة بقطعة WPC واحدة بدون فواصل لحام قابلة للتشقق",
        "حلق وبرواز WPC مقاوم للغسيل المباشر بالماء ومواد التنظيف",
        "قفل مغناطيسي إيطالي صامت ومفصلات ستانلس ستيل شديدة التحمل",
      ],
      en: [
        "Single-piece molded WPC recessed panels with zero cracking seams",
        "100% waterproof WPC frame & dual architraves safe for wet floor mopping",
        "Silent Italian magnetic mortise lock with heavy-duty stainless hinges",
      ],
    },
    featuredRank: 1,
  },
  {
    id: "alula-modern",
    sku: "SND-ULA-45",
    slug: "alula-modern-brass",
    name: {
      ar: "سلسلة العلا — مودرن بتطعيم نحاسي",
      en: "AlUla Series — Brass Inlay Modern",
    },
    subtitle: {
      ar: "سطح أملس فاخر بلون الجوز المدخن وتطعيمات نحاسية دقيقة",
      en: "Minimalist flush dark walnut leaf with dual brushed-brass inlays",
    },
    description: {
      ar: "تصميم معماري مستوحى من هدوء العلا؛ يمزج عمق الجوز المدخن بخطوط نحاسية مصقولة ومفصلات مخفية، مثالي للشقق الفاخرة والمشاريع السكنية الراقية.",
      en: "Inspired by AlUla's serene materiality, blending smoked walnut grain with precision brushed-brass verticals for luxury residences.",
    },
    category: "modern",
    secondaryTags: ["projects"],
    badge: { ar: "تصميم معماري", en: "Architectural Pick" },
    baseRetailPriceSar: 1360,
    image: "/images/door-alula.jpg",
    defaultFinishId: "smoked-walnut",
    defaultHandleId: "brushed-bronze-mag",
    finishes: [
      SHARED_FINISHES.smokedWalnut!,
      SHARED_FINISHES.espressoCharcoal!,
      SHARED_FINISHES.naturalOak!,
      SHARED_FINISHES.stoneGreige!,
    ],
    specs: {
      thicknessMm: 45,
      densityKgM3: 700,
      waterAbsorptionPct: 0.35,
      acousticRatingDb: 36,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "10 – 26 cm",
      cycleTestRating: "220,000+ cycles",
      thermalConductivity: "0.13 W/m·K",
    },
    idealFor: {
      ar: "الفلل العصرية، الأجنحة الفندقية، ومكاتب كبار التنفيذيين",
      en: "Contemporary villas, hotel suites & executive offices",
    },
    recommendedSpaces: {
      ar: ["الأجنحة الفندقية", "الفلل المودرن", "المكاتب التنفيذية", "غرف المعيشة"],
      en: ["Hotel Suites", "Modern Villas", "Executive Offices", "Living Lounges"],
    },
    engineeringHighlights: {
      ar: [
        "شرائط تطعيم نحاسية مدمجة داخل أخاديد CNC بدقة 0.2 مم بدون بروز",
        "عزل صوتي محسّن 36 dB مع ربل EPDM محيطي عازل للغبار",
        "ثبات لوني فائق مقاوم للأشعة فوق البنفسجية والحرارة الداخلية",
      ],
      en: [
        "Flush CNC-inlaid brushed brass accent strips seated to 0.2mm precision",
        "Enhanced 36 dB acoustic seal with perimeter EPDM dust gasket",
        "UV-stable smoked walnut finish engineered for sunlit interiors",
      ],
    },
    featuredRank: 2,
  },
  {
    id: "tuwaiq-frameless",
    sku: "SND-TWQ-48",
    slug: "tuwaiq-concealed-fluted",
    name: {
      ar: "سلسلة طويق — مخفي محزز (Frameless)",
      en: "Tuwaiq Series — Fluted Frameless",
    },
    subtitle: {
      ar: "انسيابية معمارية بملمس محزز ناعم وحلق متكامل مع الجدار",
      en: "Flush concealed-frame silhouette with fine vertical fluted WPC texture",
    },
    description: {
      ar: "باب معماري بمحاذاة الجدار يرتقي بمساحات البنتهاوس والمشاريع الراقية؛ مقاومة تامة للالتواء والتمدد في مختلف مناطق المملكة.",
      en: "Flush-to-wall architectural door built for penthouses and high-end developments with zero warping under Saudi thermal extremes.",
    },
    category: "frameless",
    secondaryTags: ["modern"],
    badge: { ar: "إصدار محدود", en: "Signature Frameless" },
    baseRetailPriceSar: 1650,
    image: "/images/door-tuwaiq.jpg",
    defaultFinishId: "stone-greige",
    defaultHandleId: "matte-black-mag",
    finishes: [
      SHARED_FINISHES.stoneGreige!,
      SHARED_FINISHES.alabasterWhite!,
      SHARED_FINISHES.naturalOak!,
      SHARED_FINISHES.espressoCharcoal!,
    ],
    specs: {
      thicknessMm: 48,
      densityKgM3: 720,
      waterAbsorptionPct: 0.3,
      acousticRatingDb: 37,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "10 – 26 cm",
      cycleTestRating: "250,000+ cycles",
      thermalConductivity: "0.13 W/m·K",
    },
    idealFor: {
      ar: "البنتهاوس، القصور الحديثة، ومشاريع التصميم الداخلي الفاخر",
      en: "Penthouses, luxury villas & bespoke interior architecture",
    },
    recommendedSpaces: {
      ar: ["شقق البنتهاوس", "القصور الحديثة", "الأبراج الإدارية", "المعارض المعمارية"],
      en: ["Penthouses", "Luxury Residences", "Corporate Towers", "Design Studios"],
    },
    engineeringHighlights: {
      ar: [
        "سماكة درفة معمارية 48 مم بمحاذاة كاملة مع الجدار لمظهر خالٍ من البراويز",
        "تحزيز رأسي دقيق محفور بـ CNC يعطي عمقاً ضوئياً فاخراً",
        "يدعم مفصلات إيطالية مخفية ثلاثية الأبعاد قابلة للمعايرة بعد التركيب",
      ],
      en: [
        "Architectural 48mm leaf engineered for zero-trim flush wall alignment",
        "Fine CNC vertical fluted texture creating refined architectural shadow lines",
        "Compatible with 3-axis adjustable Italian concealed hinges",
      ],
    },
    featuredRank: 3,
  },
  {
    id: "diriyah-cnc",
    sku: "SND-DRY-45",
    slug: "diriyah-heritage-cnc",
    name: {
      ar: "سلسلة الدرعية — حفر CNC تراثي معاصر",
      en: "Diriyah Series — Contemporary CNC Relief",
    },
    subtitle: {
      ar: "نقوش خطية دقيقة محفورة بالليزر و CNC بهوية سعودية عصرية",
      en: "Precision CNC-carved linear geometry rooted in modern Saudi aesthetics",
    },
    description: {
      ar: "مستلهم من إيقاع العمارة السلمانية والدرعية؛ حفر CNC عالي الدقة على قشرة WPC عالية الكثافة بدون فواصل أو تشققات مدى الحياة.",
      en: "Drawing from Salmani and Diriyah architectural rhythm, precision CNC-routed onto seamless high-density WPC skins.",
    },
    category: "classic",
    secondaryTags: ["modern", "projects"],
    badge: { ar: "هوية سعودية", en: "Saudi Heritage" },
    baseRetailPriceSar: 1480,
    image: "/images/door-diriyah.jpg",
    defaultFinishId: "desert-teak",
    defaultHandleId: "champagne-gold-mag",
    finishes: [
      SHARED_FINISHES.desertTeak!,
      SHARED_FINISHES.naturalOak!,
      SHARED_FINISHES.smokedWalnut!,
      SHARED_FINISHES.stoneGreige!,
    ],
    specs: {
      thicknessMm: 45,
      densityKgM3: 710,
      waterAbsorptionPct: 0.35,
      acousticRatingDb: 35,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "10 – 26 cm",
      cycleTestRating: "220,000+ cycles",
      thermalConductivity: "0.14 W/m·K",
    },
    idealFor: {
      ar: "الضيافة التراثية الفاخرة، المجالس، والفلل السعودية",
      en: "Luxury hospitality, majlis halls & signature Saudi villas",
    },
    recommendedSpaces: {
      ar: ["المجالس السلمانية", "المنتجعات التراثية", "الفلل الفاخرة", "قاعات الضيافة"],
      en: ["Salmani Majlis", "Heritage Resorts", "Signature Villas", "VIP Lounges"],
    },
    engineeringHighlights: {
      ar: [
        "حفر CNC متعدد المحاور يمنح إيقاعاً هندسياً سعودياً متقناً دون حواف حادة",
        "إمكانية تخصيص عمق النقش وتكراره لتوحيد هوية المشاريع العقارية الكبرى",
        "معالجة حرارية تحمي السطح من الرطوبة والخدوش لمدى الحياة",
      ],
      en: [
        "Multi-axis CNC geometric relief rooted in contemporary Salmani proportions",
        "Repeatable digital toolpaths ensuring 100% consistency across 500+ project doors",
        "Thermally bonded surface film resistant to humidity and daily wear",
      ],
    },
    featuredRank: 4,
  },
  {
    id: "neom-aquashield",
    sku: "SND-NEO-45",
    slug: "neom-aquashield-wet",
    name: {
      ar: "سلسلة نيوم — مقاوم للرطوبة القصوى",
      en: "NEOM Series — AquaShield Pro",
    },
    subtitle: {
      ar: "مصمم خصيصاً لدورات المياه، المطابخ، والمدن الساحلية (جدة والخبر)",
      en: "Purpose-built for wet suites, spas & coastal cities (Jeddah & Khobar)",
    },
    description: {
      ar: "أداء مطلق ضد الغمر بالماء والبخار والملوحة الساحلية مع سطح أبيض معماري سهل التنظيف وتطعيم ستانلس ستيل مقاوم للصدأ 316.",
      en: "Zero-swell performance against steam, splash water, and coastal humidity with 316 stainless accents and effortless matte surface.",
    },
    category: "wet-areas",
    secondaryTags: ["modern", "projects"],
    badge: { ar: "100% ضد الماء", en: "100% Waterproof" },
    baseRetailPriceSar: 1090,
    image: "/images/door-neom.jpg",
    defaultFinishId: "alabaster-white",
    defaultHandleId: "satin-chrome-316",
    finishes: [
      SHARED_FINISHES.alabasterWhite!,
      SHARED_FINISHES.stoneGreige!,
      SHARED_FINISHES.naturalOak!,
    ],
    specs: {
      thicknessMm: 45,
      densityKgM3: 690,
      waterAbsorptionPct: 0.2,
      acousticRatingDb: 33,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "10 – 24 cm",
      cycleTestRating: "200,000+ cycles",
      thermalConductivity: "0.14 W/m·K",
    },
    idealFor: {
      ar: "دورات المياه، المنتجعات الساحلية، المطابخ، والمستشفيات",
      en: "Bathrooms, coastal resorts, kitchens & healthcare projects",
    },
    recommendedSpaces: {
      ar: ["دورات المياه الفاخرة", "المطابخ وغرف الغسيل", "المنتجعات الساحلية", "العيادات والمستشفيات"],
      en: ["Luxury Bathrooms", "Kitchens & Utility", "Coastal Resorts", "Clinics & Hospitals"],
    },
    engineeringHighlights: {
      ar: [
        "نسبة امتصاص ماء أقل من 0.2% بعد اختبار غمر مائي مستمر 72 ساعة",
        "سطح مضاد للبكتيريا والعفن سهل التعقيم للمنازل والمنشآت الصحية",
        "شرائح وإكسسوارات ستانلس ستيل 316 مقاومة لملوحة البحر الأحمر والخليج",
      ],
      en: [
        "Ultra-low <0.2% water absorption verified across 72-hour immersion testing",
        "Non-porous anti-mold matte surface ideal for spas and healthcare hygiene",
        "Marine-grade 316 stainless steel trim resisting Red Sea & Gulf salinity",
      ],
    },
    featuredRank: 5,
  },
  {
    id: "sarawat-acoustic",
    sku: "SND-SRW-50",
    slug: "sarawat-acoustic-executive",
    name: {
      ar: "سلسلة السروات — مشاريع وفنادق عازل للصوت",
      en: "Al-Sarawat Series — Hospitality Acoustic 50",
    },
    subtitle: {
      ar: "أداء فندقي شاق بسماكة معززة وعزل صوتي فائق للمشاريع التجارية",
      en: "Heavy-duty architectural WPC door engineered for hotels & commercial towers",
    },
    description: {
      ar: "الخيار الأول لشركات المقاولات والمطورين العقاريين؛ هيكل معزز يتحمل الاستخدام التجاري الكثيف لأكثر من 250,000 دورة فتح وإغلاق.",
      en: "Preferred by Saudi contractors and developers; tested beyond 250,000 opening cycles with superior acoustic damping.",
    },
    category: "projects",
    secondaryTags: ["modern"],
    badge: { ar: "معتمد للفنادق B2B", en: "B2B Hospitality Spec" },
    baseRetailPriceSar: 1540,
    image: "/images/door-sarawat.jpg",
    defaultFinishId: "espresso-charcoal",
    defaultHandleId: "brushed-bronze-mag",
    finishes: [
      SHARED_FINISHES.espressoCharcoal!,
      SHARED_FINISHES.smokedWalnut!,
      SHARED_FINISHES.stoneGreige!,
      SHARED_FINISHES.naturalOak!,
    ],
    specs: {
      thicknessMm: 50,
      densityKgM3: 760,
      waterAbsorptionPct: 0.25,
      acousticRatingDb: 39,
      fireClass: "B1",
      warrantyYears: 15,
      sasoCertified: true,
      termiteProof: true,
      wallThicknessRangeCm: "12 – 26 cm",
      cycleTestRating: "250,000+ cycles",
      thermalConductivity: "0.12 W/m·K",
    },
    idealFor: {
      ar: "الفنادق، المجمعات السكنية الكبرى، والمكاتب الإدارية",
      en: "Hotels, large residential compounds & corporate offices",
    },
    recommendedSpaces: {
      ar: ["الفنادق والمنتجعات 5 نجوم", "الأبراج الإدارية", "غرف الاجتماعات", "المشاريع الحكومية"],
      en: ["5-Star Hotels", "Commercial Towers", "Boardrooms", "Institutional Projects"],
    },
    engineeringHighlights: {
      ar: [
        "سماكة درفة 50 مم وكثافة مركب 760 كجم/م³ لتحمل الاستخدام التجاري الفائق",
        "أعلى عزل صوتي في المجموعة (39 dB) متوافق مع معايير الضيافة الفندقية",
        "جاهز لتركيب أقفال البطاقات الفندقية الذكية (RFID) ومغلقات الأبواب الهيدروليكية",
      ],
      en: [
        "Heavy-duty 50mm leaf & 760 kg/m³ composite density for commercial endurance",
        "Flagship 39 dB acoustic attenuation meeting five-star hospitality standards",
        "Pre-machined CNC option for RFID hotel locks & concealed door closers",
      ],
    },
    featuredRank: 6,
  },
];
