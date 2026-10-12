import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';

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
      .send({ email: 'bad', password: 'Hunter22abc!' })
      .expect(400);
  });

  it('/auth/signup (POST) rejects a weak password with 400', () => {
    return request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email: 'a@b.co', password: 'hunter22abc' })
      .expect(400);
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
});
