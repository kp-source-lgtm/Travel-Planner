import { test, expect } from './support/fixtures';
import { signOut, username } from './support/helpers';

test('sign-up returns to the deep link and passwords are validated', async ({
  page,
  allowHttpError,
}) => {
  await page.goto('/trips/tokyo-demo');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('returnUrl')).toBe('/trips/tokyo-demo');

  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
  const name = username();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Use at least 10 characters.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up\?/);

  await page.getByLabel('Password').fill('a passphrase for this test');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/trips\/tokyo-demo$/);
  await expect(page.getByRole('heading', { name: 'Five days in Tokyo' })).toBeVisible();

  await signOut(page);
  allowHttpError('/api/auth/login', 401);
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password').fill('incorrect passphrase');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong username or password.');
});
