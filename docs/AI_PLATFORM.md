# Petshop Management V2 - AI Platform

> Updated: 2026-09-20
> Scope: permission-aware AI assistant, provider integration and WebMCP adapter

## 1. Current implementation

```text
apps/web
  assistant UI, chat widget, provider/model selection, run trace
  WebMCP adapter with feature detection and REST/SSE fallback

apps/api/src/modules/ai
  provider adapters, encrypted credentials, OAuth session flow
  definitions, assignments, conversations, runs, traces and mutations
  permission-aware tool registry and SSE chat stream

packages/database/prisma
  AI provider, definition, conversation, run and mutation persistence
packages/shared
  shared AI contracts and validation types
```

Da co:

- Provider registry, capability discovery, fallback va mock provider.
- API key ma hoa o server; OAuth token tach khoi client storage.
- Tool registry co permission, input schema, risk level va bounded result.
- Read tools cho customer, pet, product, inventory, order, finance va infrastructure diagnostics. Sync conflict/event tools are not exposed to AI until their persistence models carry workspace ownership.
- Mutation flow co preview, confirmation, idempotency, snapshot, audit va rollback cho action ho tro.
- SSE stream da co sanitization cho event va tool trace.
- Gemini OAuth core, AI definition/assignment va cost metrics endpoint da co nen tang.
- AI definitions, credentials, assignments, conversations, runs, traces and cost metrics now resolve through the active workspace actor.
- Workspace request-per-minute and daily token limits are enforced before provider invocation; conversation history supports scoped pagination, lookup, rename and archive.
- A server-side daily AI cost ceiling is enforced per workspace (configurable with `AI_DAILY_COST_LIMIT_USD`, default USD 25) before provider invocation and is included in cost metrics.
- AI stream runs now expose a run id, support actor-scoped cancel/resume endpoints, and persist redacted request, response, conversation and tool-trace data.
- The AI retention worker removes old runs and conversations by workspace/system scope; provider endpoints reject insecure and private-network targets by default.
- Advertised provider tools are filtered by the actor permission set and definition allowlist before invocation.
- WebMCP has feature detection, REST fallback, a bounded execution timeout and cleanup-safe timeout handling.

Con thieu hoac can xac nhan bang staging/production test:

- Retention deletion/export policy beyond the scheduled run/conversation cleanup.
- Real provider/OAuth integration tests va authenticated browser E2E.
- Prompt-injection/data-exfiltration corpus and browser WebMCP inspector coverage; core allowlist, SSRF, redaction and cross-tenant regressions are covered by API tests.
- Full SSE reconnect after a dropped browser connection; current contract supports run lookup, cancel and resume.
- WebMCP inspector/Chrome flag coverage va fallback khi browser khong ho tro.
- Workspace-owned external sync models before re-enabling sync conflict read or mutation tools.

## 2. Security boundary

```text
HTTP / Assistant / WebMCP
          |
          v
JwtGuard -> ActorContext
          |  userId, workspaceId, branchIds, permissions
          v
Definition + credential + quota resolver
          |
          v
Tool allowlist + input validation + risk policy
          |
          v
Domain service / read model
          |
          v
Tenant policy + branch scope + sanitized evidence
          |
          v
Provider adapter -> answer, trace and audit
```

Quy tac bat buoc:

1. AI khong truy cap Prisma truc tiep. Tool phai goi domain service hoac read model da co policy.
2. `workspaceId` va branch scope lay tu server-side `ActorContext`; khong tin gia tri model sinh ra.
3. Moi tool khai bao permission, schema input, risk, scope va gioi han ket qua.
4. Mutation phai co user confirmation, idempotency key, actor permission va audit event.
5. Evidence phai duoc gioi han, redact secret/PII khong can thiet va gan voi ket qua.
6. Provider, URL, file va integration phai co allowlist; cam arbitrary fetch va SSRF.
7. Log/trace khong ghi API key, OAuth token, cookie, raw prompt nhay cam hoac full private document.

## 3. Workspace ownership

```text
Workspace
  |-- provider credentials
  |-- AI definitions and assignments
  |-- conversations and messages
  |-- runs and tool traces
  `-- mutation executions and cost records
```

Schema hien tai co mot so `workspaceId` nullable de phuc vu giai doan chuyen tiep. Ke hoach chuan hoa:

- Bind credential, definition, assignment, conversation, run, trace va mutation vao workspace.
- Them branch scope khi tool doc du lieu branch-specific.
- Backfill du lieu cu, sau do doi tenant key sang non-null khi migration gate pass.
- Ap dung cung permission resolver cho API, assistant, WebMCP va worker.
- Co retention, export va delete policy theo workspace; scheduled run/conversation retention is implemented, while export/delete and restore drills remain launch hardening.

## 4. Tool contract

Moi tool la application capability, khong phai ham query tuy y:

```ts
type AiToolDefinition = {
  name: string;
  description: string;
  permission: string;
  riskLevel: 'low' | 'medium' | 'high';
  inputSchema: unknown;
  scope: 'workspace' | 'branch' | 'user';
  handler: (input: unknown, actor: ActorContext) => Promise<AiToolResult>;
};

type AiToolResult = {
  status: 'ok' | 'empty' | 'blocked' | 'error';
  summary: string;
  findings: unknown[];
  evidence?: unknown[];
  recommendedActions?: string[];
  warnings?: string[];
  nextCursor?: string;
};
```

Result phai co summary de model hieu nhanh, evidence de nguoi dung kiem tra va warning khi du lieu khong day du. Tool doc khong duoc tu dong chuyen thanh tool ghi.

## 5. WebMCP position

WebMCP la adapter tren giao dien, khong phai security boundary moi va khong thay the API:

- Chi expose tool read-first da co permission va tenant scope.
- Khong dua credential vao browser storage hoac tool payload.
- Write action phai quay ve confirmation flow cua app.
- Co feature detection, timeout, reconnect va REST/SSE fallback.
- Test bang authenticated browser flow; khong danh gia thanh cong chi dua tren viec tool da dang ky.

## 6. Delivery roadmap

| Stage                  | Outcome                                                      | Gate                                  |
| ---------------------- | ------------------------------------------------------------ | ------------------------------------- |
| A0 Contract            | ActorContext, tool schema, evidence, error va trace contract | API/AI dung mot permission resolver   |
| A1 Tenant-safe runtime | Workspace/branch binding, quota, retention, redaction        | Cross-tenant va permission tests pass |
| A2 Assistant UX        | History, resume/cancel, empty/error/loading, citations       | Authenticated E2E pass                |
| A3 Safe actions        | Preview, confirmation, idempotency, audit, rollback          | Khong execute khi thieu gate          |
| A4 Provider/OAuth      | Capability matrix, retry/fallback, OAuth expiry/revoke       | Mock va real adapter tests pass       |
| A5 Operations          | Cost, latency, quality, abuse metrics va alerts              | On-call va rollback runbook pass      |

## 7. Definition of done

- AI tra loi trong dung workspace/branch va co evidence tu domain service.
- Tool khong lam ro secret, du lieu tenant khac hoac private file khong du quyen.
- Mutation co preview, confirmation, idempotency, audit va kha nang rollback phu hop.
- Quota/cost/rate limit enforce server-side va co metrics theo workspace.
- Provider failure co fallback/error state minh bach; khong retry vo han.
- Prompt injection, SSRF, IDOR, cross-tenant va secret redaction co test regression.
- WebMCP khong lam mat chuc nang khi browser khong ho tro.
