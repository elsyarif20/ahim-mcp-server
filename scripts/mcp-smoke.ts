import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const endpoint = process.env.MCP_SERVER_URL?.trim()
  || 'https://ahim-mcp-server.vercel.app/api/mcp';
const token = process.env.MCP_READ_TOKEN?.trim();

if (!token) {
  console.error('MCP_READ_TOKEN belum diatur. Isi environment variable sebelum menjalankan tes.');
  process.exit(1);
}

function firstText(result: { content: Array<{ type: string; text?: string }> }): string {
  return result.content.find((part) => part.type === 'text')?.text ?? '';
}

async function main() {
  const client = new Client({ name: 'ahim-production-smoke-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` }
    }
  });

  try {
    await client.connect(transport);
    console.log('PASS: MCP handshake and authenticated connection');

    const { tools } = await client.listTools();
    const required = [
      'ahim_system_status',
      'list_integrations',
      'get_integration',
      'register_integration',
      'update_integration_status',
      'record_integration_event',
      'list_recent_events',
      'get_audit_summary',
      'raport_integration_status'
    ];
    const names = new Set(tools.map((tool) => tool.name));
    const missing = required.filter((name) => !names.has(name));
    if (missing.length) throw new Error(`Tool belum ditemukan: ${missing.join(', ')}`);
    console.log(`PASS: ${tools.length} MCP tools discovered`);

    const status = await client.callTool({
      name: 'ahim_system_status',
      arguments: {}
    });
    if (status.isError) throw new Error(`ahim_system_status gagal: ${firstText(status)}`);
    const statusData = JSON.parse(firstText(status)) as {
      service?: string;
      status?: string;
      database?: { database_name?: string };
    };
    if (statusData.status !== 'ok' || statusData.service !== 'AHIM MCP Server') {
      throw new Error('Respons ahim_system_status tidak sesuai harapan.');
    }
    console.log(`PASS: status tool reports ${statusData.status}`);

    const registry = await client.callTool({
      name: 'list_integrations',
      arguments: { limit: 20 }
    });
    if (registry.isError) throw new Error(`list_integrations gagal: ${firstText(registry)}`);
    const registryData = JSON.parse(firstText(registry)) as {
      count?: number;
      integrations?: Array<{ slug: string; status: string }>;
    };
    if (!Array.isArray(registryData.integrations) || (registryData.count ?? 0) < 5) {
      throw new Error('Registry belum mengembalikan lima aplikasi awal.');
    }
    console.log(`PASS: registry returned ${registryData.count} integrations`);

    const raport = await client.callTool({
      name: 'raport_integration_status',
      arguments: {}
    });
    if (raport.isError) throw new Error(`raport_integration_status gagal: ${firstText(raport)}`);
    const raportData = JSON.parse(firstText(raport)) as {
      service?: string;
      adapter?: string;
      authentication?: string;
      status?: string;
      backend?: { dataBridgeConfigured?: boolean };
    };
    if (raportData.service !== 'Raport Integrasi 2026' || raportData.adapter !== 'ahim-v1' || raportData.authentication !== 'verified') {
      throw new Error('Kontrak adapter Raport tidak sesuai.');
    }
    console.log(`PASS: Raport adapter authenticated; data bridge configured=${Boolean(raportData.backend?.dataBridgeConfigured)}`);

    const denied = await client.callTool({
      name: 'get_audit_summary',
      arguments: { limit: 3 }
    });
    if (!denied.isError || !firstText(denied).includes('memerlukan token admin')) {
      throw new Error('Reader tidak ditolak saat mencoba tool khusus admin.');
    }
    console.log('PASS: Reader token is denied access to admin-only tools');
    console.log('RESULT: ALL REMOTE MCP SMOKE TESTS PASSED');
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown MCP smoke-test error';
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
});
