import type { INestApplication } from '@nestjs/common';
import { json } from 'express';

const frontendOrigins = ['http://localhost:4200'];

export function configureApp(app: INestApplication): void {
  app.use(json({ limit: '2mb' }));
  app.enableCors({ origin: frontendOrigins, credentials: true });
  app.enableShutdownHooks();
}
