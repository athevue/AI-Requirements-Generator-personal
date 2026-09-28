import { expect, test } from '@playwright/test';

test('application starts without browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'AI Requirements Generator' })).toBeVisible();
  await expect(page.locator('header').getByRole('img', { name: 'Urban Science' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Generated requirements' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCSS('cursor', 'pointer');
  await expect(page.getByRole('button', { name: 'Browse files', exact: true })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await expect(page.getByRole('button', { name: 'Generate requirements' })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Page sections' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explore Other Applications' })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await page.getByRole('link', { name: 'Your source' }).click();
  await expect(page.getByRole('navigation', { name: 'Page sections' })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
