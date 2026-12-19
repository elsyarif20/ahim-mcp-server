import { afterEach, describe, expect, it } from 'vitest';
import { authenticateBearer, hasAdminRole, isAllowedOrigin, tokenFingerprint, validHostHeader } from '../src/lib/security.js';

afterEach(() => {
  delete process.env.MCP_READ_TOKEN;
  delete process.env.MCP_ADMIN_TOKEN;
  delete process.env.MCP_ALLOWED_ORIGINS;
});

describe('MCP authentication', () => {
  it('rejects missing or malformed credentials', () => {
    process.env.MCP_READ_TOKEN = 'reader-secret';
    process.env.MCP_ADMIN_TOKEN = 'admin-secret';
    expect(authenticateBearer(null)).toBeNull();
    expect(authenticateBearer('Basic abc')).toBeNull();
    expect(authenticateBearer('Bearer wrong')).toBeNull();
  });
  it('assigns reader and admin roles', () => {
    process.env.MCP_READ_TOKEN = 'reader-secret';
    process.env.MCP_ADMIN_TOKEN = 'admin-secret';
    expect(authenticateBearer('Bearer reader-secret')?.role).toBe('reader');
    const admin = authenticateBearer('Bearer admin-secret');
    expect(admin?.role).toBe('admin');
    expect(hasAdminRole(admin!.role)).toBe(true);
  });
  it('fails closed when tokens are absent or identical', () => {
    expect(authenticateBearer('Bearer abc')).toBeNull();
    process.env.MCP_READ_TOKEN = 'same';
    process.env.MCP_ADMIN_TOKEN = 'same';
    expect(authenticateBearer('Bearer same')).toBeNull();
  });
  it('fingerprints tokens without returning the token itself', () => {
    const fingerprint = tokenFingerprint('very-secret-token');
    expect(fingerprint).not.toContain('very-secret-token');
    expect(fingerprint).toHaveLength(24);
  });
});

describe('request origin and host validation', () => {
  it('rejects browser origins unless explicitly allowlisted', () => {
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
    process.env.MCP_ALLOWED_ORIGINS = 'https://chatgpt.com,https://claude.ai';
    expect(isAllowedOrigin('https://chatgpt.com')).toBe(true);
  });
  it('requires host header to match request URL host', () => {
    const valid = new Request('https://ahim.example.com/api/mcp', { headers: { host: 'ahim.example.com' } });
    const invalid = new Request('https://ahim.example.com/api/mcp', { headers: { host: 'evil.example' } });
    expect(validHostHeader(valid)).toBe(true);
    expect(validHostHeader(invalid)).toBe(false);
  });
});
