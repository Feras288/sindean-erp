import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import {
  IAM_PERMISSIONS,
  IAM_PERMISSIONS_MAP,
  IAM_ROLES,
  LAST_ADMIN_PROTECTION_MESSAGE_AR,
  LAST_ADMIN_ROLE_CHANGE_MESSAGE_AR,
} from "./config";
import {
  IAM_USERS_SCHEMA_VERSION,
  type IamAccessCheckResource,
  type IamAccessCheckResult,
  type IamCommercialAccountRef,
  type IamExportBundle,
  type IamFactoryStationRef,
  type IamOverviewKpis,
  type IamPermissionId,
  type IamRoleChangeImpact,
  type IamRoleKey,
  type IamRolePermissionRule,
  type IamStationAccessCheckResult,
  type IamUserDto,
  type IamUserSessionDto,
  type IamUserStatus,
  type IamWorkspacePermissions,
} from "./types";

const ARABIC_INDIC_DIGITS: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

const KSA_LOCAL_MOBILE_RE = /^05\d{8}$/;
const KSA_INTL_MOBILE_RE = /^\+9665\d{8}$/;
const KSA_NO_PLUS_RE = /^9665\d{8}$/;

export interface NormalizedSaudiMobile {
  normalized: string; // +9665XXXXXXXX
  localCompact: string; // 05XXXXXXXX
  displayLocal: string; // 05X XXX XXXX
  masked: string; // 05X •••• XXXX
}

/**
 * Normalizes Saudi mobile formats (`05XXXXXXXX`, `+9665XXXXXXXX`, `9665XXXXXXXX`)
 * including Arabic-Indic numerals, spaces, dashes, and parentheses.
 */
export function normalizeSaudiMobile(raw: string): NormalizedSaudiMobile | null {
  if (typeof raw !== "string") return null;
  const ascii = raw
    .trim()
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_DIGITS[ch] ?? ch)
    .replace(/[\s\-()]/g, "");

  let local = "";
  if (KSA_LOCAL_MOBILE_RE.test(ascii)) {
    local = ascii;
  } else if (KSA_INTL_MOBILE_RE.test(ascii)) {
    local = `0${ascii.slice(4)}`;
  } else if (KSA_NO_PLUS_RE.test(ascii)) {
    local = `0${ascii.slice(3)}`;
  } else {
    return null;
  }

  const normalized = `+966${local.slice(1)}`;
  const displayLocal = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  const masked = `${local.slice(0, 3)} •••• ${local.slice(7)}`;

  return {
    normalized,
    localCompact: local,
    displayLocal,
    masked,
  };
}

export function maskSaudiMobile(mobileOrNormalized: string): string {
  const parsed = normalizeSaudiMobile(mobileOrNormalized);
  if (parsed) return parsed.masked;
  return "05• •••• ••••";
}

export function getUserInitials(fullName: string): string {
  const cleaned = fullName
    .replace(/^(م\.|أ\.|فني|ف\.|د\.)\s*/u, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "س";
  if (parts.length === 1) return parts[0]!.slice(0, 2);
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`;
}

/**
 * Central permission lookup (Section 28).
 */
export function getRolePermissionDecision(
  roleId: IamRoleKey,
  permissionId: IamPermissionId
): IamRolePermissionRule {
  const roleDef = IAM_ROLES[roleId];
  const explicit = roleDef?.permissions[permissionId];
  if (explicit) return explicit;

  const permDef = IAM_PERMISSIONS_MAP[permissionId];
  if (roleId === "sales_rep" && permissionId === "payments.confirm") {
    return {
      level: "DENY",
      scopeLabelAr: "غير مسموح",
      rationaleAr:
        "تأكيد التحصيل يتطلب دوراً مالياً أو إدارياً مخولاً (فصل الواجبات يمنع المندوب من تأكيد تحصيلاته بنفسه).",
    };
  }
  if (roleId === "sales_rep" && permissionId === "orders.view_all") {
    return {
      level: "DENY",
      scopeLabelAr: "غير مسموح",
      rationaleAr:
        "مندوب المبيعات يطّلع على طلباته المرتبطة به فقط ولا يرى جميع طلبات المصنع.",
    };
  }
  if (roleId === "station_worker" && permissionId === "orders.approve") {
    return {
      level: "DENY",
      scopeLabelAr: "غير مسموح",
      rationaleAr:
        "عامل المحطة يقتصر دوره على تشغيل محطة عمله المسندة ولا يملك صلاحية اعتماد الطلبات.",
    };
  }
  if (roleId === "station_worker" && (permissionId === "rules.edit" || permissionId === "rules.publish")) {
    return {
      level: "DENY",
      scopeLabelAr: "غير مسموح",
      rationaleAr:
        "لا يُمنح عامل المحطة صلاحية تعديل قواعد المصنع أو زمن التشغيل المرجعي لمحطته من حسابه العادي.",
    };
  }
  if (roleDef?.accountType === "EXTERNAL") {
    return {
      level: "DENY",
      scopeLabelAr: "غير مسموح (حساب خارجي)",
      rationaleAr: `الحسابات الخارجية (${roleDef.nameAr}) محجوبة عن ${permDef?.nameAr ?? permissionId} وعن بيانات المصنع الداخلية.`,
    };
  }
  return {
    level: "DENY",
    scopeLabelAr: "غير مسموح",
    rationaleAr: `دور «${roleDef?.nameAr ?? roleId}» لا يتضمن صلاحية «${permDef?.nameAr ?? permissionId}» وفق مبدأ أقل صلاحية لازمة.`,
  };
}

export function getRolePermissions(roleId: IamRoleKey): Array<{
  permissionId: IamPermissionId;
  rule: IamRolePermissionRule;
}> {
  return IAM_PERMISSIONS.map((p) => ({
    permissionId: p.permissionId,
    rule: getRolePermissionDecision(roleId, p.permissionId),
  }));
}

export function roleHasAdminManagement(roleId: IamRoleKey): boolean {
  return getRolePermissionDecision(roleId, "users.manage").level !== "DENY";
}

export function getWorkspacePermissionsForRole(
  roleId: IamRoleKey
): IamWorkspacePermissions {
  const canViewUsers = getRolePermissionDecision(roleId, "users.view").level !== "DENY";
  const canManageUsers = getRolePermissionDecision(roleId, "users.manage").level !== "DENY";
  const canResetPasswords =
    getRolePermissionDecision(roleId, "users.reset_password").level !== "DENY";
  const canDisableAccounts =
    getRolePermissionDecision(roleId, "users.disable").level !== "DENY";
  const canRevokeSessions =
    getRolePermissionDecision(roleId, "users.revoke_sessions").level !== "DENY";
  const canExportData =
    getRolePermissionDecision(roleId, "data.export_sensitive").level !== "DENY";

  const roleDef = IAM_ROLES[roleId];
  return {
    canAccessAdminCenter: canViewUsers,
    canViewUsers,
    canManageUsers,
    canResetPasswords,
    canDisableAccounts,
    canRevokeSessions,
    canExportData,
    canImportData: canManageUsers,
    canViewAudit: canManageUsers,
    scopeNoticeAr: canManageUsers
      ? "صلاحية إدارية كاملة لإدارة الحسابات والأدوار وربط المحطات والحسابات التجارية وإبطال الجلسات."
      : canViewUsers
        ? `صلاحية اطلاع مقيدة لدور «${roleDef.nameAr}» — التعديل وإنشاء الحسابات وإعادة تعيين كلمات المرور محجوبة من الخادم.`
        : `دور «${roleDef.nameAr}» غير مخوّل للوصول إلى مركز إدارة المستخدمين والأدوار؛ تم حجب بيانات الموظفين وسجل التدقيق من الخادم.`,
  };
}

/**
 * Human-readable scope description combining Role + concrete entity binding.
 */
export function getUserScopeSummary(
  input: {
    roleId: IamRoleKey;
    assignedStationCode?: CatalogStation5Code | null;
    linkedDistributorId?: string | null;
    linkedCustomerId?: string | null;
    salesScopeId?: string | null;
  },
  stations: IamFactoryStationRef[],
  accounts: IamCommercialAccountRef[]
): string {
  const roleDef = IAM_ROLES[input.roleId];
  if (input.roleId === "station_worker") {
    const st = stations.find((s) => s.stationCode === input.assignedStationCode);
    return st
      ? `محطة عمل واحدة فعالة: ${st.stationNameAr} (${st.stationCode})`
      : "تعيين محطة مطلوب قبل التشغيل";
  }
  if (input.roleId === "distributor") {
    const acc = accounts.find((a) => a.accountId === input.linkedDistributorId);
    return acc
      ? `حساب الموزع المرتبط فقط: ${acc.displayName} (${acc.accountId})`
      : "ربط حساب موزع إلزامي";
  }
  if (input.roleId === "customer") {
    const acc = accounts.find((a) => a.accountId === input.linkedCustomerId);
    return acc
      ? `حساب العميل المرتبط فقط: ${acc.displayName} (${acc.accountId})`
      : "ربط حساب عميل إلزامي";
  }
  if (input.roleId === "sales_rep") {
    return input.salesScopeId
      ? `طلبات وعملاء المندوب فقط (${input.salesScopeId}) — بدون تأكيد دفعات`
      : "طلبات المندوب المرتبطة به فقط — بدون تأكيد دفعات";
  }
  return roleDef.scopePolicyAr;
}

export interface RoleBindingValidationInput {
  fullName: string;
  mobile: string;
  roleId: IamRoleKey;
  assignedStationId?: string | null;
  assignedStationCode?: CatalogStation5Code | null;
  linkedDistributorId?: string | null;
  linkedCustomerId?: string | null;
  salesScopeId?: string | null;
}

export interface RoleBindingValidationResult {
  valid: boolean;
  errors: string[];
  normalizedMobile: NormalizedSaudiMobile | null;
  resolvedStation: IamFactoryStationRef | null;
  resolvedDistributor: IamCommercialAccountRef | null;
  resolvedCustomer: IamCommercialAccountRef | null;
  accountType: "INTERNAL" | "EXTERNAL";
}

/**
 * Validates user identity fields and mandatory role-specific bindings (Sections 10, 18, 19, 21, 22).
 */
export function validateRoleBindings(
  input: RoleBindingValidationInput,
  stations: IamFactoryStationRef[],
  accounts: IamCommercialAccountRef[]
): RoleBindingValidationResult {
  const errors: string[] = [];
  const trimmedName = (input.fullName ?? "").trim();
  if (trimmedName.length < 2) {
    errors.push("الاسم الكامل إلزامي (حرفان على الأقل).");
  }

  const normalizedMobile = normalizeSaudiMobile(input.mobile ?? "");
  if (!normalizedMobile) {
    errors.push("رقم الجوال السعودي إلزامي وبصيغة صالحة (05XXXXXXXX أو +9665XXXXXXXX).");
  }

  const roleDef = IAM_ROLES[input.roleId];
  if (!roleDef) {
    return {
      valid: false,
      errors: [...errors, "الدور الوظيفي المختار غير معروف في سجل أدوار سنديان."],
      normalizedMobile,
      resolvedStation: null,
      resolvedDistributor: null,
      resolvedCustomer: null,
      accountType: "INTERNAL",
    };
  }

  let resolvedStation: IamFactoryStationRef | null = null;
  let resolvedDistributor: IamCommercialAccountRef | null = null;
  let resolvedCustomer: IamCommercialAccountRef | null = null;

  if (roleDef.requiresStation) {
    const found = stations.find(
      (s) =>
        (input.assignedStationId && s.stationId === input.assignedStationId) ||
        (input.assignedStationCode && s.stationCode === input.assignedStationCode)
    );
    if (!found) {
      errors.push("اختيار محطة عمل صالحة (واحدة من المحطات الخمس المعتمدة) إلزامي لدور عامل المحطة.");
    } else if (found.activeStatus !== "ACTIVE") {
      errors.push(`المحطة المختارة (${found.stationNameAr}) غير نشطة حالياً ولا يمكن إسناد عامل إليها.`);
    } else {
      resolvedStation = found;
    }
  }

  if (roleDef.requiresDistributor) {
    const found = accounts.find(
      (a) => a.accountId === input.linkedDistributorId && a.accountType === "DISTRIBUTOR"
    );
    if (!found) {
      errors.push("ربط حساب موزع تجاري صالح إلزامي لدور الموزع ولا يجوز حفظ حساب موزع دون جهة تجارية.");
    } else if (found.status !== "ACTIVE") {
      errors.push(`حساب الموزع المختار (${found.displayName}) موقوف حالياً.`);
    } else {
      resolvedDistributor = found;
    }
  }

  if (roleDef.requiresCustomer) {
    const found = accounts.find(
      (a) => a.accountId === input.linkedCustomerId && a.accountType === "CUSTOMER"
    );
    if (!found) {
      errors.push("ربط حساب عميل تجاري صالح إلزامي لدور العميل ولا يجوز حفظ حساب عميل دون جهة مرتبطة.");
    } else if (found.status !== "ACTIVE") {
      errors.push(`حساب العميل المختار (${found.displayName}) موقوف حالياً.`);
    } else {
      resolvedCustomer = found;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalizedMobile,
    resolvedStation,
    resolvedDistributor,
    resolvedCustomer,
    accountType: roleDef.accountType,
  };
}

/**
 * Last Administrator Protection Guard (Section 30).
 * Prevents disabling or demoting the last active user with `users.manage`.
 */
export function checkLastAdminProtection(params: {
  users: Array<{ userId: string; roleId: IamRoleKey; status: IamUserStatus }>;
  targetUserId: string;
  operation: "DISABLE" | "CHANGE_ROLE";
  nextRoleId?: IamRoleKey;
  actingUserId?: string;
}): {
  blocked: boolean;
  isSelfAction: boolean;
  activeAdminsRemaining: number;
  messageAr: string | null;
} {
  const target = params.users.find((u) => u.userId === params.targetUserId);
  if (!target) {
    return {
      blocked: false,
      isSelfAction: false,
      activeAdminsRemaining: 0,
      messageAr: null,
    };
  }

  const activeAdmins = params.users.filter(
    (u) => u.status === "active" && roleHasAdminManagement(u.roleId)
  );
  const targetIsActiveAdmin =
    target.status === "active" && roleHasAdminManagement(target.roleId);
  const isSelfAction = Boolean(
    params.actingUserId && params.actingUserId === params.targetUserId
  );

  if (params.operation === "DISABLE") {
    if (targetIsActiveAdmin && activeAdmins.length <= 1) {
      return {
        blocked: true,
        isSelfAction,
        activeAdminsRemaining: 0,
        messageAr: LAST_ADMIN_PROTECTION_MESSAGE_AR,
      };
    }
    if (isSelfAction) {
      return {
        blocked: true,
        isSelfAction: true,
        activeAdminsRemaining: Math.max(0, activeAdmins.length - (targetIsActiveAdmin ? 1 : 0)),
        messageAr:
          "لا يُسمح بالتعطيل الذاتي للحساب الإداري الجاري استخدامه حالياً منعاً لفقدان الوصول الفوري. نفّذ الإجراء من حساب إداري مخوّل آخر.",
      };
    }
  }

  if (params.operation === "CHANGE_ROLE" && params.nextRoleId) {
    const nextKeepsAdmin = roleHasAdminManagement(params.nextRoleId);
    if (targetIsActiveAdmin && !nextKeepsAdmin && activeAdmins.length <= 1) {
      return {
        blocked: true,
        isSelfAction,
        activeAdminsRemaining: 0,
        messageAr: LAST_ADMIN_ROLE_CHANGE_MESSAGE_AR,
      };
    }
  }

  return {
    blocked: false,
    isSelfAction,
    activeAdminsRemaining: targetIsActiveAdmin
      ? Math.max(0, activeAdmins.length - 1)
      : activeAdmins.length,
    messageAr: null,
  };
}

/**
 * Computes detailed before/after permission & binding diff for Role Change (Sections 17 & 18).
 */
export function computeRoleChangeImpact(params: {
  user: Pick<
    IamUserDto,
    | "userId"
    | "roleId"
    | "status"
    | "assignedStationCode"
    | "assignedStationNameAr"
    | "linkedDistributorId"
    | "linkedDistributorNameAr"
    | "linkedCustomerId"
    | "linkedCustomerNameAr"
  >;
  nextRoleId: IamRoleKey;
  allUsers: Array<{ userId: string; roleId: IamRoleKey; status: IamUserStatus }>;
  actingUserId?: string;
}): IamRoleChangeImpact {
  const fromDef = IAM_ROLES[params.user.roleId];
  const toDef = IAM_ROLES[params.nextRoleId];

  const addedPermissions: IamRoleChangeImpact["addedPermissions"] = [];
  const removedPermissions: IamRoleChangeImpact["removedPermissions"] = [];
  const scopeChangedPermissions: IamRoleChangeImpact["scopeChangedPermissions"] = [];

  for (const perm of IAM_PERMISSIONS) {
    const prev = getRolePermissionDecision(params.user.roleId, perm.permissionId);
    const next = getRolePermissionDecision(params.nextRoleId, perm.permissionId);

    if (prev.level === "DENY" && next.level !== "DENY") {
      addedPermissions.push({
        permissionId: perm.permissionId,
        nameAr: perm.nameAr,
        scopeLabelAr: next.scopeLabelAr,
      });
    } else if (prev.level !== "DENY" && next.level === "DENY") {
      removedPermissions.push({
        permissionId: perm.permissionId,
        nameAr: perm.nameAr,
        scopeLabelAr: prev.scopeLabelAr,
      });
    } else if (
      prev.level !== "DENY" &&
      next.level !== "DENY" &&
      (prev.level !== next.level || prev.scopeLabelAr !== next.scopeLabelAr)
    ) {
      scopeChangedPermissions.push({
        permissionId: perm.permissionId,
        nameAr: perm.nameAr,
        fromScopeAr: prev.scopeLabelAr,
        toScopeAr: next.scopeLabelAr,
      });
    }
  }

  const bindingWarningsAr: string[] = [];

  if (params.user.roleId === "station_worker" && params.nextRoleId !== "station_worker") {
    bindingWarningsAr.push(
      `سيُنهى تعيين المحطة الفعال الحالي (${params.user.assignedStationNameAr ?? "المحطة"}) كمحطة تشغيل عامل، مع الاحتفاظ بالسجل التاريخي الكامل لعمليات الإنتاج السابقة.`
    );
  }
  if (params.user.roleId !== "station_worker" && params.nextRoleId === "station_worker") {
    bindingWarningsAr.push(
      "يتطلب دور عامل المحطة اختيار محطة عمل واحدة فعالة من المحطات الخمس المعتمدة."
    );
  }
  if (params.user.roleId === "distributor" && params.nextRoleId !== "distributor") {
    bindingWarningsAr.push(
      `سيتم فك ارتباط حساب الموزع (${params.user.linkedDistributorNameAr ?? "الموزع"}) ولن يحتفظ الحساب تلقائياً بالوصول إلى بيانات الموزع بعد تغيير الدور.`
    );
  }
  if (params.user.roleId === "customer" && params.nextRoleId !== "customer") {
    bindingWarningsAr.push(
      `سيتم فك ارتباط حساب العميل (${params.user.linkedCustomerNameAr ?? "العميل"}) ولن يُعامل حساب العميل القديم كحساب موزع أو نطاق داخلي تلقائياً.`
    );
  }
  if (params.nextRoleId === "distributor" && params.user.roleId !== "distributor") {
    bindingWarningsAr.push("يجب اختيار حساب موزع تجاري صالح ومفعل لربط الحساب الخارجي به.");
  }
  if (params.nextRoleId === "customer" && params.user.roleId !== "customer") {
    bindingWarningsAr.push("يجب اختيار حساب عميل تجاري صالح لربط الحساب الخارجي به.");
  }
  if (params.user.roleId === "sales_rep" && params.nextRoleId !== "sales_rep") {
    bindingWarningsAr.push(
      "تُنهى صلاحيات ونطاق مندوب المبيعات ولا يحتفظ تلقائياً بصلاحية تسجيل التحصيلات إن لم تكن ضمن الدور الجديد."
    );
  }

  const guard = checkLastAdminProtection({
    users: params.allUsers,
    targetUserId: params.user.userId,
    operation: "CHANGE_ROLE",
    nextRoleId: params.nextRoleId,
    actingUserId: params.actingUserId,
  });

  return {
    fromRoleId: params.user.roleId,
    toRoleId: params.nextRoleId,
    fromRoleNameAr: fromDef.nameAr,
    toRoleNameAr: toDef.nameAr,
    addedPermissions,
    removedPermissions,
    scopeChangedPermissions,
    bindingWarningsAr,
    blockedByLastAdmin: guard.blocked,
    blockedReasonAr: guard.messageAr,
  };
}

/**
 * Central Authorization & Scope Evaluator (Sections 28 & 46).
 */
export function canPerform(
  user: Pick<
    IamUserDto,
    | "userId"
    | "fullName"
    | "roleId"
    | "status"
    | "assignedStationCode"
    | "linkedDistributorId"
    | "linkedCustomerId"
  >,
  permissionId: IamPermissionId,
  resource?: IamAccessCheckResource
): IamAccessCheckResult {
  if (user.status === "disabled") {
    return {
      allowed: false,
      level: "DENY",
      reasonAr: "الحساب معطل وممنوع من تنفيذ أي إجراء.",
      scopeNoteAr: "حالة الحساب: معطل",
    };
  }
  if (user.status === "pending_activation") {
    return {
      allowed: false,
      level: "DENY",
      reasonAr: "الحساب بانتظار التفعيل وتغيير كلمة المرور المؤقتة قبل الاستخدام.",
      scopeNoteAr: "حالة الحساب: بانتظار التفعيل",
    };
  }

  const decision = getRolePermissionDecision(user.roleId, permissionId);
  if (decision.level === "DENY") {
    return {
      allowed: false,
      level: "DENY",
      reasonAr: decision.rationaleAr,
      scopeNoteAr: decision.scopeLabelAr,
    };
  }

  // Separation of Duties: prevent confirming a payment recorded by the same user
  if (
    permissionId === "payments.confirm" &&
    resource?.recordedByUserId &&
    resource.recordedByUserId === user.userId
  ) {
    return {
      allowed: false,
      level: "DENY",
      reasonAr:
        "فصل الواجبات: لا يجوز للمستخدم تأكيد استلام دفعة قام بتسجيلها بنفسه.",
      scopeNoteAr: "فصل الواجبات المالية",
    };
  }

  // Station worker scope enforcement
  if (user.roleId === "station_worker" && permissionId === "station.operate") {
    if (!user.assignedStationCode) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "العامل غير مرتبط بمحطة عمل فعالة.",
        scopeNoteAr: "نطاق المحطة غير مكتمل",
      };
    }
    if (resource?.stationCode && resource.stationCode !== user.assignedStationCode) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: `غير مسموح خارج نطاق المحطة المسندة (${user.assignedStationCode}).`,
        scopeNoteAr: `المحطة المصرح بها: ${user.assignedStationCode}`,
      };
    }
  }

  // Distributor external account scope enforcement
  if (user.roleId === "distributor") {
    if (!user.linkedDistributorId) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "حساب الموزع غير مرتبط بجهة تجارية صالحة.",
        scopeNoteAr: "ارتباط تجاري مفقود",
      };
    }
    if (resource?.distributorId && resource.distributorId !== user.linkedDistributorId) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "غير مسموح بالوصول إلى بيانات أو طلبات موزع آخر خارج حساب الموزع المرتبط.",
        scopeNoteAr: `النطاق: ${user.linkedDistributorId}`,
      };
    }
  }

  // Customer external account scope enforcement
  if (user.roleId === "customer") {
    if (!user.linkedCustomerId) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "حساب العميل غير مرتبط بجهة تجارية صالحة.",
        scopeNoteAr: "ارتباط عميل مفقود",
      };
    }
    if (resource?.customerId && resource.customerId !== user.linkedCustomerId) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "غير مسموح بالوصول إلى طلبات أو بيانات عميل آخر.",
        scopeNoteAr: `النطاق: ${user.linkedCustomerId}`,
      };
    }
  }

  // Sales rep scope enforcement
  if (user.roleId === "sales_rep" && resource?.salesRepUserId) {
    if (resource.salesRepUserId !== user.userId) {
      return {
        allowed: false,
        level: "DENY",
        reasonAr: "نطاق مندوب المبيعات يقتصر على طلباته المرتبطة به فقط.",
        scopeNoteAr: `نطاق المندوب: ${user.userId}`,
      };
    }
  }

  return {
    allowed: true,
    level: decision.level,
    reasonAr: decision.rationaleAr,
    scopeNoteAr: decision.scopeLabelAr,
  };
}

/**
 * Station 11 Eligibility Evaluator (Section 20).
 */
export function evaluateStationWorkerAccess(
  user: Pick<
    IamUserDto,
    "userId" | "fullName" | "roleId" | "status" | "assignedStationCode"
  >,
  targetStationCode: CatalogStation5Code,
  stations: IamFactoryStationRef[]
): IamStationAccessCheckResult {
  const targetStation = stations.find((s) => s.stationCode === targetStationCode);
  const assignedStation = stations.find(
    (s) => s.stationCode === user.assignedStationCode
  );
  const targetName = targetStation?.stationNameAr ?? targetStationCode;
  const assignedName = assignedStation?.stationNameAr ?? null;
  const historyNote =
    "عمليات التصنيع التاريخية المنفذة سابقاً تبقى مرتبطة بمحطتها الأصلية ولا تتغير عند نقل العامل.";

  if (user.status === "disabled") {
    return {
      allowed: false,
      workerUserId: user.userId,
      workerName: user.fullName,
      targetStationCode,
      targetStationNameAr: targetName,
      assignedStationCode: user.assignedStationCode,
      assignedStationNameAr: assignedName,
      messageAr: `الحساب معطل؛ لا يُسمح للمستخدم (${user.fullName}) بتشغيل محطة ${targetName}.`,
      historicalOperationsPreservedNoteAr: historyNote,
    };
  }

  if (user.status === "pending_activation") {
    return {
      allowed: false,
      workerUserId: user.userId,
      workerName: user.fullName,
      targetStationCode,
      targetStationNameAr: targetName,
      assignedStationCode: user.assignedStationCode,
      assignedStationNameAr: assignedName,
      messageAr: `الحساب بانتظار التفعيل وتغيير كلمة المرور المؤقتة قبل استخدام محطة ${targetName}.`,
      historicalOperationsPreservedNoteAr: historyNote,
    };
  }

  if (user.roleId !== "station_worker") {
    const roleName = IAM_ROLES[user.roleId]?.nameAr ?? user.roleId;
    return {
      allowed: false,
      workerUserId: user.userId,
      workerName: user.fullName,
      targetStationCode,
      targetStationNameAr: targetName,
      assignedStationCode: null,
      assignedStationNameAr: null,
      messageAr: `المستخدم (${user.fullName}) يحمل دور «${roleName}» وليس عامل محطة؛ لا يُطبّق عليه تعيين محطة تشغيل فردية.`,
      historicalOperationsPreservedNoteAr: historyNote,
    };
  }

  if (!user.assignedStationCode) {
    return {
      allowed: false,
      workerUserId: user.userId,
      workerName: user.fullName,
      targetStationCode,
      targetStationNameAr: targetName,
      assignedStationCode: null,
      assignedStationNameAr: null,
      messageAr: `هذا العامل غير مرتبط بأي محطة عمل فعالة حالياً ولا يمكنه تشغيل محطة ${targetName}.`,
      historicalOperationsPreservedNoteAr: historyNote,
    };
  }

  if (user.assignedStationCode !== targetStationCode) {
    return {
      allowed: false,
      workerUserId: user.userId,
      workerName: user.fullName,
      targetStationCode,
      targetStationNameAr: targetName,
      assignedStationCode: user.assignedStationCode,
      assignedStationNameAr: assignedName,
      messageAr: `هذا المستخدم غير مخوّل للعمل في محطة ${targetName}. محطته الحالية: ${assignedName ?? user.assignedStationCode}.`,
      historicalOperationsPreservedNoteAr: historyNote,
    };
  }

  return {
    allowed: true,
    workerUserId: user.userId,
    workerName: user.fullName,
    targetStationCode,
    targetStationNameAr: targetName,
    assignedStationCode: user.assignedStationCode,
    assignedStationNameAr: assignedName,
    messageAr: `مؤهّل للعمل في محطة ${targetName} (العامل: ${user.fullName} — حساب نشط ومطابق للتعيين المعتمد).`,
    historicalOperationsPreservedNoteAr: historyNote,
  };
}

/**
 * Derives all top-level KPI metrics dynamically from live Users & Sessions (Section 5).
 */
export function computeUserOverviewKpis(
  users: IamUserDto[],
  sessions: IamUserSessionDto[],
  canonicalStationsCount = 5
): IamOverviewKpis {
  let activeUsers = 0;
  let disabledUsers = 0;
  let pendingActivationUsers = 0;
  let stationWorkersAssigned = 0;
  let distributorsUsers = 0;
  let customersUsers = 0;
  let activeAdminsCount = 0;

  const activeSessionUserIds = new Set<string>();
  let totalActiveSessions = 0;

  for (const s of sessions) {
    if (s.status === "active") {
      totalActiveSessions += 1;
      activeSessionUserIds.add(s.userId);
    }
  }

  for (const u of users) {
    if (u.status === "active") {
      activeUsers += 1;
      if (roleHasAdminManagement(u.roleId)) activeAdminsCount += 1;
    } else if (u.status === "disabled") {
      disabledUsers += 1;
    } else if (u.status === "pending_activation") {
      pendingActivationUsers += 1;
    }

    if (u.roleId === "station_worker" && u.assignedStationCode && u.status !== "disabled") {
      stationWorkersAssigned += 1;
    }
    if (u.roleId === "distributor") distributorsUsers += 1;
    if (u.roleId === "customer") customersUsers += 1;
  }

  return {
    totalUsers: users.length,
    activeUsers,
    disabledUsers,
    pendingActivationUsers,
    stationWorkersAssigned,
    canonicalStationsCount,
    externalAccountsUsers: distributorsUsers + customersUsers,
    distributorsUsers,
    customersUsers,
    usersWithActiveSessions: activeSessionUserIds.size,
    totalActiveSessions,
    activeAdminsCount,
  };
}

/**
 * Formats Last Login cleanly in Asia/Riyadh (Section 35).
 * Returns "لم يسجل دخولاً بعد" when null. Never fabricates timestamps.
 */
export function formatRiyadhLastLogin(
  iso: string | null | undefined,
  referenceNowMs: number
): string {
  if (!iso) return "لم يسجل دخولاً بعد";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "لم يسجل دخولاً بعد";

  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const targetDay = dayFmt.format(d);
  const todayDay = dayFmt.format(new Date(referenceNowMs));
  const yesterdayDay = dayFmt.format(new Date(referenceNowMs - 86_400_000));

  const timeStr = new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);

  if (targetDay === todayDay) {
    return `اليوم، ${timeStr}`;
  }
  if (targetDay === yesterdayDay) {
    return `أمس، ${timeStr}`;
  }

  const fullDate = new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);

  return `${fullDate}، ${timeStr}`;
}

export interface UsersImportValidationResult {
  valid: boolean;
  errors: string[];
  conflicts: string[];
  warnings: string[];
  summary: {
    newUsersCount: number;
    existingSkippedUsersCount: number;
    newSessionsCount: number;
    newAuditEventsCount: number;
  };
  parsedBundle: IamExportBundle | null;
}

const FORBIDDEN_SECRET_KEYS = [
  "password",
  "plaintextPassword",
  "tempPassword",
  "temporaryPassword",
  "passwordPlain",
  "resetToken",
  "sessionSecret",
  "accessToken",
  "refreshToken",
];

/**
 * Strict JSON Import Validator (Section 51 & Scenario 25).
 * - Rejects malformed JSON, incompatible schemaVersion, exposed secrets, invalid roles/stations/accounts
 * - Detects duplicate userId / normalizedMobile without silent overwrite
 * - Prevents duplicate audit events and guards last-admin invariant
 */
export function validateUsersImportJson(params: {
  rawJsonText: string;
  existingUsers: Array<{ userId: string; normalizedMobile: string; roleId: IamRoleKey; status: IamUserStatus }>;
  existingAuditEventIds: Set<string>;
  existingSessionIds: Set<string>;
  stations: IamFactoryStationRef[];
  accounts: IamCommercialAccountRef[];
}): UsersImportValidationResult {
  const errors: string[] = [];
  const conflicts: string[] = [];
  const warnings: string[] = [];

  let raw: unknown;
  try {
    raw = JSON.parse(params.rawJsonText);
  } catch {
    return {
      valid: false,
      errors: ["ملف JSON غير صالح نحوياً ولا يمكن قراءته."],
      conflicts: [],
      warnings: [],
      summary: {
        newUsersCount: 0,
        existingSkippedUsersCount: 0,
        newSessionsCount: 0,
        newAuditEventsCount: 0,
      },
      parsedBundle: null,
    };
  }

  if (!raw || typeof raw !== "object") {
    return {
      valid: false,
      errors: ["بنية ملف الاستيراد يجب أن تكون كائن JSON رئيسي."],
      conflicts: [],
      warnings: [],
      summary: {
        newUsersCount: 0,
        existingSkippedUsersCount: 0,
        newSessionsCount: 0,
        newAuditEventsCount: 0,
      },
      parsedBundle: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== IAM_USERS_SCHEMA_VERSION) {
    errors.push(
      `إصدار المخطط غير مدعوم (${String(obj.schemaVersion ?? "غير محدد")}). الإصدار المعتمد: ${IAM_USERS_SCHEMA_VERSION}.`
    );
  }

  if (!Array.isArray(obj.users)) {
    errors.push("الحقل الإلزامي users مفقود أو ليس مصفوفة.");
  }

  // Deep secret key check across users/demoSessions/auditEvents
  const scanForSecrets = (node: unknown, pathLabel: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, idx) => scanForSecrets(item, `${pathLabel}[${idx}]`));
      return;
    }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (FORBIDDEN_SECRET_KEYS.includes(k) && v !== null && v !== undefined && v !== "") {
        errors.push(
          `رُفض الاستيراد لأسباب أمنية: يحتوي الملف على حقل سري مكشوف (${k}) في ${pathLabel}.`
        );
      }
      if (typeof v === "object" && v !== null) {
        scanForSecrets(v, `${pathLabel}.${k}`);
      }
    }
  };
  scanForSecrets(obj, "root");

  const existingByUserId = new Map(params.existingUsers.map((u) => [u.userId, u]));
  const existingByMobile = new Map(
    params.existingUsers.map((u) => [u.normalizedMobile, u])
  );
  const seenFileUserIds = new Set<string>();
  const seenFileMobiles = new Set<string>();

  let newUsersCount = 0;
  let existingSkippedUsersCount = 0;
  const validStatuses = new Set<IamUserStatus>([
    "active",
    "disabled",
    "pending_activation",
  ]);

  const usersArr = Array.isArray(obj.users)
    ? (obj.users as Array<Record<string, unknown>>)
    : [];

  for (let i = 0; i < usersArr.length; i += 1) {
    const u = usersArr[i]!;
    const userId = typeof u.userId === "string" ? u.userId.trim() : "";
    const fullName = typeof u.fullName === "string" ? u.fullName.trim() : "";
    const roleId = typeof u.roleId === "string" ? (u.roleId.trim() as IamRoleKey) : ("" as IamRoleKey);
    const status = typeof u.status === "string" ? (u.status.trim() as IamUserStatus) : ("" as IamUserStatus);
    const mobileRaw =
      typeof u.normalizedMobile === "string" && u.normalizedMobile.trim()
        ? u.normalizedMobile
        : typeof u.mobile === "string"
          ? u.mobile
          : "";

    if (!userId) {
      errors.push(`المستخدم في الصف #${i + 1} يفتقد معرف الحساب userId.`);
      continue;
    }
    if (seenFileUserIds.has(userId)) {
      errors.push(`تعارض داخل ملف الاستيراد: معرف الحساب ${userId} مكرر.`);
      continue;
    }
    seenFileUserIds.add(userId);

    if (!validStatuses.has(status)) {
      errors.push(`حالة الحساب غير صالحة للمستخدم ${userId}: ${String(u.status)}.`);
    }

    const existingSameId = existingByUserId.get(userId);

    // Lightweight privacy export may mask mobile for already-existing users
    const parsedMobile = normalizeSaudiMobile(mobileRaw);
    if (!parsedMobile) {
      if (existingSameId && mobileRaw.includes("••••")) {
        existingSkippedUsersCount += 1;
        warnings.push(
          `تم تخطي المستخدم الموجود مسبقاً (${userId}) لأن التصدير مخفّف الخصوصية ومقنّع الجوال.`
        );
        continue;
      }
      errors.push(`رقم الجوال غير صالح للمستخدم ${userId} (${mobileRaw}).`);
      continue;
    }

    if (seenFileMobiles.has(parsedMobile.normalized)) {
      errors.push(
        `تعارض داخل ملف الاستيراد: رقم الجوال الموحّد (${parsedMobile.normalized}) مكرر لأكثر من مستخدم.`
      );
      continue;
    }
    seenFileMobiles.add(parsedMobile.normalized);

    const bindingCheck = validateRoleBindings(
      {
        fullName,
        mobile: parsedMobile.normalized,
        roleId,
        assignedStationId:
          typeof u.assignedStationId === "string" ? u.assignedStationId : null,
        assignedStationCode:
          typeof u.assignedStationCode === "string"
            ? (u.assignedStationCode as CatalogStation5Code)
            : null,
        linkedDistributorId:
          typeof u.linkedDistributorId === "string" ? u.linkedDistributorId : null,
        linkedCustomerId:
          typeof u.linkedCustomerId === "string" ? u.linkedCustomerId : null,
      },
      params.stations,
      params.accounts
    );

    if (!bindingCheck.valid) {
      for (const e of bindingCheck.errors) {
        errors.push(`[${userId}] ${e}`);
      }
      continue;
    }

    if (existingSameId) {
      existingSkippedUsersCount += 1;
      if (existingSameId.normalizedMobile !== parsedMobile.normalized) {
        conflicts.push(
          `تعارض على معرف الحساب ${userId}: مسجل حالياً برقم ${existingSameId.normalizedMobile} بينما يحمل الملف ${parsedMobile.normalized} (لن يتم الاستبدال صامتاً).`
        );
      } else {
        warnings.push(
          `المستخدم ${userId} (${fullName}) موجود مسبقاً وتم الحفاظ عليه دون تكرار أو استبدال صامت.`
        );
      }
      continue;
    }

    const existingSameMobile = existingByMobile.get(parsedMobile.normalized);
    if (existingSameMobile) {
      conflicts.push(
        `تعارض رقم جوال: الرقم ${parsedMobile.normalized} مستخدم مسبقاً للحساب ${existingSameMobile.userId} ولا يمكن ربطه بالحساب ${userId}.`
      );
      continue;
    }

    newUsersCount += 1;
  }

  // Ensure file doesn't propose zero active admins if empty existing state
  const existingActiveAdmins = params.existingUsers.filter(
    (u) => u.status === "active" && roleHasAdminManagement(u.roleId)
  ).length;
  const incomingActiveAdmins = usersArr.filter(
    (u) =>
      u.status === "active" &&
      typeof u.roleId === "string" &&
      roleHasAdminManagement(u.roleId as IamRoleKey)
  ).length;
  if (existingActiveAdmins === 0 && incomingActiveAdmins === 0) {
    errors.push("تعارض حماية الإدارة: يجب وجود حساب مدير مصنع نشط واحد على الأقل.");
  }

  const demoSessionsArr = Array.isArray(obj.demoSessions)
    ? (obj.demoSessions as Array<Record<string, unknown>>)
    : [];
  let newSessionsCount = 0;
  for (const s of demoSessionsArr) {
    const sid = typeof s.sessionId === "string" ? s.sessionId.trim() : "";
    if (sid && !params.existingSessionIds.has(sid)) {
      newSessionsCount += 1;
    }
  }

  const auditArr = Array.isArray(obj.auditEvents)
    ? (obj.auditEvents as Array<Record<string, unknown>>)
    : [];
  let newAuditEventsCount = 0;
  for (const a of auditArr) {
    const eid = typeof a.eventId === "string" ? a.eventId.trim() : "";
    if (eid && !params.existingAuditEventIds.has(eid)) {
      newAuditEventsCount += 1;
    }
  }

  return {
    valid: errors.length === 0 && conflicts.length === 0,
    errors,
    conflicts,
    warnings,
    summary: {
      newUsersCount,
      existingSkippedUsersCount,
      newSessionsCount,
      newAuditEventsCount,
    },
    parsedBundle:
      errors.length === 0 && conflicts.length === 0
        ? (obj as unknown as IamExportBundle)
        : null,
  };
}
