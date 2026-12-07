import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const canonicalDocs = [
  'docs/README.md',
  'docs/SYSTEM_OVERVIEW.md',
  'docs/implementation-master-plan.md',
  'docs/AI_PLATFORM.md',
  'docs/release-runbook.md',
];

const legacyDocs = [
  'STRUCTURE.md',
  'docs/ROADMAP.md',
  'docs/implementation-checklist.md',
  'docs/implementation-checklist-detailed.md',
  'docs/architecture/NEXTJS_MIGRATION.md',
  'docs/architecture/NEXTJS_STRUCTURE.md',
  'docs/WEBMCP_AI_DEVELOPMENT_PLAN.md',
  'docs/CODEMAPS/architecture.md',
  'docs/CODEMAPS/backend.md',
  'docs/CODEMAPS/data.md',
  'docs/CODEMAPS/dependencies.md',
  'docs/CODEMAPS/frontend.md',
];

const applications = [
  { name: '@petshop/api', path: 'apps/api', scripts: ['build', 'lint', 'type-check', 'test'] },
  { name: '@petshop/web', path: 'apps/web', scripts: ['build', 'lint', 'type-check'] },
];

const packages = [
  { name: '@petshop/database', status: 'active' },
  { name: '@petshop/auth', status: 'active' },
  { name: '@petshop/config', status: 'active' },
  { name: '@petshop/queue', status: 'active-contract-in-memory-runtime' },
  { name: '@petshop/shared', status: 'active' },
  { name: '@petshop/ui', status: 'active-consumer-partial' },
];

const requiredRootScripts = [
  'audit:p0',
  'audit:generated-artifacts',
  'version:check',
  'utf8:check',
  'lint',
  'type-check',
  'build',
  'test:api',
  'test:e2e',
  'db:validate',
];

const violations = [];

const rootManifest = readJson('package.json');
for (const script of requiredRootScripts) {
  if (typeof rootManifest.scripts?.[script] !== 'string') {
    violations.push(`root package.json is missing script: ${script}`);
  }
}

for (const doc of canonicalDocs) {
  if (!exists(doc)) violations.push(`missing canonical document: ${doc}`);
}

for (const doc of legacyDocs) {
  if (exists(doc)) violations.push(`legacy document still exists: ${doc}`);
}

for (const app of applications) {
  const manifest = readJson(join(app.path, 'package.json'));
  if (manifest.name !== app.name) {
    violations.push(
      `${app.path}/package.json has unexpected name: ${manifest.name ?? '<missing>'}`,
    );
  }
  for (const script of app.scripts) {
    if (typeof manifest.scripts?.[script] !== 'string') {
      violations.push(`${app.name} is missing script: ${script}`);
    }
  }
}

for (const expected of packages) {
  const packagePath = findPackagePath(expected.name);
  if (!packagePath) {
    violations.push(`workspace package is missing: ${expected.name}`);
    continue;
  }
  const manifest = readJson(join(packagePath, 'package.json'));
  if (manifest.name !== expected.name) {
    violations.push(
      `${packagePath}/package.json has unexpected name: ${manifest.name ?? '<missing>'}`,
    );
  }
}

const routeFiles = walk(join(ROOT, 'apps/web/src/app')).filter((file) =>
  /[\\/]page\.(tsx|ts|jsx|js)$/.test(file),
);
const apiModules = listDirectories(join(ROOT, 'apps/api/src/modules'));

console.log('P0 audit:');
console.log(`- canonical docs: ${canonicalDocs.length}`);
console.log(`- web route files: ${routeFiles.length}`);
console.log(`- API modules: ${apiModules.length}`);
console.log(`- workspace packages: ${packages.length}`);
console.log(
  `- deferred package review: ${
    packages
      .filter((item) => item.status.includes('placeholder'))
      .map((item) => item.name)
      .join(', ') || 'none'
  }`,
);
console.log(`- worker app: ${exists('apps/worker') ? 'present' : 'deferred (P4)'}`);

if (violations.length > 0) {
  console.error('\nP0 audit failed:');
  for (const violation of violations) console.error(`- ${violation}`);
  process.exit(1);
}

console.log('P0 audit passed.');

function exists(relativePath) {
  return existsSync(resolve(ROOT, relativePath));
}

function readJson(relativePath) {
  const filePath = resolve(ROOT, relativePath);
  if (!existsSync(filePath)) {
    violations.push(`missing JSON manifest: ${relativePath}`);
    return {};
  }

  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    violations.push(`invalid JSON manifest ${relativePath}: ${error.message}`);
    return {};
  }
}

function findPackagePath(name) {
  const packageDirectories = readdirSync(resolve(ROOT, 'packages'), { withFileTypes: true });
  for (const directory of packageDirectories) {
    if (!directory.isDirectory()) continue;
    const packagePath = join('packages', directory.name);
    const manifestPath = resolve(ROOT, packagePath, 'package.json');
    if (!existsSync(manifestPath)) continue;
    try {
      if (JSON.parse(readFileSync(manifestPath, 'utf8')).name === name) return packagePath;
    } catch {
      // The manifest error is reported by readJson when the package is checked.
    }
  }
  return null;
}

function listDirectories(relativePath) {
  const absolutePath = resolve(ROOT, relativePath);
  if (!existsSync(absolutePath)) return [];
  return readdirSync(absolutePath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function walk(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (statSync(fullPath).isFile()) files.push(fullPath);
  }
  return files;
}
