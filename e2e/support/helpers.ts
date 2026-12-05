import { randomUUID } from 'node:crypto';
import { expect, type BrowserContext, type Page } from '@playwright/test';

const password = 'a unique test passphrase';
type TripInput = {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: 'AUD' | 'USD' | 'EUR' | 'JPY';
  budget: string;
  timeZone: string;
};

export function username(): string {
  return 'e2e-' + randomUUID().slice(0, 16);
}

export async function signUp(page: Page, name = username()): Promise<string> {
  await page.goto('/sign-up');
  await page.getByLabel('Username', { exact: true }).fill(name);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Signed in as ' + name, { exact: true })).toBeVisible();
  return name;
}

export async function signIn(page: Page, name: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Username', { exact: true }).fill(name);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Signed in as ' + name, { exact: true })).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
}

export async function createTrip(page: Page, overrides: Partial<TripInput> = {}): Promise<string> {
  const trip = {
    title: 'Weekend in Sydney',
    destination: 'Sydney',
    startDate: '2027-04-01',
    endDate: '2027-04-02',
    currency: 'AUD',
    budget: '500',
    timeZone: 'Australia/Sydney',
    ...overrides,
  };
  await page.goto('/trips/new');
  await page.getByLabel('Trip name').fill(trip.title);
  await page.getByLabel('Destination', { exact: true }).fill(trip.destination);
  await page.getByLabel('Start date').fill(trip.startDate);
  await page.getByLabel('End date').fill(trip.endDate);
  await page.getByLabel('Currency', { exact: true }).selectOption(trip.currency);
  await page.getByLabel(/^Total budget/).fill(trip.budget);
  await page.getByLabel('Destination time zone').fill(trip.timeZone);
  await page.getByRole('button', { name: 'Create trip', exact: true }).click();
  await expect(page.getByRole('heading', { name: trip.title, exact: true })).toBeVisible();
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

export async function openTrip(page: Page, id: string): Promise<void> {
  await page.goto('/trips/' + encodeURIComponent(id));
}

export async function secondTab(context: BrowserContext): Promise<Page> {
  return context.newPage();
}

export type LegacyTrip = {
  id: string;
  title: string;
  destination: string;
  currency: 'AUD' | 'USD' | 'EUR' | 'JPY';
  timeZone: string;
  budgetMinor: number;
  days: readonly { id: string; title: string; date: string }[];
  activities: readonly unknown[];
};

export async function seedBrowserTrip(context: BrowserContext, trip: LegacyTrip): Promise<string> {
  const key = 'travel-planner:trip:' + trip.id;
  const record = JSON.stringify({ schemaVersion: 2, revision: 1, trip });
  await context.addInitScript(
    ({ key, record }) => {
      if (location.origin !== 'http://127.0.0.1:4301') return;
      const marker = 'e2e-seeded:' + key;
      if (sessionStorage.getItem(marker) !== null) return;
      sessionStorage.setItem(marker, 'yes');
      localStorage.setItem(key, record);
    },
    { key, record },
  );
  return record;
}

export async function fillActivity(page: Page, title: string): Promise<void> {
  const toggle = page.getByRole('button', { name: /^(Add an activity|Hide activity form)$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Local time').fill('10:15');
  await page.getByLabel(/^Cost \(/).fill('0');
}

export async function addActivity(page: Page, title: string): Promise<void> {
  await fillActivity(page, title);
  await page.getByRole('button', { name: 'Add activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}
