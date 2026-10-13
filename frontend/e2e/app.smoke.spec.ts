import { expect, test, type Page } from '@playwright/test';

const sessionUrl = 'http://localhost:3000/auth/me';

async function mockSignedIn(page: Page): Promise<void> {
  await page.route(sessionUrl, (route) =>
    route.fulfill({ json: { user: { id: '1', email: 'warif@example.com' } } }),
  );
}

test('application starts without browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await mockSignedIn(page);

  await page.goto('/create');

  await expect(page.getByRole('heading', { name: 'Create Requirements' })).toBeVisible();
  await expect(page.locator('header').getByRole('img', { name: 'Urban Science' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Generated requirements' })).toBeVisible();
  await expect(page.locator('#results').getByRole('button', { name: /Export/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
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
  await mockSignedIn(page);
  await page.setViewportSize({ width: 651, height: 604 });
  await page.goto('/create');
  const appName = page.locator('header').getByText('AI Requirements Generator');
  const midLogo = page.locator('header').getByRole('img', { name: 'Urban Science' });
  await expect(appName).toBeVisible();
  const nameBox = await appName.boundingBox();
  const midLogoBox = await midLogo.boundingBox();
  expect(nameBox && midLogoBox).toBeTruthy();
  expect(nameBox!.x + nameBox!.width).toBeLessThan(midLogoBox!.x);
  const dropZone = page.locator('app-file-upload > div > div').first();
  expect((await dropZone.boundingBox())!.height).toBeLessThan(100);
  const sourceBox = (await page.locator('#source').boundingBox())!;
  const generateBox = (await page
    .getByRole('button', { name: 'Generate requirements' })
    .boundingBox())!;
  expect(sourceBox.x + sourceBox.width - generateBox.x - generateBox.width).toBeLessThan(40);

  await page.setViewportSize({ width: 375, height: 812 });

  const resultsTitle = page.getByRole('heading', { name: 'Generated requirements' });
  await expect(resultsTitle).toBeVisible();

  const menuButton = page.getByRole('button', { name: 'Open navigation' });
  const logo = page.locator('header').getByRole('img', { name: 'Urban Science' });
  const logout = page.getByRole('button', { name: 'Log out' });
  const menuBox = await menuButton.boundingBox();
  const logoBox = await logo.boundingBox();
  const logoutBox = await logout.boundingBox();
  expect(menuBox && logoBox && logoutBox).toBeTruthy();
  expect(menuBox!.x + menuBox!.width).toBeLessThan(logoBox!.x);
  expect(logoBox!.x + logoBox!.width).toBeLessThan(logoutBox!.x);

  await menuButton.click();
  const drawer = page.locator('#main-navigation');
  await expect(drawer).toBeVisible();
  expect((await drawer.boundingBox())?.width).toBe(300);
  await drawer.getByRole('link', { name: 'Create Requirements' }).click();
  await expect(drawer).toHaveCount(0);
});

test('page headings have matching size and band height across routes', async ({ page }) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1224, height: 800 });
  await page.goto('/create');

  const band = page.locator('section[aria-labelledby="page-heading"]');
  const heading = page.locator('#page-heading');
  const homeBandHeight = (await band.boundingBox())!.height;
  const homeFontSize = await heading.evaluate((element) => getComputedStyle(element).fontSize);

  await page.goto('/');
  expect((await band.boundingBox())!.height).toBe(homeBandHeight);
  await expect(heading).toHaveCSS('font-size', homeFontSize);

  await page.unroute(sessionUrl);
  await page.route(sessionUrl, (route) => route.fulfill({ status: 401 }));
  for (const route of ['/login', '/signup']) {
    await page.goto(route);
    expect((await band.boundingBox())!.height).toBe(homeBandHeight);
    await expect(heading).toHaveCSS('font-size', homeFontSize);
  }
});

test('Dashboard is the signed-in start page and the sidebar opens Create Requirements', async ({
  page,
}) => {
  await mockSignedIn(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu.getByRole('link')).toHaveText(['Dashboard', 'Create Requirements']);
  await menu.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL('/');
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
  await expect(page).toHaveURL('/create');
  await expect(page.getByRole('heading', { name: 'Create Requirements' })).toBeVisible();
});

test('long generated requirements scroll within the results card', async ({ page }) => {
  await mockSignedIn(page);
  const summary = Array.from(
    { length: 50 },
    (_, index) => `- Feature: Item ${index + 1} - A requirement with enough detail to read`,
  ).join('\n');
  await page.route('http://localhost:3000/summary', (route) =>
    route.fulfill({ json: { summary } }),
  );
  await page.goto('/create');
  await page.getByLabel('Project description').fill('Build a booking app');
  await page.getByRole('button', { name: 'Generate requirements' }).click();

  const content = page.getByRole('region', { name: 'Generated requirement content' });
  await expect(content.getByText('Feature: Item 50')).toBeAttached();
  expect(await content.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );
  await content.focus();
  await content.press('End');
  await expect(content.getByText('Feature: Item 50')).toBeInViewport();
  await expect(page.locator('#results').getByRole('button', { name: /Export/ })).toBeVisible();
});
