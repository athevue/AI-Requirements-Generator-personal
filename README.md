# Urban Science AI Requirements Generator

Wayne State University Senior Capstone project for Urban Science.

## Current Technology Stack

Frontend:

- Angular
- TypeScript
- Tailwind CSS

Backend:

- Node.js
- NestJS
- TypeScript

Database:

- PostgreSQL
- Drizzle ORM and Drizzle Kit

AI:

- OpenRouter Google Gemini
- OpenRouter API with a fallback OpenAI Model

Version Control:

- Git
- GitHub

## Project Structure

`frontend/` — Angular frontend application

`backend/` — NestJS backend application

Database schema, connection setup, and migrations belong to the NestJS backend.

`docs/` — Reserved for project documentation

## Installation

Use Node.js 24 LTS. Run these commands from the repository root:

Frontend:

```sh
cd frontend
npm install
```

Backend:

```sh
cd backend
npm install
copy .env.example .env
```

Edit `backend/.env` with a valid PostgreSQL connection string before starting the API. Create the PostgreSQL database separately; migrations are run explicitly. See the backend README for migration commands.

## Running the Frontend

From the repository root:

```sh
cd frontend
npm start
```

Open http://localhost:4200/.

## Running the Backend

From the repository root:

```sh
cd backend
npm run start:dev
```

The API listens at http://localhost:3000/. Create Requirements sends text, TXT, PDF, and DOCX files to `POST /summary` for Gemini generation through OpenRouter. Signup and login use `POST /auth/signup` and `POST /auth/login` with the PostgreSQL `users` table. A session cookie keeps login active after refresh.

## Full verification

After changes, check changed files with Prettier and run the commands below from each application directory. Install each application's npm dependencies and Playwright Chromium before the first run.

Backend: `npx tsc --noEmit -p tsconfig.json`, `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`.

Frontend: `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc --noEmit -p tsconfig.spec.json`, `npx tsc --noEmit -p tsconfig.e2e.json`, `npm run build`, `npm run test:unit`, `npm run test:e2e`.
