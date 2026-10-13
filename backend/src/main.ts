import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { configureApp } from './app.config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(cookieParser());
  configureApp(app);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
