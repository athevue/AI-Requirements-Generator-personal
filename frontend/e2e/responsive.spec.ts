import { expect, test, type Locator, type Page } from '@playwright/test';

const sizes = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1536, height: 864 },
];

async function fitsPage(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - innerWidth,
    y: document.documentElement.scrollHeight - innerHeight,
  }));
  expect(overflow.x).toBeLessThanOrEqual(1);
  expect(overflow.y).toBeLessThanOrEqual(1);
}

async function fitsViewport(locator: Locator): Promise<void> {
  await expect(locator).toBeInViewport({ ratio: 1 });
}

for (const size of sizes) {
  test(`pages fit ${size.width}x${size.height} with scrolling inside content`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(size);
    await page.route('http://localhost:3000/auth/me', (route) =>
      route.fulfill({ json: { user: { id: '1', email: 'reviewer@example.com' } } }),
    );
    await page.route('http://localhost:3000/generation-history?*', (route) =>
      route.fulfill({
        json: {
          items: Array.from({ length: 20 }, (_, i) => ({
            id: String(i),
            title: `Generation ${i + 1}: Requirements for managing a project`,
            updatedAt: '2026-10-26T12:00:00Z',
            sourceName: 'A long project requirements document.docx',
          })),
          page: 1,
          hasMore: true,
        },
      }),
    );
    await page.route('http://localhost:3000/generation-history/*', (route) =>
      route.fulfill({
        json: {
          id: '0',
          title: 'Generation 1: Requirements for managing a project',
          updatedAt: '2026-10-26T12:00:00Z',
          sourceName: 'A long project requirements document.docx',
          summary: Array.from(
            { length: 60 },
            (_, i) => `- Feature: Saved item ${i + 1} - Detailed requirements`,
          ).join('\n'),
        },
      }),
    );
    let finishGeneration!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishGeneration = resolve;
    });
    await page.route('http://localhost:3000/summary', async (route) => {
      await pending;
      await route.fulfill({
        json: {
          title: 'Project requirements',
          summary: Array.from(
            { length: 50 },
            (_, i) => `- Feature: Item ${i + 1} - Detailed project requirements`,
          ).join('\n'),
          saved: false,
          saveError: 'Saving failed. Export your requirements before leaving.',
        },
      });
    });
    await page.goto('/create');
    for (const locator of [
      page.locator('#source'),
      page.locator('#results'),
      page.getByLabel('Project description'),
      page.getByRole('button', { name: 'Generate requirements' }),
    ]) {
      await fitsViewport(locator);
    }
    await fitsPage(page);
    await page.screenshot({ path: testInfo.outputPath('create-empty.png') });
    await page.getByLabel('Project description').fill('Build a project management application.');
    await page.getByRole('button', { name: 'Generate requirements' }).click();
    await expect(page.getByRole('status')).toContainText('Generating');
    await fitsViewport(page.locator('#results'));
    await fitsPage(page);
    finishGeneration();
    const content = page.getByRole('region', { name: 'Generated requirement content' });
    await expect(content.getByText('Feature: Item 50', { exact: true })).toBeAttached();
    await fitsViewport(page.getByRole('button', { name: 'Export' }));
    await fitsViewport(page.getByRole('button', { name: 'Generate requirements' }));
    await content.focus();
    await content.press('End');
    await expect(
      content.getByText('Detailed project requirements', { exact: true }).last(),
    ).toBeInViewport();
    await fitsPage(page);
    await page.screenshot({ path: testInfo.outputPath('create-generated.png') });
    await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Edit requirements', exact: true });
    await fitsViewport(editor);
    expect((await editor.boundingBox())!.height).toBeGreaterThan(0);
    await fitsViewport(page.getByRole('button', { name: 'Save changes', exact: true }));
    await fitsViewport(page.getByRole('button', { name: 'Cancel', exact: true }));
    await fitsPage(page);
    await page.screenshot({ path: testInfo.outputPath('create-editor.png') });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByLabel('Choose TXT, PDF, or DOCX files').setInputFiles({
      name: 'A very long source requirements filename for the responsive layout.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Project requirements'),
    });
    const removeFile = page.getByRole('button', { name: /^Remove A very long/ });
    await removeFile.scrollIntoViewIfNeeded();
    await fitsViewport(removeFile);
    await page.getByRole('button', { name: 'Generate requirements' }).click();
    await expect(
      page.getByText('Use either a description or one file. Remove the extra input first.'),
    ).toBeVisible();
    await fitsViewport(page.getByRole('button', { name: 'Generate requirements' }));
    await fitsPage(page);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await fitsViewport(page.getByRole('navigation', { name: 'Main menu' }));
    const iconsLoaded = Promise.all(
      ['file-export-solid-full.svg'].map(async (filename) => {
        const response = await page.waitForResponse((result) => result.url().endsWith(filename));
        expect(response.ok()).toBe(true);
        await response.finished();
      }),
    );
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await iconsLoaded;
    const history = page.getByRole('region', { name: 'Generation history table' });
    await expect(history.getByRole('button', { name: /View Generation 1:/ })).toBeVisible();
    await fitsViewport(history.getByRole('button', { name: /View Generation 1:/ }));
    await fitsViewport(history.getByRole('button', { name: /Export Generation 1:/ }));
    await fitsViewport(page.getByRole('navigation', { name: 'Generation history pages' }));
    expect(await history.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await history.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await fitsPage(page);
    await page.screenshot({ path: testInfo.outputPath('dashboard.png') });
    await history.getByRole('button', { name: /View Generation 1:/ }).click();
    await expect(
      page.getByRole('dialog', { name: 'Generated requirements', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
    await fitsViewport(page.getByRole('dialog', { name: 'Edit requirements', exact: true }));
    await expect(
      page
        .getByRole('dialog')
        .getByText('A long project requirements document.docx', { exact: true }),
    ).toBeVisible();
    expect(
      await page
        .getByRole('dialog', { name: 'Edit requirements', exact: true })
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    const savedContent = editor.getByRole('region', { name: 'Requirement editor' });
    await expect(savedContent).toContainText('Saved item 60');
    const requirementsPanel = editor.getByRole('region', {
      name: 'Generated requirements',
      exact: true,
    });
    const detailsPanel = editor.getByRole('complementary', { name: 'Generation details' });
    const requirementsBounds = (await requirementsPanel.boundingBox())!;
    const detailsBounds = (await detailsPanel.boundingBox())!;
    if (size.width >= 768) {
      expect(requirementsBounds.x + requirementsBounds.width).toBeLessThanOrEqual(
        detailsBounds.x + 1,
      );
    } else {
      expect(detailsBounds.y + detailsBounds.height).toBeLessThanOrEqual(requirementsBounds.y + 1);
    }
    expect(await savedContent.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await savedContent.focus();
    await page.keyboard.press('Control+End');
    await fitsViewport(page.getByRole('button', { name: 'Close generation' }));
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    const save = editor.getByRole('button', { name: 'Save changes', exact: true });
    await fitsViewport(cancel);
    await fitsViewport(save);
    await expect(save).toBeDisabled();
    await fitsPage(page);
    await page.screenshot({ path: testInfo.outputPath('saved-generation-modal.png') });
    await cancel.click();
    await expect(
      page.getByRole('dialog', { name: 'Edit requirements', exact: true }),
    ).not.toBeVisible();
    await page.unroute('http://localhost:3000/auth/me');
    await page.route('http://localhost:3000/auth/me', (route) => route.fulfill({ status: 401 }));
    for (const route of ['/login', '/signup']) {
      await page.goto(route);
      await expect(page.locator('header').getByRole('link')).toHaveCount(0);
      await expect(page.locator('header').getByRole('button')).toHaveCount(0);
      await expect(
        page.locator('header').getByRole('img', { name: 'Urban Science' }),
      ).toBeVisible();
      await fitsViewport(page.locator('form'));
      await page
        .getByRole('button', {
          name: route === '/login' ? 'Log in' : 'Create account',
          exact: true,
        })
        .scrollIntoViewIfNeeded();
      await fitsPage(page);
      await page.screenshot({ path: testInfo.outputPath(`${route.slice(1)}.png`) });
    }
  });
}
