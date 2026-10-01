import type { INestApplication } from '@nestjs/common';

const frontendOrigins = ['http://localhost:4200', 'http://127.0.0.1:4200'];

export function configureApp(app: INestApplication): void {
  app.enableCors({ origin: frontendOrigins });
  app.enableShutdownHooks();
}
