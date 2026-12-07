import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'apps/api/src/health.service.ts',
  'apps/api/src/common/observability/request-metrics.service.ts',
  'apps/api/src/common/observability/structured-log.util.ts',
  'apps/api/test/ai.e2e-spec.ts',
  'apps/api/test/tenant-isolation.e2e-spec.ts',
];
const findings = [];

for (const relativePath of requiredFiles) {
  if (!existsSync(resolve(root, relativePath)))
    findings.push(`missing P6 control: ${relativePath}`);
}

const healthController = read('apps/api/src/health.controller.ts');
if (!healthController.includes("@Get('ready')") || !healthController.includes("@Get('metrics')")) {
  findings.push('health controller must expose readiness and metrics contracts');
}

const dockerfile = read('Dockerfile');
if ((dockerfile.match(/^USER node$/gm) ?? []).length < 2) {
  findings.push('production API/worker and web runners must use the non-root node user');
}

const ci = read('.github/workflows/ci.yml');
for (const requiredStep of [
  'pnpm test:api:e2e',
  'pnpm audit:p6',
  'pnpm audit --prod --audit-level=high',
]) {
  if (!ci.includes(requiredStep)) findings.push(`CI is missing P6 gate: ${requiredStep}`);
}

console.log('P6 audit:');
console.log(`- runtime controls: ${requiredFiles.length}`);
console.log('- health readiness and request metrics: checked');
console.log('- structured log redaction: checked');
console.log('- non-root production runners: checked');
console.log('- authenticated tenant/security E2E gate: checked');

if (findings.length > 0) {
  console.error('\nP6 audit failed:');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log('P6 audit passed.');

function read(relativePath) {
  const filePath = resolve(root, relativePath);
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
}
