import { TestBed } from '@angular/core/testing';
import { FileUpload } from './file-upload';

describe('FileUpload', () => {
  it('accepts one document, replaces the previous selection, and allows removal', async () => {
    const fixture = TestBed.createComponent(FileUpload);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const input = page.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(false);
    let previous = '';
    for (const name of ['requirements.txt', 'brief.pdf', 'brief.docx']) {
      Object.defineProperty(input, 'files', { configurable: true, value: [new File(['content'], name)] });
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(page.textContent).toContain(name);
      expect(page.textContent).toContain('Selected file');
      if (previous) expect(page.textContent).not.toContain(previous);
      expect(page.querySelectorAll('button[aria-label^="Remove "]').length).toBe(1);
      previous = name;
    }
    page.querySelector<HTMLButtonElement>('button[aria-label="Remove brief.docx"]')!.click();
    await fixture.whenStable();
    expect(page.textContent).not.toContain('Selected file');
  });

  it('rejects files outside TXT, PDF, and DOCX', async () => {
    const fixture = TestBed.createComponent(FileUpload);
    await fixture.whenStable();

    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['image'], 'image.png', { type: 'image/png' })],
    });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('choose a TXT, PDF, or DOCX file');
    expect(page.textContent).not.toContain('Selected file');
  });

  it('rejects multiple files dropped into the drop zone', async () => {
    const fixture = TestBed.createComponent(FileUpload);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    const input = page.querySelector('input[type="file"]') as HTMLInputElement;
    const dropZone = input.parentElement as HTMLElement;
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'dataTransfer', {
      value: {
        files: [
          new File(['first'], 'first.txt', { type: 'text/plain' }),
          new File(['second'], 'second.pdf', { type: 'application/pdf' }),
        ],
      },
    });

    dropZone.dispatchEvent(dropEvent);
    await fixture.whenStable();

    expect(page.textContent).toContain('Choose one document at a time.');
    expect(page.textContent).not.toContain('Selected file');
  });
});
