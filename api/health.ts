import { checkDatabase } from '../src/lib/db.js';

export default {
  async fetch(): Promise<Response> {
    const database = await checkDatabase();
    return Response.json({
      service: 'AHIM MCP Server',
      status: database.ok ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      database: database.ok ? { status: 'connected', latencyMs: database.latencyMs } : { status: 'unavailable' }
    }, { status: database.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
  }
};
