import { writeFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';

export default async function stopWindowsServers(): Promise<void> {
  const marker = process.env['TRAVEL_PLANNER_E2E_STOP'];
  if (!marker) return;
  await writeFile(marker, '');

  const urls = ['http://127.0.0.1:4301/', 'http://127.0.0.1:3101/api/health'];
  const deadline = Date.now() + 5_000;
  // Let the test-only processes stop before Playwright tries to terminate their shells.
  while (Date.now() < deadline) {
    const results = await Promise.allSettled(
      urls.map((url) => fetch(url, { signal: AbortSignal.timeout(500) })),
    );
    if (results.every((result) => result.status === 'rejected')) return;
    await setTimeout(100);
  }
}
