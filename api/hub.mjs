import { neon } from '@neondatabase/serverless';
import { curseForge } from '../src/curseforge.mjs';
import worker from '../src/index.mjs';

export function adapter(sql) {
  function prepare(query, args = []) {
    let index = 0;
    const text = query.replace(/\?/g, () => `$${++index}`);
    const exec = () => sql.query(text, args, { fullResults: true });
    return {
      bind: (...values) => prepare(query, values),
      exec,
      async first() { return (await exec()).rows[0] ?? null; },
      async all() { return { results: (await exec()).rows }; },
      async run() { return { meta: { changes: (await exec()).rowCount } }; },
    };
  }
  return { prepare, batch: statements => sql.transaction(statements.map(statement => statement.exec())) };
}

async function readiness(connection) {
  let databaseReady = false;
  let pairingReady = false;
  let databaseState = 'missing_config';
  if (connection) {
    try {
      const sql = neon(connection);
      const [schema] = await sql`SELECT
        to_regclass('users') IS NOT NULL AND
        to_regclass('sessions') IS NOT NULL AND
        to_regclass('challenges') IS NOT NULL AND
        to_regclass('pairs') IS NOT NULL AS pairing,
        to_regclass('wallets') IS NOT NULL AND
        to_regclass('inventory') IS NOT NULL AND
        to_regclass('daily_rewards') IS NOT NULL AND
        to_regprocedure('amy_buy(text,text,bigint,integer)') IS NOT NULL AND
        to_regprocedure('amy_claim_daily(text,bigint)') IS NOT NULL AND
        to_regclass('cosmetics') IS NOT NULL AND
        to_regclass('client_presence') IS NOT NULL AND
        to_regclass('blocks') IS NOT NULL AND
        to_regclass('world_invites') IS NOT NULL AS store`;
      if (schema?.pairing === true) {
        await sql`SELECT u.id, s.hash, c.id, p.hash
          FROM users u CROSS JOIN sessions s CROSS JOIN challenges c CROSS JOIN pairs p LIMIT 0`;
        pairingReady = true;
      }
      if (pairingReady && schema?.store === true) {
        await sql`SELECT id, price FROM cosmetics LIMIT 1`;
        databaseReady = true;
      }
      databaseState = databaseReady ? 'ready' : 'migration_required';
    } catch (error) {
      const code = error?.code;
      if (code === '28P01' || code === '28000') databaseState = 'invalid_credentials';
      else if (code === '42501') databaseState = 'database_permissions';
      else if (code === '42P01' || code === '42703') databaseState = 'migration_required';
      else if (code === '3D000') databaseState = 'database_not_found';
      else if (!/^[A-Z0-9]{5}$/.test(code ?? '') || code.startsWith('08')) databaseState = 'connection_failed';
      else databaseState = 'query_failed';
      console.error('Hub readiness check failed:', databaseState);
    }
  }
  return Response.json({
    ok: true, service: 'AmyClient Hub', version: 2, databaseReady, pairingReady, databaseState,
  }, { headers: { 'Cache-Control': 'no-store' }, status: databaseReady ? 200 : 503 });
}

export default {
  async fetch(request) {
    try {
      const url = new URL(request.url);
      const path = url.searchParams.get('hubpath');
      if (path !== null) {
        url.pathname = '/api/' + path;
        url.searchParams.delete('hubpath');
      }
      const connection = process.env.DATABASE_URL?.trim();
      if (url.pathname === '/api/health' && request.method === 'GET') return await readiness(connection);
      if (url.pathname === '/api/mods/curseforge') return await curseForge(request, url);
      if (!connection) return Response.json({ error: 'Baza Hub nie jest skonfigurowana.' }, { status: 503 });
      const env = { DB: adapter(neon(connection)), OWNER_UUID: process.env.OWNER_UUID };
      return await worker.fetch(new Request(url, request), env);
    } catch (error) {
      const code = /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : 'unavailable';
      console.error('Hub request failed:', code);
      return Response.json({ error: 'Błąd serwera Hub.' }, { status: 500 });
    }
  },
};
