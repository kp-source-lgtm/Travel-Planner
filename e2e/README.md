# End-to-end tests

Playwright drives the real app in Chromium: the Fastify API and the Angular dev server, both bound to `127.0.0.1`, against a throwaway SQLite database. Nothing here touches `data/travel-planner.db` or a running dev stack.

## Running

| Command | What it does |
| :--- | :--- |
| `npm run e2e` | Run the whole suite headless. |
| `npm run e2e -- e2e/conflicts.spec.ts` | Run one file (add `-g "<title text>"` for one test). |
| `npm run e2e -- --headed` | Watch the browser while it runs. |
| `npm run e2e:ui` | Playwright's UI mode: pick tests, time-travel through steps. |
| `npm run verify` | Everything CI runs: `npm run check`, then the suite, then the summary below. |

First time on a machine: `npx playwright install chromium` (CI adds `--with-deps`).

`playwright.config.ts` starts both servers itself:

- API on port **3101** with `TRIPS_DB` set to a new file in the OS temp folder for each run, and `AUTH_REGISTER_PER_ADDRESS=10000` so the suite isn't blocked by the sign-up rate limit (the default stays 10 per hour for normal use).
- Web app on port **4301**, proxying `/api` to 3101 through `e2e/proxy.e2e.json`.

These ports differ from development (3000/4200), so a dev stack can stay running.

On Windows, `e2e/support/stop-on-marker.cjs` and `stop-windows-servers.ts` shut the two test servers down through a temporary marker file instead of `taskkill`, which isn't available in every agent sandbox. Linux and CI use Playwright's normal teardown.

## When a test fails

`npm run verify` (and CI) end with `node scripts/e2e-summary.mjs`, which prints a few lines: totals, then for each failure the file and line, test title, first error line, and trace path. Start there instead of the full log.

`verify` chains its steps with `&&`, so after a local test failure the summary step doesn't run: run `node scripts/e2e-summary.mjs` yourself. CI always runs it.

- Open the trace: `npx playwright show-trace "<path from the summary>"`. It shows every action, DOM snapshot, console message and network call.
- The HTML report is in `playwright-report/` (`npx playwright show-report`). Screenshots are kept for failing tests only.
- In CI, failing runs upload `playwright-report/` and `test-results/` as the **playwright-report** artifact for 14 days, and the summary table appears on the run's summary page. With the GitHub CLI: `gh run view <id> --log-failed`, then `gh run download <id> -n playwright-report`.

Output folders (`test-results/`, `playwright-report/`, `blob-report/`) are git-ignored.

## Writing tests

Import from the support folder, not straight from Playwright:

```ts
import { expect, test } from './support/fixtures';
import { addActivity, createTrip, openTrip, signUp } from './support/helpers';

test('an added activity survives a reload', async ({ page }) => {
  await signUp(page);
  const tripId = await createTrip(page, { title: 'Weekend in Hobart' });
  await addActivity(page, 'Salamanca Market');
  await openTrip(page, tripId);
  await expect(page.getByText('Salamanca Market')).toBeVisible();
});
```

### Fixtures (`support/fixtures.ts`)

Every page and context created through these fixtures automatically:

- **Blocks Google Maps** (`maps.googleapis.com`, `maps.gstatic.com`) and answers `/maps-config.local.json` with 404, so the app always uses its built-in offline map. No API key, no billing, no network flakiness.
- **Fails the test on unexpected browser errors**: uncaught page errors, and `console.error` output other than the expected HTTP errors (`/api/auth/me` 401 when signed out, the missing maps config, and the first `tokyo-demo` lookup).

| Fixture | Use |
| :--- | :--- |
| `test`, `expect` | Drop-in replacements for Playwright's. |
| `newContext()` | A second, separately signed-in browser (another user, or the same user in a fresh profile). Closed automatically. |
| `allowHttpError(path, status)` | Declare an HTTP error the test expects (e.g. a `412` from a stale save), so it doesn't fail the test. |

### Helpers (`support/helpers.ts`)

| Helper | Does |
| :--- | :--- |
| `signUp(page, name?)` | Creates a fresh account (unique `e2e-…` name by default) and returns the username. |
| `signIn(page, name)` / `signOut(page)` | Signs in with the suite's fixed password / signs out from the header. |
| `createTrip(page, overrides?)` | Fills the create-trip form and returns the new trip id. |
| `openTrip(page, id)` | Navigates to `/trips/<id>`. |
| `secondTab(context)` | Another tab in the same browser, sharing the session cookie. |
| `seedBrowserTrip(context, trip)` | Writes an old-style browser trip (`travel-planner:trip:<id>`, `schemaVersion: 2`) into localStorage before the app loads, for the import tests. Returns its id. |
| `fillActivity(page, title)` / `addActivity(page, title)` | Fills the add-activity form / fills and submits it. |

### Conventions

1. **A fresh account per test** (`signUp(page)`), so tests are independent and can run in parallel.
2. **Find elements the way a user would**: `getByRole`, `getByLabel`, `getByText`. If a control can't be found by its accessible name, fix the markup (NFR-A11Y-01) rather than adding a CSS selector.
3. **Never sleep on a timer.** Wait for something visible (`await expect(...).toBeVisible()`); Playwright's auto-waiting covers the rest.
4. **No real network**: maps stay blocked, and nothing may call outside `127.0.0.1`.
5. **Every new user-facing feature ships with a spec**, listed with its phase in the completion plan.
