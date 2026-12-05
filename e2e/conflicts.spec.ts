import { test, expect } from './support/fixtures';
import {
  addActivity,
  createTrip,
  fillActivity,
  openTrip,
  secondTab,
  signOut,
  signUp,
} from './support/helpers';

test('a stale edit shows the conflict banner and keeps its draft', async ({
  page,
  context,
  allowHttpError,
}) => {
  await signUp(page);
  const id = await createTrip(page);
  const stale = await secondTab(context);
  await openTrip(stale, id);
  await fillActivity(stale, 'Unfinished draft');
  await addActivity(page, 'Saved in the first tab');

  allowHttpError('/api/trips/' + id, 412);
  await stale.getByRole('button', { name: 'Add activity' }).click();
  await expect(stale.getByRole('button', { name: 'Reload saved trip' })).toBeVisible();
  await expect(stale.getByLabel('Title', { exact: true })).toHaveValue('Unfinished draft');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Saved in the first tab' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Unfinished draft' })).toHaveCount(0);
});

test('a stale catalog delete needs a new confirmation before it can succeed', async ({
  page,
  context,
  allowHttpError,
}) => {
  await signUp(page);
  const title = 'Trip to review';
  const id = await createTrip(page, { title });
  const editing = await secondTab(context);
  await openTrip(editing, id);
  await page.getByRole('link', { name: 'My trips', exact: true }).click();
  const deleteTrip = page.getByRole('button', { name: 'Delete ' + title, exact: true });
  await deleteTrip.click();
  const dialog = page.getByRole('alert', { name: 'Confirm trip deletion' });
  await expect(dialog).toBeVisible();
  await addActivity(editing, 'Saved before the stale delete');

  allowHttpError('/api/trips/' + id, 412);
  await dialog.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await expect(
    page.getByText('This trip changed since the list loaded. Check it and delete again.'),
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await deleteTrip.click();
  await dialog.getByRole('button', { name: 'Delete trip', exact: true }).click();
  await expect(page.getByText('Deleted “' + title + '”.', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
});

test('a stale tab cannot write to the account signed in from another tab', async ({
  page,
  context,
  allowHttpError,
}) => {
  const first = await signUp(page);
  await openTrip(page, 'tokyo-demo');
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();
  const stale = await secondTab(context);
  await openTrip(stale, 'tokyo-demo');
  await expect(stale.getByText('Signed in as ' + first, { exact: true })).toBeVisible();
  await fillActivity(stale, 'Do not save to the other account');
  await signOut(page);
  const second = await signUp(page);
  expect(second).not.toBe(first);
  await openTrip(page, 'tokyo-demo');
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();

  allowHttpError('/api/trips/tokyo-demo', 401);
  const warning = stale.waitForEvent('dialog');
  const save = stale.getByRole('button', { name: 'Add activity' }).click();
  const dialog = await warning;
  expect(dialog.message()).toContain('Discard unsaved activity changes');
  await dialog.dismiss();
  await save;

  await expect(
    stale
      .getByRole('region', { name: 'Add an activity' })
      .getByRole('alert')
      .filter({ hasText: 'different account' }),
  ).toBeVisible();
  await expect(stale.getByLabel('Title', { exact: true })).toHaveValue(
    'Do not save to the other account',
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Do not save to the other account' })).toHaveCount(
    0,
  );
});
