import { test as base, type BrowserContext, type ConsoleMessage } from '@playwright/test';

type HttpFailure = { path: string; status: number };
type Diagnostics = {
  watch(context: BrowserContext): Promise<void>;
  allow(path: string, status: number): void;
};

export const test = base.extend<{
  diagnostics: Diagnostics;
  allowHttpError: Diagnostics['allow'];
  newContext: () => Promise<BrowserContext>;
}>({
  diagnostics: [
    async ({}, use, testInfo) => {
      const failures: string[] = [];
      const allowed: HttpFailure[] = [
        { path: '/api/auth/me', status: 401 },
        { path: '/maps-config.local.json', status: 404 },
        { path: '/api/trips/tokyo-demo', status: 404 },
      ];

      function logError(message: ConsoleMessage): void {
        if (message.type() !== 'error') return;
        const url = message.location().url;
        const text = message.text();
        const status =
          /^Failed to load resource: the server responded with a status of (\d{3})/.exec(text)?.[1];
        const path = URL.canParse(url) ? new URL(url).pathname : null;
        if (allowed.some((entry) => entry.path === path && String(entry.status) === status)) return;
        failures.push((url ? url + ' — ' : '') + text);
      }

      await use({
        allow: (path, status) => {
          allowed.push({ path, status });
        },
        async watch(context) {
          context.on('console', logError);
          context.on('weberror', (error) => failures.push(error.error().message));
          await context.route(
            /^https?:\/\/(?:maps\.googleapis\.com|maps\.gstatic\.com)(?::\d+)?\//,
            (route) => route.abort(),
          );
          await context.route('**/maps-config.local.json', (route) =>
            route.fulfill({ status: 404, body: '' }),
          );
        },
      });

      if (failures.length) {
        await testInfo.attach('unexpected browser errors', {
          body: failures.join('\n'),
          contentType: 'text/plain',
        });
        throw new Error('Unexpected browser errors:\n' + failures.join('\n'));
      }
    },
    { auto: true },
  ],
  context: async ({ context, diagnostics }, use) => {
    await diagnostics.watch(context);
    await use(context);
  },
  allowHttpError: async ({ diagnostics }, use) => {
    await use(diagnostics.allow);
  },
  newContext: async ({ browser, baseURL, diagnostics }, use) => {
    const contexts: BrowserContext[] = [];
    try {
      await use(async () => {
        const context = await browser.newContext({ baseURL });
        contexts.push(context);
        await diagnostics.watch(context);
        return context;
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  },
});

export { expect } from '@playwright/test';
