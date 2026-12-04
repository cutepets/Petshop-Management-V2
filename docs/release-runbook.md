# Petshop Management V2 - Release Runbook

> Updated: 2026-09-19
> Applies to: `apps/web`, `apps/api`, PostgreSQL, Redis and the planned worker process

## 1. Local setup

```powershell
Set-Location C:\Dev2\projects\Petshop-Management-V2
pnpm install
pnpm infra:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Verify:

- Web: `http://localhost:3000`
- API: `http://localhost:3001`
- Swagger: `http://localhost:3001/api/docs`
- PostgreSQL and Redis are reachable from the API.
- Login, branch scope and one critical POS/order flow work before starting feature work.

## 2. Quality gates

Run from the repository root:

```powershell
pnpm quality:check
pnpm test:e2e -- --workers=1
pnpm audit:tenant-scope -- --strict --json
pnpm test:tenant-isolation
pnpm test:rls-pilot
```

`quality:check` da bao gom P0/P6/P7 audit, schema validation, lint, type-check, API test, authenticated API E2E, build, generated-artifact audit, high-confidence secret audit, version check, UTF-8 check va diff check. Cac command rieng ben tren giup khoanh vung loi khi debug.

For a migration change, also run:

```powershell
pnpm db:validate
pnpm db:status
```

The workspace foundation migration (`20260919090000_add_workspaces_and_memberships`) creates the default workspace, backfills existing branches and creates active memberships for existing users. The current demo database is at 99 applied migrations, including workspace-owned catalog/customer/pet contracts and order-return idempotency. Use `pnpm db:migrate:prod` for a deployment database; use `pnpm db:migrate` only for local migration authoring after checking migration drift.

The current CI runs install, P0/P6/P7 audits, lint, type-check, API tests, authenticated API E2E, build, dependency/generated-artifact/secret audits and UTF-8 checks. Tenant audit, isolation matrix, RLS connection-pool pilot and authenticated browser smoke are local/release gates. The browser smoke suite runs with one worker and reuses the authenticated demo session so the API login throttle remains effective without causing test-level `429` failures. Run `pnpm audit:p8:readiness` before staging; production RLS policy rollout, migration rollback drill, worker DLQ, billing and pilot sign-off remain P8 launch work described in section 13 of `implementation-master-plan.md`.

## 3. Staging smoke test

### Identity and scope

- Login, refresh, logout and Google OAuth callback.
- A user without membership cannot access the workspace.
- Branch switching changes only permitted records.
- Two test workspaces cannot read or mutate each other's data; `pnpm test:tenant-isolation` and `pnpm audit:tenant-scope -- --strict` pass.

### Core operations

- Customer and pet create/search/update.
- POS order, payment, cancellation and return/refund.
- Grooming booking/status and hotel booking/status.
- Product, stock receipt, stock return, supplier and stock count.
- Finance/report overview and export.
- Staff, attendance, leave, payroll and settings permissions.
- Private upload/download and backup/restore smoke flow.

### AI and integrations

- Assistant read-only query returns bounded evidence in the current workspace.
- Tool list reflects user permission and branch scope.
- Mutation shows preview and requires confirmation; audit is visible to an authorized user.
- Provider failure shows a bounded error/fallback; credentials do not appear in logs or browser storage.
- Sapo/Google Drive flows are tested with staging credentials and rollback instructions.

Record environment, commit/release ref, migration result, test user and known exceptions with the release.

## 4. Current production deployment

The current deployment path is Docker Compose with `postgres`, `redis`, `api`, `worker` and `web`. Production sets `QUEUE_RUNTIME=redis`, so the API produces durable BullMQ jobs and the worker consumes them. Development keeps the in-memory fallback unless `QUEUE_RUNTIME=redis` is explicitly enabled.

Before deploy:

1. Confirm the release ref and clean image build.
2. Take a database backup and verify the backup can be read.
3. Validate production environment variables, cookie domain, CORS, OAuth callback URLs, storage paths and encryption keys.
4. Confirm enough disk space and a rollback ref.
5. Complete staging smoke tests.

Deploy from the server checkout:

```bash
./deploy/deploy.sh <release-ref>
```

After deploy:

- Check API and web health endpoints and container status.
- Check migration output and API logs for startup errors.
- Check Redis connectivity, worker container status and queue diagnostics.
- Run the staging smoke subset against production with a test account.
- Verify login, order creation, inventory read, report read, private file access and AI read-only flow.
- Record release ref, migration, backup id, smoke result and operator.

## 5. Rollback

Rollback is allowed only after preserving logs and the failed release information:

1. Stop new deploy activity and identify whether the issue is app, migration, data or infrastructure related.
2. If the schema is backward compatible, redeploy the previous image/ref.
3. If a migration is incompatible, follow its documented rollback or expand-contract recovery procedure; never delete production data with an ad hoc command.
4. Restore the database only after approving the recovery point and impact.
5. Re-run health checks and the critical smoke subset.
6. Create an incident entry in `ERRORS.md` with cause, impact, timeline and prevention.

## 6. Required launch hardening

- Review the `apps/worker` retry/timeout/idempotency metrics and use the workspace-scoped job replay endpoint for approved recovery.
- Check `/api/health` for liveness, `/api/health/ready` for database/queue readiness and `/api/health/metrics` for request/queue counters.
- Readiness checks cover PostgreSQL, Redis and the worker `/ready` endpoint in Compose.
- Add migration drift, tenant isolation, security, image scan and authenticated E2E gates to CI.
- Add structured logs, metrics, tracing, alerts and secret redaction.
- Move production private files behind an object-storage `StoragePort` and short-lived signed URLs when object storage is enabled.
- Add workspace backup/restore, retention, export/delete and disaster-recovery drills.
- Load-test POS, reports, search, AI rate limits and queue throughput before opening additional tenants.
- Complete X-02 monetary migration/reconciliation before finance production; the current schema still contains legacy `Float` monetary fields.
- Enable PostgreSQL RLS policies only after every production query path establishes transaction-local workspace context and the staging rollback drill passes.

## 7. Ownership and evidence

P8 closure evidence must be organized by gate: `P8.1` product/onboarding/billing, `P8.2` money/reconciliation, `P8.3` database/infrastructure resilience, `P8.4` integration/AI safety and `P8.5` pilot/go-no-go. Each record must include status, owner, execution timestamp, environment, commit or image digest, command/result, artifact links and approved exceptions. The strict readiness command rejects missing or incomplete records.

The release owner must attach:

- release ref and image digest;
- migration and backup result;
- quality-gate output;
- staging/production smoke result;
- known risks and rollback decision;
- incident link when a gate is waived.

Do not mark a release complete when a failed gate is merely hidden or manually bypassed.
