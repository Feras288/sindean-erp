# syntax=docker/dockerfile:1.7
# SINDEAN ERP / MES / CPQ — production container image (P0-7)
#
#   docker build -t sindean-platform .
#   docker build --target migrator -t sindean-platform-migrator .
#
# Runtime configuration is injected ONLY through environment variables / secrets
# (DATABASE_URL, SINDEAN_SESSION_SECRET, ...). No .env file is ever copied into the image.

# pnpm 11 requires Node >= 22.13; newer images also ship Corepack with current npm signing keys.
ARG NODE_VERSION=22.23.5
ARG PNPM_VERSION=11.18.0

# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat openssl
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /app

# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN rm -f .env .env.* && pnpm exec prisma generate
ENV NODE_ENV=production NEXT_OUTPUT_STANDALONE=1
RUN pnpm build

# ---------------------------------------------------------------------------
# One-shot migration job: `docker run --rm -e DATABASE_URL=... sindean-platform-migrator`
FROM base AS migrator
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY prisma ./prisma
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runner
RUN apk add --no-cache libc6-compat openssl wget
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 TZ=Asia/Riyadh
RUN addgroup -S -g 1001 sindean && adduser -S -u 1001 -G sindean sindean
COPY --from=builder --chown=sindean:sindean /app/public ./public
COPY --from=builder --chown=sindean:sindean /app/.next/standalone ./
COPY --from=builder --chown=sindean:sindean /app/.next/static ./.next/static
USER sindean
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health/ready >/dev/null || exit 1
CMD ["node", "server.js"]
