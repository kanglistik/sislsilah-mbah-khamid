/*
  Silsilah Keluarga - server gratis di Cloudflare Pages (file _worker.js)

  Tugas file ini:
  1. Menyajikan halaman aplikasi (index.html).
  2. Menyediakan penyimpanan bersama lewat database D1 (gratis).
  3. Menolak semua permintaan data yang tidak membawa token keluarga.

  Yang perlu dipasang di Cloudflare (lihat panduan):
  - Binding D1 dengan nama variabel  DB
  - Variabel SETUP_CODE (kode rahasia untuk pengaturan awal)

  Semua isi data sudah dienkripsi oleh aplikasi sebelum dikirim ke sini,
  jadi server hanya menyimpan teks acak yang tidak bisa dibaca.
*/
let ready = null;

function ensureSchema(env) {
  if (!ready) {
    ready = env.DB.batch([
      env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, u INTEGER NOT NULL DEFAULT 0)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS kv_u ON kv(u)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'),
      env.DB.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('rev','0')")
    ]).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function getMeta(env, k) {
  const r = await env.DB.prepare('SELECT v FROM meta WHERE k=?').bind(k).first();
  return r ? r.v : null;
}

async function isAuthed(req, env) {
  const hash = await getMeta(env, 'tokhash');
  if (!hash) return false;
  const t = req.headers.get('x-token') || '';
  return t.length >= 20 && (await sha256(t)) === hash;
}

function writeRow(env, key, value) {
  return env.DB.batch([
    env.DB.prepare("INSERT INTO meta(k,v) VALUES('rev','1') ON CONFLICT(k) DO UPDATE SET v=CAST(CAST(v AS INTEGER)+1 AS TEXT)"),
    env.DB.prepare("INSERT OR REPLACE INTO kv(key,value,u) VALUES(?,?,(SELECT CAST(v AS INTEGER) FROM meta WHERE k='rev'))").bind(key, value),
    env.DB.prepare("SELECT v FROM meta WHERE k='rev'")
  ]);
}

function deleteRow(env, key) {
  return env.DB.batch([
    env.DB.prepare("INSERT INTO meta(k,v) VALUES('rev','1') ON CONFLICT(k) DO UPDATE SET v=CAST(CAST(v AS INTEGER)+1 AS TEXT)"),
    env.DB.prepare('DELETE FROM kv WHERE key=?').bind(key),
    env.DB.prepare("SELECT v FROM meta WHERE k='rev'")
  ]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      if (!env.ASSETS) {
        return new Response('Konfigurasi Cloudflare belum tepat: binding ASSETS tidak ditemukan. Deploy proyek ini ke Cloudflare Pages (atau aktifkan static assets binding).', {
          status: 500,
          headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
        });
      }
      return env.ASSETS.fetch(req);
    }

    const p = url.pathname;
    const m = req.method;
    if (p === '/api/hello') return new Response('silsilah-worker', { headers: { 'cache-control': 'no-store' } });

    if (p === '/api/status' && m === 'GET') {
      const hasCode = !!(env.SETUP_CODE && String(env.SETUP_CODE).trim());
      if (!env.DB) {
        return json({ worker: true, dbBound: false, dbReady: false, hasCode, configured: false, error: 'nodb' });
      }
      try {
        await ensureSchema(env);
        const row = await env.DB.prepare("SELECT value FROM kv WHERE key='cfg'").first();
        const hash = await getMeta(env, 'tokhash');
        return json({ worker: true, dbBound: true, dbReady: true, hasCode, configured: !!(row && hash), error: null });
      } catch (e) {
        ready = null;
        return json({ worker: true, dbBound: true, dbReady: false, hasCode, configured: false, error: String((e && e.message) || e) });
      }
    }

    if (!env.DB) return json({ error: 'nodb' }, 500);

    try {
      await ensureSchema(env);

      if (p === '/api/cfg' && m === 'GET') {
        const row = await env.DB.prepare("SELECT value FROM kv WHERE key='cfg'").first();
        const hash = await getMeta(env, 'tokhash');
        return json({ configured: !!(row && hash), cfg: row ? row.value : null, hasCode: !!(env.SETUP_CODE && String(env.SETUP_CODE).trim()) });
      }

      if (p === '/api/setup' && m === 'POST') {
        const setupCode = env.SETUP_CODE ? String(env.SETUP_CODE).trim() : '';
        if (!setupCode) return json({ error: 'nocode' }, 500);
        if ((req.headers.get('x-setup-code') || '').trim() !== setupCode) return json({ error: 'badcode' }, 403);
        const existingHash = await getMeta(env, 'tokhash');
        const existingCfg = await env.DB.prepare("SELECT key FROM kv WHERE key='cfg'").first();
        if (existingHash && existingCfg) return json({ error: 'exists' }, 409);
        const b = await req.json();
        if (!b || typeof b.token !== 'string' || b.token.length < 20 || typeof b.cfg !== 'string') return json({ error: 'bad' }, 400);
        const tokHash = await sha256(b.token);
        await env.DB.batch([
          env.DB.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('tokhash',?)").bind(tokHash),
          env.DB.prepare("INSERT INTO meta(k,v) VALUES('rev','1') ON CONFLICT(k) DO UPDATE SET v=CAST(CAST(v AS INTEGER)+1 AS TEXT)"),
          env.DB.prepare("INSERT OR REPLACE INTO kv(key,value,u) VALUES('cfg',?,(SELECT CAST(v AS INTEGER) FROM meta WHERE k='rev'))").bind(b.cfg)
        ]);
        return json({ ok: true });
      }

      if (!(await isAuthed(req, env))) return json({ error: 'forbidden' }, 403);

      if (p === '/api/sync' && m === 'GET') {
        let since = parseInt(url.searchParams.get('rev') || '0', 10) || 0;
        const rev = parseInt((await getMeta(env, 'rev')) || '0', 10);
        if (since === rev) return json({ same: true, rev });
        if (since > rev) since = 0;
        const rs = await env.DB.prepare('SELECT key,u FROM kv').all();
        const rows = rs.results || [];
        return json({ rev, keys: rows.map((r) => r.key), changes: rows.filter((r) => r.u > since).map((r) => ({ key: r.key, u: r.u })) });
      }

      if (p === '/api/kv') {
        const key = url.searchParams.get('key');
        if (!key || key.length > 200) return json({ error: 'bad' }, 400);
        if (m === 'GET') {
          const r = await env.DB.prepare('SELECT value FROM kv WHERE key=?').bind(key).first();
          return r
            ? new Response(r.value, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
            : new Response('', { status: 404 });
        }
        if (m === 'PUT') {
          const v = await req.text();
          if (v.length > 1900000) return json({ error: 'toolarge' }, 413);
          const rs = await writeRow(env, key, v);
          return json({ rev: parseInt(rs[2].results[0].v, 10) });
        }
        if (m === 'DELETE') {
          const rs = await deleteRow(env, key);
          return json({ rev: parseInt(rs[2].results[0].v, 10) });
        }
      }

      if (p === '/api/token' && m === 'POST') {
        const b = await req.json();
        if (!b || typeof b.token !== 'string' || b.token.length < 20) return json({ error: 'bad' }, 400);
        await env.DB.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('tokhash',?)").bind(await sha256(b.token)).run();
        return json({ ok: true });
      }

      return json({ error: 'notfound' }, 404);
    } catch (e) {
      if (String((e && e.message) || e).includes('no such table')) ready = null;
      return json({ error: String((e && e.message) || e) }, 500);
    }
  }
};
