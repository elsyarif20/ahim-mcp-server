import { neon } from '@neondatabase/serverless';

let client: ReturnType<typeof neon> | undefined;

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL belum dikonfigurasi.');
  client ??= neon(url);
  return client;
}

export async function checkDatabase(): Promise<{ ok: boolean; latencyMs?: number }> {
  const started = Date.now();
  try {
    await getDb()`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - started };
  } catch (error) {
    console.error('Database health check failed:', error);
    return { ok: false };
  }
}
