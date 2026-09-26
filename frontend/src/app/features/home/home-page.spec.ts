import { TestBed } from '@angular/core/testing';
import { HomePage } from './home-page';

describe('HomePage', () => {
  it('shows the input and results areas without implying generation is ready', async () => {
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toContain('AI Requirements Generator');
    expect(page.querySelector<HTMLImageElement>('header img[alt="Urban Science"]')?.src).toContain(
      '/usai-logo.svg',
    );
    expect(page.querySelector('textarea#source-text')).not.toBeNull();
    expect(page.querySelector('#results-heading')?.textContent).toContain('Generated requirements');
    expect(page.textContent).toContain('No requirements yet');
    expect(page.querySelector('button[aria-label="Log in"]:disabled')).not.toBeNull();
    expect(page.querySelector('button[aria-label="Open navigation"]')).not.toBeNull();
  });

  it('opens and closes the sidebar', async () => {
    const fixture = TestBed.createComponent(HomePage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).not.toBeNull();
    expect(page.querySelector('#main-navigation img[alt="Urban Science"]')).not.toBeNull();
    expect(page.querySelector('#main-navigation')?.textContent).toContain(
      'Explore Other Applications',
    );

    page.querySelector<HTMLAnchorElement>('a[href="#source"]')?.click();
    await fixture.whenStable();
    expect(page.querySelector('#main-navigation')).toBeNull();
  });
});
