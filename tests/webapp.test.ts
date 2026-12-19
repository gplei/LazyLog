import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Server } from 'node:http';
import { test } from 'node:test';

const projectRoot = process.cwd();
const port = 3107;
const baseURL = `http://127.0.0.1:${port}`;
let testRoot = '';
let server: Server | undefined;

const testEnvironment = () => ({
  ...process.env,
  NODE_ENV: 'test',
  PORT: String(port),
  HOST: '127.0.0.1',
  DATA_ROOT: path.join(testRoot, 'data'),
  BACKUP_ROOT: path.join(testRoot, 'backup'),
  SQLITE_DB_DIR: 'db',
  SQLITE_LAZYLOG_DB_DIR: 'lazylog',
  SQLITE_TRADE_DB_DIR: 'trade',
  SQLITE_TRANSACTION_DB_DIR: 'transaction',
  SQLITE_HAYDAY_DB_DIR: 'hayday',
  UPLOAD_DIR: 'uploads',
  UPLOAD_PUBLIC_PATH: '/uploads',
  DEFAULT_IMAGE_PATH: 'favorite/default.jpg',
  FAVICON_DIR: 'favicons',
  FAVICON_PUBLIC_PATH: '/favicons',
});

function runSetup() {
  const result = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/scripts/setup.ts'], {
    cwd: projectRoot,
    env: testEnvironment(),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, `Test database setup failed:\n${result.stdout}\n${result.stderr}`);
}

test('Web API smoke flow works against an isolated database', async () => {
  testRoot = await mkdtemp(path.join(os.tmpdir(), 'lazylog-web-test-'));
  try {
    runSetup();
    for (const [key, value] of Object.entries(testEnvironment())) {
      if (value !== undefined) process.env[key] = value;
    }
    const { createApp } = await import('../server/app');
    server = createApp().listen(port, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server?.once('listening', () => resolve());
      server?.once('error', reject);
    });

    const healthResponse = await fetch(`${baseURL}/health`);
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), { ok: true });

    const form = new FormData();
    form.set('raw_text', 'Automated Web API test Log');
    form.set('entry_date', '2026-01-02');
    form.set('tags', 'AutomatedTest');
    form.set('client_uuid', randomUUID());

    const createResponse = await fetch(`${baseURL}/api/entry`, { method: 'POST', body: form });
    assert.equal(createResponse.status, 201);
    const created = await createResponse.json() as { id: number };
    assert.ok(Number.isInteger(created.id));

    const listResponse = await fetch(`${baseURL}/api/entries?tag=AutomatedTest`);
    assert.equal(listResponse.status, 200);
    const listed = await listResponse.json() as { entries: Array<{ id: number; raw_text: string }>; total: number };
    assert.equal(listed.total, 1);
    assert.equal(listed.entries[0]?.id, created.id);
    assert.equal(listed.entries[0]?.raw_text, 'Automated Web API test Log');
  } finally {
    await new Promise<void>((resolve) => {
      if (!server) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    const { closePool } = await import('../server/db/pool');
    await closePool();
    if (testRoot) await rm(testRoot, { recursive: true, force: true });
  }
});
