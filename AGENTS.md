# Petshop Management V2 — Agent Working Guide (Draft)

## 1. Mục đích

Monorepo quản lý hệ thống cửa hàng thú cưng (`petshop-management-v2`), dùng Turborepo + pnpm, gồm:

- `apps/api`: NestJS + Express API (global prefix `/api`).
- `apps/web`: Next.js frontend.
- `apps/worker`: Worker xử lý job nền (`@petshop/worker`).
- `packages/*`: `api-client`, `auth`, `config`, `database` (Prisma), `queue` (BullMQ), `shared`, `ui`.

## 2. Lệnh chạy và kiểm tra (từ `package.json`)

- Cài đặt / chạy dev:
  - `pnpm dev` (chạy toàn bộ qua Turbo)
  - `pnpm dev:api` / `pnpm dev:web`
  - `pnpm build:worker` / `pnpm start:worker`
  - `pnpm infra:up` / `pnpm infra:down` (Docker Compose)
- Database:
  - `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:validate`, `pnpm db:seed`, `pnpm db:studio`
- Kiểm tra chất lượng:
  - `pnpm lint`
  - `pnpm type-check`
  - `pnpm test:api`, `pnpm test:api:e2e`, `pnpm test:e2e` (Playwright)
  - `pnpm quality:check` (full gate gồm audit, db:validate, lint, type-check, test, build, utf8:check)

## 3. Ranh giới độc lập

- `Petshop-Management-V2` là repo độc lập (`pnpm-workspace.yaml`, `turbo.json`, `.env` riêng); không import code trực tiếp từ `nexus-ecm` hoặc `Webhook-BullMQ`.
- Tích hợp với `Webhook-BullMQ` (nếu bật) đi qua HTTP API tại `apps/api/src/modules/sapo/sapo.controller.ts` (`/api/sapo/webhook/gateway`, `/api/sapo/gateway/*`), không chia sẻ database hoặc Redis key trực tiếp.
- Mọi thay đổi trong app này chỉ được phép sửa bên trong `C:\Dev2\projects\Petshop-Management-V2`.

## 4. Tham chiếu Contracts

- Các contract giao tiếp liên-app và chuẩn queue dùng chung được đặt tại `../../contracts/`:
  - `../../contracts/inventory.md` — danh mục API/event toàn Dev2.
  - `../../contracts/petshop-queue.md` — chuẩn `QueueJobEnvelope` và 7 job trong `@petshop/queue`.
  - `../../contracts/webhook-gateway.md` — điểm tiếp nhận webhook/gateway với `Webhook-BullMQ`.
- Khi thay đổi payload queue (`packages/queue/src/index.ts`) hoặc endpoint `/api/sapo/gateway/*`, `/api/payment-webhooks/bank-transfer/:provider`, cần cập nhật lại file tương ứng trong `../../contracts/`.

## 5. Quy tắc Monorepo & Ranh giới Module (chuyển từ `_workspace/rules/project-structure.md`)

- **Package Alias bắt buộc**: Không dùng relative path (`../../packages/shared`) giữa các package trong monorepo; luôn import qua `@petshop/{package_name}` (ví dụ: `import { UserDto } from '@petshop/shared'`).
- **Ranh giới layer**:
  - UI chỉ nằm trong `apps/web` và `packages/ui`.
  - Business logic & database access nằm trong `apps/api`, `packages/database`, `packages/core`.
  - Kiểu dùng chung (Enum, Zod schema, TS interface) nằm trong `packages/shared`.
- **Database**: Mọi kết nối Prisma đi qua `packages/database`; frontend không truy cập DB trực tiếp, chỉ gọi REST API của `apps/api`.
- Xem thêm `docs/SYSTEM_OVERVIEW.md` khi cần tra cứu vị trí module.
