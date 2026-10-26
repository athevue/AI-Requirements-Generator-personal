import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.config.js';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
    vi.stubEnv('OPENROUTER_API_KEY', 'test-api-key');
    vi.stubEnv('JWT_SECRET', 'test-jwt-secret');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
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
      .send({ email: 'bad', password: 'Hunter22abc!' })
      .expect(400);
  });

  it('allows browser preflights from the localhost frontend', async () => {
    await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204)
      .expect('Access-Control-Allow-Origin', 'http://localhost:4200')
      .expect('Access-Control-Allow-Credentials', 'true');
  });

  it('does not allow browser requests from the old numeric loopback origin', async () => {
    const response = await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://127.0.0.1:4200')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('/auth/signup (POST) rejects a weak password with 400', () => {
    return request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email: 'a@b.co', password: 'hunter22abc' })
      .expect(400);
  });

  // Without a session cookie the app's endpoints are locked
  it('/summary (POST) needs a login', () => {
    return request(app.getHttpServer())
      .post('/summary')
      .field('text', 'Build a login page')
      .expect(401);
  });

  it('/admin/users (GET) needs a login', () => {
    return request(app.getHttpServer()).get('/admin/users').expect(401);
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
});
