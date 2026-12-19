import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createHash } from 'node:crypto';
import { createAhimMcpServer } from '../src/lib/mcp.js';
import { getDb } from '../src/lib/db.js';
import { authenticateBearer, isAllowedOrigin, tokenFingerprint, validHostHeader } from '../src/lib/security.js';

export const config = { api: { bodyParser: false } };

const MCP_PATH = '/api/mcp';
const RATE_LIMIT_PER_MINUTE = 120;
const MAX_BODY_BYTES = 1_048_576;

function jsonError(res: VercelResponse, status: number, message: string, headers: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  return res.status(status).json({ error: message });
}

async function readRequestBody(req: VercelRequest): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += part.length;
    if (total > MAX_BODY_BYTES) throw new Error('BODY_TOO_LARGE');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

async function toWebRequest(req: VercelRequest): Promise<Request> {
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? MCP_PATH, `https://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (typeof value === 'string') headers.set(key, value);
  }
  const body = await readRequestBody(req);
  return new Request(url, {
    method: req.method ?? 'POST',
    headers,
    ...(body ? { body: body.toString('utf8') } : {})
  });
}

async function enforceRateLimit(token: string, request: Request): Promise<boolean> {
  const sql = getDb();
  const ip = request.headers.get('x-real-ip') ?? 'unknown';
  const tokenHash = createHash('sha256').update(token).digest('hex').slice(0, 16);
  const ipHash = createHash('sha256').update(ip).digest('hex').slice(0, 16);
  const bucket = `${tokenHash}:${ipHash}`;
  const rows = (await sql`
    INSERT INTO ahim_mcp_rate_limits (bucket_key, window_start, hits)
    VALUES (${bucket}, date_trunc('minute', NOW()), 1)
    ON CONFLICT (bucket_key, window_start)
    DO UPDATE SET hits = ahim_mcp_rate_limits.hits + 1
    RETURNING hits
  `) as unknown as Record<string, any>[];
  return Number(rows[0]?.hits ?? 0) <= RATE_LIMIT_PER_MINUTE;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  let request: Request;
  try {
    request = await toWebRequest(req);
  } catch (error) {
    if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
      return jsonError(res, 413, 'Request body terlalu besar.');
    }
    console.error('Request parsing failed:', error);
    return jsonError(res, 400, 'Request tidak valid.');
  }

  const origin = request.headers.get('origin');
  if (request.method === 'OPTIONS') {
    if (!isAllowedOrigin(origin)) return jsonError(res, 403, 'Origin tidak diizinkan.');
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Session-Id, Last-Event-ID');
    res.setHeader('Access-Control-Max-Age', '600');
    return res.status(204).end();
  }

  if (new URL(request.url).pathname !== MCP_PATH) return jsonError(res, 404, 'Not found.');
  if (!validHostHeader(request)) return jsonError(res, 400, 'Host header tidak valid.');
  if (!isAllowedOrigin(origin)) return jsonError(res, 403, 'Origin tidak diizinkan.');

  const authorization = request.headers.get('authorization');
  const auth = authenticateBearer(authorization);
  if (!auth) return jsonError(res, 401, 'Bearer token tidak valid atau belum dikonfigurasi.', { 'WWW-Authenticate': 'Bearer' });

  const rawToken = authorization!.slice(7).trim();
  try {
    if (!await enforceRateLimit(rawToken, request)) {
      return jsonError(res, 429, 'Batas permintaan terlampaui. Coba lagi satu menit kemudian.');
    }
  } catch (error) {
    console.error('MCP rate limit check failed:', error);
    return jsonError(res, 503, 'Pemeriksaan keamanan sementara tidak tersedia.');
  }

  try {
    const mcpHandler = createMcpHandler(() => createAhimMcpServer(auth.role, auth.clientId));
    const response = await mcpHandler.fetch(request);
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return res.send(bytes);
  } catch (error) {
    console.error('MCP request failed:', error);
    return jsonError(res, 500, 'Permintaan MCP gagal diproses.');
  }
}
