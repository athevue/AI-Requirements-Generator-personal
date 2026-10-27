import { expect, test, type Page } from '@playwright/test';

const sessionUrl = 'http://localhost:3000/auth/me';

async function mockSignedIn(page: Page): Promise<void> {
  await page.route('http://localhost:3000/generation-history?*', (route) =>
    route.fulfill({ json: { items: [], page: 1, hasMore: false } }),
  );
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

test('successful generation appears in Dashboard history after refresh', async ({
  page,
}, testInfo) => {
  await mockSignedIn(page);
  const entry = {
    id: 'generation-1',
    title: 'Room Booking',
    sourceName: 'Description',
    updatedAt: '2026-10-17T18:30:00Z',
  };
  await page.route('http://localhost:3000/generation-history/*', (route) =>
    route.fulfill({
      json: { ...entry, summary: '- Feature: Room search - Find available rooms | Priority: 2' },
    }),
  );
  let saved = false;
  const submittedBodies: string[] = [];
  let historyFails = false;
  let hasMore = false;
  await page.route('http://localhost:3000/summary', (route) => {
    submittedBodies.push(route.request().postData() ?? '');
    saved = true;
    return route.fulfill({
      json: {
        title: entry.title,
        summary: '- Feature: Room search - Find available rooms | Priority: 2',
        saved: true,
        entry,
      },
    });
  });
  await page.route('http://localhost:3000/generation-history?*', (route) =>
    historyFails
      ? route.fulfill({ status: 503, json: { message: 'Unavailable' } })
      : route.fulfill({ json: { items: saved ? [entry] : [], page: 1, hasMore } }),
  );
  await page.goto('/create');
  await page.getByLabel('Project description').fill('Build a room booking app');
  await page.getByRole('button', { name: 'Generate requirements' }).click();
  await expect(page.getByRole('heading', { name: 'Feature: Room search' })).toBeVisible();
  await expect(page.locator('#results').getByText(entry.title, { exact: true })).toHaveCount(0);
  await expect(page.getByText('Title and time saved to Dashboard.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Generate requirements' }).click();
  await expect(page.getByRole('button', { name: 'Generate requirements' })).toBeEnabled();
  expect(submittedBodies).toHaveLength(2);
  expect(submittedBodies[0]).not.toContain('name="generationId"');
  expect(submittedBodies[1]).toContain('name="generationId"');
  expect(submittedBodies[1]).toContain(entry.id);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('room-search-requirements.csv');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('cell', { name: 'Room Booking', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: 'Room Booking', exact: true })).toBeVisible();
  await expect(page.locator('time')).toHaveAttribute('datetime', entry.updatedAt);
  await expect(page.getByRole('cell', { name: 'Text description', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Export Room Booking', exact: true }),
  ).toBeDisabled();
  const editButton = page.getByRole('button', { name: `Edit ${entry.title}`, exact: true });
  const dialog = page.getByRole('dialog', { name: entry.title, exact: true });
  await editButton.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Saved requirement content' })).toContainText(
    'Feature: Room search',
  );
  await expect(dialog.getByText('Last updated:')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
  await expect(dialog.getByText('Text description', { exact: true })).toBeVisible();
  await expect(dialog.locator('time')).toHaveAttribute('datetime', entry.updatedAt);
  await expect(dialog.locator('time')).toHaveText(await page.locator('tbody time').innerText());
  const closeButton = dialog.getByRole('button', { name: 'Close generation' });
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(editButton).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(closeButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(editButton).toBeFocused();
  await editButton.press('Enter');
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('generation-modal-desktop.png') });
  await page.setViewportSize({ width: 375, height: 812 });
  const modalBounds = (await dialog.boundingBox())!;
  expect(modalBounds.x).toBeGreaterThanOrEqual(0);
  expect(modalBounds.x + modalBounds.width).toBeLessThanOrEqual(375);
  await page.screenshot({ path: testInfo.outputPath('generation-modal-mobile.png') });
  await closeButton.click();
  await expect(dialog).not.toBeVisible();
  await expect(editButton).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: testInfo.outputPath('dashboard-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: testInfo.outputPath('dashboard-mobile.png'), fullPage: true });
  hasMore = true;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  for (const [name, width, height] of [
    ['desktop', 1280, 720],
    ['mobile', 375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: testInfo.outputPath(`dashboard-pagination-${name}.png`),
      fullPage: true,
    });
  }
  historyFails = true;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Unable to load generation history');
  for (const [name, width, height] of [
    ['desktop', 1280, 720],
    ['mobile', 375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({
      path: testInfo.outputPath(`dashboard-error-${name}.png`),
      fullPage: true,
    });
  }
  historyFails = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('cell', { name: 'Room Booking', exact: true })).toBeVisible();
});

test('save failure keeps requirements exportable and explains missing Dashboard entry', async ({
  page,
}) => {
  await mockSignedIn(page);
  await page.route('http://localhost:3000/summary', (route) =>
    route.fulfill({
      json: {
        title: 'Room Booking',
        summary: '- Feature: Room search - Find rooms',
        saved: false,
        saveError:
          'Requirements were generated, but the Dashboard entry could not be saved. Export your requirements before leaving this page.',
      },
    }),
  );
  await page.goto('/create');
  await page.getByLabel('Project description').fill('Build a room booking app');
  await page.getByRole('button', { name: 'Generate requirements' }).click();
  await expect(page.getByRole('alert')).toContainText('Dashboard entry could not be saved');
  await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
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
    'Actions',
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

test('generated requirements fill the results card and keep result actions right-aligned', async ({
  page,
}, testInfo) => {
  await mockSignedIn(page);
  await page.setViewportSize({ width: 1224, height: 604 });
  const summary = Array.from(
    { length: 50 },
    (_, index) => `- Feature: Item ${index + 1} - A requirement with enough detail to read`,
  ).join('\n');
  await page.route('http://localhost:3000/summary', (route) =>
    route.fulfill({ json: { title: 'Room Booking Requirements', summary, saved: true } }),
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
  const exportButton = page.locator('#results').getByRole('button', { name: /Export/ });
  await expect(exportButton).toBeVisible();
  for (const [name, width, height] of [
    ['desktop', 1224, 604],
    ['mobile', 375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    const contentBox = (await content.boundingBox())!;
    // The scroll area should stop one standard gap above the export footer.
    const footerBox = await exportButton.evaluate((button) => {
      const bounds = button.parentElement!.getBoundingClientRect();
      return { x: bounds.x, y: bounds.y, width: bounds.width };
    });
    const editBox = (await page
      .getByRole('button', { name: 'Edit requirements', exact: true })
      .boundingBox())!;
    expect(Math.abs(footerBox.x + footerBox.width - editBox.x - editBox.width)).toBeLessThan(2);
    expect(footerBox.y - contentBox.y - contentBox.height).toBeGreaterThanOrEqual(19);
    expect(footerBox.y - contentBox.y - contentBox.height).toBeLessThanOrEqual(21);
    expect((await page.locator('#results').boundingBox())!.height).toBeLessThan(900);
    await exportButton.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`results-${name}.png`), fullPage: true });
  }
});

test('saves requirement edits to CSV and discards cancelled changes', async ({ page }) => {
  await mockSignedIn(page);
  await page.route('http://localhost:3000/summary', (route) =>
    route.fulfill({
      json: {
        summary:
          '- Feature: Booking - Reserve rooms | Priority: 2 | Effort: 5\n- Task: Old task - Remove me | Priority: 3 | Remaining Work: 4\nAdditional context.',
      },
    }),
  );
  await page.goto('/create');
  await page.getByLabel('Project description').fill('Build a room booking app');
  await page.getByRole('button', { name: 'Generate requirements', exact: true }).click();
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Requirement editor' });
  await editor.getByLabel('Title', { exact: true }).first().fill('Discard this');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Discard changes?' })
    .getByRole('button', { name: 'Discard changes', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Feature: Booking', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await expect(editor.getByLabel('Title', { exact: true }).first()).toHaveValue('Booking');
  await expect(
    page.getByRole('button', { name: 'Generate requirements', exact: true }),
  ).toBeDisabled();
  await editor.getByLabel('Title', { exact: true }).first().fill('Room "booking", updated');
  await editor
    .getByLabel('Description', { exact: true })
    .first()
    .fill('Reserve rooms\nwith approval');
  await expect(editor.getByLabel('Priority', { exact: true }).first().locator('option')).toHaveText(
    ['Not set', '1', '2', '3', '4'],
  );
  await editor.getByLabel('Priority', { exact: true }).first().selectOption('1');
  await editor.getByLabel('Effort', { exact: true }).selectOption('8');
  await editor.getByRole('button', { name: 'Delete item 2', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Delete item?' })
    .getByRole('button', { name: 'Delete item', exact: true })
    .click();
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('select a type');
  await editor.getByLabel('Type', { exact: true }).last().selectOption('task');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('enter a title');
  await editor.getByLabel('Title', { exact: true }).last().fill('Approve booking');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('enter a description');
  await editor.getByLabel('Description', { exact: true }).last().fill('Approve room reservations.');
  await editor.getByLabel('Type', { exact: true }).last().selectOption('backlog item');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  const content = page.getByRole('region', { name: 'Generated requirement content' });
  await expect(content).toContainText('Room "booking", updated');
  await expect(content).toContainText('Backlog item: Approve booking');
  await expect(content).toContainText('Additional context.');
  await expect(content).not.toContainText('Old task');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain('"Room ""booking"", updated"');
  expect(csv).toContain('"Reserve rooms\nwith approval","1","8"');
  expect(csv).toContain('"Product Backlog Item","","Approve booking"');
  expect(csv).toContain(
    '"Product Backlog Item","","Approve booking","","Approve room reservations.","2","","","",""',
  );
  expect(csv).not.toContain('Old task');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  for (let index = 3; index >= 1; index--) {
    await editor.getByRole('button', { name: `Delete item ${index}`, exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Delete item?' })
      .getByRole('button', { name: 'Delete item', exact: true })
      .click();
  }
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(content).toContainText('No requirements remain');
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('task');
  await editor.getByLabel('Title', { exact: true }).fill('Restored task');
  await editor.getByLabel('Description', { exact: true }).fill('Restore the booking task.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(content).toContainText('Task: Restored task');
});

test('warns before refresh but allows Dashboard navigation without a warning', async ({ page }) => {
  await mockSignedIn(page);
  await page.goto('/create');
  await page.getByLabel('Project description').click();
  await page.getByLabel('Project description').fill('Keep this source');
  const reloadDialog = page.waitForEvent('dialog');
  const reload = page.evaluate(() => window.location.reload());
  const warning = await reloadDialog;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await reload;
  await expect(page.getByLabel('Project description')).toHaveValue('Keep this source');

  await page.getByRole('button', { name: 'Open navigation' }).click();
  const unexpectedDialogs: string[] = [];
  page.on('dialog', async (dialog) => {
    unexpectedDialogs.push(dialog.type());
    await dialog.dismiss();
  });
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await expect(page).toHaveURL('/');
  expect(unexpectedDialogs).toEqual([]);
});

test('browser Back asks before leaving Create Requirements and cancellation preserves history', async ({
  page,
}) => {
  await mockSignedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Create Requirements' })
    .click();
  await expect(page).toHaveURL('/create');

  // The warning is about navigation itself, even on an empty page.
  const firstDialog = page.waitForEvent('dialog');
  await page.evaluate(() => window.history.back());
  const warning = await firstDialog;
  expect(warning.type()).toBe('confirm');
  expect(warning.message()).toBe('Are you sure you want to navigate away?');
  await warning.dismiss();
  await expect(page).toHaveURL('/create');
  await page.getByLabel('Project description').fill('Keep this page until I confirm');

  const secondDialog = page.waitForEvent('dialog');
  await page.evaluate(() => window.history.back());
  const confirmed = await secondDialog;
  expect(confirmed.message()).toBe('Are you sure you want to navigate away?');
  await confirmed.accept();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
});

test('accepts 20,000 words without character truncation and rejects one extra word', async ({ page }) => {
  await mockSignedIn(page);
  const submittedText: string[] = [];
  await page.route('http://localhost:3000/summary', async (route) => {
    const body = route.request().postDataBuffer()!.toString('utf8');
    submittedText.push(body);
    await route.fulfill({ json: { summary: 'Feature: Booking - Reserve rooms', saved: true } });
  });
  await page.goto('/create');
  const input = page.getByLabel('Project description');
  await input.fill('requirement '.repeat(20_001));
  await expect(page.locator('#source-count')).toHaveText('20,001 / 20,000 words');
  await page.getByRole('button', { name: 'Generate requirements', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('20,000 words');
  expect(submittedText).toHaveLength(0);

  const text = 'requirement '.repeat(20_000).trim();
  await input.fill(text);
  await expect(page.locator('#source-count')).toHaveText('20,000 / 20,000 words');
  await page.getByRole('button', { name: 'Generate requirements', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Feature: Booking', exact: true })).toBeVisible();
  expect(submittedText).toHaveLength(1);
  expect(submittedText[0]).toContain(text);
});
