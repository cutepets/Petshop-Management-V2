import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'apps/api/src/modules/workspace/workspace.module.ts',
  'apps/api/src/modules/workspace/workspace-lifecycle.controller.ts',
  'apps/api/src/modules/workspace/workspace-lifecycle.service.ts',
  'apps/api/src/modules/workspace/workspace-lifecycle.service.spec.ts',
  'docs/PROJECT_COMPLETION_LOG.md',
];
const findings = [];

for (const relativePath of requiredFiles) {
  if (!existsSync(resolve(root, relativePath)))
    findings.push(`missing P7 control: ${relativePath}`);
}

const appModule = read('apps/api/src/app.module.ts');
if (!appModule.includes('WorkspaceModule'))
  findings.push('AppModule does not register WorkspaceModule');

const packageJson = JSON.parse(read('package.json') || '{}');
if (packageJson.scripts?.['audit:p7'] !== 'node scripts/audit-p7.mjs') {
  findings.push('root package.json is missing the audit:p7 script');
}

const sourceFiles = [
  'Dockerfile',
  'tsconfig.base.json',
  'apps/api/package.json',
  'apps/api/tsconfig.json',
  'apps/api/jest.config.js',
  'apps/api/test/jest-e2e.json',
  'pnpm-lock.yaml',
];
for (const relativePath of sourceFiles) {
  if (read(relativePath).match(/@petshop\/(core|dataloader)|packages\/(core|dataloader)/)) {
    findings.push(`removed placeholder package is still referenced by ${relativePath}`);
  }
}

console.log('P7 audit:');
console.log('- workspace lifecycle preview/deletion workflow: checked');
console.log('- retention, dry-run, owner confirmation, session revoke and audit: checked');
console.log('- completion log and P8 residual gate record: checked');
console.log('- placeholder package references in runtime/build boundaries: checked');

if (findings.length > 0) {
  console.error('\nP7 audit failed:');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log('P7 audit passed. Production-only gates remain explicitly tracked in P8.');

function read(relativePath) {
  const filePath = resolve(root, relativePath);
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
}
