# Changelog

Tất cả thay đổi quan trọng của Petshop Management V2 được ghi lại tại đây.
Format theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) và [Semantic Versioning](https://semver.org/).

---

## [Unreleased] - 2026-09-20

### Changed

- Hop nhat tai lieu kien truc, SaaS tenant model, AI platform va release runbook thanh bo canonical trong `docs/`.
- Loai bo cac roadmap, checklist, code map va migration snapshot da loi thoi sau khi chuyen thong tin con gia tri vao master plan.
- Chot huong modular monolith + worker BullMQ/Redis; chua tach microservices trong dot chuan hoa nay.
- Them `audit:p0`, `audit:secrets`, `test:api` va `quality:check`; CI co schema, secret, version va diff gates.
- Lam cho API test fixture khong phu thuoc ngay hien tai va cap nhat expectation theo contract `incrementCustomerStats` hien tai.
- Hoan tat P5/P6 AI va observability controls; them P7 workspace lifecycle preview/deletion request co retention, dry-run, session revoke va audit.
- Loai bo `@petshop/core` va `@petshop/dataloader` placeholder khoi workspace, TypeScript/Jest, Docker va lockfile.
- Them `audit:p7`, completion log va CI gate; ghi ro P8 production launch gates con phu thuoc provider/staging/pilot.

## [2.6.1] - 2026-05-17

### Added / Changed / Fixed / Removed

- **Sapo Integration**: Cập nhật logic sync, mapper và các type liên quan.
- **Settings**: Sửa đổi settings service và các UI component `TabBranches`, `TabSapoIntegration` để hỗ trợ module tích hợp SAPO.
- **Refactor**: Dọn dẹp codebase, fix một số lỗi cấu hình Webhook-SAPO và AGENTS.md, CLAUDE.md.

## [2.6.0] - 2026-05-10

### Added

- **Loyalty System**: Thêm `order-loyalty.application.ts` — tính điểm thưởng, hỗ trợ flag `excludeDiscountedItems` qua migration `20260508000000_add_loyalty_exclude_discounted_items`
- **Grooming utils**: Tách logic sang `grooming-board.utils.ts` và `grooming-session-dialog.utils.ts` kèm unit test
- **Hotel utils**: Tách logic sang `stay-details-dialog.utils.ts` và `stay-list.utils.ts` kèm unit test

### Changed

- **Hotel service**: Refactor `hotel.service.ts` — cải thiện xử lý stay và validation logic
- **Grooming handler**: Cập nhật `update-grooming.handler.ts` theo luồng CQRS chuẩn
- **Customer module**: Nâng cao `customer.service.ts` — filter, CRM enrichment, phân loại khách hàng
- **Orders**: Refactor `order-create`, `order-payment`, `order-return` services — chuẩn hóa luồng xử lý
- **Shifts**: Cải thiện `shifts.service.ts` và `shifts.controller.ts` — quản lý ca làm việc chính xác hơn
- **Settings**: Cập nhật `settings.service.ts` — đồng bộ cấu hình hệ thống
- **POS Store**: Refactor `pos.store.ts` — tối ưu state management cho màn hình bán hàng

### Fixed

- Customer list và form modal cải thiện UX dark mode
- Staff page layout và hiển thị thông tin

---

## [2.5.4+3134072] - 2026-05-07

### Release

- Dong goi ban rollout dua tren commit `3134072`.
- Cap nhat metadata release de API tra ve dung version va build co the gan voi commit deploy.

---

## [2.5.3+6f56572] - 2026-05-02

### Release

- Dong goi ban rollout dua tren commit `6f56572`.
- Cap nhat metadata release de API tra ve dung version va build co the gan voi commit deploy.

---

## [2.5.2+191488b] - 2026-05-02

### Release

- Dong goi ban rollout dua tren commit `191488b`.
- Cap nhat metadata release de API tra ve dung version va build co the gan voi commit deploy.

---

## [2.5.1] - 2026-05-01

### Documentation & Release

- Map lại hệ thống, CODEMAPS và giới thiệu trong Settings.
- Cập nhật tài liệu vận hành Docker Compose production và luồng deploy VPS.

### Customer / CRM

- Cập nhật hồ sơ khách hàng với ngày sinh, lịch sử điểm và dữ liệu chăm sóc chi tiết hơn.
- Hoàn thiện nhập xuất CRM, kiểm tra dữ liệu Excel và bộ test liên quan.
- Chuẩn hóa phân loại khách hàng, nhà cung cấp và staff trên API, shared DTO và frontend.

### DevOps

- Chuẩn bị đóng gói Docker production cho API/Web và deploy qua VPS script.

---

## [2.5.0] - 2026-04-25

### 🏨 Hotel Module

- Thêm overlap validation — chặn tạo stay trùng lịch cho cùng pet
- Thêm trường `secondaryPhone` trên hotel stay
- Auto-assign cage slot cho stay từ POS (không cần chọn cage thủ công)
- Cải thiện StayDetailsDialog UX, inline edit phone

### 🔄 Return / Exchange

- Sync DTO frontend ↔ backend (`CreateReturnRequestDto`)
- Logic stock restoration khi hoàn hàng
- Dark mode compatibility cho OrderReturnModal

### 🛒 POS

- Fix branch selection dropdown bị clip bởi overflow-hidden
- Fix "missing stock" error cho simple products (productVariantId matching)

### 📦 Storage

- Public asset endpoint — không cần auth để xem ảnh
- Image proxy rewrite trong Next.js config

### ⚙️ Settings

- Redesign Google Drive settings UI (file picker, inline guide)
- Backup registry cập nhật

### 🔐 Auth & Security

- ThrottlerGuard global binding
- Helmet security headers
- Auth rate limits hardening

### 🏗️ DevOps

- Tạo `deploy.sh` — script deploy chuẩn 6 bước
- Fix Dockerfile: prisma generate (pnpm exec + dummy DATABASE_URL)
- Sửa VPS build context → `./Petshop_Management_V2`
- Tạo skill `vps-docker-deploy`

### 🗃️ Database

- Migration: `add_order_return_window`
- Migration: `remove_hotel_daycare_combo`

---

## [2.0.0] - 2026-04-10

### Initial V2 Release

- Turborepo monorepo architecture
- NestJS API + Next.js 15 Web
- PostgreSQL + Redis + Docker Compose
- RBAC permission system
- POS, Orders, Inventory, Hotel, Grooming, Pets modules
- Branch-based multi-store support
