import type { Door5StationCode } from "@/domain/order-detail/types";
import type {
  EngineeringRevisionStatus,
  RevisionDoorStatus,
  RevisionRoleKey,
} from "./types";

export const REVISION_STATIONS_ORDERED: Array<{
  code: Door5StationCode;
  step: number;
  labelAr: string;
  refMinutes: number;
}> = [
  { code: "CLADDING", step: 1, labelAr: "التلبيس", refMinutes: 14 },
  { code: "CUTTING", step: 2, labelAr: "القص", refMinutes: 12 },
  { code: "AUTO_LINE", step: 3, labelAr: "الخط الآلي", refMinutes: 18 },
  { code: "FRAMES", step: 4, labelAr: "الحلوق والبراويز", refMinutes: 15 },
  { code: "PACKAGING", step: 5, labelAr: "التغليف", refMinutes: 10 },
];

export const QC_ADDITIONAL_MINUTES = 10;

export const REVISION_CHANGE_CATEGORIES = [
  "تعديل المقاسات الإنشائية (عرض / ارتفاع / جدار)",
  "تغيير اللون أو قشرة التشطيب PVC",
  "تغيير الموديل (FLAT / LINE-H / GLASS-S)",
  "تعديل اتجاه الفتح أو جهة المفصلات",
  "تعديل الحلق أو البراويز أو نوع القفل",
  "تصحيح مواصفة فنية بعد الاعتماد",
] as const;

export const REVISION_ROLE_META: Record<
  RevisionRoleKey,
  {
    key: RevisionRoleKey;
    titleAr: string;
    actorName: string;
    canCreateAndEditDraft: boolean;
    canSubmitRevision: boolean;
    canEvaluateProduction: boolean;
    canConfirmCustomerAck: boolean;
    canApproveOrReject: boolean;
    canCancelRevision: boolean;
  }
> = {
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    canCreateAndEditDraft: true,
    canSubmitRevision: true,
    canEvaluateProduction: false,
    canConfirmCustomerAck: true,
    canApproveOrReject: false,
    canCancelRevision: true,
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    canCreateAndEditDraft: false,
    canSubmitRevision: false,
    canEvaluateProduction: true,
    canConfirmCustomerAck: false,
    canApproveOrReject: false,
    canCancelRevision: false,
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    canCreateAndEditDraft: true,
    canSubmitRevision: true,
    canEvaluateProduction: true,
    canConfirmCustomerAck: true,
    canApproveOrReject: true,
    canCancelRevision: true,
  },
};

export const REVISION_LIFECYCLE_META: Record<
  EngineeringRevisionStatus,
  { labelAr: string; badgeClass: string; dotClass: string }
> = {
  DRAFT: {
    labelAr: "مسودة",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
    dotClass: "bg-slate-400",
  },
  SUBMITTED: {
    labelAr: "مقدمة للمراجعة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    dotClass: "bg-sky-500",
  },
  TECH_EVALUATION: {
    labelAr: "قيد التقييم الفني",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-950",
    dotClass: "bg-indigo-500",
  },
  AWAITING_CUSTOMER: {
    labelAr: "بانتظار تأكيد العميل",
    badgeClass: "border-purple-300 bg-purple-50 text-purple-950",
    dotClass: "bg-purple-500",
  },
  AWAITING_MANAGER: {
    labelAr: "بانتظار اعتماد المدير",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    dotClass: "bg-amber-500",
  },
  APPROVED: {
    labelAr: "معتمدة",
    badgeClass: "border-emerald-400 bg-emerald-100 text-emerald-950",
    dotClass: "bg-emerald-600",
  },
  REJECTED: {
    labelAr: "مرفوضة",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
    dotClass: "bg-rose-600",
  },
  CANCELLED: {
    labelAr: "ملغاة",
    badgeClass: "border-stone-400 bg-stone-200 text-stone-800",
    dotClass: "bg-stone-500",
  },
};

export const REVISION_DOOR_STATUS_META: Record<
  RevisionDoorStatus,
  { labelAr: string; badgeClass: string }
> = {
  WAITING_PRODUCTION: {
    labelAr: "لم يبدأ التصنيع",
    badgeClass: "bg-slate-100 text-slate-800 border-slate-300",
  },
  IN_STATION: {
    labelAr: "قيد التصنيع",
    badgeClass: "bg-sky-100 text-sky-900 border-sky-300",
  },
  ON_HOLD: {
    labelAr: "متوقف (سبب سابق)",
    badgeClass: "bg-amber-100 text-amber-950 border-amber-400",
  },
  REVISION_HOLD: {
    labelAr: "متوقف بسبب مراجعة",
    badgeClass: "bg-orange-100 text-orange-950 border-orange-400",
  },
  REWORK: {
    labelAr: "إعادة عمل",
    badgeClass: "bg-rose-100 text-rose-950 border-rose-400",
  },
  READY: {
    labelAr: "جاهز (مكتمل الجودة)",
    badgeClass: "bg-emerald-100 text-emerald-950 border-emerald-400",
  },
};
