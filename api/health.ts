import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkDatabase } from '../src/lib/db.js';

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  const database = await checkDatabase();
  res.setHeader('Cache-Control', 'no-store');
  return res.status(database.ok ? 200 : 503).json({
    service: 'AHIM MCP Server',
    status: database.ok ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    database: database.ok ? { status: 'connected', latencyMs: database.latencyMs } : { status: 'unavailable' }
  });
}
