import { TestBed } from '@angular/core/testing';
import { FileUpload } from './file-upload';

describe('FileUpload', () => {
  it('accepts multiple TXT, PDF, and DOCX files and lets the user remove one', async () => {
    const fixture = TestBed.createComponent(FileUpload);
    await fixture.whenStable();

    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    expect(input.accept).toContain('.txt');
    expect(input.accept).toContain('.pdf');
    expect(input.accept).toContain('.docx');

    const files = [
      new File(['requirements'], 'requirements.txt', { type: 'text/plain' }),
      new File(['%PDF'], 'brief.pdf', { type: 'application/pdf' }),
      new File(['document'], 'brief.docx'),
    ];
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('requirements.txt');
    expect(page.textContent).toContain('brief.pdf');
    expect(page.textContent).toContain('brief.docx');
    expect(page.textContent).toContain('Selected files (3)');

    page.querySelector<HTMLButtonElement>('button[aria-label="Remove requirements.txt"]')?.click();
    await fixture.whenStable();
    expect(page.textContent).not.toContain('requirements.txt');
    expect(page.textContent).toContain('Selected files (2)');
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
    expect(page.textContent).not.toContain('Selected files');
  });

  it('adds multiple files dropped into the drop zone', async () => {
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

    expect(page.textContent).toContain('first.txt');
    expect(page.textContent).toContain('second.pdf');
    expect(page.textContent).toContain('Selected files (2)');
  });
});
