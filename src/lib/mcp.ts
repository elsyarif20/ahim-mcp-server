import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { getDb } from './db.js';
import type { McpRole } from './security.js';
import { getRaportIntegrationStatus } from './raport-adapter.js';

function textResult(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

function requireAdmin(role: McpRole) {
  if (role !== 'admin') throw new Error('Operasi ini memerlukan token admin.');
}

async function writeAudit(actor: string, action: string, resourceType: string, resourceId: string | null, metadata: Record<string, unknown> = {}) {
  const sql = getDb();
  await sql`
    INSERT INTO ahim_audit_logs (actor, action, resource_type, resource_id, metadata)
    VALUES (${actor}, ${action}, ${resourceType}, ${resourceId}, ${JSON.stringify(metadata)}::jsonb)
  `;
}

export function createAhimMcpServer(role: McpRole, clientId: string) {
  const server = new McpServer({ name: 'AHIM MCP Server', version: '1.0.0' });

  server.registerTool('ahim_system_status', {
    description: 'Memeriksa status layanan AHIM MCP dan koneksi database.',
    inputSchema: z.object({})
  }, async () => {
    const sql = getDb();
    const rows = (await sql`SELECT NOW() AS server_time, current_database() AS database_name`) as unknown as Record<string, any>[];
    return textResult({ service: 'AHIM MCP Server', status: 'ok', database: rows[0] });
  });

  server.registerTool('list_integrations', {
    description: 'Menampilkan daftar aplikasi yang terdaftar di ekosistem AHIM.',
    inputSchema: z.object({
      status: z.enum(['active', 'pending', 'maintenance', 'disabled']).optional(),
      category: z.string().min(2).max(60).optional(),
      limit: z.number().int().min(1).max(100).default(50)
    })
  }, async ({ status, category, limit }) => {
    const sql = getDb();
    const rows = (await sql`
      SELECT slug, name, description, category, base_url, status, capabilities, created_at, updated_at
      FROM ahim_integrations
      WHERE (${status ?? null}::text IS NULL OR status = ${status ?? null})
        AND (${category ?? null}::text IS NULL OR category = ${category ?? null})
      ORDER BY name ASC LIMIT ${limit}
    `) as unknown as Record<string, any>[];
    return textResult({ count: rows.length, integrations: rows });
  });

  server.registerTool('get_integration', {
    description: 'Mengambil informasi satu aplikasi dari registry AHIM berdasarkan slug.',
    inputSchema: z.object({ slug: z.string().min(2).max(63) })
  }, async ({ slug }) => {
    const sql = getDb();
    const rows = (await sql`
      SELECT slug, name, description, category, base_url, status, capabilities, metadata, created_at, updated_at
      FROM ahim_integrations WHERE slug = ${slug} LIMIT 1
    `) as unknown as Record<string, any>[];
    return textResult(rows[0] ?? { error: 'Integrasi tidak ditemukan', slug });
  });

  server.registerTool('register_integration', {
    description: 'Mendaftarkan aplikasi baru ke registry AHIM. Khusus admin.',
    inputSchema: z.object({
      slug: z.string().min(2).max(63).regex(/^[a-z0-9][a-z0-9-]+$/),
      name: z.string().min(2).max(120),
      description: z.string().max(1000).default(''),
      category: z.string().min(2).max(60).default('general'),
      baseUrl: z.string().url().startsWith('https://').optional(),
      capabilities: z.array(z.string().min(1).max(60)).max(30).default([])
    })
  }, async ({ slug, name, description, category, baseUrl, capabilities }) => {
    requireAdmin(role);
    const sql = getDb();
    const rows = (await sql`
      INSERT INTO ahim_integrations (slug, name, description, category, base_url, capabilities, created_by)
      VALUES (${slug}, ${name}, ${description}, ${category}, ${baseUrl ?? null}, ${JSON.stringify(capabilities)}::jsonb, ${clientId})
      RETURNING id, slug, name, description, category, base_url, status, capabilities, created_at
    `) as unknown as Record<string, any>[];
    await writeAudit(clientId, 'integration.register', 'integration', String(rows[0].id), { slug, category });
    return textResult(rows[0]);
  });

  server.registerTool('update_integration_status', {
    description: 'Mengubah status operasional aplikasi yang terdaftar. Khusus admin.',
    inputSchema: z.object({
      slug: z.string().min(2).max(63),
      status: z.enum(['active', 'pending', 'maintenance', 'disabled'])
    })
  }, async ({ slug, status }) => {
    requireAdmin(role);
    const sql = getDb();
    const rows = (await sql`
      UPDATE ahim_integrations SET status = ${status}, updated_at = NOW()
      WHERE slug = ${slug}
      RETURNING id, slug, name, status, updated_at
    `) as unknown as Record<string, any>[];
    if (!rows[0]) return textResult({ error: 'Integrasi tidak ditemukan', slug });
    await writeAudit(clientId, 'integration.status.update', 'integration', String(rows[0].id), { status });
    return textResult(rows[0]);
  });

  server.registerTool('record_integration_event', {
    description: 'Mencatat peristiwa dari aplikasi terintegrasi ke log AHIM. Khusus admin.',
    inputSchema: z.object({
      slug: z.string().min(2).max(63),
      eventType: z.string().min(2).max(80).regex(/^[a-zA-Z0-9._-]+$/),
      payload: z.record(z.string(), z.unknown()).default({})
    })
  }, async ({ slug, eventType, payload }) => {
    requireAdmin(role);
    const sql = getDb();
    const rows = (await sql`SELECT id FROM ahim_integrations WHERE slug = ${slug} LIMIT 1`) as unknown as Record<string, any>[];
    if (!rows[0]) return textResult({ error: 'Integrasi tidak ditemukan', slug });
    const events = (await sql`
      INSERT INTO ahim_integration_events (integration_id, event_type, actor, payload)
      VALUES (${rows[0].id}, ${eventType}, ${clientId}, ${JSON.stringify(payload)}::jsonb)
      RETURNING id, event_type, actor, payload, created_at
    `) as unknown as Record<string, any>[];
    await writeAudit(clientId, 'integration.event.record', 'integration', String(rows[0].id), { eventType });
    return textResult(events[0]);
  });

  server.registerTool('list_recent_events', {
    description: 'Melihat catatan peristiwa terbaru dari seluruh aplikasi atau satu aplikasi.',
    inputSchema: z.object({
      slug: z.string().min(2).max(63).optional(),
      limit: z.number().int().min(1).max(100).default(25),
      includePayload: z.boolean().default(false)
    })
  }, async ({ slug, limit, includePayload }) => {
    if (includePayload) requireAdmin(role);
    const sql = getDb();
    const rows = (await sql`
      SELECT e.id, i.slug, i.name AS integration_name, e.event_type, e.actor,
        CASE WHEN ${includePayload} THEN e.payload ELSE '{}'::jsonb END AS payload, e.created_at
      FROM ahim_integration_events e
      JOIN ahim_integrations i ON i.id = e.integration_id
      WHERE (${slug ?? null}::text IS NULL OR i.slug = ${slug ?? null})
      ORDER BY e.created_at DESC LIMIT ${limit}
    `) as unknown as Record<string, any>[];
    return textResult({ count: rows.length, events: rows });
  });

  server.registerTool('get_audit_summary', {
    description: 'Mengambil ringkasan audit aktivitas administratif AHIM. Khusus admin.',
    inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(30) })
  }, async ({ limit }) => {
    requireAdmin(role);
    const sql = getDb();
    const rows = (await sql`
      SELECT id, actor, action, resource_type, resource_id, metadata, created_at
      FROM ahim_audit_logs ORDER BY created_at DESC LIMIT ${limit}
    `) as unknown as Record<string, any>[];
    return textResult({ count: rows.length, audit: rows });
  });


  server.registerTool('raport_integration_status', {
    description: 'Memeriksa koneksi terautentikasi AHIM ke Raport Integrasi 2026. Hanya metadata layanan dan status bridge; tidak mengembalikan data siswa, PIN, atau nilai.',
    inputSchema: z.object({})
  }, async () => {
    try {
      return textResult(await getRaportIntegrationStatus());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Adapter Raport tidak tersedia.';
      return {
        isError: true,
        content: [{ type: 'text' as const, text: JSON.stringify({ service: 'Raport Integrasi 2026', adapter: 'ahim-v1', status: 'unavailable', message }) }]
      };
    }
  });

  return server;
}
