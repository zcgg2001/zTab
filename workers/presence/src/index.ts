import { DurableObject } from 'cloudflare:workers';

const ACTIVE_WINDOW_MS = 90_000;
const MAX_ACTIVE_SESSIONS = 10_000;
const ALLOWED_ORIGINS = new Set(['https://ctab.505zc.me', 'https://ztab.505zc.me']);

interface Env {
  PRESENCE: DurableObjectNamespace<Presence>;
}

interface SessionCountRow extends Record<string, SqlStorageValue> {
  count: number;
}

interface OldestSessionRow extends Record<string, SqlStorageValue> {
  last_seen: number | null;
}

interface HeartbeatBody {
  sessionId?: unknown;
}

function responseHeaders(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
}

function jsonResponse(body: unknown, origin: string, status = 200) {
  return Response.json(body, {
    status,
    headers: responseHeaders(origin),
  });
}

export class Presence extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS active_sessions (
          session_id TEXT PRIMARY KEY,
          last_seen INTEGER NOT NULL
        )
      `);
    });
  }

  async heartbeat(sessionId: string): Promise<number> {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM active_sessions WHERE last_seen <= ?', now - ACTIVE_WINDOW_MS);

    const existing = this.ctx.storage.sql
      .exec<{ session_id: string } & Record<string, SqlStorageValue>>(
        'SELECT session_id FROM active_sessions WHERE session_id = ?',
        sessionId,
      )
      .toArray();
    const countBeforeHeartbeat = this.countActiveSessions(now);
    if (existing.length || countBeforeHeartbeat < MAX_ACTIVE_SESSIONS) {
      this.ctx.storage.sql.exec(
        `INSERT INTO active_sessions (session_id, last_seen) VALUES (?, ?)
         ON CONFLICT(session_id) DO UPDATE SET last_seen = excluded.last_seen`,
        sessionId,
        now,
      );
    }

    const count = this.countActiveSessions(now);
    await this.scheduleCleanup(now);
    return count;
  }

  async count(): Promise<number> {
    const now = Date.now();
    this.ctx.storage.sql.exec('DELETE FROM active_sessions WHERE last_seen <= ?', now - ACTIVE_WINDOW_MS);
    const count = this.countActiveSessions(now);
    await this.scheduleCleanup(now);
    return count;
  }

  async alarm(): Promise<void> {
    await this.count();
  }

  private countActiveSessions(now: number): number {
    const rows = this.ctx.storage.sql
      .exec<SessionCountRow>('SELECT COUNT(*) AS count FROM active_sessions WHERE last_seen > ?', now - ACTIVE_WINDOW_MS)
      .toArray();
    return Number(rows[0]?.count ?? 0);
  }

  private async scheduleCleanup(now: number): Promise<void> {
    const rows = this.ctx.storage.sql
      .exec<OldestSessionRow>('SELECT MIN(last_seen) AS last_seen FROM active_sessions')
      .toArray();
    const oldestSession = rows[0]?.last_seen;

    if (oldestSession === null || oldestSession === undefined) {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    await this.ctx.storage.setAlarm(Math.max(now + 1_000, oldestSession + ACTIVE_WINDOW_MS + 1));
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
      return Response.json({ error: 'origin_not_allowed' }, { status: 403 });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: responseHeaders(origin) });
    }

    const presence = env.PRESENCE.getByName('ztab-homepage');

    if (request.method === 'GET' && new URL(request.url).pathname === '/count') {
      return jsonResponse({ count: await presence.count(), activeWindowSeconds: ACTIVE_WINDOW_MS / 1_000 }, origin);
    }

    if (request.method === 'POST' && new URL(request.url).pathname === '/heartbeat') {
      const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (contentType !== 'text/plain' && contentType !== 'application/json') {
        return jsonResponse({ error: 'content_type_not_supported' }, origin, 415);
      }

      try {
        const rawBody = await request.text();
        if (rawBody.length > 256) return jsonResponse({ error: 'payload_too_large' }, origin, 413);

        const body = JSON.parse(rawBody) as HeartbeatBody;
        if (typeof body.sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.sessionId)) {
          return jsonResponse({ error: 'invalid_session_id' }, origin, 400);
        }

        const count = await presence.heartbeat(body.sessionId);
        return jsonResponse({ count, activeWindowSeconds: ACTIVE_WINDOW_MS / 1_000 }, origin);
      } catch {
        return jsonResponse({ error: 'invalid_request' }, origin, 400);
      }
    }

    return jsonResponse({ error: 'not_found' }, origin, 404);
  },
} satisfies ExportedHandler<Env>;
