# Frontend

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.1.8.

## Development server

To start a local development server, run:

```bash
npm start
```

Once the server is running, open `http://localhost:4200/`. Start the backend separately with a configured PostgreSQL database and Gemini credentials to use signup, login, and requirements generation. Login state is currently held in browser memory and is cleared on refresh.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

Angular's test builder runs unit and regression specs with Vitest. For a single run, use:

```bash
npm run test:unit
```

Use `npm run test:coverage` for a coverage report. `npm test` runs in watch mode in an interactive terminal.

## Running end-to-end tests

The frontend uses Playwright for browser tests. Install its Chromium browser once after installing npm packages:

```bash
npx playwright install chromium
```

Then run `npm run test:e2e`. Playwright starts the Angular development server automatically and uses a single Chromium project. Run `npm run test:e2e:ui` for its interactive runner. Browser reports and test artifacts are ignored by Git.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
