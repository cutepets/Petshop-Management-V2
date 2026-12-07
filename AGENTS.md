# Petshop Management V2 — AGENTS.md (Dev2 Standard <= 120 lines)

> Bản đồ mục lục gọn cho toàn đội AI Agent (chuẩn Linux Foundation `AGENTS.md`, bản gốc sao lưu tại `.backups/quality-gate-adopt-2026-12-08/AGENTS.md.orig`). Giữ file này `<= 120` dòng — chi tiết xem `docs/` và `C:\Dev2\_workspace\`.

## 1. Kiến trúc & Điểm vào nhanh

- **Profile chuẩn:** `monorepo-nest-next` (Turborepo + pnpm, repo git độc lập)
- **Thành phần:** `apps/api` (NestJS + Express, prefix `/api`), `apps/web` (Next.js frontend), `apps/worker` (`@petshop/worker` BullMQ), `packages/*` (`auth`, `config`, `database` Prisma, `queue`, `shared`, `ui`).
- **Tài liệu sống (mở đúng file khi cần):**
  - Tra cứu vị trí module & tổng quan hệ thống: `docs/SYSTEM_OVERVIEW.md`, `docs/ARCHITECTURE.md`
  - Contract liên dự án (`../../contracts/`): `inventory.md`, `petshop-queue.md` (`QueueJobEnvelope` + 7 job `@petshop/queue`), `webhook-gateway.md`
  - Quy chuẩn chung toàn đội: `C:\Dev2\_workspace\AGENTS.md`

## 2. Lệnh chuẩn Quality Gate & Vận hành

- **Worker Gate (trước `worker_done`, `<35s`, song song an toàn):** `pnpm run gate:fast`
- **Coordinator Gate (tuần tự 1 lần trước bàn giao/duyệt):** `pnpm run gate:full`
- **Test & Quality:** `pnpm test:api` | `pnpm test:api:e2e` | `pnpm test:e2e` (Playwright) | `pnpm lint` | `pnpm type-check` | `pnpm quality:check`
- **Build & Format (Biome v2.6):** `pnpm build` | `npx biome check --write .`
- **Dev & DB:** `pnpm dev` / `dev:api` / `dev:web` | `pnpm build:worker` / `start:worker` | `pnpm infra:up` / `infra:down` | `pnpm db:generate` / `db:migrate` / `db:validate` / `db:seed` / `db:studio`

## 3. Ranh giới Monorepo, Tích hợp & Quy trình chuẩn

1. **Ranh giới độc lập:** Chỉ sửa trong `C:\Dev2\projects\Petshop-Management-V2`; cấm import source từ `nexus-ecm`/`Webhook-BullMQ`. Tích hợp `Webhook-BullMQ` qua HTTP API `apps/api/src/modules/sapo/sapo.controller.ts` (`/api/sapo/webhook/gateway`, `/api/sapo/gateway/*`), không dùng chung DB/Redis key.
2. **Package Alias & Layer:** Luôn import qua `@petshop/{package_name}` (cấm `../../packages/*`). UI chỉ ở `apps/web` & `packages/ui`; business logic & DB ở `apps/api`, `packages/database`; kiểu dùng chung (Enum, Zod, TS) ở `packages/shared`. Frontend chỉ gọi REST API, không truy cập Prisma trực tiếp.
3. **Contracts & Shared Symbols:** Đổi payload `packages/queue/src/index.ts` hoặc `/api/sapo/gateway/*`, `/api/payment-webhooks/bank-transfer/:provider` phải cập nhật `../../contracts/`. Chạy `gitnexus_impact({ target, direction: "upstream" })` trước khi đổi chữ ký hoặc xóa shared symbol.
4. **Luật bất biến:** Mọi truy vấn multi-tenant phải fail-closed (`workspaceScope()` không bao giờ trả `{}`); cấm `$queryRawUnsafe` và nội suy SQL; cấm `continue-on-error: true` trên job CI bắt buộc; cấm `--no-verify`; cấm sửa/xóa test để lách lỗi.
5. **Kiểm chứng & Báo cáo:** Worker chạy `gate:fast` PASS trước `worker_done`; báo cáo `<= 15` dòng luôn ghi `context ~Nk` (`>100k` chuẩn bị bàn giao, `>150k` mở phiên mới). Cuối chặng chạy `node scripts/quality-gate/doc-hygiene.mjs --audit .`.

## 4. Owner Gate — Phân quyền quyết định (Ai duyệt gì?)

### A. Bắt buộc Chủ nhân duyệt trước khi làm (Hard / Owner Gate — Tầng 3)

**CẤM tự thực thi** (hook `PreToolUse` & `pre-commit` chặn cứng); chuyển Coordinator mở phiếu `Needs you`:

1. **Push / Merge / Release:** `git push` (mọi biến thể), merge vào `main`, tạo release tag, `gh repo sync`/`pr merge`.
2. **Deploy & Production:** Chạy `deploy.*`, `ssh`/`scp`/`rsync` VPS prod, `docker compose -f docker-compose.prod*`, DB prod hoặc `prisma migrate deploy`.
3. **Phá hủy DB & Schema lớn:** `DROP TABLE`/`DATABASE`/`SCHEMA`/`COLUMN`, `TRUNCATE`, `DELETE FROM` không `WHERE`, `prisma migrate reset`, `--force-reset`/`--accept-data-loss`, hoặc đổi RLS/multi-tenant.
4. **Xóa hàng loạt & Xóa tài liệu:** Xóa `>= 5` file, gỡ module, hoặc **mọi thao tác xóa file/tài liệu/archive** (Archive trước; chỉ xóa khi Chủ nhân duyệt).
5. **Sửa Protected Paths:** `.github/workflows/**`, `deploy/**`, `docker-compose.prod*`, `.env*` (trừ `.env.example`), `.husky/**`, `.claude/settings*`, `_workspace/**`, `scripts/quality-gate/**`, `AGENTS.md`, `SOUL.md`, `contracts/**`, `prisma/schema.prisma`, `.semgrep/**`, `.gitleaks.toml`, `**/auth/**`, `**/tenant*`, `mcp.json`.
6. **Kiến trúc, Bảo mật & Chi phí:** Đổi kiến trúc, Auth/JWT/RBAC/tenant-isolation, nâng major dependency breaking, tắt rule bảo mật, hoặc phát sinh chi phí ngoài.

### B. AI Review chéo tự duyệt được (AI Gate — Tầng 0–2)

Đội AI tự hoàn tất và báo tóm tắt cuối chặng với: vá bug trong phạm vi, UI/tính năng theo kế hoạch đã duyệt, refactor nội bộ không đổi contract (`gitnexus_impact` LOW/MEDIUM), thêm/sửa test, dọn dead code `0` caller, migration additive trên DB local test — **bắt buộc** `gate:fast` & `gate:full` PASS 100% + 1 vòng AI Diff Review chéo không còn `P0`/`P1`.

## 5. Chuẩn câu hỏi `Needs you` (tối đa 6 dòng, luôn có Khuyến nghị)

Worker không hỏi trực tiếp Chủ nhân — gửi về Coordinator gom theo nhịp chặng (`<= 1–2` lần/chặng lớn). Mẫu bắt buộc `<= 6` dòng, ngôn ngữ đời thường, đặt **PA A (Khuyến nghị)** lên đầu và kết thúc bằng `?`:

```text
[Needs you | Rủi ro: CAO | Chủ đề: <DB / Push / Kiến trúc / Xóa file>]
Bối cảnh: <1-2 câu đời thường nêu rõ việc cần quyết và lý do vướng mắc>
Rủi ro: <1 câu ngắn nêu hậu quả nếu chọn sai hoặc làm không kiểm soát>
PA A (Khuyến nghị): <phương án tối ưu nhất> — vì <1 câu lý do ngắn gọn>.
PA B: <phương án thay thế> | Kiểm chứng: <gate:full PASS / AI Diff Review PASS>.
Chủ nhân chốt chọn PA A hay PA B để đội triển khai tiếp?
```
