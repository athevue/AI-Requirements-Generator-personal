// Creates the one root account during setup: npm run create-root
//
// Root signs in with a username instead of an email, can promote and demote
// admins, and can't be demoted or disabled. Set these in backend/.env first:
//   ROOT_USERNAME=root
//   ROOT_PASSWORD=<at least 16 characters with an uppercase letter, a number,
//                  and a special character>
// You can remove both lines from .env after the account is created.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const username = (process.env.ROOT_USERNAME ?? '').trim().toLowerCase();
const password = process.env.ROOT_PASSWORD ?? '';

// Lowercase letters, numbers, and underscores only, so it can never look
// like an email address someone could sign up with
const problems = [];
if (!/^[a-z0-9_]{3,30}$/.test(username)) {
  problems.push(
    'ROOT_USERNAME must be 3 to 30 lowercase letters, numbers, or underscores',
  );
}
if (password.length < 16)
  problems.push('ROOT_PASSWORD must be at least 16 characters');
if (!/[A-Z]/.test(password))
  problems.push('ROOT_PASSWORD needs an uppercase letter');
if (!/[0-9]/.test(password)) problems.push('ROOT_PASSWORD needs a number');
if (!/[^A-Za-z0-9\s]/.test(password))
  problems.push('ROOT_PASSWORD needs a special character');
if (!process.env.DATABASE_URL) problems.push('DATABASE_URL is not set');

if (problems.length > 0) {
  console.error('Root account not created:\n- ' + problems.join('\n- '));
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const root = await client.query("SELECT 1 FROM users WHERE role = 'root'");
  if (root.rowCount > 0) {
    console.error('Root account not created: a root account already exists.');
    process.exitCode = 1;
  } else {
    const taken = await client.query('SELECT 1 FROM users WHERE email = $1', [
      username,
    ]);
    if (taken.rowCount > 0) {
      console.error(
        `Root account not created: "${username}" is already in use.`,
      );
      process.exitCode = 1;
    } else {
      // Same hashing as signup: bcrypt with a cost of 10
      const passwordHash = await bcrypt.hash(password, 10);
      await client.query(
        "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'root')",
        [username, passwordHash],
      );
      console.log(
        `Root account "${username}" created. Sign in with this username.`,
      );
    }
  }
} finally {
  await client.end();
}
