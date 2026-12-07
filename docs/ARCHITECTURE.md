# Petshop Management V2 — System Architecture

> Updated: 2026-12-07 | Monorepo: pnpm 10.33 + Turborepo | Version: `2.6.1`

## 1. System Context & Runtime Topology

```mermaid
flowchart TD
    User["Browser / POS Staff / Admin"] -->|HTTP / SSE / Cookies| Web["apps/web\nNext.js 15 + React 19\nApp Router :3003 local"]
    Web -->|REST JSON /api/* & SSE| Api["apps/api\nNestJS 11 + Express 5\nModular Monolith :3001 local"]

    subgraph SharedPackages["Shared Workspace Packages"]
        PkgAuth["@petshop/auth\nJWT + RBAC Catalog"]
        PkgShared["@petshop/shared\nTypes, Constants, Helpers"]
        PkgConfig["@petshop/config\nEnv & App Config"]
        PkgUi["@petshop/ui\nShared Data-List Primitives"]
        PkgQueue["@petshop/queue\nQueueJobEnvelope + BullMQ/Memory"]
        PkgDb["@petshop/database\nPrisma 6 Client + 111 Migrations"]
    end

    Web --> PkgAuth
    Web --> PkgShared
    Web --> PkgUi
    Api --> PkgAuth
    Api --> PkgShared
    Api --> PkgConfig
    Api --> PkgQueue
    Api --> PkgDb

    Api -->|Prisma SQL| Postgres[("PostgreSQL 16\n:5435 local / :5432 prod")]
    Api -->|BullMQ Enqueue / Cache| Redis[("Redis 7\n:6385 local / :6379 prod")]
    Redis <-->|Consume 7 Job Types| Worker["apps/worker\nBullMQ Consumer\nHealth :3002"]
    Worker --> PkgQueue
    Worker --> PkgDb
    Worker --> Postgres

    Api -->|Local Disk / Google Drive| Storage["Storage Layer\nPublic & Guarded Private Assets"]
    Api -->|OAuth / API Key| AiProviders["External AI Providers\nGemini / OpenAI-Compatible"]
    WebhookGw["Webhook-BullMQ / Sapo / Bank"] -->|HTTP Webhook /api/sapo/gateway/*| Api
```

---

## 2. Bounded Contexts & 30 API Modules

```mermaid
flowchart LR
    subgraph Identity["Identity & Tenant"]
        M1["auth / workspace / roles / settings"]
    end

    subgraph Commerce["Commerce & Finance"]
        M2["crm / customer / pet / orders"]
        M3["combo / pricing / promotions / reports"]
    end

    subgraph Services["Pet Services"]
        M4["grooming / hotel / service-prepayments"]
    end

    subgraph Inventory["Inventory & Assets"]
        M5["inventory / stock / stock-count / equipment / storage"]
    end

    subgraph Workforce["Workforce & HR"]
        M6["staff / shifts / schedule / attendance / leave / payroll"]
    end

    subgraph Platform["Platform & Integrations"]
        M7["ai / queue / realtime / sapo"]
    end

    Identity --> DB[("PostgreSQL 16\nWorkspace-Scoped Schema")]
    Commerce --> DB
    Services --> DB
    Inventory --> DB
    Workforce --> DB
    Platform --> DB
    Platform --> Redis[("Redis 7 / BullMQ")]
```

---

## 3. Multi-Tenant Authentication & Request Perimeter

```mermaid
sequenceDiagram
    actor Staff as Staff Browser (apps/web)
    participant Auth as AuthController / AuthService
    participant Guard as JwtStrategy + RBAC / Workspace Guard
    participant Domain as Domain Service (30 Modules)
    participant DB as PostgreSQL (Prisma)

    Staff->>Auth: POST /api/auth/login (username, password)
    Auth->>DB: Verify user + resolve ACTIVE WorkspaceMembership
    DB-->>Auth: Workspace, Role, Permissions, Authorized Branches
    Auth-->>Staff: Set HttpOnly Access (15m) & Refresh (7d) Cookies

    Staff->>Guard: Request /api/<domain> with Cookies
    Guard->>DB: Re-verify active membership & workspace status
    Guard->>Domain: Forward ActorContext (userId, workspaceId, branchIds, permissions)
    Domain->>DB: Tenant-scoped & Branch-scoped Prisma query
    DB-->>Domain: Scoped rows
    Domain-->>Staff: JSON response (+ x-request-id header)
```

---

## 4. Async Queue (BullMQ) & AI Orchestrator Flow

```mermaid
flowchart TD
    ApiReq["API Request / Scheduler"] -->|Enqueue QueueJobEnvelope| QRuntime{"QUEUE_RUNTIME"}
    QRuntime -->|memory dev fallback| MemQ["In-Memory Queue"]
    QRuntime -->|redis durable| BullQ["Redis 7 + BullMQ"]
    BullQ --> Worker["apps/worker\n7 Job Handlers"]
    Worker --> Jobs["sessionCleanup, uploadCleanup,\nreportExport, lowStockAlert,\npaymentPostprocess, storageOrphanCleanup,\naiRetention"]

    AssistantUI["apps/web Assistant / WebMCP"] -->|SSE Stream| AiOrch["AI Orchestrator\napps/api/src/modules/ai"]
    AiOrch --> Policy["ActorContext + Quota + Encrypted Credential"]
    Policy --> ToolReg["Permission-Aware Domain Tool Registry"]
    ToolReg -->|Read| DomainSvc["Domain Services (No Direct Prisma)"]
    ToolReg -->|Mutation| Confirm["Preview -> User Confirm -> Idempotency + Audit"]
```

---

## 5. Local Development vs Production Port Map

| Service                | Local Isolated (`docker-compose.local.yml`) | Production (`docker-compose.prod.yml`) | Notes                                              |
| ---------------------- | ------------------------------------------- | -------------------------------------- | -------------------------------------------------- |
| Web (`apps/web`)       | `http://localhost:3003`                     | `127.0.0.1:3002 -> 3000`               | Next.js 15 App Router                              |
| API (`apps/api`)       | `http://localhost:3001/api`                 | `127.0.0.1:3003 -> 3001`               | Swagger at `/api/docs` (dev)                       |
| Worker (`apps/worker`) | `http://localhost:3002/ready`               | Internal `:3002`                       | BullMQ durable consumer                            |
| PostgreSQL 16          | `127.0.0.1:5435 -> 5432`                    | Internal `:5432`                       | Dedicated local container `petshop-postgres-local` |
| Redis 7                | `127.0.0.1:6385 -> 6379`                    | Internal `:6379`                       | Dedicated local container `petshop-redis-local`    |
