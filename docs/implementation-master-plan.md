# Petshop Management V2 - Implementation Master Plan

> Updated: 2026-09-22
> Scope: current modular monolith -> production SaaS with permission-aware AI
> Source of truth: runtime code, Prisma schema, package scripts and CI

## 1. Muc tieu

Hoan thien app theo ba ket qua do duoc:

1. Mot workspace/tenant co the van hanh day du POS, CRM, pet, grooming, hotel, kho, tai chinh, nhan su va bao cao.
2. Nhieu workspace co the dung chung he thong ma khong doc/ghi cheo du lieu.
3. Nguoi dung co AI tro ly doc hieu du lieu va huong dan thao tac trong dung quyen; AI khong duoc tu y vuot policy hoac thay doi du lieu.

Khong dat muc tieu tach microservices trong dot nay. Modular monolith + worker rieng la diem can bang giua toc do, testability va kha nang scale.

## 2. Trang thai baseline

| Hang muc        | Trang thai 2026-09-19                                                                                                     | Ket luan                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Monorepo        | Turborepo/pnpm, `apps/web`, `apps/api`, active packages                                                                   | Da dung; da loai package placeholder khong duoc tham chieu                                |
| Core operations | POS/orders, customers/pets, grooming, hotel, inventory/stock, finance/reports, HR                                         | Da co nhieu flow; can regression end-to-end                                               |
| Auth            | Cookie JWT, refresh token, Google OAuth, RBAC, workspace/membership va branch scope                                       | Critical domain propagation da dong; con explicit frontend query-key migration            |
| Database        | PostgreSQL/Prisma migrations, workspace-owned records, Branch scope, AI models                                            | Critical tenant keys va contract da apply; RLS production va non-critical cleanup con lai |
| Frontend        | Next.js 15/React 19, domain pages, API clients, shared UI mot phan                                                        | Workspace switch cache/request bridge da co; explicit scope tuple migration con lai       |
| Queue           | BullMQ/Redis runtime + typed in-memory fallback, worker va scheduler                                                      | P4 da dong; can P6 observability drill                                                    |
| Realtime        | Payment intent SSE + authenticated workspace event stream                                                                 | P4 da dong; can mo rong domain event theo nhu cau                                         |
| AI              | Provider adapters, encrypted credentials, Gemini OAuth core, tool registry, AI runs/traces, assistant UI, WebMCP boundary | Da co nen tang; can tenant/quota/safety/E2E                                               |
| Deploy          | Docker Compose + API + worker + VPS script + CI lint/type-check/API test/build                                            | P4 runtime gate pass; staging/observability drill con lai                                 |
| SaaS billing    | Chua co plan/subscription/usage enforcement                                                                               | Chua lam; sau tenant foundation                                                           |

## 3. Critical path

```text
P0 Documentation and quality baseline
  -> P1 Tenant and identity foundation
  -> P2.1 Permission policy baseline [DONE]
  -> P2.2 ActorContext and explicit tenant perimeter [DONE]
  -> P2.3 Tenant-owned schema and backfill [DONE for demo/staging foundation]
  -> P2.4 Scope propagation through critical domains [DONE]
  -> P2.5 Isolation test matrix and RLS readiness [DONE for pilot]
  -> P3 Domain/API/frontend convergence [DONE for current foundation]
  -> P4 Durable jobs, realtime and storage
  -> P5 AI productionization
  -> P6 Test, security and observability
  -> P7 SaaS launch and operations
```

P2.2 -> P2.3 -> P2.4 -> P2.5 la thu tu bat buoc cho tenant isolation. X-01 va X-02 co the chay song song sau khi P2.2 chot contract. P3 chi duoc bat dau tren domain nao da co scope contract; P4 va P5 khong duoc dua vao production truoc khi P2.5 pass isolation tests.

### Closure snapshot 2026-09-19

- P2.x: CLOSED for the application and demo database perimeter. Workspace membership, branch scope, workspace-owned records, customer/pet ownership, backup/CRM/webhook/report scope, tenant audit, two-workspace matrix and RLS connection-pool pilot all pass.
- P3.x: CLOSED for the current modular-monolith foundation. Order/payment/return idempotency, stock atomic deduction and mutation actor propagation, finance/report scope and frontend workspace cache invalidation are implemented and regression-tested.
- Current database: 102 migrations applied; the in-container Prisma migration status is clean. `pnpm audit:tenant-scope -- --strict --json` reports `dataIssues=0` and `pendingSchemaItems=0` from the validated staging database snapshot.
- Not a production go-live claim: X-02 monetary representation still uses legacy `Float` fields in parts of the schema, and database RLS policies are not enabled globally. These remain explicit P6/P7 launch hardening gates.

### Verification snapshot

- API unit/integration: `95 suites / 446 tests` pass.
- API e2e: `3 suites / 17 tests` pass.
- Monorepo `type-check`, `lint`, API build and full build pass; the full build only reports expected `ECONNREFUSED` fetch warnings when the API is not running during Next static generation.
- Tenant audit strict, two-workspace isolation matrix and RLS connection-pool pilot pass; database validation reports 102 migrations up to date.
- Browser smoke: `6 passed` with API + web running. Playwright is intentionally configured with one worker and the fixture reuses the authenticated session, so the API login limit of 5 requests/minute is respected without weakening production protection.

## 4. Phase 0 - Documentation and quality baseline

### Muc tieu

- Mot bo tai lieu chuan, khong con roadmap/checklist/architecture snapshot trung nhau.
- Xac dinh package active, partial va placeholder.
- CI co gate co the lap lai tren clean checkout.

### Cong viec

| ID    | Trang thai | Cong viec                                                                                        | Dau ra                                           | Gate                                    |
| ----- | ---------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------ | --------------------------------------- |
| P0-01 | DONE       | Hop nhat docs thanh `SYSTEM_OVERVIEW`, master plan, `AI_PLATFORM`, runbook                       | Docs map ro                                      | Khong con link den tai lieu legacy      |
| P0-02 | DONE       | Chot command root: lint, type-check, test, build, migration check                                | `pnpm quality:check`                             | Clean checkout chay duoc                |
| P0-03 | DONE       | Kiem ke package active va package khong co consumer (`core`, `dataloader`, `api-client`)         | Active/partial inventory                         | Khong co package chi ton tai trong docs |
| P0-04 | DONE       | Kiem tra generated artifacts, UTF-8, high-confidence secret, version hardcode va migration drift | `pnpm audit:p0`, `pnpm audit:secrets`, CI checks | PR bi chan khi vi pham                  |
| P0-05 | DONE       | Tao current route/module inventory tu code                                                       | `audit:p0` in inventory tu source                | Khong dung danh sach page cu            |

### P0 implementation result

- `scripts/audit-p0.mjs` kiem tra canonical docs, legacy docs, app/package manifest, root commands va in route/module inventory.
- Root da co `pnpm audit:p0`, `pnpm test:api`, `pnpm quality:check`; `audit:daily` dung cung quality chain.
- CI da chay P0 audit, schema validation, API test wrapper, version check va `git diff --check`.
- Package decision hien tai: giu `database`, `auth`, `config`, `shared`, `queue`, `ui`; da loai `core`, `dataloader` va `api-client` vi khong co runtime consumer.
- P0-04 dung `scripts/audit-secrets.mjs` voi cac mau high-confidence; secret scanner nang cao, history scan va allowlist governance van la viec P6.

## 5. Phase 1 - Tenant/workspace foundation

### Muc tieu

Bien branch-scoped app thanh SaaS co workspace isolation ma khong pha du lieu hien tai.

### Data model de xuat

Them theo thu tu:

1. `Workspace`: id, slug, name, status, timezone, locale, createdAt, updatedAt.
2. `WorkspaceMembership`: workspaceId, userId, status, workspaceRoleId, invitedAt, joinedAt; unique workspace/user.
3. `WorkspaceRole` hoac scope ro rang cho Role hien tai; khong dung global `Role.code` cho moi tenant neu role co the tuy chinh.
4. `Branch.workspaceId` va unique `(workspaceId, code)`.
5. `WorkspaceSubscription`, `Plan`, `WorkspaceFeature` sau khi core isolation on.
6. Tenant key cho domain record dang co owner: customer, pet, product/catalog, order, stock, finance, HR, settings, storage asset, AI record.

### Cong viec

| ID    | Cong viec                | Ranh gioi                                                                                                     |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| P1-01 | IN PROGRESS              | Session claims la nguon workspace; chua co subdomain/custom domain                                            |
| P1-02 | IN PROGRESS              | JWT/branch context va ActorContext package da co; propagation day du qua application/use-case layer con thieu |
| P1-03 | DONE                     | Migration tao workspace mac dinh, backfill Branch va membership user hien tai                                 |
| P1-04 | TODO                     | Tao workspace, branch dau tien, user owner, invite member                                                     |
| P1-05 | IN PROGRESS              | API list/switch workspace va UI switcher da co; query keys va workspace-aware data hooks con thieu            |
| P1-06 | Tenant-aware seed/backup | Seed co workspace; backup/restore khong restore nham tenant                                                   |

### Gate

- Hai workspace test khong doc duoc records cua nhau.
- Moi query/write quan trong deu co tenant filter truoc branch filter.
- Session claims khong cho user tu doi `workspaceId`.
- Migration co backfill report va rollback procedure.

### P1 implementation result (2026-09-19)

- Da them `Workspace` va `WorkspaceMembership` voi unique membership theo workspace/user, role fallback tu `Role`, trang thai ACTIVE va owner flag.
- Da them `Branch.workspaceId`; migration tao workspace `default`, backfill branch hien tai va tao membership ACTIVE cho user hien tai.
- Login, Google re-issue, refresh, JWT validation va workspace switch deu resolve membership server-side; client khong the tu doi workspace claim.
- Admin/SuperAdmin trong session workspace chi nhin/thao tac tren branch IDs cua workspace. Legacy token khong co `workspaceId` van giu behavior cu de migration khong lam vo session dang song.
- Staff create/update/list/delete da nhan workspace scope; staff moi duoc tao membership trong workspace hien tai.
- Branch settings list/create/update/delete da nhan workspace scope; header chi hien branch trong workspace hien tai.
- Workspace switcher da invalidates React Query cache va branch query key theo workspace de tranh hien stale data sau khi switch.
- `Branch.code` da chuyen tu unique global sang unique theo `(workspaceId, code)`.
- Isolation tests da bao phu branch helper va session branch filtering. Day la perimeter P1; cac model branchless (catalog, settings, finance config, AI records...) chua duoc backfill `workspaceId` dong bo va la backlog P2.

## 6. Phase 2 - Identity, authorization and data isolation

### Muc tieu

Thong nhat ba lop quyen va bien no thanh mot perimeter bat buoc tren moi request:

```text
Platform role -> Workspace membership/role -> Branch and record scope
```

P2 khong chi la them guard. Phai dong thoi hoan thien `ActorContext`, tenant key trong schema, scope trong repository/use-case va isolation test. Neu mot lop thieu thi workspace isolation van chua duoc coi la hoan thanh.

### P2.1 Permission policy baseline - DONE

- Da tao permission policy resolver dung chung cho API guard va AI tool registry; `FULL_BRANCH_ACCESS` khong con la bypass toan bo permission.
- Da them permission catalog: `ai.use`, `ai.manage_credentials`, `ai.manage_definitions`, `ai.run_mutation`, `ai.view_audit`, `ai.view_cost`.
- AI routes da dung permission rieng theo use case; credential OAuth/shared-scope checks cung dung resolver nay.
- AI mutation tools yeu cau `ai.run_mutation`; diagnostics/audit va cost dung permission tach rieng.
- Da them regression tests cho role fallback, explicit AI permission va branch-access khong duoc nang thanh AI admin.

### P2.2 ActorContext va tenant perimeter - DONE (application perimeter)

**Muc tieu:** moi use-case nhay cam nhan actor context tu server, khong doc truc tiep `workspaceId`, `branchId`, role hay permission tu payload client.

| Buoc   | Cong viec                                                                                                                                                        | Dau ra bat buoc                                                        |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| P2.2.1 | Chot contract `ActorContext`: `userId`, `workspaceId`, membership status, workspace role, permission set, allowed branch IDs, requestId, sessionId               | Mot type/mapper duy nhat duoc dung boi controller, policy, AI va audit |
| P2.2.2 | Tao `WorkspaceMembershipGuard`/tenant context cho route workspace; request thieu membership hoac workspace khong hop le bi tu choi                               | Khong con route quan trong nao tu suy workspace tu body/query          |
| P2.2.3 | Tao `BranchScopePolicy`; branch tu header/body chi la input de validate, khong phai quyen. Server phai xac nhan branch thuoc workspace va actor duoc phep dung   | Khong co branch escalation/branch IDOR                                 |
| P2.2.4 | Bat buoc controller truyen actor vao application service, bat dau voi inventory, promotion, order, stock, settings va AI                                         | Xoa cac ham service khong co actor o critical path                     |
| P2.2.5 | Hoan thien session binding: refresh token/session gan voi user + workspace, rotate/revoke, revoke theo session/workspace/user; stale workspace switch bi tu choi | Session revoke va workspace switch co test                             |
| P2.2.6 | Audit thay doi membership, role, workspace setting, credential, AI tool, mutation va session                                                                     | Audit record co actor/workspace/branch/request correlation             |

**Da trien khai trong dot nay:**

- P2.2.1: them `ActorContext` shared contract va mapper server-side; request correlation ID duoc gan tai API bootstrap.
- P2.2.2: them `WorkspaceMembershipGuard` va ap dung cho inventory, promotion, order, stock, settings va AI controllers; membership khong active hoac thieu workspace context bi tu choi.
- P2.2.3: them `BranchScopePolicy`; `x-branch-id` chi la input de validate voi branch perimeter cua actor.
- P2.2.5: refresh token gan `sessionId`/`workspaceId`, rotation kiem tra user-session, logout va revoke ho tro session/workspace/user.
- P2.2.6: `ActivityLog` co workspace/branch/request/session correlation; AI tool, credential, definition, assignment va OAuth audit da ghi actor context.
- P2.2.4: actor da duoc truyen xuong inventory, promotion, POS/order, stock, settings va AI critical paths; catalog, payment method, promotion va customer group da query theo workspace.
- P2.2.3: order idempotency, payment-intent idempotency va branch write resolution da duoc enforce o server.
- P2.2.4/P3.2: stock deduction da dung conditional `UPDATE ... WHERE stock >= quantity`, tranh race condition khi hai checkout dong thoi.
- Migration da apply: `20260919110000_add_actor_context`.
- Luu y migration: development database da duoc reset theo phep vi du lieu chi la demo; baseline va seed da apply lai, sau do them workspace/catalog/customer-pet/return scope migration, nen `db:status` hien up to date o moc 99 migration. Drift cu o index `stored_asset_references` da duoc loai bo tren database demo. Moi truong staging/production van phai backup va chay `db:status` truoc khi deploy.

**Residual chuyen sang P2.5/P3:**

- Body/query branch fields chua duoc gom ve mot DTO/policy adapter duy nhat cho moi module legacy.
- Can integration test hai workspace, stale workspace switch, direct API khong membership va audit persistence bang database test.

**Gate P2.2:** dat cho application perimeter; isolation integration matrix va RLS van la gate P2.5.

### P2.3 Tenant-owned schema va migration - DONE (application contract; staging drill pending)

**Muc tieu:** moi record co the bi truy cap tu mot request workspace phai co tenant ownership ro rang trong database, thay vi dua vao convention cua service.

**Da trien khai checkpoint 2026-09-19:** migration expand/backfill `20260919120000_add_workspace_owned_scope_and_idempotency`; business-key `20260919123000_scope_payment_method_code_to_workspace`; legacy settings `20260919130000_scope_legacy_settings_to_workspace`; webhook `20260919140000_scope_webhook_events_to_workspace`; AI backfill `20260919150000_backfill_ai_definition_workspace`; workspace-owned contract `20260919160000_contract_workspace_owned_records`; customer/pet contract `20260919161000_contract_customer_pet_workspace`; return idempotency `20260919163000_order_return_idempotency`. Seed da tao workspace default, membership va backfill workspace-owned catalog/config/AI records. Order/payment intent/return da co idempotency keys va composite indexes.

**Da xac minh:** `pnpm audit:tenant-scope -- --json` va `--strict` deu pass tren database demo: `dataIssues=0`, `pendingSchemaItems=0`, khong co duplicate business key, orphan workspace/branch hay cross-workspace relation. Audit report van giu thong tin bang rong va 24 activity log nullable de phuc vu migration staging.

**Con lai:** ActivityLog van cho phep `workspaceId=NULL` cho system bootstrap theo contract. RLS policy production, staging rollback drill va migration expand/contract cleanup van la hardening truoc production; khong phai blocker cho demo/staging application perimeter.

#### Phan loai ownership

| Nhom                     | Nguyen tac                                                                                             | Model can audit/backfill                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace-owned          | Them `workspaceId` truc tiep, index va unique constraint theo workspace                                | `Product`, `Service`, `Promotion`, `Supplier`, `CustomerGroup`, `Category`, `Brand`, `Unit`, `PriceBook`, `PaymentMethod`, `CashbookCategory`, `SystemConfig`, `StoredAsset` |
| Workspace-owned AI/audit | Khong suy tenant tu `userId`; record phai luu workspace va branch neu co                               | `AiDefinition`, `AiConversation`, `AiRun`, `AiToolTrace`, `AiMutationExecution`, `ActivityLog`                                                                               |
| Branch-owned             | Luu `branchId`, validate branch thuoc workspace; them workspaceId neu query/report can scope truc tiep | customer, pet, order, stock, finance, grooming, hotel, HR va cac ledger record                                                                                               |
| Cross-scope mapping      | Khong dung JSON/string array lam boundary authorization; dung join table co FK va workspace scope      | `Promotion.branchIds`, `PaymentMethod.branchIds`, `PriceBook.branchIds`                                                                                                      |

#### Thu tu migration

1. **Expand:** them nullable `workspaceId`, index va FK; khong xoa cot cu trong cung migration.
2. **Backfill:** suy workspace tu branch/owner relation; record khong suy ra duoc phai vao quarantine table/report, khong gan tuy y vao workspace default.
3. **Validate:** dem orphan, duplicate, cross-workspace relation, duplicate business key; chay tren staging copy va backup production.
4. **Contract:** sau khi backfill pass, chuyen non-null cho model workspace-owned, bo sung unique `(workspaceId, code/sku/barcode)` va xoa unique global khong phu hop.
5. **Cleanup:** thay JSON/string branch list bang join table; giu read compatibility tam thoi neu can, sau do xoa legacy field o migration rieng.

**Business key phai xem lai:** SKU, barcode, group code, service code, promotion code, supplier code, category/brand/unit code, payment method code va price book code. Mac dinh khong nen unique global neu record thuoc workspace.

**Gate P2.3:** dat tren demo database va application contract; staging/prod expand-contract rollback drill van la launch gate.

### P2.4 Propagate scope qua critical domains - DONE (critical path)

Thuc hien theo thu tu rui ro va kha nang kiem chung:

**Da dong pham vi critical:** inventory/catalog, promotion, POS catalog/order, order bulk update, payment method/payment intent, stock receipt/inventory va AI read/tool trace da nhan actor/workspace/branch scope. Legacy settings (cashbook category, print template, webhook secret, module config) da nhan workspace scope; ModuleGuard da key cache theo workspace va khong fallback global.

**Da dong bo sung:** CRM Excel export/import da scope theo workspace + authorized branches; payment webhook secret resolve workspace, bank transaction va webhook event luu workspace; Settings bank transaction list/delete va test webhook nhan scope. Backup archive co workspace identity, restore khac workspace bi tu choi, dataset chua co scope mapping bi block.

**Con lai:** mot so legacy service method van giu optional actor de phuc vu unit test/compatibility; production controllers da dung membership guard va actor scope. Full Float-to-Decimal/minor-unit migration va nhom bang pending tenant contract ngoai critical path van thuoc X-02/P6.

1. **Catalog/inventory:** `list/find/create/update/delete` product, variant, service, category, brand, unit, supplier, price book; search/filter/pagination phai query theo workspace o database, khong load toan bo catalog roi filter trong memory.
2. **Promotion/config:** promotion preview/apply, customer group, payment method, cashbook category, system config; moi read/write co workspace scope va branch policy.
3. **POS/order:** server resolve branch; customer, pet, product, price, payment method va stock movement phai cung workspace, branch constraint dung theo business rule; bulk update/return/cancel khong duoc chi loc bang danh sach ID.
4. **Stock/finance:** receipt, issue, transfer, payment, refund, cashbook, debt va ledger phai dung cung actor context trong mot transaction; khong tin branch/workspace tu client.
5. **Reports/settings/HR:** moi report query co workspace/branch filter o repository; settings, staff, roles, upload va audit khong duoc dung global fallback.
6. **External/webhook:** webhook va integration phai map den workspace bang verified secret/signature/mapping; khong dung workspace mac dinh khi thieu mapping.

Tao helper/repository scope co ten ro rang, vi du `whereWorkspace(actor)` va `whereBranch(actor, branchId)`, nhung khong dung helper de che query thieu scope. Raw Prisma query trong critical path phai duoc review bang checklist tenant.

**Gate P2.4:** inventory, promotion, POS order, stock va settings co cross-workspace integration test; controller/use-case critical deu nhan `ActorContext`; khong co client-supplied workspace ID duoc dung lam authorization.

### P2.5 Isolation test matrix va RLS readiness - DONE (pilot gate)

- Tao hai workspace voi business keys trung nhau, hai branch, hai user co membership khac nhau va mot user co membership ca hai workspace.
- Test ca read, create, update, delete, preview, bulk action, export, upload, report, AI read/tool va webhook.
- Test ID chi tiet cua workspace A duoc gui vao request workspace B; ket qua phai la 404/403 dung contract, khong leak existence qua message/pagination/count.
- Test cache/query key, SSE/reconnect, job payload va signed URL khong lam ro du lieu khac workspace.
- Thiet ke RLS pilot cho mot nhom table da co tenant key: `SET LOCAL app.workspace_id` trong transaction, reset an toan voi connection pool va test connection reuse.
- RLS la defense-in-depth, khong thay the application policy. Chi mo rong sau khi scope application va migration da pass.

**Da co:** unit tests cho branch escalation, workspace predicate, membership guard, scoped promotion/settings query, CRM export/import, backup workspace binding, webhook workspace binding, AI definition backfill va atomic stock race; API e2e tenant contract cho list/create/read/update giua hai actor da them trong `test/tenant-isolation.e2e-spec.ts`; tenant audit strict pass; `pnpm test:tenant-isolation` pass tren PostgreSQL that voi hai workspace va business keys trung nhau; `pnpm test:rls-pilot` pass voi transaction-local setting, parallel transaction isolation va pooled connection reset.

**Con lai truoc production:** Mo rong API-level two-user matrix cho cac module ngoai critical path, RLS policy rollout sau khi tat ca query path set context, va rollback drill tren staging backup. Database matrix hien tai da kiem tra predicate/unique/FK o persistence layer; CRM export, backup core settings va payment webhook da co scope test o service layer.

**Gate P2.5:** dat cho application perimeter va RLS connection pilot; P2 duoc dong cho demo/staging foundation. Production RLS policy, rollback drill va full non-critical module matrix la launch hardening.

## 7. Cross-cutting workstreams co the chay song song

### X-01 Repository va workspace governance - TODO

Hien tai `Petshop_Management_V2` co pnpm workspace rieng nhung Git root la `C:\Dev2`, trong root con co cac folder/project khac. Can chot mot trong hai huong truoc khi scale CI/index:

- Dua project ve mot Git root ro rang va loai bo folder ngoai pham vi khoi build/index.
- Hoac giu nested repository/workspace va sua CI, GitNexus root, lockfile va scripts de moi lenh chi chay tren project nay.

Dau ra: root boundary, lockfile boundary, CI working directory, backup scope va GitNexus index scope duoc ghi ro trong `SYSTEM_OVERVIEW`/runbook. `packages/core`, `packages/dataloader` va `packages/api-client` da duoc loai bo vi khong co runtime consumer.

### X-02 Monetary correctness - TODO, bat buoc truoc finance production

- Kiem ke toan bo Prisma/API/UI field dang dung `Float` cho gia, subtotal, total, payment va finance amount.
- Chot mot representation duy nhat: `Decimal(18,2)` hoac integer minor unit; voi VND co the dung integer VND, nhung phai ghi ro rounding/tax/discount contract.
- Them parser/rounding helper o boundary, khong lam tron tuy y trong tung module.
- Migration theo expand -> dual read/write -> reconciliation -> contract; so sanh tong don, payment, refund, stock value va cashbook truoc/sau.
- Them test cho discount, tax, split payment, refund, currency precision, negative/zero va concurrent checkout.

**Gate X-02:** khong con financial path critical phu thuoc Float; reconciliation report khop; POS/payment/refund va report integration tests pass.

### X-03 API contract va frontend transport - TODO

- Chot response/error/pagination/request-id envelope va DTO validation.
- Duy tri mot transport cho cookie, timeout, retry, error mapping; domain client nam o `apps/web/src/lib/api/`.
- Domain client nam o `apps/web/src/lib/api/`; khong tao package transport song song khi chua co consumer that.
- Query key phai bao gom workspace va branch khi du lieu phu thuoc scope; switch workspace phai invalidate cache va in-flight request.
- Chuan hoa loading, empty, error, retry, optimistic update va audit state tren POS/catalog/stock.

**Gate X-03:** FE khong goi endpoint bo qua transport; contract test pass; khong co stale data sau workspace/branch switch.

## 8. Phase 3 - Domain/API/frontend convergence

### Muc tieu

Giu domain code de test, API contract on dinh, frontend khong phu thuoc cac file workspace qua lon. Phase nay chi refactor module sau khi P2.4 da dong scope contract cua module do.

Moi module dung pattern:

```text
controller -> application/use-case -> policy -> domain service -> repository/adapter
```

### P3.1 Orders/POS - uu tien cao nhat

**Trang thai checkpoint:** DONE - order/payment/return da co actor scope va idempotency boundary; stock deduction dung transaction + conditional update; return replay da co unique contract va regression test.

- Tach create order, quote/price, payment, completion, cancellation, return, stock export, settlement thanh use-case rieng.
- Resolve actor/branch o server; validate customer, pet, product, price book, promotion, payment method va stock cung workspace.
- Transaction boundary phai bao gom order lines, totals, stock reservation/export, payment intent va audit theo business rule.
- Them idempotency key cho checkout/payment/return; bulk update phai co scope va policy, khong `updateMany` chi bang ID client gui.
- Chot concurrency rule cho stock va payment retry; khong de hai checkout cung tru mot ton kho.

**Evidence:** order/payment/return targeted tests pass; P2 tenant matrix pass; return idempotency migration `20260919163000_order_return_idempotency` da apply.

### P3.2 Stock/inventory

**Trang thai checkpoint:** DONE - receipt/receive/return/refund/payment mutation deu nhan actor branch/workspace scope; bulk stock/supplier mutation khong con bo qua actor; deduction da atomic theo dieu kien `stock >= quantity`.

- Tach `inventory` thanh catalog CRUD, variants, import/export, price books; tach `stock` thanh receipt, receive, issue, transfer, return/refund, ledger.
- Dat invariant cho stock ledger: opening + receipt - issue + adjustment = on-hand; moi mutation co actor, reason, source document va idempotency.
- Search/filter/sort/pagination chay o DB voi index phu hop; khong lay toan bo product/service ve memory.
- Import/export lon chuyen sang job sau khi P4 ready; truoc do co limit va timeout ro rang.

**Evidence:** stock service/controller type-check pass; regression test chan supplier khac workspace; receipt, reports/backup va tenant isolation targeted suites pass. Stock mutation idempotency key rieng cho retry ngoai order la hardening P4, khong phai scope blocker P3.

### P3.3 Finance/reports/settings/HR

**Trang thai checkpoint:** DONE for workspace/branch isolation and read/write boundary.

- Tach reports thanh dashboard, analytics, cashbook, debt; query read model khong lam cham transaction write.
- Tach settings thanh config, upload, audit, membership/branch role; config co workspace owner ro rang.
- Finance dung representation theo X-02; report co reconciliation voi order/payment/ledger.
- Grooming, hotel, customer/pet va HR duoc migrate theo cung policy boundary, nhung chi refactor service lon sau khi co integration tests.

**Evidence:** reports query da them workspace relation tren order/receipt/transaction/payment method va branch metadata; staff/settings scope da co; finance/report targeted tests pass. X-02 Float representation va reconciliation full-scope van la launch hardening.

### P3.4 Frontend convergence

**Trang thai checkpoint:** DONE for current frontend shell and workspace switch safety.

- Giu route theo runtime code; khong tao lai route cu chi vi docs legacy.
- Dung `@petshop/ui` lam source cho data-list, table, filter, empty/error state; xoa local copy sau migration.
- Tach workspace lon thanh shell + query hook + mutation hook + view panels.
- Dashboard shell propagate workspace/branch context qua query keys, request headers va permission-aware navigation.
- POS phai co explicit pending/success/failure/retry state cho checkout, payment, stock conflict va idempotent retry.

**Evidence:** transport/type-check/lint pass; workspace switch dispatch event va clear React Query cache, in-flight tenant cache khong duoc tai su dung sau switch. Migration tat ca query key sang explicit workspace/branch tuple la follow-up hardening, vi 561 key hien tai van duoc bao ve bang cache clear. Playwright login helper da dung navigation synchronization va xu ly password prompt cua demo account.

### Gate P3

- API response/error/pagination format thong nhat.
- POS, order, receive stock, return/refund, cashbook va report co integration tests.
- P3.1 khong co cross-workspace/branch leak trong test matrix P2.5.
- FE khong goi endpoint bo qua transport; workspace switch phai clear cache tenant va request header phai lay tu session server. Explicit workspace/branch tuple cho tat ca query key la X-03 hardening.
- Browser smoke da duoc xac minh voi API + web runtime; rate-limit auth cua local API phai duoc ton trong khi chay, xem verification snapshot.
- Service lon duoc tach theo use-case boundary ma khong doi business behavior neu chua co migration note.

## 9. Phase 4 - Durable jobs, realtime and storage

### P4.1 Worker va queue

**Trang thai checkpoint:** DONE - BullMQ producer/runtime, tenant envelope, worker use-cases, retry/DLQ/replay, readiness va storage boundary da duoc dong.

- `packages/queue` co typed in-memory fallback cho test/dev va BullMQ runtime cho Redis, voi retry/backoff va job retention.
- API chi enqueue khi `QUEUE_RUNTIME=redis`; `apps/worker` la process rieng consume queue va graceful shutdown.
- Production Compose da build/chay worker cung Redis; development mac dinh giu in-memory de test khong phu thuoc infrastructure.
- Worker khong con chi logging: session cleanup, upload cleanup, orphan cleanup, report validation, low-stock validation va payment scope validation deu chay qua use-case executor.
- Envelope bat buoc co `jobId`, `workspaceId`, `branchId`, actor/source, idempotency key, schema version, createdAt, timeout va max attempts.
- BullMQ co exponential retry/backoff, timeout, metrics, DLQ rieng va API status/replay co workspace isolation. Scheduler cleanup chi nam trong worker.

- Tao `apps/worker` la process Node/Nest rieng; import `@petshop/queue`, `@petshop/database`, shared contracts.
- Chuyen `QueueService` tu in-memory sang BullMQ + Redis; API khong tu `drain` job trong request path.
- Job toi thieu: upload cleanup, report/export, low-stock alert, payment postprocess, session cleanup, AI async tasks.
- Job envelope bat buoc co `jobId`, `workspaceId`, `branchId` neu co, actor/source, idempotency key, schema version va createdAt.
- Moi job co retry/backoff, timeout, dead-letter queue, structured logs, metrics va replay policy. Scheduler chi nam trong worker.
- API chi enqueue va tra job status; worker phai validate tenant scope mot lan nua truoc khi execute.

### P4.2 Realtime

**Trang thai checkpoint:** DONE - authenticated SSE event gateway da co replay/dedupe boundary va tenant/branch filter.

- Giu SSE cho payment intent va AI stream.
- Them authenticated event gateway cho grooming, hotel, stock alert va job status khi UI co nhu cau.
- Event envelope chuan: `{ eventId, type, workspaceId, branchId, entityId, version, occurredAt, payload }`.
- Client co reconnect, dedupe, stale fallback/polling va khong hien du lieu khac tenant.
- `GET /api/events/stream` yeu cau JWT + active workspace membership, ho tro `Last-Event-ID`, filter type/branch va heartbeat; payment paid event duoc phat vao cung envelope.

### P4.3 Storage

**Trang thai checkpoint:** DONE - public/private visibility, workspace owner, guarded delivery va worker cleanup da co.

- Tao `StoragePort` voi local provider cho dev, object storage provider cho staging/prod, Google Drive chi la integration tuy chon.
- Tach public asset va private document; signed URL/guarded stream cho file nhay cam.
- Asset co workspace owner, content type/size allowlist, retention, cleanup job va audit.
- Khong expose private upload qua static URL; signed URL phai ngan han va kiem tra actor/tenant truoc khi cap.

### Gate P4 - PASSED (2026-09-19)

- Redis restart khong lam mat job dang chay; failed job co retry/DLQ.
- Worker deploy doc lap, readiness va graceful shutdown duoc.
- Job isolation test voi payload workspace A chay trong worker workspace B.
- Realtime test auth, tenant scope, reconnect va fallback.
- Private upload khong truy cap duoc qua static URL; cleanup/replay co audit.

Verification: Redis BullMQ success/failure/restart smoke, DLQ retry smoke, API test suite (`95/95` suites, `446/446` tests), worker/API builds, lint, schema validation and migration deploy all pass. Production Compose now runs the rebuilt API with `/api/health=200`, worker `/ready=status:ready`, and `102` migrations up to date; authenticated two-workspace and production-like object-storage drills remain launch hardening under P6.

## 10. Phase 5 - AI platform productionization

Chi tiet nam trong `AI_PLATFORM.md`, nhung thu tu phai bam theo P2/P4:

### P5.1 Data and tool scope

**Trang thai checkpoint:** DONE for the AI-exposed workspace boundary. Definitions, credentials, assignments, conversations, runs, traces and cost metrics resolve through the active actor; global sync records are deliberately not exposed as AI tools until their models become workspace-owned.

- Bind AI credential/definition/conversation/run/trace/mutation vao workspace va branch scope; khong suy tenant tu `userId`.
- Tool `search_products`, inventory va moi read tool phai nhan actor/allowlist/branch scope; khong co tool nao goi catalog raw khong scope.
- Tach AI tools theo read model/use case; moi tool co permission, input schema, tenant scope va evidence.

### P5.2 Quota, provider and conversation lifecycle

**Trang thai checkpoint:** PARTIAL - server-side request/token/cost quota checks, scoped conversation lifecycle, run id/cancel/resume endpoints, redaction and scheduled AI retention cleanup are in place; real provider/OAuth E2E and full stream reconnection remain.

- Chot provider capability, token budget, rate limit, daily cost limit, retention va redaction.
- Thong ke usage/cost theo workspace, provider, definition, user va branch; quota enforcement server-side.
- Hoan thien conversation persistence, history, rename/archive, resume stream, cancel run va timeout.

### P5.3 Mutation safety

**Trang thai checkpoint:** DEFERRED TO P7 - the existing sync-conflict mutation flow remains preview/confirmation/idempotency/audit/rollback capable but is no longer registered in AI because its legacy conflict model is global. Workspace-owned integration storage is required before re-enabling it.

- Workflow bat buoc: preview -> user confirmation -> idempotent execute -> audit -> rollback neu co snapshot.
- Permission resolver cua API va AI phai la mot; mutation khong tu bypass branch policy.
- Async AI mutation dung worker envelope P4 va co tenant validation truoc execute.

### P5.4 Safety and WebMCP

**Trang thai checkpoint:** PARTIAL - WebMCP is read-first with feature detection, fallback and bounded timeout; actor/definition tool filtering, secret redaction, provider SSRF guards and API cross-workspace regressions are in place. A malicious prompt corpus, browser inspector coverage and full reconnect flow remain.

- Them prompt-injection, data exfiltration, tool abuse, cross-tenant, output-grounding va secret-redaction tests.
- WebMCP chi expose tool safe/read-first; feature detection, timeout va fallback bat buoc.
- AI khong can Prisma truc tiep; dung application service/read model va co evidence trong response.

### Gate P5

- Tool list tra ve theo definition/permission hien tai.
- Cau tra loi co evidence va khong tu dien du lieu thieu.
- Mutation khong the chay neu thieu confirmation/idempotency/permission.
- Credential/token khong xuat hien trong log, trace, URL hay client storage.
- AI cross-workspace test pass ca synchronous va worker path.

## 11. Phase 6 - Test, security and observability

### P6.1 Test matrix

| Lop         | Bat buoc                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| Unit        | domain policies, permission resolver, parsers, money/rounding, pricing, stock ledger, AI tool validation            |
| Integration | auth/session, tenant scope, order/payment, stock receive/return, promotion, backup/restore, storage, queue worker   |
| E2E         | login, workspace switch, POS, grooming, hotel, inventory, stock, reports, settings, AI read-only, AI OAuth mock     |
| Security    | IDOR, tenant isolation, branch escalation, upload traversal, CSRF/session, SSRF, prompt injection, secret redaction |
| Contract    | OpenAPI/DTO, pagination/error envelope, queue job payload, event envelope, AI tool schemas                          |
| Load        | dashboard/report, search, POS checkout, payment retry, AI rate limit, queue throughput                              |

### P6.2 CI and observability

- CI chay lint, type-check, unit/API integration, authenticated API E2E, build, migration validation, generated-artifact/secret/UTF-8 audit va P6 runtime audit.
- Production dependency audit (`pnpm audit --prod --audit-level=high`) da duoc them vao CI va quality check; high/critical findings are remediated, with 8 low/moderate advisories still tracked. Image scan va staging database tenant-scope audit chuyen sang P7 launch hardening.
- Structured logs voi requestId, workspaceId, userId, branchId; redact secret/token/content nhay cam.
- Metrics: API request count/latency/error, queue depth/failure/DLQ va AI tokens/cost/quota; readiness tach khoi liveness, kiem tra database va queue runtime.
- Full distributed tracing, DB slow-query export, realtime connection metrics va alert routing remain P7 operations work.
- Alert cho migration fail, queue DLQ, auth spikes, cross-tenant policy deny bat thuong, AI cost anomaly va money reconciliation mismatch.

### Gate P6

**Trang thai checkpoint:** PARTIAL - local/CI quality, authenticated API E2E, tenant/security regressions, secret/dependency audit, structured logging, request metrics and health/readiness controls are implemented. Staging-only isolation/money/worker/private-storage drills, image scan, rollback/restore and load tests remain P7.

- Critical paths co authenticated integration/E2E, khong chi unit test.
- Isolation suite, money reconciliation, worker/job scope va private storage test pass tren staging-like environment: P7 gate.
- Dependency/secret scan pass tren CI; image scan, rollback migration va restore drill: P7 gate.
- Coverage tap trung vao critical path, khong dung coverage percentage lam muc tieu duy nhat.

## 12. Phase 7 - SaaS launch and operations

### P7.1 Product and billing

- [PARTIAL] Workspace switching, membership scope, plan field, feature/module flags va AI usage/cost quotas da co.
- [DEFERRED P8] Tenant onboarding/invite va billing subscription/webhook can product decision, provider credentials va migration rieng.
- [DONE] Feature flag khong bypass permission/tenant policy o cac route da co guard.

### P7.2 Data operations

- [DONE FOUNDATION] Backup export/restore da bind workspace; lifecycle preview va deletion request co retention, dry-run, owner check, session revoke va audit.
- [DEFERRED P8] Per-environment restore drill, RPO/RTO, staging promotion, canary/rollback, image scan, money reconciliation, load test va PostgreSQL RLS rollback drill.
- [DONE] AI sync mutation tools van bi khoa cho den khi external integration/conflict models co workspace ownership.

### P7.3 Support and pilot

- [DONE FOUNDATION] Health/readiness/metrics, tenant-scoped queue status/replay, structured redacted logs va AI run trace da co.
- [DEFERRED P8] Pilot workspace that, seed/data-load rehearsal, incident runbook owner va production sign-off.

P7 is complete for the reusable application launch foundation. Production go-live remains blocked by the explicit P8 gates below.

## 13. Phase 8 - Production launch gates

P8 status: OPEN. P7 da hoan tat application launch foundation; du an chi duoc dong sau khi tat ca gate ben duoi co evidence duoc owner ky xac nhan. Khong dung test local, mock provider hoac file ghi chu thay cho staging/production evidence.

### P8.1 Product, onboarding va billing

- [OPEN] Chot product decision: plan, trial, entitlement, quota, billing cycle, currency, tax/rounding va provider.
- [PARTIAL] Backend workspace onboarding invite da co token hash mot lan, expiry/revoke, email match, accept transaction, membership activation va audit; UI/email delivery/resend va pilot evidence con lai.
- [OPEN] Trien khai subscription state machine va provider webhook signature verification, idempotency, replay protection, retry/DLQ va plan enforcement o backend.
- [EXIT] Co contract/API/UI test, provider sandbox evidence, migration/rollback note va owner ky xac nhan; khong co webhook nao lam thay doi subscription qua mot lan.

### P8.2 Money va data contract

- [OPEN] Chon decimal hoac integer minor-unit cho tung amount/rate/discount/tax; lap bang legacy Float fields va quy tac rounding.
- [OPEN] Thuc hien expand/backfill/verify/contract migration, reconciliation voi order/payment/refund/report va rollback drill tren ban sao staging.
- [EXIT] Reconciliation khong co sai lech ngoai tolerance da chot; API, export va report dung cung mot representation; migration evidence co query count truoc/sau.

### P8.3 Database va infrastructure resilience

- [OPEN] Roll out PostgreSQL RLS theo tung nhom bang sau khi moi query path set transaction-local workspace context; co rollback drill.
- [OPEN] Chay backup restore drill, ghi RPO/RTO, staging promotion, image scan, load test, canary deploy va rollback voi release/image digest.
- [OPEN] Chay queue DLQ/replay drill, worker retry/timeout/idempotency va health/readiness/metrics alert verification.
- [EXIT] Tat ca command va artifact co environment, timestamp, commit/image digest, operator va known exception; khong co gate bi bypass.

### P8.4 External integration va AI safety

- [PARTIAL] External connection/map/event/conflict da co workspace ownership, migration backfill, scoped Sapo routes/webhook/dispatcher/reconciliation/AI conflict mutation va local write policy; provider sandbox, rollback va cross-workspace staging evidence con lai.
- [OPEN] Giữ AI sync mutation tools disabled cho den khi P8.4 co isolation, conflict, credential redaction va rollback evidence.
- [EXIT] Hai workspace co the cung dung business key ma khong doc/mutate cheo; provider failure va replay khong tao duplicate mutation.

### P8.5 Pilot va go/no-go

- [OPEN] Chon pilot workspace, seed/data-load rehearsal, owner/on-call, incident rehearsal va support escalation.
- [OPEN] Ghi auth/session, tenant isolation, cost quota, backup/restore, queue DLQ va critical business smoke result.
- [OPEN] Release owner ky quyet dinh GO/NO-GO, rollback ref, backup id, image digest va cac exception duoc phe duyet.
- [EXIT] Chi khi P8.1-P8.5 deu PASS moi chuyen trang thai P8 sang COMPLETE va dong du an.

### P8 execution order

1. Product decision va inventory schema/provider (`P8.1`, `P8.2`).
2. Implement contract/migration tren staging, sau do chay isolation/RLS/restore/load/image/queue drills (`P8.2`, `P8.3`).
3. Hoan tat integration ownership va mo khoa AI sync chi sau khi co evidence (`P8.4`).
4. Pilot, incident rehearsal va go/no-go sign-off (`P8.5`).

Readiness command: `pnpm audit:p8:readiness`. Trong luc dang implement, dung `pnpm audit:p8:repo` de kiem tra repo implementation gate ma khong gia lap staging evidence. `pnpm audit:p8:readiness -- --strict` phai PASS truoc khi dong du an; no se fail neu thieu evidence P8 hoac quyet dinh GO.

## 14. Definition of done

Mot feature chi duoc coi la done khi:

1. Contract/API va UI deu dung du lieu that trong tenant scope.
2. Workspace, branch, permission va ownership policy duoc enforce o backend; UI chi la presentation.
3. Khong co query critical nao thieu workspace/branch scope hoac dung client ID lam authorization.
4. Financial amount dung representation da chot; rounding va reconciliation co test.
5. Loading, empty, error, retry, idempotency va audit state da co.
6. Unit/integration/E2E test phu hop voi rui ro; co test hai workspace voi business key trung nhau.
7. Migration, observability, rollback, backup/restore va docs da cap nhat.
8. Queue, realtime, storage va AI async path co tenant envelope va failure handling neu feature dung chung.
9. Khong co token/secret trong client storage/log/URL.
10. GitNexus impact da duoc chay truoc code edit symbol; detect changes da duoc chay truoc commit.

## 15. Thu tu thuc thi de xuat tu P2

```text
Sprint 0: P2.2 ActorContext, explicit membership/tenant/branch guard, session binding, audit contract
Sprint 1: P2.3 schema ownership classification, expand migration, backfill/quarantine report
Sprint 2: P2.4 scope propagation cho catalog, promotion, settings, payment method va AI records
Sprint 3: P2.4 POS/order/stock/finance scope + P2.5 two-workspace isolation matrix
Sprint 4: X-01 repository boundary + X-02 money representation decision/migration design + X-03 API contract
Sprint 5-6: P3.1 POS/order transaction, idempotency, payment/refund, stock reservation/ledger
Sprint 7: P3.2 inventory/stock extraction, DB-backed search/filter/pagination
Sprint 8: P3.3 reports/finance/settings/HR + P3.4 frontend convergence
Sprint 9: P4 worker/BullMQ/Redis, job envelope, retry/DLQ, storage private boundary
Sprint 10: P4 realtime + P5.1 AI tenant/tool scope
Sprint 11: P5 quotas, conversation lifecycle, mutation safety, WebMCP and AI security tests
Sprint 12: P6 integration/E2E/security/load/observability/CI gates
Sprint 13: P7 onboarding, billing readiness, backup/restore drill, data export/delete
Sprint 14: pilot tenant, staging promotion, incident rehearsal, production go/no-go
```

Day la sequencing estimate, khong phai deadline cam ket. Moi sprint co the chay song song mot phan, nhung chi chuyen gate khi dau ra cua gate truoc da pass. Neu phat hien model/query critical chua co tenant key, quay lai P2.3/P2.4 truoc khi mo rong feature.
