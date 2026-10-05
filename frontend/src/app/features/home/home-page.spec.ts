import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomePage } from './home-page';

describe('HomePage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('shows the input and empty results areas', async () => {
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('Create Requirements');
    expect(page.querySelector('h1')?.closest('section')?.className).toContain('bg-white');
    expect(page.querySelector('header')?.textContent).toContain('AI Requirements Generator');
    expect(page.querySelector('#page-heading')?.parentElement?.textContent?.trim()).toBe(
      'Create Requirements',
    );
    expect(page.querySelector<HTMLImageElement>('header img[alt="Urban Science"]')?.src).toContain(
      '/usai-logo.svg',
    );
    expect(page.querySelector('textarea#source-text')).not.toBeNull();
    expect(page.querySelector('#results-heading')?.textContent).toContain('Generated requirements');
    expect(
      page.querySelector<HTMLButtonElement>('#results button[title="Export is not available yet"]')
        ?.disabled,
    ).toBe(true);
    expect(page.textContent).toContain('No requirements yet');
    expect(page.querySelector('a[aria-label="Log in"]')?.getAttribute('href')).toBe('/login');
    expect(page.querySelector('button[aria-label="Open navigation"]')).not.toBeNull();
  });

  it('formats generated requirements and removes the empty state', async () => {
    const summary = [
      '- Feature: Room Search - Find available rooms',
      '- Backlog Item: Filters - Filter by capacity',
      '  - Task: Empty state - Explain when no rooms match',
      'Additional context stays visible.',
    ].join('\n');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ summary }), { status: 200 }));
    try {
      const fixture = TestBed.createComponent(HomePage);
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const input = page.querySelector<HTMLTextAreaElement>('#source-text')!;
      input.value = 'Build a room booking app';
      input.dispatchEvent(new Event('input'));
      const generate = Array.from(page.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Generate requirements'),
      )!;
      generate.click();
      await fixture.whenStable();

      const results = page.querySelector('#results')!;
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(results.querySelector('h3')?.textContent).toBe('Feature: Room Search');
      expect(results.textContent).toContain('Filter by capacity');
      expect(results.textContent).toContain('Additional context stays visible.');
      expect(results.textContent).not.toContain('No requirements yet');
      expect(results.textContent).not.toContain('Your draft will appear');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('opens and closes the sidebar', async () => {
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).not.toBeNull();
    expect(page.querySelector('#main-navigation img[alt="Urban Science"]')).not.toBeNull();
    expect(page.querySelector('#main-navigation')?.textContent).toContain('Requirements Generator');
    expect(page.querySelector('#main-navigation a[href="/"]')).not.toBeNull();

    page.querySelector<HTMLAnchorElement>('#main-navigation a[href="/"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).toBeNull();
  });
});
