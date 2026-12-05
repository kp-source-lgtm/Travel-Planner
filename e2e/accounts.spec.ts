import { test, expect } from './support/fixtures';
import { addActivity, createTrip, openTrip, signUp } from './support/helpers';

test('two accounts have isolated catalogs and separate demo trips', async ({
  page,
  newContext,
  allowHttpError,
}) => {
  await signUp(page);
  const id = await createTrip(page, { title: 'First account itinerary' });
  await openTrip(page, 'tokyo-demo');
  await addActivity(page, 'Activity for the first account');

  const other = await (await newContext()).newPage();
  await signUp(other);
  await expect(other.getByRole('heading', { name: 'Where would you like to go?' })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'First account itinerary' })).toHaveCount(0);
  allowHttpError('/api/trips/' + id, 404);
  await openTrip(other, id);
  await expect(other.getByRole('alert')).toContainText('Trip not found');

  await openTrip(other, 'tokyo-demo');
  await expect(other.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Activity for the first account' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('heading', { name: 'Activity for the first account' })).toBeVisible();
});
