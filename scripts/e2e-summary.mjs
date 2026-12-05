// Prints a short, agent-friendly summary of the Playwright JSON report (test-results/e2e.json):
// totals, then one line per failing test with its first error line and trace path.
// When GITHUB_STEP_SUMMARY is set (CI), it also writes a Markdown table to the job summary.
// Exits 1 if any test failed or the report is missing, so it can gate scripts like `verify`.
import fs from 'node:fs';
import path from 'node:path';

const reportPath = process.argv[2] ?? path.join('test-results', 'e2e.json');
const MAX_FAILURES = 15;

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

let report;
try {
  report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
} catch (error) {
  fail(`e2e summary: no readable report at ${reportPath} (${error.code ?? error.message}).`);
  process.exit();
}

const failures = [];
function walk(suite, trail) {
  const here = suite.title && !suite.file?.endsWith(suite.title) ? [...trail, suite.title] : trail;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      if (test.status !== 'unexpected') continue;
      const last = test.results?.at(-1) ?? {};
      const message =
        (last.error?.message ?? last.errors?.[0]?.message ?? 'No error message')
          .replace(/\u001b\[[0-9;]*m/g, '')
          .split('\n')
          .find((line) => line.trim()) ?? 'No error message';
      const trace = last.attachments?.find((a) => a.name === 'trace')?.path;
      failures.push({
        where: `${spec.file ?? suite.file ?? '?'}:${spec.line ?? '?'}`,
        title: [...here, spec.title].join(' › '),
        project: test.projectName,
        message: message.trim().slice(0, 200),
        trace: trace ? path.relative(process.cwd(), trace) : null,
      });
    }
  }
  for (const child of suite.suites ?? []) walk(child, here);
}
for (const suite of report.suites ?? []) walk(suite, []);

const stats = report.stats ?? {};
const passed = stats.expected ?? 0;
const failed = stats.unexpected ?? failures.length;
const flaky = stats.flaky ?? 0;
const skipped = stats.skipped ?? 0;
const seconds = Math.round((stats.duration ?? 0) / 1000);
const status = failed > 0 ? 'FAILED' : 'passed';
const totals = `e2e ${status}: ${passed} passed, ${failed} failed, ${flaky} flaky, ${skipped} skipped (${seconds}s)`;

const lines = [totals];
for (const f of failures.slice(0, MAX_FAILURES)) {
  lines.push(`✗ ${f.where} › ${f.title}`);
  lines.push(`    ${f.message}`);
  if (f.trace) lines.push(`    trace: ${f.trace}  (npx playwright show-trace "${f.trace}")`);
}
if (failures.length > MAX_FAILURES) lines.push(`… and ${failures.length - MAX_FAILURES} more`);
console.log(lines.join('\n'));

if (process.env.GITHUB_STEP_SUMMARY) {
  const escape = (text) => String(text).replace(/\|/g, '\\|');
  const md = [`### ${totals}`];
  if (failures.length) {
    md.push('', '| Test | First error |', '| :--- | :--- |');
    for (const f of failures.slice(0, MAX_FAILURES))
      md.push(`| \`${escape(f.where)}\` ${escape(f.title)} | ${escape(f.message)} |`);
    md.push('', 'Download the `playwright-report` artifact for traces and screenshots.');
  }
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n');
}
if (failed > 0) process.exitCode = 1;
