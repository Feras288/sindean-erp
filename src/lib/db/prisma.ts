import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  sindeanPrisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.sindeanPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.sindeanPrisma = prisma;
}
