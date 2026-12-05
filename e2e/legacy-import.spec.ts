import { test, expect } from './support/fixtures';
import { seedBrowserTrip, signUp } from './support/helpers';

test('imports a legacy trip and keeps the original browser record', async ({ page, context }) => {
  const trip = {
    id: 'legacy-sydney',
    title: 'Trip saved in this browser',
    destination: 'Sydney',
    currency: 'AUD' as const,
    timeZone: 'Australia/Sydney',
    budgetMinor: 30_000,
    days: [{ id: 'day-2027-04-01', title: 'One day in Sydney', date: '2027-04-01' }],
    activities: [],
  };
  const original = await seedBrowserTrip(context, trip);
  await signUp(page);
  const banner = page.getByRole('region', { name: 'Import browser trips' });
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Import browser trips' }).click();
  await expect(page.getByRole('status', { name: 'Browser trip import result' })).toContainText(
    'Imported: 1',
  );
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('heading', { name: trip.title })).toBeVisible();
  const stored = await page.evaluate(
    (id) => localStorage.getItem('travel-planner:trip:' + id),
    trip.id,
  );
  expect(stored).toBe(original);
});
