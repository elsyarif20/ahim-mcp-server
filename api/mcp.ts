import { createMcpHandler } from '@modelcontextprotocol/server';
import { createHash } from 'node:crypto';
import { createAhimMcpServer } from '../src/lib/mcp.js';
import { getDb } from '../src/lib/db.js';
import { authenticateBearer, isAllowedOrigin, tokenFingerprint, validHostHeader } from '../src/lib/security.js';

const MCP_PATH = '/api/mcp';
const RATE_LIMIT_PER_MINUTE = 120;

function jsonError(status: number, message: string, headers: HeadersInit = {}) {
  return Response.json({ error: message }, { status, headers });
}

async function enforceRateLimit(token: string, request: Request): Promise<boolean> {
  const sql = getDb();
  const ip = request.headers.get('x-real-ip') ?? 'unknown';
  const tokenHash = createHash('sha256').update(token).digest('hex').slice(0, 16);
  const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 16);
  const bucket = `${tokenHash}:${ipHash}`;
  const rows = await sql`
    INSERT INTO ahim_mcp_rate_limits (bucket_key, window_start, hits)
    VALUES (${bucket}, date_trunc('minute', NOW()), 1)
    ON CONFLICT (bucket_key, window_start)
    DO UPDATE SET hits = ahim_mcp_rate_limits.hits + 1
    RETURNING hits
  `;
  return Number(rows[0]?.hits ?? 0) <= RATE_LIMIT_PER_MINUTE;
}

const mcpHandler = createMcpHandler(({ authInfo }) => {
  const role = authInfo?.scopes?.includes('admin') ? 'admin' : 'reader';
  return createAhimMcpServer(role, authInfo?.clientId ?? 'unknown-client');
});

export default {
  async fetch(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    if (request.method === 'OPTIONS') {
      if (!isAllowedOrigin(origin)) return jsonError(403, 'Origin tidak diizinkan.');
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, Last-Event-ID',
          'Access-Control-Max-Age': '600',
          ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {})
        }
      });
    }

    if (new URL(request.url).pathname !== MCP_PATH) return jsonError(404, 'Not found.');
    const contentLength = Number(request.headers.get('content-length') ?? '0');
    if (contentLength > 1_048_576) return jsonError(413, 'Request body terlalu besar.');
    if (!validHostHeader(request)) return jsonError(400, 'Host header tidak valid.');
    if (!isAllowedOrigin(origin)) return jsonError(403, 'Origin tidak diizinkan.');

    const authorization = request.headers.get('authorization');
    const auth = authenticateBearer(authorization);
    if (!auth) return jsonError(401, 'Bearer token tidak valid atau belum dikonfigurasi.', { 'WWW-Authenticate': 'Bearer' });

    const rawToken = authorization!.slice(7).trim();
    try {
      if (!await enforceRateLimit(rawToken, request)) {
        return jsonError(429, 'Batas permintaan terlampaui. Coba lagi satu menit kemudian.');
      }
    } catch (error) {
      console.error('MCP rate limit check failed:', error);
      return jsonError(503, 'Pemeriksaan keamanan sementara tidak tersedia.');
    }

    try {
      const response = await mcpHandler.fetch(request, {
        authInfo: {
          token: tokenFingerprint(rawToken),
          clientId: auth.clientId,
          scopes: auth.role === 'admin' ? ['read', 'write', 'admin'] : ['read'],
          expiresAt: Math.floor(Date.now() / 1000) + 3600
        }
      });
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Content-Type-Options', 'nosniff');
      if (origin) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Vary', 'Origin');
      }
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      console.error('MCP request failed:', error);
      return jsonError(500, 'Permintaan MCP gagal diproses.');
    }
  }
};
