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
import { GenerationHistoryRepository } from '../src/features/generation-history/generation-history.repository.js';

const fetchMock = vi.fn();

// A minimal generation that passes the requirements schema
function requirements(title: string, feature: string, detail: string) {
  return {
    schemaVersion: 1,
    title,
    description: detail,
    features: [
      {
        title: feature,
        description: detail,
        priority: 1,
        effort: 5,
        businessValue: 80,
        timeCriticality: 60,
        pbis: [
          {
            id: 'PBI-1',
            title: feature,
            description: detail,
            priority: 2,
            effort: 3,
            businessValue: 60,
            timeCriticality: 40,
            dependsOn: [],
            tasks: [
              {
                title: `Build ${feature}`,
                description: detail,
                priority: 2,
                remainingWork: 6,
              },
            ],
          },
        ],
      },
    ],
  };
}

function aiReply(title: string, feature: string, detail: string) {
  return new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify(requirements(title, feature, detail)),
          },
        },
      ],
    }),
  );
}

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
      aiReply('Room Booking', 'Search', 'Find rooms'),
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
      summary: JSON.stringify(
        requirements('Room Booking', 'Search', 'Find rooms'),
      ),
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
      aiReply(title, 'Updated', 'New requirements');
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
    expect(saved.body.summary).toBe(
      JSON.stringify(
        requirements('Updated booking', 'Updated', 'New requirements'),
      ),
    );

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

  it('round-trips structured edits and updates only the owned summary and timestamp', async () => {
    const rows = [
      {
        type: 'feature',
        label: 'Feature',
        title: '  Booking — "rooms" | Priority: 4  ',
        description: 'Line one\n- Task: text remains text | Effort: 8\nA, B; C',
        metrics: { Priority: '1', Effort: '13', 'Business Value': '80' },
      },
      {
        type: 'backlog item',
        label: 'Backlog item',
        title: 'Filter',
        description: '',
        metrics: {},
      },
      {
        type: 'task',
        label: 'Task',
        title: 'Build filters',
        description: '',
        metrics: { 'Remaining Work': '0' },
      },
      {
        type: 'text',
        label: '',
        title: '',
        description: '  Notes\nUnstructured **text**\n  ',
        metrics: {},
      },
    ];
    const created = await request(app!.getHttpServer())
      .post('/generation-history')
      .set('Cookie', cookie)
      .send({
        rows: rows.map((row) => ({ ...row, label: 'untrusted' })),
        sourceName: 'meeting.docx',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      title: rows[0].title.trim(),
      sourceName: 'meeting.docx',
      updatedAt: expect.any(String),
    });
    expect(JSON.parse(created.body.summary)).toEqual({
      format: 'requirements-v1',
      rows,
    });
    expect(created.body).not.toHaveProperty('userId');
    const loaded = await request(app!.getHttpServer())
      .get(`/generation-history/${created.body.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(loaded.body).toEqual(created.body);

    const editedRows = [
      { ...rows[0], title: 'Changed requirement', description: 'New\ntext' },
    ];
    const edited = await request(app!.getHttpServer())
      .patch(`/generation-history/${created.body.id}`)
      .set('Cookie', cookie)
      .send({ rows: editedRows, sourceName: 'should-not-replace.docx' })
      .expect(200);
    expect(edited.body).toMatchObject({
      id: created.body.id,
      title: created.body.title,
      sourceName: created.body.sourceName,
    });
    expect(Date.parse(edited.body.updatedAt)).toBeGreaterThan(
      Date.parse(created.body.updatedAt),
    );
    expect(JSON.parse(edited.body.summary)).toEqual({
      format: 'requirements-v1',
      rows: editedRows,
    });

    const emptied = await request(app!.getHttpServer())
      .patch(`/generation-history/${created.body.id}`)
      .set('Cookie', cookie)
      .send({ rows: [] })
      .expect(200);
    expect(JSON.parse(emptied.body.summary)).toEqual({
      format: 'requirements-v1',
      rows: [],
    });
    const history = await request(app!.getHttpServer())
      .get('/generation-history')
      .set('Cookie', cookie)
      .expect(200);
    expect(
      history.body.items.filter(
        (item: { id: string }) => item.id === created.body.id,
      ),
    ).toEqual([
      {
        id: created.body.id,
        title: created.body.title,
        sourceName: created.body.sourceName,
        updatedAt: emptied.body.updatedAt,
        hasSummary: true,
      },
    ]);
  });

  it('rejects foreign edits, invalid payloads and failed writes without changing the original', async () => {
    const id = randomUUID();
    await client.query(
      'INSERT INTO generation_history (id,user_id,title,source_name,summary) VALUES ($1,$2,$3,$4,$5)',
      [
        id,
        userId,
        'Original generation',
        'source.txt',
        '- Feature: Original - Original description',
      ],
    );
    const getOriginal = () =>
      request(app!.getHttpServer())
        .get(`/generation-history/${id}`)
        .set('Cookie', cookie)
        .expect(200);
    const original = (await getOriginal()).body;
    const rows = [
      {
        type: 'task',
        title: 'Change',
        description: 'Description',
        metrics: { 'Remaining Work': '1' },
      },
    ];

    await request(app!.getHttpServer())
      .patch(`/generation-history/${id}`)
      .set('Cookie', otherCookie)
      .send({ rows })
      .expect(404);
    await request(app!.getHttpServer())
      .patch(`/generation-history/${randomUUID()}`)
      .set('Cookie', cookie)
      .send({ rows })
      .expect(404);
    await request(app!.getHttpServer())
      .patch('/generation-history/invalid-id')
      .set('Cookie', cookie)
      .send({ rows })
      .expect(400);
    for (const body of [
      {},
      { rows: [{ ...rows[0], title: '  ' }] },
      { rows: [{ ...rows[0], metrics: { Priority: '5' } }] },
      { rows: [{ ...rows[0], metrics: { 'Remaining Work': '-1' } }] },
      { rows: [{ ...rows[0], description: 'word '.repeat(20_000) }] },
    ]) {
      await request(app!.getHttpServer())
        .patch(`/generation-history/${id}`)
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
    }
    expect((await getOriginal()).body).toEqual(original);

    const repository = app!.get(GenerationHistoryRepository);
    const failedUpdate = vi
      .spyOn(repository, 'updateEdited')
      .mockRejectedValueOnce(new Error('Database unavailable'));
    await request(app!.getHttpServer())
      .patch(`/generation-history/${id}`)
      .set('Cookie', cookie)
      .send({ rows })
      .expect(503);
    failedUpdate.mockRestore();
    expect((await getOriginal()).body).toEqual(original);
    await request(app!.getHttpServer())
      .patch(`/generation-history/${id}`)
      .send({ rows })
      .expect(401);
    await request(app!.getHttpServer())
      .post('/generation-history')
      .send({ rows })
      .expect(401);

    const failedCreate = vi
      .spyOn(repository, 'createEdited')
      .mockRejectedValueOnce(new Error('Database unavailable'));
    const before = await client.query(
      'SELECT count(*) FROM generation_history WHERE user_id=$1',
      [userId],
    );
    await request(app!.getHttpServer())
      .post('/generation-history')
      .set('Cookie', cookie)
      .send({ rows })
      .expect(503);
    failedCreate.mockRestore();
    const after = await client.query(
      'SELECT count(*) FROM generation_history WHERE user_id=$1',
      [userId],
    );
    expect(after.rows).toEqual(before.rows);
  });

  it('accepts a 20,000-word edit larger than the default JSON parser limit', async () => {
    const row = {
      type: 'feature',
      title: 'Transcript',
      description: 'meeting '.repeat(19_999),
      metrics: {},
    };
    const created = await request(app!.getHttpServer())
      .post('/generation-history')
      .set('Cookie', cookie)
      .send({ rows: [row] })
      .expect(201);
    expect(JSON.parse(created.body.summary)).toEqual({
      format: 'requirements-v1',
      rows: [{ ...row, label: 'Feature' }],
    });
    await request(app!.getHttpServer())
      .patch(`/generation-history/${created.body.id}`)
      .set('Cookie', cookie)
      .send({ rows: [{ ...row, description: `${row.description}extra` }] })
      .expect(400);
    const unchanged = await request(app!.getHttpServer())
      .get(`/generation-history/${created.body.id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(unchanged.body).toEqual(created.body);
  });

  it('holds a new generation that matches a saved one until the user keeps it', async () => {
    const count = async () =>
      (
        await client.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM generation_history WHERE user_id = $1',
          [userId],
        )
      ).rows[0].n;
    const booking = () =>
      aiReply(
        'Study Room Booking',
        'Study room reservations',
        'Students reserve library study rooms by floor and check room availability on a calendar',
      );
    const generate = (sessionCookie: string) =>
      request(app!.getHttpServer())
        .post('/summary')
        .set('Cookie', sessionCookie)
        .field('text', 'Study room booking notes')
        .expect(201);
    const before = await count();

    fetchMock.mockResolvedValueOnce(booking());
    const first = await generate(cookie);
    expect(first.body).toMatchObject({
      saved: true,
      matches: [],
      similarityChecked: true,
    });

    fetchMock.mockResolvedValueOnce(booking());
    const repeat = await generate(cookie);
    expect(repeat.body).toMatchObject({
      saved: false,
      matches: [
        { id: first.body.entry.id, title: 'Study Room Booking', score: 1 },
      ],
    });
    expect(repeat.body).not.toHaveProperty('entry');
    expect(await count()).toBe(before + 1);

    const kept = await request(app!.getHttpServer())
      .post('/summary/save')
      .set('Cookie', cookie)
      .send({ summary: repeat.body.summary, sourceName: 'notes.txt' })
      .expect(201);
    expect(kept.body).toMatchObject({
      saved: true,
      entry: { title: 'Study Room Booking', sourceName: 'notes.txt' },
    });
    expect(kept.body.entry.id).not.toBe(first.body.entry.id);
    expect(await count()).toBe(before + 2);

    // Another user's saved generations are never compared
    fetchMock.mockResolvedValueOnce(booking());
    const other = await generate(otherCookie);
    expect(other.body).toMatchObject({ saved: true, matches: [] });

    await request(app!.getHttpServer())
      .post('/summary/save')
      .set('Cookie', cookie)
      .send({ summary: { title: 'Not a generation' } })
      .expect(400);
    await request(app!.getHttpServer())
      .post('/summary/save')
      .send({ summary: repeat.body.summary })
      .expect(401);
    expect(await count()).toBe(before + 2);
  });
});
