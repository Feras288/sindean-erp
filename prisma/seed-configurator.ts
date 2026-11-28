import type { PrismaClient } from "@prisma/client";
import type { DoorConfiguration } from "../src/domain/cpq/types";
import { CPQ_SCHEMA_VERSION } from "../src/domain/cpq/types";

export async function seedConfiguratorData(prisma: PrismaClient): Promise<void> {
  // 1. Seed Customer Directory (including canonical مؤسسة الريان للمقاولات & معرض الأبواب الحديثة — جدة)
  const customers = [
    {
      customerCode: "CUST-001",
      name: "مؤسسة الريان للمقاولات",
      mobile: "0504421100",
      city: "الرياض",
      address: "حي الملقا، طريق أنس بن مالك، مبنى الأعمال 14",
      segment: "contractor",
      isSeeded: true,
    },
    {
      customerCode: "CUST-002",
      name: "معرض الأبواب الحديثة — جدة",
      mobile: "0558893310",
      city: "جدة",
      address: "حي الروضة، شارع التحلية، المعرض التجاري رقم 8",
      segment: "distributor",
      isSeeded: true,
    },
    {
      customerCode: "CUST-003",
      name: "شركة نجد للضيافة والتطوير",
      mobile: "0509182240",
      city: "الرياض",
      address: "حي حطين، البوليفارد الإداري، برج ب",
      segment: "contractor",
      isSeeded: true,
    },
    {
      customerCode: "CUST-004",
      name: "شركة بوابة الشرقية للمقاولات",
      mobile: "0543208819",
      city: "الدمام",
      address: "حي الشاطئ، طريق الملك فيصل، مبنى 22",
      segment: "contractor",
      isSeeded: true,
    },
    {
      customerCode: "CUST-005",
      name: "أ. عبدالله بن فهد القحطاني",
      mobile: "0537104488",
      city: "الرياض",
      address: "حي النرجس، فيلا 418",
      segment: "homeowner",
      isSeeded: true,
    },
  ];

  for (const cust of customers) {
    await prisma.customerDirectory.upsert({
      where: { customerCode: cust.customerCode },
      update: {
        name: cust.name,
        mobile: cust.mobile,
        city: cust.city,
        address: cust.address,
        segment: cust.segment,
      },
      create: cust,
    });
  }

  // 2. Seed Starter Door Templates
  const templates: Array<{
    name: string;
    description: string;
    configuration: DoorConfiguration;
    isDefault: boolean;
  }> = [
    {
      name: "باب غرفة نوم قياسي",
      description: "900 × 2100 مم • سادة FLAT • بلوط فاتح • قفل خصوصية • مع حلق وبراويز جهتين",
      isDefault: true,
      configuration: {
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "privacy",
      },
    },
    {
      name: "باب مكتب سادة",
      description: "900 × 2200 مم • سادة FLAT • رمادي فحمي • قفل داخلي قياسي • يسار دفع",
      isDefault: true,
      configuration: {
        openingWidthMm: 900,
        openingHeightMm: 2200,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "charcoal_gray",
        hingeSide: "left",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
    {
      name: "باب بخطوط أفقية",
      description: "1000 × 2200 مم • خطوط أفقية LINE-H • ساج طبيعي • جدار 200 مم • يمين سحب",
      isDefault: true,
      configuration: {
        openingWidthMm: 1000,
        openingHeightMm: 2200,
        wallThicknessMm: 200,
        model: "LINE-H",
        color: "natural_teak",
        hingeSide: "right",
        swingDirection: "pull",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];

  const existingTemplates = await prisma.doorTemplate.findMany({
    where: { isDefault: true },
    select: { name: true },
  });
  const existingNames = new Set(existingTemplates.map((t) => t.name));

  for (const tpl of templates) {
    if (!existingNames.has(tpl.name)) {
      await prisma.doorTemplate.create({
        data: {
          name: tpl.name,
          description: tpl.description,
          configJson: tpl.configuration as unknown as object,
          isDefault: tpl.isDefault,
        },
      });
    }
  }

  // 3. Seed an initial ready-to-explore CPQ draft (separate from approved ORD-2026-0042)
  const alrayyan = await prisma.customerDirectory.findUnique({
    where: { customerCode: "CUST-001" },
  });

  if (alrayyan) {
    await prisma.configuratorDraft.upsert({
      where: { draftCode: "DFT-2026-1001" },
      update: {},
      create: {
        draftCode: "DFT-2026-1001",
        schemaVersion: CPQ_SCHEMA_VERSION,
        roleContext: "coordinator",
        customerId: alrayyan.id,
        customerSnapshotJson: {
          id: alrayyan.id,
          customerCode: alrayyan.customerCode,
          name: alrayyan.name,
          mobile: alrayyan.mobile,
          city: alrayyan.city,
          address: alrayyan.address,
          segment: alrayyan.segment,
        },
        linesJson: [
          {
            lineId: "LN-01",
            quantity: 4,
            locationNote: "غرف النوم — الدور الأول",
            notes: "مطابقة مقاسات الليزر الميدانية",
            configuration: {
              openingWidthMm: 900,
              openingHeightMm: 2100,
              wallThicknessMm: 150,
              model: "FLAT",
              color: "light_oak",
              hingeSide: "right",
              swingDirection: "push",
              frameOption: "with_frame",
              architraveOption: "both_sides",
              lockType: "privacy",
            },
          },
          {
            lineId: "LN-02",
            quantity: 2,
            locationNote: "المكتب الرئيسي وغرفة الاجتماعات",
            notes: "خطوط أفقية CNC بلون ساج طبيعي",
            configuration: {
              openingWidthMm: 1000,
              openingHeightMm: 2200,
              wallThicknessMm: 180,
              model: "LINE-H",
              color: "natural_teak",
              hingeSide: "left",
              swingDirection: "push",
              frameOption: "with_frame",
              architraveOption: "both_sides",
              lockType: "standard",
            },
          },
        ],
        attachmentsMetaJson: [],
        paymentInfoJson: {
          hasPreliminaryDeposit: false,
          depositAmountSar: null,
          paymentMethod: "bank_transfer",
          referenceCode: "",
          collectionNote: "",
        },
        notes: "مسودة تجهيز دفعة جديدة لمشروع مؤسسة الريان للمقاولات.",
        status: "DRAFT",
      },
    });
  }
}
