import { neonConfig } from '@neondatabase/serverless';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import hub from '../api/hub.mjs';

test('Vercel health distinguishes the pairing schema, store migration and Neon errors', async () => {
  const saved = process.env.DATABASE_URL;
  const fetchFunction = neonConfig.fetchFunction;
  let schema = { pairing: true, store: false };
  let sqlError;
  let calls = 0;
  neonConfig.fetchFunction = async (_url, options) => {
    calls++;
    if (sqlError) return Response.json({ code: sqlError, message: 'private test details' }, { status: 400 });
    const { query } = JSON.parse(options.body);
    if (query.includes('to_regclass')) {
      return Response.json({
        fields: [{ name: 'pairing', dataTypeID: 16 }, { name: 'store', dataTypeID: 16 }],
        rows: [[schema.pairing ? 't' : 'f', schema.store ? 't' : 'f']],
      });
    }
    return Response.json({ fields: [], rows: [] });
  };
  async function health(status, state, pairingReady, databaseReady) {
    const response = await hub.fetch(new Request('https://hub.invalid/api/hub?hubpath=health'));
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const body = await response.json();
    assert.deepEqual(body, { ok: true, service: 'AmyClient Hub', version: 2, databaseState: state, pairingReady, databaseReady });
  }
  try {
    delete process.env.DATABASE_URL;
    await health(503, 'missing_config', false, false);
    assert.equal(calls, 0);
    process.env.DATABASE_URL = 'postgresql://test:test@database.invalid/neondb?sslmode=require';
    await health(503, 'migration_required', true, false);
    schema = { pairing: true, store: true };
    await health(200, 'ready', true, true);
    schema = { pairing: false, store: false };
    await health(503, 'migration_required', false, false);
    sqlError = '28P01';
    await health(503, 'invalid_credentials', false, false);
    sqlError = '42501';
    await health(503, 'database_permissions', false, false);
  } finally {
    neonConfig.fetchFunction = fetchFunction;
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  }
});

test('the Vercel rewrite validates the challenge body before querying Neon', async () => {
  const saved = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test:test@database.invalid/neondb?sslmode=require';
  try {
    const response = await hub.fetch(new Request('https://hub.invalid/api/hub?hubpath=auth/challenge', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'Nieprawidłowy nick' });
  } finally {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  }
});
