# Project Completion Log

> Date: 2026-09-20
> Project: Petshop Management V2
> Scope: P0-P7 application foundation; P8 production closure remains open.

## Delivered

- P0: canonical documentation, repository quality scripts, schema/secret/encoding/generated-artifact checks and CI baseline.
- P1-P3: modular monolith domains for POS/orders, CRM/customers/pets, grooming, hotel, inventory/stock, finance/reports, settings and HR; workspace/membership/branch authorization propagation and two-workspace isolation coverage.
- P4: Redis/BullMQ-compatible queue runtime with worker boundary, typed job envelope, job status/replay protection, private storage boundary and authenticated realtime/payment streams.
- P5: workspace-scoped AI definitions, credentials, conversations, runs, traces, quotas, cost ceiling, redaction, SSRF/provider guard, OAuth core, cancellation/resume and mutation confirmation/audit boundary.
- P6: liveness/readiness/metrics endpoints, request metrics, structured redacted exception logs, API authenticated E2E/tenant tests, non-root production runners, production dependency audit and CI runtime/security gates.
- P7: workspace lifecycle preview and deletion request workflow. Preview is read-only; execution requires owner/admin access and exact slug confirmation, changes status to `DELETION_PENDING`, revokes workspace refresh tokens and writes an `ActivityLog` event in one transaction.
- Cleanup: removed `@petshop/core` and `@petshop/dataloader` placeholder packages from workspace manifests, aliases, Docker build and lockfile. Removed legacy documentation from the canonical tree in the earlier cleanup pass.
- P8 repo slices: workspace invite backend with hashed one-time token, expiry/revoke, email-bound acceptance, membership activation and audit; workspace-owned external integration records with migration/backfill; scoped Sapo routes, runtime credentials/VietQR requests, webhook dispatcher, reconciliation, AI conflict mutation and local catalog write policy.

## Verification evidence

The final verification set is:

- API unit suite, API authenticated E2E suite, monorepo lint/type-check/build.
- Current run: API unit `100 suites / 468 tests`; API authenticated E2E `3 suites / 18 tests`; lint `5/5` targets; type-check `10/10` packages; build `10/10` packages.
- `pnpm audit:p0`, `pnpm audit:p6`, `pnpm audit:p7`.
- `pnpm db:validate`, strict tenant-scope audit, tenant-isolation matrix and RLS connection-pool pilot when PostgreSQL is available.
- Production dependency audit at high severity threshold, secret audit, generated-artifact audit, version/UTF-8 checks and `git diff --check`.
- Production dependency audit currently reports `7` low/moderate advisories and no high/critical advisory; the command exits successfully at the high threshold.

These counts should be refreshed after any release-only configuration change.

The executable P8 closure plan is in `docs/implementation-master-plan.md`, section 13. `pnpm audit:p8:readiness` checks that the plan and control surface are present; `pnpm audit:p8:repo` checks completed repository implementation slices without pretending they are staging evidence; `pnpm audit:p8:readiness -- --strict` is the release closure gate and is expected to fail until staging/production evidence and a GO decision are recorded.

## P8 launch gates

These items are intentionally not marked complete because they require product/provider or staging/production evidence:

- Workspace invite backend is implemented; UI/email delivery/resend, billing subscription and provider webhook lifecycle remain open.
- Decimal or integer-minor-unit money migration and reconciliation.
- Production RLS policy rollout with rollback drill.
- Backup restore/RPO/RTO drill, load test, image scan, canary rollback and queue DLQ rehearsal.
- Provider sandbox, rollback and cross-workspace staging evidence before AI sync tools are re-enabled.
- Pilot tenant, incident rehearsal, owner/on-call sign-off and production go/no-go record.

## Operational notes

- `POST /api/workspace/lifecycle/deletion` defaults to dry-run. Use `{ "dryRun": false, "confirmation": "<workspace-slug>" }` only after a verified backup.
- `WORKSPACE_DELETION_RETENTION_DAYS` controls the retention window and defaults to 30 days.
- `DELETION_PENDING` is a reversible request state; a retention worker must perform final purge only after the `purgeAfter` timestamp and after the P8 restore drill.

## Product Catalog / Combo Implementation Log

### Step 1 - Combo data foundation and availability rule (2026-09-20)

- Added Prisma models for `Combo`, immutable `ComboVersion`, fixed `ComboComponent`, selectable `ComboOptionGroup`/`ComboOption` and order-level `OrderItemComponent` snapshots.
- Added the Combo fields and relations to the existing workspace, product, product variant and order item models without changing the existing shared product contract.
- Added migration `20260920110000_add_product_catalog_combos` with workspace/code uniqueness, version indexes, one-published-version enforcement and restrictive product deletion foreign keys.
- Added `calculateFixedComboAvailability`, which uses `max(stock - reservedStock, 0)` and the minimum `floor(availableStock / quantityPerCombo)` across components.
- Added tests covering the A/B/C example, reserved stock, zero stock and invalid recipe quantities. Result: `4/4` passed.
- Verification: Prisma schema validation passed; Prisma Client generation passed; targeted API test passed.

### Next step

- Implement workspace-scoped Combo CRUD, draft/publish version workflow and availability endpoint, then add API tests before wiring POS/order stock export.

### Step 2 - Combo API and permissions (2026-09-20)

- Added workspace-scoped `ComboModule` with CRUD, draft version creation, single published version workflow and branch-aware availability endpoint.
- Added `combo.read/create/update/delete/publish` permissions to catalog and default role maps on server and web.
- Added validation that all Combo products and variants belong to the same workspace and that a variant belongs to its selected product.
- Added service tests for tenant scoping, version creation, publish archival and the A/B/C availability example.
- Applied migration `20260920110000_add_product_catalog_combos` to the local PostgreSQL database.
- Verification: API type-check, auth type-check and Combo tests passed; Combo test set: `8/8`.

### Step 3 - Service catalog boundary and product navigation (2026-09-20)

- Added service catalog fields (`categoryId`, `image`, `costPrice`, `durationMinutes`, `unit`, `vat`, `deletedAt`) while retaining legacy fields for compatibility.
- Added service variant catalog fields and soft archive behavior; API maps legacy `basePrice` to canonical `price` at the boundary.
- Added migration `20260920113000_normalize_service_catalog_fields` and applied it to the local PostgreSQL database.
- Added the `/products` sub-navigation: `Sản phẩm`, `Dịch vụ`, `Combo`.
- Added service catalog UI with search/create/archive and an explicit `Không áp dụng` inventory column; added Combo UI with fixed component builder and availability preview.
- Verification: API inventory/combo tests `14/14` passed; web type-check and lint passed.

### Step 4 - Order, POS and inventory integration (2026-09-20)

- Extended the order item contract with `comboId`, `comboVersionId` and validated option selections without changing the shared Product/Service contract.
- Added immutable `OrderItemComponent` snapshots on create and update. Fixed components and selected options preserve product, variant, SKU, unit, cost and quantity snapshots.
- Added server-side revalidation for active Combo, published version, required option groups and selected option ownership before an order is written.
- Added Combo support to POS catalog search, branch-aware available quantity, configurable option selection, cart persistence and checkout/update payloads.
- Added component-level stock deduction for quick-complete, payment auto-export, manual export, cancellation and returns. Partial return status now includes Combo lines.
- Added executable tests for the A=90, B=10, C=40 example: 1A + 2B + 3C produces 5 sellable Combos, exports 5/10/15 component units, and returning 2 Combos restores 2/4/6 units while keeping the order partially refunded.
- Expanded the service catalog form with cost, VAT, unit, category and description fields while retaining the no-inventory boundary.
- Added Combo option-group creation UI for fixed and selectable components.
- Verification: API type-check passed; order/Combo/inventory targeted tests passed (`19/19`, `25/25`, `14/14` in the latest targeted runs); web type-check and lint passed.

### Step 5 - Fix Next.js catalog route build boundary (2026-09-20)

- Fixed the `/products/services` and `/products/combos` Server Components that used `next/dynamic` with `ssr: false`.
- The routes now import their existing Client Components directly, preserving client-side interactions while complying with the Next.js Server/Client Component boundary.
- Verification: web type-check passed; web lint passed; production web build passed. The build generated both catalog routes successfully.

### Next step

- Run authenticated browser/API smoke tests against a workspace with real product variants and branch stock, then add the Combo catalog and service screens to the release evidence checklist.

### Step 6 - Local server and API connectivity verification (2026-09-20)

- Identified the `EADDRINUSE` error as a stale Next.js process already listening on port `3000`; restarted one clean web dev instance on the standard port.
- Started the API dev process on port `3001`; `GET /api/health` returned `200` directly and through the web rewrite at `http://localhost:3000/api/health`.
- Confirmed database connectivity through `GET /api/health/ready`: database is `healthy`. The endpoint remains `503` because local `QUEUE_RUNTIME` defaults to `memory`, which is intentionally reported as `degraded` until Redis/BullMQ runtime is enabled.
- Confirmed Combo API registration: unauthenticated `GET /api/combos` returns `401`, and the protected web route redirects to `/login` with `307`.

### Step 7 - Shared local runtime (2026-09-20)

- Started one shared API process on `http://localhost:3001` and one shared Web process on `http://localhost:3000`; stopped stale test/watch processes to prevent port conflicts.
- Kept local PostgreSQL on `5432` and Redis on `6379` running as infrastructure dependencies.
- Final smoke checks: Web login `200`, Web-to-API proxy health `200`, direct API health `200`, and protected Combo API `401` without an auth session.
- Local readiness still reports database `healthy` and queue `degraded` because the development environment uses the configured in-memory queue runtime.

### Step 8 - Service/Combo catalog toolbar, images and price books (2026-09-20)

- Replaced the Service and Combo catalog search areas with the shared `DataListToolbar`, including search, status filter, column visibility/reorder, export and refresh actions.
- Added service image upload using the existing storage upload contract (`services` scope), image preview in the create form and image rendering in the catalog table.
- Added Combo image upload using the new `combos` storage scope, image preview and image rendering in the catalog table.
- Added `ComboVersion.priceBookPrices`, migration `20260920140000_add_combo_price_books`, API DTO/service mapping and POS catalog propagation.
- Combo creation now renders every active price book, uses the retail price book as `basePrice`, and sends the full price map to the API.
- Reworked Combo fixed components to use a POS-style product search. Each selected product has quantity, variant selection and reference price; fixed products are always deducted from stock for every sold Combo.
- Kept selectable groups and clarified their behavior in the UI: POS selects from these groups, only selected options deduct stock, and min/max define the selection rule.
- Added fixed-component value and selectable-option low/high reference totals for comparing the configured Combo price.
- Updated POS Combo pricing to resolve the selected customer price book with the same pricing resolver used by products.
- Verification: database validation, Prisma Client generation and migration deploy passed; API/web type-check passed; web lint passed; targeted Combo tests passed (`8/8`); API and web production builds passed; local routes `/products/services`, `/products/combos` and health checks returned `200`.

### Step 9 - Fixed Combo components and final-variant selection (2026-09-20)

- Removed the Service and Combo explanatory subtitle lines from the catalog headers.
- Replaced `Sản phẩm cố định` with `Chọn sản phẩm`; removed the explanatory helper text and removed the entire selectable product-group workflow from the active UI, API DTOs, POS catalog and order payload.
- Combo product search now expands active product variants and selects the final `productVariantId` directly; the API rejects inactive/deleted variants and rejects a base product when active variants exist.
- Rebuilt the Combo component editor as a POS-style table with `#`, `Sản phẩm`, `ĐVT`, `Số lượng`, `Đơn giá`, `Chiết khấu` and `Thành tiền`, plus quantity controls, image, SKU and remove action.
- Added comparison totals for component cost, Combo price and the difference between them. Combo price books and image upload remain unchanged.
- Kept legacy option-group database tables/relations for historical compatibility, but the active create, publish, availability, POS and order snapshot flows now use fixed components only.
- Updated `docs/product-catalog-combo-spec.md` so the implementation contract describes fixed components and final-variant selection only.
- Verification: API/web type-check passed; web lint passed; database schema validation passed; targeted Combo/order tests passed (`12/12`); production web build passed; shared Web/API smoke checks on ports `3000`/`3001` returned `200`.

### Step 11 - Service and Combo detail actions (2026-09-20)

- Removed the duplicate large Service/Combo page headers from the catalog screens; the existing product tabs now provide the section context and the search toolbar sits directly below them.
- Made Service and Combo names clickable and added `/products/services/:id` and `/products/combos/:id` detail pages.
- Added detail actions for editing and archiving/deleting services and Combos, with permission checks, image updates and workspace-scoped API mutations.
- Added service detail fields, service variants and no-inventory indication; added Combo version, price-book, fixed-component and available-combo information.
- Hardened the service delete controller to pass the authenticated user into the workspace-scoped service method.
- Verification: web/API type-check and targeted lint passed; web/API production builds passed; authenticated detail pages returned `200`; authenticated create/update/delete smoke tests passed for both Service and Combo; API health returned `200`.

### Step 10 - Fix Combo creation 403 from stale auth package build (2026-09-20)

- Diagnosed the `Forbidden resource` error during Combo creation as a runtime package mismatch: the API resolved `@petshop/auth` from `packages/auth/dist`, where the newly added `combo.*` permissions were missing, while the source and web permission maps already contained them.
- Rebuilt `@petshop/auth` and restarted the shared API process. The rebuilt role map now grants `combo.create` to `ADMIN` and `MANAGER`; `GET /api/health` returned `200` after restart.
- Updated the API `predev` hook to build both `@petshop/shared` and `@petshop/auth`, preventing stale permission artifacts on future local starts.

### Step 12 - Complete Combo detail, editor and sales history (2026-09-20)

- Added Combo description and active/inactive state to create and edit flows; the API now accepts and persists `isActive` at creation time.
- Added draft version update API so editing a Combo reuses the existing draft instead of creating duplicate draft versions; editing a published Combo creates a new draft version.
- Replaced the limited Combo edit dialog with the full POS-style editor: description, status, image, all price books, final product-variant search, quantities and component totals.
- Combo detail now displays the newest version, including price books and all components even when the version is still a draft. The metadata label is `Trạng thái`, not `Phiên bản hiện tại`.
- Added the `Lịch sử bán` tab backed by workspace and branch-scoped `OrderItem.comboId` history, with order, branch, staff, quantity, price, subtotal and status.
- Component product names now open the related product detail in a new browser tab.
- Verification: ComboService tests passed (`6/6`); API/Web type-check and targeted lint passed; authenticated API smoke passed for create, description/status update, draft version update, detail read and cleanup; Web browser smoke rendered a real Combo detail route without page errors; API health remained `200` on port `3001` and Web remained available on port `3000`.

### Step 13 - Compact Combo detail pricing and status layout (2026-09-20)

- Moved all Combo price-book values to the top `Thông tin Combo` area and replaced the single `Giá Combo` field.
- Moved Combo name, SKU and status into one compact row beside the image; the left panel now contains only the image.
- Changed status labels to `Có thể bán` and `Ngừng bán`, and replaced the create/edit checkbox with a switch control.
- Removed the version subtitle and the `Lịch sử phiên bản` section while keeping the separate `Lịch sử bán` tab.
- Added component unit price and line total columns, plus `Tổng sản phẩm` and `Tổng giá gốc` summaries. The API now includes product and final-variant prices in Combo detail responses.
- Verification: API/Web type-check and targeted lint passed; authenticated API detail returned component prices; browser smoke confirmed the seven component table headers, product links, no page errors and the shared Web/API runtime on ports `3000`/`3001`.

### Step 14 - Remove Combo draft and publish workflow (2026-09-20)

- Removed the Combo draft/publish workflow from API, Web UI, API client and RBAC; Combo no longer has a publish button, publish endpoint, draft-version update endpoint or `combo.publish` permission.
- Creating or editing Combo now writes an official `PUBLISHED` version immediately and archives the previous version in one transaction. `isActive` is the only user-facing switch for `Có thể bán` / `Ngừng bán`.
- Added migration `20260920150000_remove_combo_draft_workflow`: existing draft data is promoted to the newest official version, older versions are archived, the database default is `PUBLISHED`, and the database enum now contains only `PUBLISHED` and `ARCHIVED`.
- Updated Combo detail availability to use the official version only, kept order-history version references, removed stale draft/publish labels, and preserved the existing product/service/combo layout conventions.
- Verification: database validation, Prisma generation and migration deploy passed; database confirmed 4 `PUBLISHED` Combo versions and no `DRAFT` status; API/Web/auth type-check and lint passed; ComboService tests passed (`4/4`); authenticated create, official-version, availability, status-toggle and cleanup smoke passed; API `/api/health` and Web Combo route returned `200`.

### Step 15 - Fix login screen stuck on loading (2026-09-20)

- Diagnosed the blank login panel as a mixed Next.js artifact: the production server was serving an `app-build-manifest.json` generated with Turbopack/dev chunks, while those chunk files were unavailable, so the `LoginForm` Client Component could not hydrate.
- Stopped the stale Web process, rebuilt `@petshop/web` in isolation with `next build`, and restarted exactly one production Web process on port `3000`; the API remains on port `3001`.
- Verification: a fresh browser context rendered the username, password and submit controls with no chunk `404`; `admin / Admin@123` reached `http://localhost:3000/dashboard` and `POST /api/auth/login` returned `200`. The existing logo asset `400` and unauthenticated settings `401` are non-blocking follow-up warnings, not the cause of the login spinner.
