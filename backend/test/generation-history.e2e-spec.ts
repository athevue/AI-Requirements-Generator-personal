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
    const detail = await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(detail.body).toEqual({
      ...result.body.entry,
      summary: '- Feature: Search - Find rooms',
    });
    expect(detail.body).not.toHaveProperty('userId');
    await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .set('Cookie', otherCookie)
      .expect(404);
    await request(app!.getHttpServer())
      .get(`/generation-history/${result.body.entry.id}`)
      .expect(401);
    await request(app!.getHttpServer())
      .get(`/generation-history/${randomUUID()}`)
      .set('Cookie', cookie)
      .expect(404);
    await request(app!.getHttpServer())
      .get('/generation-history/bad-id')
      .set('Cookie', cookie)
      .expect(400);

    for (let i = 0; i < 2; i++) {
      const history = await request(app!.getHttpServer())
        .get('/generation-history')
        .set('Cookie', cookie)
        .expect(200);
      expect(history.body.items).toEqual([
        { ...result.body.entry, hasSummary: true },
      ]);
      expect(history.body.items[0]).not.toHaveProperty('summary');
    }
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

  it('regenerates in place, rejects other users and preserves metadata after failure', async () => {
    const original = (
      await request(app!.getHttpServer())
        .get('/generation-history')
        .set('Cookie', cookie)
        .expect(200)
    ).body.items[0];
    const reply = (title: string) =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title,
                  summary: '- Feature: Updated - New requirements',
                }),
              },
            },
          ],
        }),
      );
    fetchMock.mockResolvedValue(reply('Updated booking'));
    const updated = await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('text', 'Build a room booking app')
      .field('generationId', original.id)
      .expect(201);
    expect(updated.body).toMatchObject({
      saved: true,
      entry: { id: original.id, title: 'Updated booking' },
    });
    expect(Date.parse(updated.body.entry.updatedAt)).toBeGreaterThan(
      Date.parse(original.updatedAt),
    );
    const list = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', cookie)
      .expect(200);
    expect(list.body.items).toEqual([
      { ...updated.body.entry, hasSummary: true },
    ]);
    const calls = fetchMock.mock.calls.length;
    await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', otherCookie)
      .field('text', 'Source')
      .field('generationId', original.id)
      .expect(404);
    await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('text', 'Source')
      .field('generationId', randomUUID())
      .expect(404);
    await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('text', 'Source')
      .field('generationId', 'bad-id')
      .expect(400);
    expect(fetchMock.mock.calls).toHaveLength(calls);
    fetchMock.mockRejectedValueOnce(new Error('Provider unavailable'));
    await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('text', 'Source')
      .field('generationId', original.id)
      .expect(502);
    const afterFailure = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', cookie)
      .expect(200);
    expect(afterFailure.body.items).toEqual([
      { ...updated.body.entry, hasSummary: true },
    ]);
    const saved = await request(app!.getHttpServer())
      .get(`/generation-history/${original.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(saved.body.summary).toBe('- Feature: Updated - New requirements');

    fetchMock.mockResolvedValue(reply('PDF booking'));
    const pdf = await request(app!.getHttpServer())
      .post('/summary')
      .set('Cookie', cookie)
      .field('generationId', original.id)
      .attach(
        'file',
        readFileSync(
          new URL(
            '../../docs/test-documents-for-importing/StudyRoomExample.pdf',
            import.meta.url,
          ),
        ),
        'source.pdf',
      )
      .expect(201);
    expect(pdf.body).toMatchObject({
      saved: true,
      entry: { id: original.id, sourceName: 'source.pdf' },
    });
  });

  it('keeps existing metadata-only rows readable without fabricating requirements', async () => {
    const id = randomUUID();
    await client.query(
      'INSERT INTO generation_history (id,user_id,title,source_name) VALUES ($1,$2,$3,$4)',
      [id, userId, 'Legacy generation', 'source.txt'],
    );
    const legacy = await request(app!.getHttpServer())
      .get(`/generation-history/${id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(legacy.body).toMatchObject({
      title: 'Legacy generation',
      summary: null,
    });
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
