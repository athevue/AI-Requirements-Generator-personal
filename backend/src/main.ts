import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Reads the session cookie on each request
  app.use(cookieParser());

  // Allowing frontend to contact the backend and send the session cookie
  app.enableCors({
    origin: 'http://localhost:4200',
    credentials: true,
  });

  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
