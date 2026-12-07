import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXCLUDED_DIRS = new Set([
  '.git',
  '.next',
  '.turbo',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results',
]);
const EXCLUDED_FILES = new Set(['audit-secrets.mjs', 'pnpm-lock.yaml', 'package-lock.json']);
const TEXT_EXTENSIONS = new Set([
  '.cjs',
  '.env',
  '.json',
  '.js',
  '.md',
  '.mjs',
  '.prisma',
  '.ps1',
  '.sh',
  '.sql',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml',
]);

const patterns = [
  { name: 'private key block', regex: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { name: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/ },
  { name: 'Slack token', regex: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/ },
  { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'OpenAI-compatible API key', regex: /\bsk-[A-Za-z0-9]{20,}\b/ },
  {
    name: 'credential in connection string',
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:@]+:[^\s@]+@/i,
  },
];

const findings = [];
for (const filePath of walk(ROOT)) {
  const relativePath = relative(ROOT, filePath);
  if (EXCLUDED_FILES.has(relativePath.split(/[\\/]/).pop())) continue;

  let content;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch {
    continue;
  }

  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const pattern of patterns) {
      if (
        pattern.name === 'credential in connection string' &&
        (isConnectionTemplate(line) || relativePath.endsWith('.example'))
      )
        continue;
      if (pattern.regex.test(line)) {
        findings.push({ file: relativePath, line: index + 1, type: pattern.name });
      }
    }
  });
}

if (findings.length > 0) {
  console.error('Potential high-confidence secrets found:');
  for (const finding of findings) {
    console.error(`- ${finding.file}:${finding.line} (${finding.type})`);
  }
  console.error(
    'Remove the secret, rotate it if exposed, and add only a reviewed false-positive exception.',
  );
  process.exit(1);
}

console.log('No high-confidence secrets found.');

function walk(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(fullPath));
    } else if (isTextFile(entry.name, fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

function isTextFile(name, filePath) {
  const extension = extname(name).toLowerCase();
  return (
    TEXT_EXTENSIONS.has(extension) ||
    name.startsWith('.env') ||
    (statSync(filePath).size < 1_000_000 && extension === '')
  );
}

function isConnectionTemplate(line) {
  return (
    line.includes('${') ||
    /\b(?:localhost|127\.0\.0\.1)\b/i.test(line) ||
    /:\/\/\s*(?:user|username|password|pass|postgres)\s*:\s*(?:password|pass|postgres)\s*@/i.test(
      line,
    )
  );
}
