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

test('dragging reorders activities and folding the form keeps its draft', async ({ page }) => {
  await signUp(page);
  await openTrip(page, 'tokyo-demo');
  const title = page.getByLabel('Title', { exact: true });
  const toggle = page.getByRole('button', { name: 'Add an activity', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(title).toBeHidden();
  await toggle.click();
  await title.fill('Keep this draft');
  await page.getByRole('button', { name: 'Hide activity form' }).click();
  await expect(title).toBeHidden();
  await toggle.click();
  await expect(title).toHaveValue('Keep this draft');
  await title.clear();

  const first = 'Visit Senso-ji Temple';
  const second = 'Ramen in Asakusa';
  const third = 'Hotel check-in';
  const rows = page.getByRole('region', { name: 'Arrival & Asakusa' }).locator('article');
  const titles = rows.getByRole('heading', { level: 3 });
  const secondRow = rows.filter({ has: page.getByRole('heading', { name: second, exact: true }) });
  const bounds = (await secondRow.boundingBox())!;
  await page.getByTitle('Drag to reorder ' + first).dragTo(secondRow, {
    targetPosition: { x: 100, y: bounds.height - 12 },
  });
  await expect(titles).toHaveText([second, first, third]);
  await page.reload();
  await expect(titles).toHaveText([second, first, third]);
});

test('travel warnings show the planned gap and the selected mode', async ({ page }) => {
  await signUp(page);
  await openTrip(page, 'tokyo-demo');
  await page.getByRole('button', { name: 'Day 2', exact: true }).click();
  await page.getByLabel('Travel mode after Train to Shibuya').selectOption('walking');
  const warning = page.getByRole('status').filter({ hasText: 'Planned gap is' });
  await expect(warning).toHaveText(/Planned gap is one hour, Walking needs \d+ hr/);
});
