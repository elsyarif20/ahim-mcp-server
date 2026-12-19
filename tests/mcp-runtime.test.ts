import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createAhimMcpServer } from '../src/lib/mcp.js';

describe('AHIM MCP runtime contract', () => {
  let client: Client | undefined;
  let server: ReturnType<typeof createAhimMcpServer> | undefined;

  beforeEach(async () => {
    server = createAhimMcpServer('reader', 'test-reader');
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'ahim-mcp-test', version: '1.0.0' });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport)
    ]);
  });

  afterEach(async () => {
    await client?.close();
    await server?.close();
    client = undefined;
    server = undefined;
  });

  it('discovers all eight registered AHIM tools through the MCP client', async () => {
    const result = await client!.listTools();
    const names = result.tools.map((tool) => tool.name).sort();

    expect(names).toEqual([
      'ahim_system_status',
      'get_audit_summary',
      'get_integration',
      'list_integrations',
      'list_recent_events',
      'raport_integration_status',
      'record_integration_event',
      'register_integration',
      'update_integration_status'
    ]);
  });

  it('rejects every administrator-only operation for a reader client', async () => {
    const protectedCalls = [
      {
        name: 'register_integration',
        args: {
          slug: 'test-integration',
          name: 'Test Integration',
          description: 'Runtime permission test',
          category: 'test',
          capabilities: []
        }
      },
      {
        name: 'update_integration_status',
        args: { slug: 'raport-integrasi-2026', status: 'active' }
      },
      {
        name: 'record_integration_event',
        args: { slug: 'raport-integrasi-2026', eventType: 'test.event', payload: {} }
      },
      {
        name: 'get_audit_summary',
        args: { limit: 5 }
      },
      {
        name: 'list_recent_events',
        args: { limit: 5, includePayload: true }
      }
    ];

    for (const item of protectedCalls) {
      const result = await client!.callTool({
        name: item.name,
        arguments: item.args
      });

      expect(result.isError, `${item.name} must be admin-only`).toBe(true);
      const message = result.content
        .filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join('\n');
      expect(message).toContain('Operasi ini memerlukan token admin.');
    }
  });
});
