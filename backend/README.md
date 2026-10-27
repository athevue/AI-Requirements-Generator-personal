# API setup

This is the NestJS API for the Urban Science AI Requirements Generator. It uses PostgreSQL, Drizzle ORM, and Drizzle Kit. Node.js 24 LTS and npm are required.

## Local setup

1. Install packages with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to the PostgreSQL database for this environment. Keep `.env` out of source control. The database itself must already exist.
3. Start the API with `npm run start:dev`. It listens at `http://localhost:3000/`. Set `OPENROUTER_API_KEY` in `.env` for requirements generation. `OPENROUTER_MODEL` defaults to `google/gemini-3.8-flash`; `OPENROUTER_FALLBACK_MODEL` defaults to `openai/gpt-4o-mini`. OpenRouter tries the fallback when the primary model fails. Requests time out after 60 seconds; failures return 502. Text, TXT, DOCX, and PDF inputs return `{ title, summary, saved }` with save details and require a valid session cookie. PDF text is extracted locally with PDFParse before being sent to OpenRouter. Scanned PDFs without extractable text are rejected; extracted text follows the same 20,000-word limit (words are separated by whitespace) as other inputs.

The database module validates `DATABASE_URL` during application startup and provides one managed PostgreSQL connection pool through Nest's Drizzle integration. Nest closes the pool on shutdown. The auth feature's `UsersRepository` injects this connection for account queries. The root endpoint does not query the database. The API accepts browser requests from `localhost:4200`.

## Schema and migrations

Define PostgreSQL tables with `drizzle-orm/pg-core` and export them from the database schema. The Drizzle Kit configuration uses the `postgresql` dialect. Generated migration SQL and snapshots belong in version control.

| Command               | Purpose                                                                                |
| --------------------- | -------------------------------------------------------------------------------------- |
| `npm run db:generate` | Generate a migration after changing the schema; review the resulting SQL and snapshot. |
| `npm run db:migrate`  | Apply pending migrations to the database identified by `DATABASE_URL`.                 |

Run migrations as an explicit deployment step. Do not run them at application startup or use schema push on a shared database. If adopting an existing populated database, introspect and baseline it before generating an initial migration. The first migration creates the `users` table used by signup and login (`POST /auth/signup`, `POST /auth/login`).

## Checks

Run `npm run build`, `npm run lint`, `npm test`, and `npm run test:e2e` for backend changes. The end-to-end starter test uses a placeholder PostgreSQL URL and does not require a running database because its endpoint makes no query. Tests for future database features should use an isolated PostgreSQL test database.

## Dashboard history

Successful `POST /summary` requests return an AI-generated `title`, the existing `summary`, and `saved`. When saving succeeds, `entry` contains `id`, `title`, `sourceName`, and `updatedAt`; when it fails, `saveError` explains that generated requirements should be exported before leaving. Titles are generated in the same OpenRouter request as the requirements.

`GET /generation-history?page=1` returns only the signed-in user's metadata, newest first, with 25 entries per page and `hasMore`. Apply the additive `dashboard_history` migration explicitly before using this feature. It leaves existing prototype tables untouched. Apply `20261026173244_save_generation_summary` to store the full generated requirements text on new saves and same-draft updates. `GET /generation-history/:id` returns the signed-in user's metadata and nullable `summary`; another user's or missing ID returns 404, an invalid UUID returns 400. Existing metadata-only entries keep a null summary because their earlier output cannot be reconstructed. List responses omit requirements text. Uploaded document content and original pasted source text are not persisted. The additive nullable column needs no backfill; deploy the migration before the new API. The migration takes a brief table lock, so use a bounded lock timeout for deployment. If rollback is needed, revert the application while retaining the unused nullable column to preserve saved text.

The history persistence API suite requires `TEST_DATABASE_URL` or `DATABASE_URL` pointing to a non-production PostgreSQL database. It creates an isolated schema, applies versioned migrations there, and rolls the transaction back after testing; application data and migration history are not changed.
