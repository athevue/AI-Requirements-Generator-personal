import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The signup page has its own copy of auth-rules.ts. This fails if the two
// copies drift apart, so the frontend and backend always check the same rules.
describe('auth-rules', () => {
  // Everything after the header comment (which names the other file)
  const rulesCode = (relativePath: string) =>
    readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')
      .replace(/\r\n/g, '\n')
      .replace(/^(\/\/.*\n)+/, '');

  it('matches the frontend copy exactly', () => {
    expect(
      rulesCode('../../../../frontend/src/app/features/auth/auth-rules.ts'),
    ).toBe(rulesCode('./auth-rules.ts'));
  });
});
