import { expect, test } from '@playwright/test';

test('application starts without browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Create Requirements' })).toBeVisible();
  await expect(page.locator('header').getByRole('img', { name: 'Urban Science' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Generated requirements' })).toBeVisible();
  await expect(page.locator('#results').getByRole('button', { name: 'Export' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCSS('cursor', 'pointer');
  await expect(page.getByRole('button', { name: 'Browse files', exact: true })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await expect(page.getByRole('button', { name: 'Generate requirements' })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Create Requirements' })
    .click();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('header and navigation fit a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 651, height: 604 });
  await page.goto('/');
  const appName = page.locator('header').getByText('AI Requirements Generator');
  const midLogo = page.locator('header').getByRole('img', { name: 'Urban Science' });
  await expect(appName).toBeVisible();
  const nameBox = await appName.boundingBox();
  const midLogoBox = await midLogo.boundingBox();
  expect(nameBox && midLogoBox).toBeTruthy();
  expect(nameBox!.x + nameBox!.width).toBeLessThan(midLogoBox!.x);
  const dropZone = page.locator('app-file-upload > div > div').first();
  expect((await dropZone.boundingBox())!.height).toBeLessThan(100);

  await page.setViewportSize({ width: 375, height: 812 });

  const resultsTitle = page.getByRole('heading', { name: 'Generated requirements' });
  const exportButton = page.locator('#results').getByRole('button', { name: 'Export' });
  const resultsTitleBox = await resultsTitle.boundingBox();
  const exportBox = await exportButton.boundingBox();
  expect(resultsTitleBox && exportBox).toBeTruthy();
  expect(resultsTitleBox!.x + resultsTitleBox!.width).toBeLessThan(exportBox!.x);

  const menuButton = page.getByRole('button', { name: 'Open navigation' });
  const logo = page.locator('header').getByRole('img', { name: 'Urban Science' });
  const login = page.getByRole('link', { name: 'Log in' });
  const menuBox = await menuButton.boundingBox();
  const logoBox = await logo.boundingBox();
  const loginBox = await login.boundingBox();
  expect(menuBox && logoBox && loginBox).toBeTruthy();
  expect(menuBox!.x + menuBox!.width).toBeLessThan(logoBox!.x);
  expect(logoBox!.x + logoBox!.width).toBeLessThan(loginBox!.x);

  await menuButton.click();
  const drawer = page.locator('#main-navigation');
  await expect(drawer).toBeVisible();
  expect((await drawer.boundingBox())?.width).toBe(300);
  await drawer.getByRole('link', { name: 'Create Requirements' }).click();
  await expect(drawer).toHaveCount(0);
});

test('page headings have matching size and band height across routes', async ({ page }) => {
  await page.setViewportSize({ width: 1224, height: 800 });
  await page.goto('/');

  const band = page.locator('section[aria-labelledby="page-heading"]');
  const heading = page.locator('#page-heading');
  const homeBandHeight = (await band.boundingBox())!.height;
  const homeFontSize = await heading.evaluate((element) => getComputedStyle(element).fontSize);

  for (const route of ['/dashboard', '/login', '/signup']) {
    await page.goto(route);
    expect((await band.boundingBox())!.height).toBe(homeBandHeight);
    await expect(heading).toHaveCSS('font-size', homeFontSize);
  }
});

test('Dashboard skeleton is reachable from the sidebar and returns to Create Requirements', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu.getByRole('link')).toHaveText(['Dashboard', 'Create Requirements']);
  await menu.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Generation history' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Title',
    'Last updated',
    'Source',
    'Export',
  ]);
  await expect(page.getByText('No generations to display.')).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Create Requirements' })
    .click();
  await expect(page).toHaveURL('/');
});
