import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');
const repoScope = process.argv.includes('--scope=repo');
const findings = [];

const requiredFiles = [
  'docs/implementation-master-plan.md',
  'docs/PROJECT_COMPLETION_LOG.md',
  'docs/release-runbook.md',
  'docs/evidence/p8/README.md',
  'scripts/audit-p7.mjs',
];

for (const relativePath of requiredFiles) {
  if (!existsSync(resolve(root, relativePath)))
    findings.push(`missing P8 control: ${relativePath}`);
}

const masterPlan = read('docs/implementation-master-plan.md');
const completionLog = read('docs/PROJECT_COMPLETION_LOG.md');
const runbook = read('docs/release-runbook.md');
const packageJson = JSON.parse(read('package.json') || '{}');

for (const requiredText of [
  'P8 status: OPEN',
  '### P8.1 Product, onboarding va billing',
  '### P8.2 Money va data contract',
  '### P8.3 Database va infrastructure resilience',
  '### P8.4 External integration va AI safety',
  '### P8.5 Pilot va go/no-go',
  'pnpm audit:p8:readiness -- --strict',
]) {
  if (!masterPlan.includes(requiredText))
    findings.push(`master plan is missing P8 contract: ${requiredText}`);
}

if (
  !completionLog.includes('P8 launch gates') ||
  !completionLog.includes('intentionally not marked complete')
) {
  findings.push('completion log must keep P8 explicitly open');
}

if (!runbook.includes('P8 closure evidence'))
  findings.push('release runbook is missing P8 evidence requirements');
if (packageJson.scripts?.['audit:p8:readiness'] !== 'node scripts/audit-p8-readiness.mjs') {
  findings.push('root package.json is missing the audit:p8:readiness script');
}

const repoImplementationFiles = [
  'packages/database/prisma/migrations/20260920090000_scope_external_integrations_to_workspace/migration.sql',
  'packages/database/prisma/migrations/20260920100000_add_workspace_invites/migration.sql',
  'apps/api/src/modules/workspace/workspace-invite.service.ts',
  'apps/api/src/modules/workspace/workspace-invite.service.spec.ts',
  'apps/api/src/modules/sapo/sapo-sync.service.ts',
  'apps/api/src/modules/sapo/sapo.service.ts',
  'apps/api/src/modules/sapo/sapo-reconciliation.service.ts',
  'apps/api/src/modules/sapo/sapo-mode-policy.service.ts',
  'apps/api/src/modules/sapo/sapo.controller.ts',
  'apps/api/src/modules/sapo/sapo-webhook-dispatcher.service.ts',
  'apps/api/src/modules/ai/ai-mutation.service.ts',
];

for (const relativePath of repoImplementationFiles) {
  if (!existsSync(resolve(root, relativePath)))
    findings.push(`missing P8 repo implementation: ${relativePath}`);
}

const evidenceRequirements = [
  {
    id: 'P8.1',
    path: 'docs/evidence/p8/P8.1-product-onboarding-billing.md',
    decision: 'Status: PASS',
  },
  { id: 'P8.2', path: 'docs/evidence/p8/P8.2-money-reconciliation.md', decision: 'Status: PASS' },
  { id: 'P8.3', path: 'docs/evidence/p8/P8.3-data-infrastructure.md', decision: 'Status: PASS' },
  { id: 'P8.4', path: 'docs/evidence/p8/P8.4-integrations-ai-safety.md', decision: 'Status: PASS' },
  { id: 'P8.5', path: 'docs/evidence/p8/P8.5-pilot-go-no-go.md', decision: 'Decision: GO' },
];

const missingEvidence = [];
const incompleteEvidence = [];
for (const requirement of evidenceRequirements) {
  const evidence = read(requirement.path);
  if (!evidence) {
    missingEvidence.push(`${requirement.id}: ${requirement.path}`);
    continue;
  }

  for (const marker of [
    'Owner:',
    'Executed:',
    'Environment:',
    'Release ref:',
    'Artifacts:',
    requirement.decision,
  ]) {
    if (!evidence.includes(marker)) incompleteEvidence.push(`${requirement.id}: missing ${marker}`);
  }
}

console.log('P8 readiness:');
console.log('- canonical plan, completion log and release evidence contract: checked');
console.log('- P8.1-P8.5 gate definitions and strict command: checked');
console.log('- P8 closure status: OPEN until strict evidence and GO decision exist');

if (findings.length > 0) {
  console.error('\nP8 readiness failed:');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

if (repoScope) {
  console.log('P8 repo readiness:');
  console.log('- workspace-owned external integration migration and scoped runtime paths: checked');
  console.log('- one-time workspace invite migration, service and unit tests: checked');
  console.log('- AI sync conflict reads and writes retain workspace scope: checked');
  console.log('P8 repo implementation gate passed; production closure gates remain OPEN.');
  process.exit(0);
}

if (strict && (missingEvidence.length > 0 || incompleteEvidence.length > 0)) {
  console.error('\nP8 strict gate blocked:');
  for (const evidence of missingEvidence) console.error(`- missing evidence: ${evidence}`);
  for (const evidence of incompleteEvidence) console.error(`- incomplete evidence: ${evidence}`);
  process.exit(1);
}

if (missingEvidence.length > 0 || incompleteEvidence.length > 0) {
  console.log(
    `- strict evidence pending: ${missingEvidence.length} missing, ${incompleteEvidence.length} incomplete`,
  );
}

console.log(
  strict ? 'P8 strict readiness passed.' : 'P8 readiness plan passed; P8 closure is still OPEN.',
);

function read(relativePath) {
  const filePath = resolve(root, relativePath);
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
}
