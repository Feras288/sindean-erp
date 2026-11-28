import { z } from "zod";

export const quoteRequestSchema = z.object({
  doorId: z.string().min(2).max(64),
  quantity: z.coerce.number().int().min(1).max(5000),
  coreId: z.enum(["standard-45", "acoustic-45", "project-50"]).default("standard-45"),
  dimensionId: z.enum(["90x210", "100x220", "100x240"]).default("90x210"),
  frameId: z.enum(["wpc-standard", "aluminum-concealed"]).default("wpc-standard"),
  handleId: z
    .enum([
      "matte-black-mag",
      "brushed-bronze-mag",
      "champagne-gold-mag",
      "satin-chrome-316",
    ])
    .default("matte-black-mag"),
  wallThicknessId: z
    .enum(["10-14cm", "15-20cm", "21-26cm"])
    .default("10-14cm"),
  includeInstallation: z.boolean().default(false),
  customerTrack: z
    .enum(["homeowner", "contractor", "developer", "distributor"])
    .default("homeowner"),
});

export const rfqSubmissionSchema = z.object({
  fullName: z.string().trim().min(2, "الاسم مطلوب").max(120),
  companyName: z.string().trim().max(160).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .min(9, "رقم الجوال السعودي غير مكتمل")
    .max(20)
    .regex(/^[+\d\s\-()]+$/, "صيغة رقم الجوال غير صحيحة"),
  email: z.string().trim().email("البريد الإلكتروني غير صحيح").max(160),
  city: z.string().trim().min(2, "المدينة مطلوبة").max(80),
  customerTrack: z.enum([
    "homeowner",
    "contractor",
    "developer",
    "distributor",
  ]),
  estimatedQuantity: z.coerce.number().int().min(1).max(20000),
  doorModelId: z.string().max(64).optional(),
  notes: z.string().trim().max(1000).optional(),
  includeInstallation: z.boolean().optional(),
  cartSnapshot: z
    .array(
      z.object({
        doorId: z.string().min(2).max(64),
        quantity: z.number().int().min(1).max(5000),
        finishId: z.string().min(1).max(64),
        coreId: z.enum(["standard-45", "acoustic-45", "project-50"]),
        dimensionId: z.enum(["90x210", "100x220", "100x240"]),
        frameId: z.enum(["wpc-standard", "aluminum-concealed"]),
        handleId: z
          .enum([
            "matte-black-mag",
            "brushed-bronze-mag",
            "champagne-gold-mag",
            "satin-chrome-316",
          ])
          .optional(),
        wallThicknessId: z.enum(["10-14cm", "15-20cm", "21-26cm"]).optional(),
      })
    )
    .max(30)
    .optional(),
});

export type ValidatedQuoteRequest = z.infer<typeof quoteRequestSchema>;
export type ValidatedRfqSubmission = z.infer<typeof rfqSubmissionSchema>;
