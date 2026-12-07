# Petshop Management V2 - System Overview

> Current review: 2026-09-22
> Repository package version: `2.6.1` (working tree may contain unreleased AI changes)

## 1. Muc tieu san pham

Petshop Management V2 la he thong SaaS quan ly van hanh cua hang/chuoi cua hang cham soc thu cung. Nhan vien thao tac tren web app; backend xu ly nghiep vu, phan quyen va audit; AI ho tro doc hieu du lieu trong dung tenant/branch ma nguoi dung duoc phep truy cap.

Muc tieu kien truc:

- Mot codebase modular monolith de phat trien nhanh va de test.
- Tenant isolation ro rang truoc khi mo rong thanh SaaS multi-organization.
- Domain service la boundary chung cho UI, API, job va AI tool.
- Async job, realtime, file storage va observability co contract rieng.
- Khong de AI truy cap Prisma truc tiep hoac tu vuot RBAC.

## 2. Kien truc dang chay

```text
Browser
  |
  v
apps/web - Next.js 15, React 19, App Router
  |  REST/Axios, cookie auth, TanStack Query, Zustand
  v
apps/api - NestJS 11 modular monolith
  |-- auth, RBAC, branch scope, validation, Swagger, Helmet, throttling
  |-- customer, pet, grooming, hotel, orders/POS
  |-- inventory, stock, stock-count, pricing, reports, settings
  |-- staff, roles, shifts, schedule, attendance, leave, payroll
  |-- equipment, promotions, storage, Sapo integration, AI
  |
  |--> packages/database - Prisma client + PostgreSQL 16
  |--> packages/shared - shared types, constants, domain helpers
  |--> packages/auth - JWT/RBAC and permission catalog
  |--> packages/ui - shared data-list primitives (partially converged)
  |--> packages/config - shared configuration helpers
  |--> packages/queue - typed job contract + memory/BullMQ runtimes
  |
  |--> Redis 7 - durable BullMQ backend when QUEUE_RUNTIME=redis
  |--> apps/worker - separate BullMQ consumer process
  |--> local/private storage or Google Drive adapter
  |
  +--> AI Orchestrator
       |-- provider/credential/definition/assignment resolver
       |-- permission-aware tool registry
       |-- SSE chat stream, conversation, run, trace, cost records
       |-- preview/confirm/idempotency/audit for mutations
```

## 3. Cau truc source hien tai

```text
Petshop_Management_V2/
|-- apps/
|   |-- web/
|   |   |-- src/app/(auth)/login
|   |   |-- src/app/(dashboard)/
|   |   |   |-- dashboard, pos, orders
|   |   |   |-- customers, pets, grooming, hotel
|   |   |   |-- products, inventory, finance, reports
|   |   |   |-- staff, attendance, leave, payroll, schedule
|   |   |   |-- equipment, promotions, rewards, settings
|   |   |   |-- assistant, admin/diagnostics
|   |   |-- src/lib/api/             # domain API clients
|   |   |-- src/lib/webmcp/          # WebMCP adapter/fallback boundary
|   |   |-- src/components/          # shared UI and AI widget
|   |   |-- src/hooks, src/stores, src/mocks
|   |   `-- next.config.ts
|   `-- api/
|       |-- src/common/              # guards, policies, security, utils
|       |-- src/modules/             # bounded business modules
|       |-- test/                    # API E2E
|       `-- src/main.ts
|-- packages/
|   |-- database/prisma/             # schema, migrations, seed
|   |-- shared/src/                  # cross-app contracts and AI types
|   |-- auth/src/                    # JWT, permission catalog, policy helpers
|   |-- ui/src/                      # reusable data-list primitives
|   |-- queue/src/                   # queue contracts and memory/BullMQ runtimes
|   `-- config/src/                  # shared configuration helpers
|-- deploy/, Dockerfile, docker-compose*.yml
|-- tests/e2e/                       # Playwright smoke and AI tests
`-- docs/
```

### 3.1 Bounded-context map

| Context             | API modules                                                            | Web surfaces                                               |
| ------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| Identity and tenant | `auth`, `workspace`, `roles`, `settings`                               | `settings`, `admin`                                        |
| Commerce            | `crm`, `customer`, `pet`, `orders`, `pricing`, `promotions`, `reports` | `customers`, `pets`, `pos`, `orders`, `finance`, `reports` |
| Services            | `grooming`, `hotel`, `service-prepayments`                             | `grooming`, `hotel`, `products`                            |
| Inventory           | `inventory`, `stock`, `stock-count`, `equipment`, `storage`            | `inventory`, `products`, `equipment`                       |
| Workforce           | `staff`, `attendance`, `leave`, `payroll`, `schedule`, `shifts`        | `staff`, `attendance`, `leave`, `payroll`, `schedule`      |
| Platform            | `ai`, `queue`, `realtime`, `sapo`                                      | `assistant`, shared realtime and diagnostics               |

## 4. Trang thai theo lop

| Lop          | Da co                                                                                                                        | Khoang trong can xu ly                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Web app      | App Router, dashboard domains, POS, settings, AI assistant, domain API clients                                               | Chuan hoa workspace lon, loading/error/accessibility, tenant onboarding UI                             |
| API          | Modular NestJS, REST, Swagger, cookie auth, RBAC, branch scope                                                               | Tenant context, policy/repository boundary, consistent response/error contract                         |
| Database     | PostgreSQL + Prisma migrations, branch-scoped data, AI audit data, workspace/membership migration                            | Tenant key on branchless owned records and RLS                                                         |
| Auth         | JWT access/refresh cookies, Google OAuth, refresh token records, workspace-aware claims, shared permission policy            | Platform/workspace/branch role hierarchy, explicit tenant guard and complete domain policy propagation |
| Frontend     | Next.js 15/React 19, domain pages, API clients, shared UI mot phan                                                           | Chuan hoa workspace lon, tenant switcher, error/loading contract                                       |
| Queue        | Typed envelope, in-memory fallback, BullMQ runtime, worker use-cases, retry/backoff, timeout, DLQ and replay/status API      | External alert delivery and report artifact persistence remain domain-specific                         |
| Realtime     | Payment intent SSE plus authenticated workspace event stream with replay and branch filters                                  | Add domain publishers as grooming/hotel/stock UI workflows need them                                   |
| Storage      | Workspace-owned public/private assets, guarded private delivery, Google Drive provider and worker retention cleanup          | Object-storage adapter/signed URLs for staging/prod hardening                                          |
| AI           | Providers, encrypted credentials, Gemini OAuth core, tool registry, SSE, runs/traces, assistant UI, dedicated AI permissions | Full tenant isolation, quotas/cost policy, prompt-injection tests, more safe tools                     |
| Delivery     | Docker Compose, deploy script, CI lint/type-check/API test/build                                                             | E2E in CI, migration gate, image scanning, metrics/alerts, worker deployment                           |
| SaaS billing | Chua co plan/subscription/usage enforcement                                                                                  | Lam sau tenant foundation                                                                              |

## 5. Kien truc SaaS dich

### 5.1 Tenant model

Dung shared PostgreSQL schema voi `workspaceId` la chien luoc mac dinh cho giai doan SaaS dau tien. Moi tenant la mot `Workspace`/`Organization`; `Branch` thuoc mot tenant; `User` tham gia tenant qua `WorkspaceMembership`; membership co role va branch assignments.

```text
Platform
  |-- Plan / Feature / Usage policy
  `-- Workspace (tenant)
      |-- Subscription / billing state
      |-- WorkspaceMembership (user, role, status)
      |-- Branch (operational scope)
      |-- domain records (customer, pet, order, stock, ...)
      |-- audit events / outbox events
      `-- AI definitions, credentials, assignments, quotas
```

Quy tac bat buoc:

1. Request phai co `userId`, `workspaceId`, va branch scope sau khi auth.
2. Query/write phai filter tenant truoc branch; khong cho phep client tu chon tenant tuy y.
3. Platform admin va tenant admin la hai cap quyen khac nhau.
4. AI tool nhan cung `ActorContext` voi API, khong tao mot duong quyen rieng.
5. PostgreSQL RLS la lop phong thu thu hai sau application policy; bat sau khi migration/backfill tenant key hoan tat.

### 5.4 Runtime map da trien khai P1

```text
Login / Google / Refresh
  -> AuthService.resolveWorkspaceContext(userId, requestedWorkspaceId?)
  -> ACTIVE WorkspaceMembership
  -> Workspace.branches + membership Role fallback
  -> JWT { userId, workspaceId, role, permissions, branchId, authorizedBranchIds }
  -> JwtStrategy re-check membership on every request
  -> Branch scope helpers enforce branch IDs inside active workspace
  -> Branch settings, Staff/Customer/Order/Pet paths apply workspace-aware branch perimeter
```

P1 hien tai la isolation perimeter theo branch va membership. `Product`, `Service`, `Promotion`, `Supplier`, settings, finance config va phan lon AI/domain records van can tenant key truc tiep truoc khi coi la full isolation. Khong goi P1 done toan he thong cho den khi cac model nay co migration, query filter va integration test cross-tenant.

### 5.2 Service boundary

```text
HTTP / WebMCP / AI / Worker
          |
          v
Application use case + ActorContext
          |
          v
Domain policy + validation + transaction
          |
          v
Repository / adapter
          |
          +--> PostgreSQL
          +--> Redis/BullMQ
          +--> Object storage
          `--> External provider
```

Khong chuyen sang microservices o giai doan nay. Chi tach `apps/worker` thanh process rieng khi job runtime da co contract va can scale doc lap. API van la modular monolith cho den khi co bottleneck do luong truy cap hoac ownership ro rang.

### 5.3 AI la platform capability

```text
User in workspace
  -> Assistant UI or WebMCP adapter
  -> AI API + conversation context
  -> tenant/branch/RBAC resolver
  -> definition + credential + quota resolver
  -> provider adapter
  -> allowed domain tools
  -> sanitized evidence + answer + trace/audit/cost
```

AI chi duoc doc du lieu qua read model/domain service. Mutation phai co preview, confirmation, idempotency key, actor permission, snapshot va audit. WebMCP la adapter tuy chon; app phai hoat dong binh thuong khi Chrome khong ho tro WebMCP.

## 6. Nguyen tac cong nghe

- Giu Next.js 15 App Router, React 19, NestJS 11, Prisma 6, PostgreSQL 16, Redis 7, pnpm/Turborepo trong dot chuan hoa hien tai.
- Dung Zod/class-validator cho boundary validation; shared contract khong thay the server authorization.
- Dung TanStack Query cho server state, Zustand cho local UI state; khong dua domain data vao global store neu khong can.
- Dung BullMQ cho job durable; khong coi in-memory queue la production runtime.
- Dung SSE cho chat/long-running stream; dung WebSocket cho event fan-out can reconnect. Moi channel phai co auth va tenant scope.
- Dung object storage adapter thay vi de business code phu thuoc local filesystem.
- Moi migration schema phai co backfill, rollback strategy va tenant isolation test.

## 7. Tai lieu lien quan

- `implementation-master-plan.md`: thu tu va gate trien khai.
- `AI_PLATFORM.md`: contract va security cua AI/WebMCP.
- `release-runbook.md`: cach verify va release.

## 8. Nguyen tac don dep va cap nhat

- Chi giu package co consumer runtime, build target hoac contract duoc test. Package khong co consumer phai duoc ghi nhan va loai bo trong cung thay doi.
- `apps/web/src/lib/api/` la transport boundary hien tai; khong tao them client package song song neu chua co use case ro rang.
- `packages/database/prisma/schema.prisma`, route files, module registration va package manifests la source of truth; khong duy tri snapshot cau truc thu cong.
- Output local nhu `node_modules`, `.next`, `.turbo`, `.runtime-logs`, coverage va backup khong thuoc source tree can review.
- Moi thay doi domain phai chay `pnpm audit:p0`, type-check, lint va test lien quan; thay doi schema phai chay them database validation.
