import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { SessionService } from '../src/services/auth/session.service.js';
import { configureApp } from '../src/app.config.js';

const fetchMock = vi.fn();

describe('Dashboard persistence (isolated PostgreSQL schema, rolled back)', () => {
  let app: INestApplication | undefined;
  let client: Client;
  let cookie: string;
  let otherCookie: string;
  const userId = randomUUID();
  const otherId = randomUUID();

  beforeAll(async () => {
    const connectionString =
      process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
    if (!connectionString)
      throw new Error(
        'Set TEST_DATABASE_URL or DATABASE_URL for the PostgreSQL persistence suite',
      );
    client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
    await client.connect();
    await client.query('BEGIN');
    const schema = `history_test_${randomUUID().replaceAll('-', '')}`;
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}"`);
    // Every migration, oldest first, so new ones are picked up automatically
    const migrations = new URL('../drizzle/', import.meta.url);
    for (const name of readdirSync(migrations).sort()) {
      const sql = readFileSync(
        new URL(`../drizzle/${name}/migration.sql`, import.meta.url),
        'utf8',
      );
      await client.query(sql);
    }
    await client.query(
      'INSERT INTO users (id, email, password_hash) VALUES ($1,$2,$3),($4,$5,$6)',
      [
        userId,
        'history@example.test',
        'unused',
        otherId,
        'other@example.test',
        'unused',
      ],
    );
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('JWT_SECRET', 'history-test-secret');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken())
      .useValue(drizzle({ client }))
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    configureApp(app);
    await app.init();
    const sessions = app.get(SessionService);
    cookie = `session=${await sessions.create(userId)}`;
    otherCookie = `session=${await sessions.create(otherId)}`;
  });

  afterAll(async () => {
    if (client) await client.query('ROLLBACK');
    await app?.close();
    await client?.end();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('saves generated metadata, reloads it, and isolates user history', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Room Booking',
                  summary: '- Feature: Search - Find rooms',
                }),
              },
            },
          ],
        }),
      ),
    );
    const result = await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('text', 'Build a room booking app')
      .expect(201);
    expect(result.body).toMatchObject({ title: 'Room Booking', saved: true });
    expect(result.body.entry.updatedAt).toEqual(expect.any(String));
    for (let i = 0; i < 2; i++) {
      const history = await request(app!.getHttpServer())
        .get('/generation-history')
        .set('Cookie', cookie)
        .expect(200);
      expect(history.body.items).toEqual([
        expect.objectContaining({ ...result.body.entry, hasSummary: true }),
      ]);
    }
    const detail = await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(detail.body).toEqual({ summary: '- Feature: Search - Find rooms' });
    await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .set('Cookie', otherCookie)
      .expect(404);
    await request(app!.getHttpServer())
      .get('/generation-history/not-a-uuid')
      .set('Cookie', cookie)
      .expect(400);
    const other = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', otherCookie)
      .expect(200);
    expect(other.body.items).toEqual([]);
    await request(app!.getHttpServer()).get('/generation-history').expect(401);
    await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .expect(401);
    await request(app!.getHttpServer())
      .get('/generation-history?page=0')
      .set('Cookie', cookie)
      .expect(400);
  });

  it('does not insert a history entry when OpenRouter fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Provider unavailable'));
    await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', otherCookie)
      .field('text', 'Build an app')
      .expect(502);
    const history = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', otherCookie)
      .expect(200);
    expect(history.body.items).toEqual([]);
  });

  it('paginates in deterministic newest-first order without returning another user’s entries', async () => {
    await client.query(
      "INSERT INTO generation_history (user_id,title,source_name,updated_at) SELECT $1, 'Item ' || n, 'Description', '2026-01-01'::timestamptz + n * interval '1 minute' FROM generate_series(1,26) n",
      [otherId],
    );
    const first = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', otherCookie)
      .expect(200);
    const second = await request(app!.getHttpServer())
      .get('/generation-history?page=2')
      .set('Cookie', otherCookie)
      .expect(200);
    expect(first.body.items).toHaveLength(25);
    expect(first.body.items[0].title).toBe('Item 26');
    expect(first.body.items[0].hasSummary).toBe(false);
    expect(first.body.hasMore).toBe(true);
    expect(
      second.body.items.map((entry: { title: string }) => entry.title),
    ).toEqual(['Item 1']);
    expect(second.body.hasMore).toBe(false);
  });
});
