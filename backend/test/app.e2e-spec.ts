import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.config.js';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
    vi.stubEnv('GEMINI_API_KEY', 'test-api-key');
    vi.stubEnv('GEMINI_MODEL', 'test-model');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  // Fails validation before any database query, so no database is needed
  it('/auth/signup (POST) rejects a bad email with 400', () => {
    return request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email: 'bad', username: 'warif_h', password: 'hunter22abc' })
      .expect(400);
  });

  it('allows browser preflights from both local frontend origins', async () => {
    for (const origin of ['http://localhost:4200', 'http://127.0.0.1:4200']) {
      await request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .expect(204)
        .expect('Access-Control-Allow-Origin', origin);
    }
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
});
