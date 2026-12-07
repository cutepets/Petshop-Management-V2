# Petshop Management V2 - Documentation

> Source of truth reviewed: 2026-09-22

## Tai lieu chuan

| Tai lieu                        | Muc dich                                                | Trang thai                      |
| ------------------------------- | ------------------------------------------------------- | ------------------------------- |
| `SYSTEM_OVERVIEW.md`            | Kien truc hien tai, kien truc SaaS dich va so do luong  | Canonical                       |
| `implementation-master-plan.md` | Lo trinh chuan hoa app, multi-tenant va AI              | Canonical                       |
| `AI_PLATFORM.md`                | Hop dong, security boundary va lo trinh AI/WebMCP       | Canonical                       |
| `product-catalog-combo-spec.md` | Dac ta chot cho Product, Service, Combo, POS va ton kho | Canonical feature specification |
| `release-runbook.md`            | Local, staging, production, rollback va quality gates   | Canonical                       |
| `PROJECT_COMPLETION_LOG.md`     | Log tong ket P0-P7, verification va launch residuals    | Historical completion record    |
| `../CHANGELOG.md`               | Lich su phat hanh da merge                              | Historical                      |
| `../ERRORS.md`                  | Incident va bai hoc van hanh                            | Historical; khong dung lam spec |
| `../AGENTS.md`, `../CLAUDE.md`  | Quy dinh cho agent va code intelligence                 | Operational                     |

## Quy tac doc

- Code runtime la source of truth cho route, module, package va trang thai implement.
- Prisma schema la source of truth cho data model; khong copy danh sach model vao tai lieu neu khong can.
- `SYSTEM_OVERVIEW.md` mo ta current state va target state; khong them mot so do kien truc rieng o file khac.
- `implementation-master-plan.md` la noi duy nhat de theo doi cong viec con thieu. Khong tao roadmap/checklist song song.
- P8 production closure plan, evidence format va go/no-go criteria duoc duy tri trong section 13 cua `implementation-master-plan.md`; khong tao roadmap P8 rieng.
- `AI_PLATFORM.md` la noi duy nhat cho AI provider, tool, WebMCP, OAuth, quota va AI safety.
- `product-catalog-combo-spec.md` la implementation contract cho catalog Product/Service/Combo; trang thai thuc hien van theo doi trong `implementation-master-plan.md`.
- Tai lieu lich su chi de truy vet; khong dung checkbox trong tai lieu lich su lam trang thai hien tai.
- Moi thay doi kien truc phai cap nhat source of truth cung pull request voi code.
- Baseline don dep 2026-09-22: da loai `@petshop/api-client` vi khong co runtime consumer; transport hien tai nam trong `apps/web/src/lib/api/`.

## Pham vi da loai khoi luong doc chinh

Da loai cac snapshot va ke hoach cu bi trung lap hoac mo ta cau truc khong con ton tai:

- `docs/ROADMAP.md`
- `docs/implementation-checklist.md`
- `docs/implementation-checklist-detailed.md`
- `docs/architecture/NEXTJS_MIGRATION.md`
- `docs/architecture/NEXTJS_STRUCTURE.md`
- `docs/CODEMAPS/*`
- `STRUCTURE.md`
- `docs/WEBMCP_AI_DEVELOPMENT_PLAN.md`
- cac plan/spec da hoan thanh trong `docs/superpowers/`

Thong tin co gia tri tu cac file tren da duoc chuyen vao bo tai lieu chuan. Khong tao lai cac file nay voi noi dung moi.
