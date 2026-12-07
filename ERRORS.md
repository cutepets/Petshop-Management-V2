# Lịch sử & Kinh nghiệm Xử lý Lỗi (ERRORS.md)

Đây là tài liệu ghi nhận các lỗi quan trọng gặp phải trong quá trình phát triển để tránh lặp lại trong tương lai.

## Lỗi 1: Prisma Client Typing Mismatch trong NX Monorepo

**Hiện tượng:**
Sau khi sửa đổi `schema.prisma` và thêm bảng mới (ví dụ: `Role`) hoặc field liên kết mới, chạy lệnh sinh mã (`prisma generate`). Tuy nhiên, TypeScript (đặc biệt là VS Code hoặc `tsc`) liên tục báo lỗi các thuộc tính/hàm mới không tồn tại trên `PrismaClient` (ví dụ: `Property 'isSystem' does not exist on type...`).
Ngoài ra, đôi khi lệnh sinh mã npm script như `db:generate` ở packages database không được cấu hình trong Turborepo/Nx nên không tự động copy type mới.

**Nguyên nhân:**

- File API (`apps/api/...`) dùng `@petshop/database` package. Các package dạng workspace đôi khi giữ bản cache `.d.ts` hoặc yêu cầu phải restart TS Server/chạy lại compiler để Typescript bắt kịp.
- Trong quá trình phát triển đôi khi TS Server lock cache `node_modules/.prisma/client`.

**Cách giải quyết nhanh (Bypass) cho Development:**
Khi gặp trường hợp thay vì bị block quá lâu vào quá trình rebuild/restart TS trong CI hoặc IDE, có thể thực hiện ép kiểu `(this.db.user as any)` hoặc `(this.db.role as any)` trước khi gọi DB trong code NestJS nếu đang cần test khẩn cấp.
Về dài hạn, nên có setup `build` command hoàn chỉnh ở `@petshop/database`, cập nhật Prisma generation output (custom output path) và restart TypeScript Language Server sau mỗi lần `db push`.

## Lỗi 2: Thuộc tính `legacyRole` trên object được ánh xạ

**Hiện tượng:**
`Object literal may only specify known properties, and 'legacyRole' does not exist in type 'UserSelect<DefaultArgs>'.`

**Nguyên nhân:**
Khi di chuyển từ enum cứng sang Database table cho Role, Prisma Model `User` bị mất một property (ví dụ được rename thành `legacyRole` hoặc xóa đi). Tuy nhiên, các service cũ (`auth.service.ts`, `staff.service.ts`) vẫn fetch `legacyRole`.

**Cách sửa:**
Xóa các select `legacyRole: true` ở tất cả các query và thay thế bằng `role: { select: { code: true, permissions: true } }` thông qua relation `roleId`.

## [2026-04-03 22:20] - Mất dữ liệu phân trang (meta) và Component parse sai

- **Type**: Logic
- **Severity**: High
- **File**: `apps/web/src/lib/api/pet.api.ts`
- **Agent**: frontend-specialist
- **Root Cause**: Backend trả về `{ success: true, data: Pet[], meta: {...} }`. Tuy nhiên trong API SDK frontend, dev dùng `return res.data.data` khiến hàm ném bỏ object meta. UI component (`pet-list.tsx`) config React Query expecting `{ data, meta }` nhưng lại nhận về array `Pet[]` dẫn đến render trống.
- **Error Message**: (Không throw error log) UI báo "Không tìm thấy thú cưng nào" trong khi API Network load thành công.
- **Fix Applied**: Sửa file `pet.api.ts` từ `return res.data.data` thành `return res.data` để giữ nguyên toàn bộ payload.
- **Prevention**: Khi dùng pattern Data Wrapper của NestJS/Axios (ApiResponse), đừng return quá sâu nếu UI Components đang cần dùng common metadata.
- **Status**: Fixed

## [2026-09-16] - Swagger bootstrap skipped in local dev

- **Type**: Baseline / Integration
- **Severity**: High
- **Reproduce**: `pnpm dev:api`, then `curl.exe -i http://localhost:3001/api/docs`
- **Observed**: HTTP `404` (`Cannot GET /api/docs`).
- **Root Cause**: The root `pnpm.overrides` forced `path-to-regexp@8.4.2` for every workspace package, while `@nestjs/swagger@8.1.1` requires its own `path-to-regexp@3.3.0` API while exploring routes. Bootstrap caught the error and skipped Swagger setup.
- **Impact**: Swagger UI/OpenAPI is unavailable locally; API and business routes still start.
- **Fix Applied**: Removed the global `path-to-regexp` override. pnpm now resolves `path-to-regexp@3.3.0` for `@nestjs/swagger` and keeps `8.4.2` for Nest/Express. Reinstalled dependencies and rebuilt the API.
- **Verification**: `GET /api/docs` returns `200 text/html`; `GET /api/docs-json` returns `200`.
- **Status**: Fixed in Context 00.

## [2026-04-03 22:20] - Cấu hình Axios bị sai prefix (Lỗi 404 Not Found)

- **Type**: Integration
- **Severity**: High
- **File**: `apps/web/src/lib/api/inventory.api.ts`
- **Agent**: frontend-specialist
- **Root Cause**: Thay vì dùng chung instance Axios (`@/lib/api`), dev tạo một instance `axios.create` độc lập. Instance này không được config suffix `/api` như base URL, khiến request frontend gửi vào `http://localhost:3001/inventory/products` thay vì đúng tuyến `/api/inventory/products`.
- **Error Message**:

  ```json
  {"message":"Cannot GET /inventory/products","error":"Not Found","statusCode":404}
  ```
- **Fix Applied**: Xóa `axios.create` tự build ở đầu file sửa thành `import { api } from '@/lib/api'`.
- **Prevention**: Tuyệt đối không tự cấu hình Axios Client độc lập. Luôn dùng Core HttpClient trong hệ thống để tự động tích hợp Authentication Token + URL prefix.
- **Status**: Fixed

## [2026-04-15 22:38] - Conflict giữa Next.js Router và `window.history.pushState` gây reset state (Lỗi Vòng lặp)

- **Type**: Frontend / State Management
- **Severity**: High
- **File**: `apps/web/src/app/(dashboard)/finance/_components/finance-workspace.tsx`
- **Agent**: frontend-specialist
- **Root Cause**: Component sử dụng Next.js `useSearchParams()` để render. Tuy nhiên, Next.js tự động lắng nghe `history.pushState`. Khi mở Modal bằng `window.history.pushState(null, '', newUrl)`, Next.js xem đó là 1 URL change, trigger việc cập nhật, làm component unmount/remount hoặc re-render liên tục. Lúc này, URL thiếu các searchParams của bộ lọc khiến toàn bộ filter trong component bị reset về mặc định theo Effect khởi tạo.
- **Error Message**: (Không throw error) Các bộ lọc (search, tab, date, v.v.) tự động mất giá trị, giao diện bị loading lại (bouncing) và reset state mỗi khi đóng/mở voucher. Tình trạng "đang lọc đơn" tự nhiên tắt modal là mất hết bộ lọc trước đó.
- **Fix Applied**: Loại bỏ toàn bộ sự phụ thuộc vào Next.js Routing (`useSearchParams`, `useRouter`, `router.replace`) trong luồng quản lý filter.
  1. Thay vì đọc `searchParams.get()`, dùng một hàm helper thuần `new URLSearchParams(window.location.search).get()` dạng lazy init (`useState(() => value)`). Đảm bảo state chỉ đọc URL đúng 1 lần khi Load / Mount trang, không react với popstate/pushState tự do.
  2. Gỡ bỏ hoàn toàn `useEffect` đồng bộ URL sang Local State (URL → State).
  3. Chỉ dùng `window.history.pushState` và `replaceState` để thay đổi URL (State → URL) một chiều, không dội ngược lại UI State. Đảm bảo Local State tách bạch với Next.js router.
- **Prevention**: Khi làm tính năng mở Modal giữ nguyên context bên dưới (Local State Routing Mode), KHÔNG dùng chung context của Next.js Router (`Link`, `useSearchParams`, `router.push`). Chuyển URL bằng `window.history.pushState` và quản lý visibility modal bằng thuần Local State.
- **Status**: Fixed

## [2026-09-19] - Refresh token collision at persistence

- **Type**: Authentication / Database
- **Severity**: High
- **Log**: `Unique constraint failed on the fields: (token)` from `refreshToken.create`.
- **Root Cause**: Refresh JWT claims could be identical for concurrent session issuance/rotation, while the database stores a globally unique token hash.
- **Fix Applied**: Add a random `jti` to each refresh JWT and retry up to three times only for Prisma `P2002` on the `token` field. Access/session claims remain workspace-bound.
- **Verification**: `auth.service.spec.ts` regression test, full API suite `95 suites / 440 tests`, API e2e `3 suites / 17 tests`.
- **Status**: Fixed

## [2026-09-19] - AI provider returned no message content was logged as unhandled 500

- **Type**: AI integration / Error handling
- **Severity**: Medium
- **Log**: `AI provider returned no message content` from an upstream response with neither text nor tool calls.
- **Root Cause**: `AiProviderError` was intentionally raised by the provider adapter but the global filter treated every non-HTTP error as an internal server error.
- **Fix Applied**: Map `AiProviderError` to HTTP `502 Bad Gateway`, log a warning with the error code, and preserve the sanitized provider message. The provider API key is not included.
- **Verification**: Added global filter regression test; AI service/provider tests pass.
- **Status**: Fixed

## [2026-09-19] - Tenant scope migration blocked by development drift

- **Type**: Database / Development workflow
- **Severity**: Medium
- **Observed**: `migrate dev` requested a reset because an old `stored_asset_references` index differed from migration history and a previously applied migration had changed.
- **Decision**: The database contains demo data only, so it was reset with explicit user authorization. The baseline 94 migrations and seed completed successfully; subsequent webhook and AI scope migrations brought the current database to 96 migrations.
- **Prevention**: Run `pnpm db:status`, `pnpm db:validate`, and `pnpm audit:tenant-scope -- --strict` before promoting a migration. Do not reset staging/production; take a backup and reconcile drift through a controlled migration.
- **Status**: Resolved for development database; production procedure remains required. Use `pnpm db:migrate:prod` for existing migrations in non-interactive environments.

## [2026-09-19] - Tenant boundary gaps found in export, backup and payment webhook paths

- **Type**: Security / Tenant isolation
- **Severity**: High
- **Observed**: CRM Excel queries, backup registry, and bank webhook records had paths that could read or write outside the active workspace even though the main controllers used membership guards.
- **Root Cause**: Customer/Pet still use branch ownership, while export/import, backup dataset definitions, and webhook inbox records had not consistently received branch/workspace predicates.
- **Fix Applied**: CRM export/import now scopes by authorized workspace branches; backup archives carry workspace identity and reject unsupported unscoped datasets; restore rejects a different workspace; `BankTransaction` and `PaymentWebhookEvent` now have workspace keys; verified DB webhook secrets propagate workspace scope into matching, listing, update and delete operations. AI default definitions are backfilled to the default workspace and future bootstrap keeps that scope.
- **Verification**: Migration status is up to date at 96 migrations; strict tenant audit has `dataIssues=0`; tenant isolation matrix passes; full API tests pass at `95 suites / 440 tests`; API e2e passes at `3 suites / 17 tests`; forced monorepo build passes.
- **Remaining**: Full API two-user matrix, all backup registry dataset mappings, RLS pilot, and customer/pet first-class non-null workspace contract remain open P2/P3 gates.

## [2026-09-19] - Runtime log recheck after fixes

- **Type**: Observability / Verification
- **Severity**: Low
- **Observed**: `.tmp-api-*.log` still contains the historical refresh-token collision and AI no-content stack traces from 18-19/09.
- **Interpretation**: These files are retained historical development logs, not new failures. The current test run emits only the expected AI provider warning (`502` mapping), Sapo signature warning from a negative test, and queue debug messages.
- **Action**: Keep historical logs for traceability; rotate or archive them before production log review instead of treating old lines as a current regression.
- **Status**: Current verification clean; historical artifacts retained

## [2026-09-19] - P2/P3 tenant closure verification

- **Type**: Security / Tenant isolation
- **Severity**: Medium
- **Observed**: Final scope review found missing workspace propagation in report branch-backed queries and stock bulk mutation endpoints.
- **Fix Applied**: Reports now add workspace relation predicates to order/receipt/transaction/payment-method paths; stock bulk inventory/supplier mutations receive actor context; receipt create/update validates supplier, product and branch ownership; return idempotency replay is covered by a regression test.
- **Verification**: API type-check pass; reports 11/11; finance application 7/7; return 5/5; stock regression pass; tenant audit strict and isolation matrix pass.
- **Status**: Fixed for the P2/P3 critical path.

## [2026-09-19] - Current residual launch risks

- **X-02 monetary representation**: multiple monetary Prisma fields remain `Float`; do not promote finance/POS to production until the Decimal or integer-minor-unit migration and reconciliation pass.
- **RLS production policies**: the connection-pool pilot passes transaction-local context and reset checks, but global policies are intentionally not enabled until every production query path sets context and staging rollback is rehearsed.
- **Frontend query keys**: workspace switching clears the React Query cache and prevents stale tenant reuse; migrating all existing query keys to explicit workspace/branch tuples remains X-03 hardening.
- **Log interpretation**: `.tmp-api-*.log` still contains pre-fix refresh collision and AI provider stack traces. They are historical artifacts; current verification has no new equivalent failure.

## [2026-09-19] - P2/P3 final verification

- **Verification**: current database has 99 migrations and is clean; strict tenant audit, tenant isolation matrix and RLS connection-pool pilot pass; API tests pass at `95 suites / 443 tests`; API e2e passes at `3 suites / 17 tests`; root type-check, lint and build pass.
- **Browser smoke**: `6 passed` with API + web running. Playwright uses one worker and the fixture reuses one authenticated demo session, so `/api/auth/login` keeps its intentional five-per-minute throttle without test-level `429` failures.
- **Harness fix**: `tests/e2e/fixtures.ts` now synchronizes login navigation, dismisses the expected default-password prompt and reuses session cookies for the remaining browser scenarios.
- **Status**: P2/P3 critical path closed for demo/staging foundation; X-02, production RLS rollout, full query-key migration and authenticated E2E CI wiring remain launch hardening.

## [2026-09-19] - P4 production compose network drift

- **Type**: Runtime / Docker Compose
- **Severity**: High during verification
- **Observed**: `petshop_api` restarted with Prisma `P1001` because the API container from `docker-compose.prod.yml` was isolated from Postgres/Redis containers left on the network created by `docker-compose.yml`.
- **Root Cause**: The same explicit container names were reused by two compose configurations with different network definitions; the running API image was also an old image that did not include the current migration set.
- **Fix Applied**: Recreated the production Postgres/Redis/API/worker stack with `docker compose -f docker-compose.prod.yml up -d --build api` and worker startup. The rebuilt API now uses `petshop-net`, health returns `200`, worker readiness returns `status: ready`, and the in-container Prisma status reports `101 migrations` up to date.
- **Note**: Production compose intentionally does not publish Postgres port `5432` to the host. Run Prisma migration checks inside the API/container network; a host-local `pnpm db:status` against `localhost:5432` is expected to fail when only the production compose stack is running.
- **Status**: Resolved

## [2026-09-19] - P5 AI sync capability boundary

- **Type**: Security / AI tenant isolation
- **Severity**: High before fix
- **Observed**: Legacy Sapo sync conflict/event tables do not carry `workspaceId`, while AI registry handlers could list or mutate those records.
- **Fix Applied**: Removed sync conflict/event read tools and sync mutation/rollback tools from the AI registry, default definitions and WebMCP. AI diagnostics now reports infrastructure-only findings and does not read global synchronization records.
- **Verification**: AI suite `11 suites / 63 tests`, full API suite `95 suites / 446 tests`; workspace quota/conversation tests pass, including the no-definition fallback quota. Re-enable these capabilities only after external sync persistence is workspace-owned and migration/backfill is verified.
- **Status**: Contained; P5.3 integration modeling remains open

## [2026-09-19] - Hidden api-client Docker build error

- **Type**: Build / Docker
- **Severity**: Medium
- **Observed**: Production web image build logged `TS2580: Cannot find name 'process'` in `packages/api-client`; Dockerfile used `|| true` for that package step, so the image still completed.
- **Fix Applied**: At the time, `@types/node` was added to the package and the workspace lockfile was updated. On 2026-09-22, the package was removed because it had no runtime consumer; the active transport boundary is now `apps/web/src/lib/api/`.
- **Verification**: The historical package build/type-check passed at the time; rebuilt production API/web images completed without this error. The current compose logs are clean for `error`, `fatal`, `P1001`, `ECONNREFUSED`, `Unhandled` and `ERR_PNPM`; no replacement package build is required after removal.
- **Status**: Fixed

## [2026-09-19] - Local Next build API connection warnings

- **Type**: Build / Development environment
- **Severity**: Low
- **Observed**: `pnpm build` can print `ECONNREFUSED` during Next static generation when `.env.local` points `NEXT_PUBLIC_API_URL` at `localhost:3001` and no local API is running; the build still exits successfully.
- **Interpretation**: This is a local environment warning, not a production runtime failure. The production Docker build uses the internal API URL and completed without the warning.
- **Status**: Documented; local API or an explicit build API URL is required for warning-free local prerendering

## [2026-09-20] - Development artifact cleanup

- **Type**: Repository hygiene
- **Observed**: Historical `.tmp-*` API/web logs, local screenshots, test reports, cache output and old baseline/report folders were present in the workspace.
- **Action**: Removed generated local artifacts and placeholder package build output. Kept `.backups` because it contains recoverable snapshots.
- **Status**: Cleaned; historical incidents remain documented above and are not treated as current runtime failures.

## [2026-09-20] - Workspace status guard compatibility

- **Type**: E2E / Auth boundary
- **Observed**: The first API E2E rerun returned `401` for AI and tenant routes after the workspace deletion guard was added because the test-only actor payload omitted the new `workspaceStatus` field.
- **Fix Applied**: The guard rejects an explicitly non-active workspace while accepting legacy payloads without the optional field; real JWT validation hydrates the status from the database.
- **Verification**: API E2E `3 suites / 18 tests` and guard regression tests pass.
- **Status**: Fixed

## [2026-09-20] - Local compose image drift after source completion

- **Type**: Runtime / Deployment verification
- **Observed**: Existing `petshop_api` container is healthy, but `/api/health/ready` and `/api/health/metrics` return `404` because the running image predates the current health controller. PostgreSQL is healthy inside compose but is not published to host `localhost:5432`.
- **Action**: Did not restart or rebuild the running stack during repository cleanup. Rebuild `api`, `worker` and `web` from the current source before staging verification; run database gates inside the compose network or publish a controlled verification port.
- **Status**: Environment drift documented; source/build gates pass.
