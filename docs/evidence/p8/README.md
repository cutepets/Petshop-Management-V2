# P8 Evidence

Thu muc nay chi luu evidence da thuc thi tren staging/production-like environment. Khong tao file PASS truoc khi gate that su da chay va co artifact co the truy xuat.

## Required records

- `P8.1-product-onboarding-billing.md`
- `P8.2-money-reconciliation.md`
- `P8.3-data-infrastructure.md`
- `P8.4-integrations-ai-safety.md`
- `P8.5-pilot-go-no-go.md`

Moi record phai co cac marker sau:

```text
Status: PASS
Owner: <name>
Executed: <ISO-8601 timestamp>
Environment: <environment>
Release ref: <commit or image digest>
Artifacts: <links or paths>
```

Record `P8.5` phai co them `Decision: GO`. Exception phai neu ro owner phe duyet, expiry va rollback plan. `pnpm audit:p8:readiness -- --strict` se tu choi dong P8 neu thieu record hoac thieu marker.

Trong qua trinh phat trien, `pnpm audit:p8:repo` chi kiem tra cac implementation slice da co trong repository. Lenh nay khong thay the evidence staging/production va khong dong P8.
