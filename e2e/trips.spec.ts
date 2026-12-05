import { test, expect } from './support/fixtures';
import { addActivity, createTrip, openTrip, signUp } from './support/helpers';

test('creates a trip, seeds the demo on first visit and keeps edits after reload', async ({
  page,
}) => {
  await signUp(page);
  await createTrip(page, { title: 'Long weekend' });
  await page.getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Long weekend' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toHaveCount(0);
  await openTrip(page, 'tokyo-demo');
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();
  await addActivity(page, 'Visit the museum');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visit the museum' })).toBeVisible();
  await page.getByRole('link', { name: 'My trips', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();
});
