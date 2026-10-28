import { expect, test, type Download, type Page } from '@playwright/test';

interface RequirementRow {
  type: string;
  label: string;
  title: string;
  description: string;
  metrics: Record<string, string>;
}

const originalSummary = [
  '- Feature: Booking - Reserve rooms | Priority: 2 | Effort: 5',
  '- Backlog Item: Room search - Find available rooms | Business Value: 20',
  '- Task: Old task - Remove me | Priority: 3 | Remaining Work: 4',
  '- Backlog Item: Reservations - Manage room reservations',
  '- Task: Confirm booking - Send booking confirmation',
  'Additional context.',
].join('\n');

async function mockEditableGeneration(page: Page, saved = true) {
  const state = {
    summary: originalSummary,
    saveFailures: 0,
    writes: [] as RequirementRow[][],
    created: 0,
  };
  const entry = {
    id: 'generation-editable',
    title: 'Room Booking',
    sourceName: 'Description',
    hasSummary: true,
    updatedAt: '2026-10-27T12:00:00Z',
  };
  const detail = () => ({ ...entry, summary: state.summary });
  await page.route('http://localhost:3000/auth/me', (route) =>
    route.fulfill({ json: { user: { id: '1', email: 'warif@example.com' } } }),
  );
  await page.route('http://localhost:3000/generation-history?*', (route) =>
    route.fulfill({ json: { items: [entry], page: 1, hasMore: false } }),
  );
  await page.route('http://localhost:3000/generation-history/generation-editable', (route) => {
    if (route.request().method() !== 'PATCH') return route.fulfill({ json: detail() });
    const rows = route.request().postDataJSON().rows as RequirementRow[];
    state.writes.push(rows);
    if (state.saveFailures > 0) {
      state.saveFailures--;
      return route.fulfill({ status: 503, json: { message: 'Save temporarily unavailable' } });
    }
    state.summary = JSON.stringify({ format: 'requirements-v1', rows });
    entry.updatedAt = '2026-10-27T13:00:00Z';
    return route.fulfill({ json: detail() });
  });
  await page.route('http://localhost:3000/generation-history', (route) => {
    const rows = route.request().postDataJSON().rows as RequirementRow[];
    state.writes.push(rows);
    state.created++;
    state.summary = JSON.stringify({ format: 'requirements-v1', rows });
    return route.fulfill({ status: 201, json: detail() });
  });
  await page.route('http://localhost:3000/summary', (route) =>
    route.fulfill({
      json: {
        title: entry.title,
        summary: originalSummary,
        saved,
        ...(saved ? { entry } : { saveError: 'Dashboard entry could not be saved.' }),
      },
    }),
  );
  return state;
}

async function generate(page: Page) {
  await page.goto('/create');
  await page.getByLabel('Project description').fill('Build a room booking app');
  await page.getByRole('button', { name: 'Generate requirements', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Feature: Booking', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  return page.getByRole('dialog', { name: 'Edit requirements', exact: true });
}

async function downloadText(download: Download): Promise<string> {
  const chunks: Buffer[] = [];
  const stream = await download.createReadStream();
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

test('shared editor discards drafts and persists edits across Create, Dashboard, refresh, and CSV', async ({
  page,
}, testInfo) => {
  const state = await mockEditableGeneration(page);
  const editor = await generate(page);
  const title = editor.getByLabel('Title', { exact: true });
  await title.fill('Discard this');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Discard changes?' })
    .getByRole('button', { name: 'Discard changes', exact: true })
    .click();
  await expect(editor).not.toBeVisible();
  expect(state.writes).toHaveLength(0);
  await expect(page.getByRole('heading', { name: 'Feature: Booking', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await expect(title).toHaveValue('Booking');
  await expect(editor.getByLabel('Priority', { exact: true })).toHaveValue('2');
  await expect(editor.getByLabel('Effort', { exact: true })).toHaveValue('5');
  await title.fill('Room "booking", updated');
  await editor.getByLabel('Description', { exact: true }).fill('Reserve rooms\nwith approval');
  await editor.getByLabel('Priority', { exact: true }).selectOption('1');
  await editor.getByLabel('Effort', { exact: true }).selectOption('8');
  await editor.getByRole('button', { name: 'Edit Task: Old task', exact: true }).click();
  await editor.getByRole('button', { name: 'Delete requirement', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Delete requirement', exact: true })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await editor.getByRole('button', { name: 'Edit Backlog item: Room search', exact: true }).click();
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText(/type/i);
  await editor.getByLabel('Type', { exact: true }).selectOption('task');
  await editor
    .getByLabel('Parent', { exact: true })
    .selectOption({ label: 'Backlog item: Room search' });
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText(/title/i);
  await title.fill('Approve booking');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText(/description/i);
  await editor.getByLabel('Description', { exact: true }).fill('Approve room reservations.');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect(state.writes).toHaveLength(1);
  const savedView = page.getByRole('dialog', { name: 'Generated requirements', exact: true });
  await expect(savedView).toBeVisible();
  await expect(savedView.getByRole('region', { name: 'Requirement content' })).toContainText(
    'Task: Approve booking',
  );
  await expect(savedView.getByRole('status')).toContainText('Changes saved.');
  await savedView.getByRole('button', { name: 'Close generation', exact: true }).click();
  await expect(page.getByRole('alertdialog')).not.toBeVisible();
  const content = page.getByRole('region', { name: 'Generated requirement content' });
  await expect(content).toContainText('Room "booking", updated');
  await expect(content).toContainText('Task: Approve booking');
  await expect(content).toContainText('Additional context.');
  await expect(content).not.toContainText('Old task');

  const createDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const createCsv = await downloadText(await createDownload);
  expect(createCsv).toContain('"Room ""booking"", updated"');
  expect(createCsv).toContain('"Reserve rooms\nwith approval","1","8"');
  expect(createCsv).toContain(
    '"Task","","","Approve booking","Approve room reservations.","2","","","",""',
  );
  expect(createCsv).not.toContain('Old task');

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation', { name: 'Main menu' })
    .getByRole('link', { name: 'Dashboard' })
    .click();
  await page.getByRole('button', { name: 'View Room Booking', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Generated requirements', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('dialog input, dialog textarea, dialog [draggable="true"]'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await expect(editor).toBeVisible();
  expect(await page.locator('dialog:modal').count()).toBe(1);
  await expect(title).toHaveValue('Room "booking", updated');
  await editor.getByRole('button', { name: 'Edit Task: Approve booking', exact: true }).click();
  await expect(editor.getByLabel('Description', { exact: true })).toHaveValue(
    'Approve room reservations.',
  );
  await title.fill('Dashboard approval');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect(state.writes).toHaveLength(2);
  const readingView = page.getByRole('dialog', { name: 'Generated requirements', exact: true });
  await expect(readingView).toBeVisible();
  await expect(
    readingView.getByRole('region', { name: 'Requirement content', exact: true }),
  ).toContainText('Dashboard approval');
  await expect(readingView.locator('input, textarea, [draggable="true"]')).toHaveCount(0);
  await expect(readingView.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('requirements-reading-modal.png') });
  await page.reload();
  await page.getByRole('button', { name: 'View Room Booking', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Generated requirements', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('dialog input, dialog textarea, dialog [draggable="true"]'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await expect(
    editor.getByRole('button', { name: 'Edit Task: Dashboard approval', exact: true }),
  ).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(readingView).toBeVisible();
  await expect(readingView.locator('input, textarea, [draggable="true"]')).toHaveCount(0);
  await readingView.getByRole('button', { name: 'Close generation', exact: true }).click();
  const dashboardDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Room Booking', exact: true }).click();
  const dashboardCsv = await downloadText(await dashboardDownload);
  expect(dashboardCsv).toContain(
    '"Task","","","Dashboard approval","Approve room reservations.","2"',
  );
  expect(dashboardCsv).not.toContain('Old task');
});

test('adding requirements, type changes, subtree undo and failed saves work on mobile', async ({
  page,
}, testInfo) => {
  const state = await mockEditableGeneration(page);
  const editor = await generate(page);
  await editor.getByRole('button', { name: 'Edit Backlog item: Room search', exact: true }).click();
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('backlog item');
  await editor.getByLabel('Parent', { exact: true }).selectOption({ label: 'Feature: Booking' });
  await editor.getByLabel('Title', { exact: true }).fill('Availability');
  await editor.getByLabel('Description', { exact: true }).fill('Check room availability.');
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('task');
  await editor
    .getByLabel('Parent', { exact: true })
    .selectOption({ label: 'Backlog item: Availability' });
  await editor.getByLabel('Title', { exact: true }).fill('Validate room');
  await editor.getByLabel('Description', { exact: true }).fill('Validate the selected room.');
  expect(
    await editor
      .locator('article button[aria-expanded]')
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute('aria-label')?.replace(/^Edit /, '')),
      ),
  ).toEqual([
    'Feature: Booking',
    'Backlog item: Room search',
    'Task: Old task',
    'Backlog item: Reservations',
    'Task: Confirm booking',
    'Note: Additional context.',
    'Backlog item: Availability',
    'Task: Validate room',
  ]);

  await editor.getByRole('button', { name: 'Edit Task: Old task', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('feature');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText(/parent|placement|feature/i);
  expect(state.writes).toHaveLength(0);
  await editor.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor.getByLabel('Type', { exact: true })).toHaveValue('task');

  await editor
    .getByRole('button', { name: 'Edit Backlog item: Availability', exact: true })
    .click();
  await editor.getByRole('button', { name: 'Delete requirement', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Delete requirement', exact: true })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(
    editor.getByRole('button', { name: 'Edit Task: Validate room', exact: true }),
  ).toHaveCount(0);
  await editor.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    editor.getByRole('button', { name: 'Edit Task: Validate room', exact: true }),
  ).toBeVisible();
  await editor
    .getByRole('button', { name: 'Edit Backlog item: Reservations', exact: true })
    .click();
  await editor.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('backlog item');
  await editor.getByLabel('Parent', { exact: true }).selectOption({ label: 'Feature: Booking' });
  await editor.getByLabel('Title', { exact: true }).fill('Check capacity');
  await editor
    .getByLabel('Description', { exact: true })
    .fill('Check room capacity before reserving.');

  await editor.getByRole('button', { name: 'Edit Task: Old task', exact: true }).click();
  await editor.getByLabel('Type', { exact: true }).selectOption('backlog item');
  await editor.getByLabel('Parent', { exact: true }).selectOption({ label: 'Feature: Booking' });
  await expect(editor.getByLabel('Parent', { exact: true })).toHaveValue('requirement-1');
  await editor
    .getByRole('button', { name: 'Edit Backlog item: Check capacity', exact: true })
    .click();

  await page.setViewportSize({ width: 375, height: 812 });
  const bounds = (await editor.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await editor.getByLabel('Title', { exact: true }).scrollIntoViewIfNeeded();
  await expect(editor.getByLabel('Title', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('requirement-editor-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('requirement-editor-desktop.png') });

  state.saveFailures = 1;
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText(/save|try again|unavailable/i);
  await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('Check capacity');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].filter((row) => row.type !== 'text').map((row) => row.title)).toEqual([
    'Booking',
    'Room search',
    'Reservations',
    'Confirm booking',
    'Availability',
    'Validate room',
    'Check capacity',
    'Old task',
  ]);
});

test('saving an initially unsaved generation creates Dashboard content once', async ({ page }) => {
  const state = await mockEditableGeneration(page, false);
  const editor = await generate(page);
  await editor.getByLabel('Title', { exact: true }).fill('Recovered booking');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect(state.created).toBe(1);
  const savedView = page.getByRole('dialog', { name: 'Generated requirements', exact: true });
  await expect(savedView).toBeVisible();
  await savedView.getByRole('button', { name: 'Edit requirements', exact: true }).click();
  await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('Recovered booking');
  await editor.getByLabel('Description', { exact: true }).fill('Recover and reserve rooms.');
  await editor.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect(state.created).toBe(1);
  expect(state.writes).toHaveLength(2);
});
