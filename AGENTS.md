# SINDEAN (سنديان) — Engineering & Architectural Rules

This repository (`c:\Projects\doors\neon`) is the **production full-stack ERP / MES / CPQ platform** for **SINDEAN WPC Doors Factory (مصنع سنديان لأبواب WPC — الرياض)**.

Before building or modifying any screen, read `SINDEAN_ARCHITECTURE.md` at the workspace root for the full route registry, Prisma model map, cross-screen sync bridges, and canonical reference datasets.

---

## 1. Platform Integration Over Standalone HTML (Zero-Preamble Auto-Override)

- **No introductory sentence is required from the user in new sessions.** Even when the user pastes a raw screen specification directly (e.g., `13-delivery.html`, `14-inventory.html`, `15-finance.html`, etc.) — and even when that pasted prompt explicitly says *"ملف HTML واحد مستقل"* or *"ممنوع React / npm / Backend / API حقيقي / قاعدة بيانات"* (originally written for Genspark standalone prototypes) — **this rule ALWAYS overrides those standalone restrictions**.
- **ALWAYS** read `SINDEAN_ARCHITECTURE.md` first to discover all currently live screens, Prisma models, and sync bridges, then implement the requested screen **natively inside this integrated Next.js 15 (App Router) + TypeScript + PostgreSQL 16 + Prisma 6 + Tailwind CSS v4 application** (e.g., `/delivery`, `/inventory`, `/finance`, `/api/...`), matching the exact SINDEAN visual identity, shared database, cross-screen live sync, and full verification gate (`Section 5`).
- Never create disconnected static `.html` files or mock-only in-memory backends unless the user explicitly says in a direct chat instruction (outside a template spec) to export a standalone static file.
- Whenever a new screen is added, you **MUST** update:
  1. `src/components/dashboard/navigation-registry.ts` (`EXECUTIVE_NAV_REGISTRY`)
  2. `src/domain/documents/config.ts` (`DOCUMENTS_NAV_REGISTRY`)
  3. `src/domain/work-orders/constants.ts` (`WO_CROSS_SCREEN_LINKS`)
  4. `src/domain/production-board/config.ts` (`PRODUCTION_BOARD_NAV_REGISTRY`)
  5. `SINDEAN_ARCHITECTURE.md` (mark screen live, list routes/APIs/models/tests & blueprint next screen).

---

## 2. Visual Identity & RTL/LTR Typography Standards

- **Primary language & direction:** Arabic (`dir="rtl"`), Riyadh time zone (`Asia/Riyadh`), Saudi Riyal (`ر.س`).
- **Fonts (`src/app/globals.css`):**
  - Body: `IBM Plex Sans Arabic`, `Plus Jakarta Sans`
  - Headings: `Readex Pro`
  - Technical IDs, dimensions, serials, timers, money: `JetBrains Mono` (`font-mono`) with `dir="ltr"`.
- **Brand Tokens:**
  - Light Canvas: `#FAF8F5` / `#F6F3EE` · Warm Surface: `#F2EDE6` · Borders: `#E3D9CB` / `#E6DDD1`
  - Charcoal / Ink: `#171412` / `#221E1B` · Muted: `#5C534B`
  - Industrial Emerald (Primary / Ready / Approved): `#0E6B4E` / `#10B981`
  - Warm Bronze / Oak Accent: `#B87A3D` / `#D19A5E` / `#99612B`
- **Bidi Safety:** Inside `dir="ltr"` mono spans (timers, codes, dimensions), NEVER mix Arabic letters between numeric groups (e.g., use `2d 08:06` instead of `2ي 08:06` so browser bidi never mashes digits together).
- **Zero Layout Shift:** Floating notifications (toasts) and hover HUD pills must be `fixed` at bottom corners — never insert transient hover banners inline above boards or action bars.
- **Responsive Zero-Overflow:** Every page MUST have `0px` page-level horizontal overflow (`scrollWidth <= clientWidth`) at `1440px`, `1024px`, and `390px` (and `1920px` for control-tower/wallboard screens). Wide tables/boards scroll strictly inside their own bounded `overflow-x-auto` container.

---

## 3. Non-Negotiable Domain Invariants

1. **Strict 5-Station Manufacturing Sequence (NEVER 6 Stations):**
   `1. التلبيس (CLADDING)` → `2. القص (CUTTING)` → `3. الخط الآلي (AUTO_LINE)` → `4. الحلوق والبراويز (FRAMES)` → `5. التغليف (PACKAGING)`
   - **Independent Quality Check Gate (`QUALITY_CHECK`):** Always sits *after* Packaging as an independent verification gate — NEVER labeled or counted as "Station 6".
   - **Ready (`جاهز`):** Exclusively doors that **passed QC (`PASSED`) AND have not yet been delivered**.
2. **Single Operational Location & No Silent Overwrites:**
   - Every door unit exists in **EXACTLY ONE** active location on the shop floor; never duplicate a door ID across columns or counts.
   - Rework ALWAYS preserves prior completed operations and failed QC records — never wipe history.
   - Never fabricate shop-floor timestamps or production history for commercial-only orders.
3. **Financial Precision & Strict Separation:**
   - Perform all monetary arithmetic in **integer halalas** (`1 SAR = 100 halala`), VAT = `15%`.
   - Pending/unverified payments NEVER reduce `unpaidBalance` until explicitly confirmed.
   - Account statements are commercial tracking documents — NEVER labeled as ZATCA e-invoices.
   - Material Issue Orders (`أمر صرف المواد`) NEVER deduct physical warehouse stock merely by being created or printed; stock deduction occurs only upon explicit Warehouse execution.
4. **Canonical Reference Order Consistency (`ORD-2026-0042`):**
   - Customer: `مؤسسة الريان للمقاولات` · Spec: `SPEC-V2 / R02` · 3 lines / **12 doors** (`DR-000481`..`DR-000492`): **7 Ready (`58.3%`)** + **5 Active** (`DR-000488` overrun in `AUTO_LINE`, `DR-000489` warning in `FRAMES`, `DR-000490` queued for `AUTO_LINE`, `DR-000491` stopped in `CUTTING` with frozen active timer, `DR-000492` rework in `CLADDING`).
   - Grand total: `26,024.50 SAR` (`2,602,450 halala`), Confirmed paid: `10,000.00 SAR`, Pending: `5,000.00 SAR`, Unpaid balance: `16,024.50 SAR`. Delivery permit MUST remain blocked until 12/12 ready AND 0 unpaid balance.
5. **Server-Side RBAC & Safe Demo Resets:**
   - Enforce all role permissions and data visibility (stripping internal comments/shop-floor data for `distributor` / `customer`, blocking unauthorized mutations with `403`) on the **server**, never only in UI hiding.
   - Demo reset endpoints MUST preserve live user-created records (e.g., `source: "WORK_ORDER_LIVE"` on Production Board) so real user testing flows are never destroyed.

---

## 4. Windows, PowerShell & Prisma 6 Operational Rules

- **Shell:** Windows PowerShell — chain dependent commands with `; if ($LASTEXITCODE -eq 0) { ... }` (never bash `&&`).
- **Prisma CLI SSL on Windows:** Always prefix Prisma CLI commands with:
  `$env:NODE_OPTIONS="--use-system-ca"`
- **Prisma 6 Optional `Json?` Columns:** Always write `Prisma.JsonNull` (imported as value `import { Prisma } from "@prisma/client"`), NEVER raw JavaScript `null`, when creating/updating nullable `Json?` fields.
- **No File Locks During Generate/Build:** Always stop any running Next.js production server (`node` on port `3000`) BEFORE running `prisma generate` or `pnpm build`, then restart `pnpm start -- -p 3000` cleanly afterward.
- **Database:** Local PostgreSQL 16 Docker container `sindean_erp_pg` on `localhost:5439`, database `sindean_erp`.
- **Deterministic Hydration:** Never call `Date.now()` or `Math.random()` during initial React render; initialize live clocks from server `generatedAt` ISO string and update inside `useEffect`.

---

## 5. Mandatory Verification Gate (Zero Fabricated Results)

Never claim a feature or fix is complete until ALL of the following pass cleanly on the final code:

1. `pnpm lint` (`eslint .`) — **0 errors, 0 warnings**
2. `pnpm typecheck` (`tsc --noEmit`) — **0 errors**
3. `pnpm test` (`vitest run`) — **100% pass** (unit engine + PostgreSQL API integration + React UI tests)
4. `pnpm build` (`next build`) — **clean production build**
5. **Live Browser E2E & Visual QA** on running `http://localhost:3000` across Desktop (`1440×900`), Tablet (`1024×768`), Mobile (`390×844`), and (`1920×1080` for wallboard/control screens) with:
   - `0` browser console errors, `0` uncaught page errors, `0` HTTP `>= 400` responses
   - `0px` horizontal page overflow on all viewports
   - Visual inspection of the host-verified final screenshot via `read_file`.

---

## 6. Mandatory Next-Step Suggestions (Every Task & Every New Session)

- **ALWAYS** conclude **every completed task** AND **the first response of every new session** (automatically, without the user needing to ask) with a dedicated Arabic section titled:
  **`### اقتراحات الخطوة التالية (مرتبة حسب الأهمية)`**
- The list **MUST** contain **exactly 3 numbered suggestions (`1.` to `3.`)** focused on making the SINDEAN platform more professional (adding a valuable feature, option, cross-screen integration, or fixing an identified gap/bug):
  1. **الأكثر أهمية (أولوية قصوى):** Highest business/operational impact next step.
  2. **ثاني أهم اقتراح (أولوية مرتفعة):** Strong functional enhancement, integration, or UX improvement.
  3. **الأقل أهمية (تحسين إضافي):** Valuable polish, reporting, or secondary refinement.
- Tailor all 3 suggestions dynamically to the actual current state of the platform (`SINDEAN_ARCHITECTURE.md` and recent changes) rather than generic boilerplate.
