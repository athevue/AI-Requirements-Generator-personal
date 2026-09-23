import { expect, test } from '@playwright/test';

test('application starts without browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');

  await expect(page.locator('app-root')).not.toBeEmpty();
  expect(pageErrors).toEqual([]);
});
