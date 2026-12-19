import { createHash, timingSafeEqual } from 'node:crypto';

export type McpRole = 'reader' | 'admin';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function authenticateBearer(header: string | null): { role: McpRole; clientId: string } | null {
  if (!header?.startsWith('Bearer ')) return null;
  const supplied = header.slice(7).trim();
  if (!supplied || supplied.length > 512) return null;

  const readToken = process.env.MCP_READ_TOKEN ?? '';
  const adminToken = process.env.MCP_ADMIN_TOKEN ?? '';
  if (!readToken || !adminToken || readToken === adminToken) return null;
  if (safeEqual(supplied, adminToken)) return { role: 'admin', clientId: 'ahim-admin-client' };
  if (safeEqual(supplied, readToken)) return { role: 'reader', clientId: 'ahim-read-client' };
  return null;
}

export function hasAdminRole(role: McpRole): boolean {
  return role === 'admin';
}

export function tokenFingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 24);
}

export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  const allowed = (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  return allowed.includes(origin);
}

export function validHostHeader(request: Request): boolean {
  const host = request.headers.get('host');
  if (!host) return false;
  try {
    return new URL(request.url).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}
