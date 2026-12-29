import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';

async function signIn(browser: Browser, name: RegExp): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  return page;
}

async function record(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Record a decision' }).click();
  await page.getByLabel('What was decided?').fill(title);
  await page.getByLabel('Details').fill('Agreed in the weekly meeting.');
  await page.getByLabel('Effect on scope').fill('None.');
  await page.getByLabel('Decided on').fill('2026-01-15');
  await page.getByRole('button', { name: 'Send to the client' }).click();
  await expect(card(page, title)).toBeVisible();
}

const card = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });

test('a lead records a decision and the client confirms it', async ({ browser }) => {
  const title = 'Use the city login';
  const lead = await signIn(browser, /Dana/);
  await record(lead, title);
  await expect(card(lead, title)).toContainText('Waiting for the client');
  await expect(card(lead, title).getByRole('button', { name: 'Confirm' })).toBeHidden();

  const client = await signIn(browser, /Omer/);
  await card(client, title).getByRole('button', { name: 'Confirm' }).click();
  await expect(card(client, title)).toContainText('Confirmed by Omer');

  await lead.getByLabel('Show').selectOption('Confirmed');
  await expect(card(lead, title)).toContainText('Confirmed by Omer');
  await lead.getByLabel('Show').selectOption('Rejected');
  await expect(lead.getByText('No decisions here yet.')).toBeVisible();
});

test('a client must explain a rejection', async ({ browser }) => {
  const title = 'Move the launch to May';
  await record(await signIn(browser, /Dana/), title);
  const client = await signIn(browser, /Omer/);
  await card(client, title).getByRole('button', { name: 'Reject' }).click();
  await expect(client.getByRole('alert')).toContainText('A reason is required');
  await card(client, title).getByLabel('Reason').fill('We agreed on April.');
  await card(client, title).getByRole('button', { name: 'Reject' }).click();
  await expect(card(client, title)).toContainText('Rejected by Omer');
  await expect(card(client, title)).toContainText('We agreed on April.');
});

test('a viewer can read but not act, and an outsider sees nothing', async ({ browser }) => {
  const title = 'Support Hebrew and English';
  await record(await signIn(browser, /Dana/), title);
  const viewer = await signIn(browser, /Noa/);
  await expect(card(viewer, title)).toBeVisible();
  await expect(viewer.getByRole('button', { name: /Confirm|Reject|Record/ })).toHaveCount(0);
  const outsider = await signIn(browser, /Eli/);
  await expect(outsider.getByRole('alert')).toContainText('not a member of any project');
  await expect(outsider.getByRole('listitem')).toHaveCount(0);
});

test('HTML in a decision is shown as text and never runs', async ({ browser }) => {
  const title = `<img src=x onerror="document.title='hacked'">`;
  const lead = await signIn(browser, /Dana/);
  await record(lead, title);
  await expect(lead).toHaveTitle('Decision Log');
});

test('a sign-in that this browser did not start is refused', async ({ page }) => {
  await page.goto('/?code=stolen&state=forged');
  await expect(page.getByRole('alert')).toContainText('Sign-in did not complete');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeHidden();
});

test('the main screens have no detectable accessibility problems', async ({ browser }) => {
  const lead = await signIn(browser, /Dana/);
  await record(lead, 'Meet the accessibility standard');
  await lead.getByRole('button', { name: 'Record a decision' }).click();
  expect((await new AxeBuilder({ page: lead }).analyze()).violations).toEqual([]);
  const client = await signIn(browser, /Omer/);
  await expect(card(client, 'Meet the accessibility standard')).toBeVisible();
  expect((await new AxeBuilder({ page: client }).analyze()).violations).toEqual([]);
});
