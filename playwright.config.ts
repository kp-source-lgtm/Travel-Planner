import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ci = Boolean(process.env['CI']);
const webUrl = 'http://127.0.0.1:4301';
const windows = process.platform === 'win32';
if (windows) {
  process.env['TRAVEL_PLANNER_E2E_STOP'] ??= join(
    tmpdir(),
    'travel-planner-e2e-' + randomUUID() + '.stop',
  );
}
const nodeCommand = windows ? 'node -r ./e2e/support/stop-on-marker.cjs' : 'node';
const database = join(tmpdir(), 'travel-planner-e2e-' + randomUUID() + '.db');

export default defineConfig({
  testDir: 'e2e',
  ...(windows ? { globalTeardown: './e2e/support/stop-windows-servers.ts' } : {}),
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 2 : undefined,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/e2e.json' }],
  ],
  use: {
    baseURL: webUrl,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: [
    {
      command: nodeCommand + ' --disable-warning=ExperimentalWarning --import tsx server/main.ts',
      url: 'http://127.0.0.1:3101/api/health',
      env: { PORT: '3101', TRIPS_DB: database, AUTH_REGISTER_PER_ADDRESS: '10000' },
      reuseExistingServer: false,
    },
    {
      command:
        nodeCommand +
        ' node_modules/@angular/cli/bin/ng.js serve --host 127.0.0.1 --port 4301 --proxy-config e2e/proxy.e2e.json',
      url: webUrl,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
