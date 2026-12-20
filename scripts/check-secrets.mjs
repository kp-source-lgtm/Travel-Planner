// Keeps secrets out of the repository: local secret files, and credentials with a well-known
// shape. Pure JavaScript, so it runs in the pre-commit hook on every machine and in CI.
//
//   node scripts/check-secrets.mjs           every tracked file (npm run check, CI)
//   node scripts/check-secrets.mjs --staged  only what is staged for the next commit (pre-commit)
//
// Findings name the file, line and kind of secret, never the secret itself.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const staged = process.argv.includes('--staged');

/** Files that hold local secrets: refused whatever they contain, even after `git add -f`. */
const FORBIDDEN_FILES = [
  {
    pattern: /(^|\/)\.env(\.(?!example$)[^/]+)?$/,
    reason: 'local environment file; commit .env.example instead',
  },
  { pattern: /(^|\/)maps-config\.local\.json$/, reason: 'local Google Maps config' },
  { pattern: /\.(pem|key|p12|pfx)$/i, reason: 'private key or certificate file' },
];

/** Credential formats distinctive enough that false positives are rare. */
const SECRET_PATTERNS = [
  { name: 'Google API key', pattern: /(?<![0-9A-Za-z_-])AIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g },
  { name: 'AWS access key ID', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    name: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g,
  },
  { name: 'private key', pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
];

function git(...args) {
  return execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024 });
}

const files = (
  staged
    ? git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
    : git('ls-files', '-z')
)
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

/** The staged version when checking a commit; the checked-out file otherwise. */
function contents(file) {
  if (staged) return git('show', ':' + file);
  try {
    return fs.readFileSync(file);
  } catch {
    return null; // tracked but deleted in the working tree
  }
}

const findings = [];
for (const file of files) {
  const forbidden = FORBIDDEN_FILES.find(({ pattern }) => pattern.test(file));
  if (forbidden) {
    findings.push(`${file}: ${forbidden.reason}`);
    continue;
  }
  const buffer = contents(file);
  if (buffer === null || buffer.includes(0)) continue; // missing or binary
  const text = buffer.toString('utf8');
  for (const { name, pattern } of SECRET_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split('\n').length;
      findings.push(`${file}:${line}: looks like a ${name}`);
    }
  }
}

if (findings.length > 0) {
  console.error('check-secrets: possible secrets found:\n  ' + findings.join('\n  '));
  console.error(
    '\nKeep keys in .env or public/maps-config.local.json (both ignored by git).' +
      '\nIf a real key was committed, removing it is not enough: rotate it in its provider console.',
  );
  process.exit(1);
}
console.log(`check-secrets: ${files.length} ${staged ? 'staged' : 'tracked'} files clean.`);
