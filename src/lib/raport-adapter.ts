import { createHmac } from 'node:crypto';

const RAPORT_ADAPTER_HOST = 'raport-asas-ganjil.vercel.app';
const RAPORT_ADAPTER_PATH = '/api/ahim';

export function validateRaportAdapterUrl(raw: string): URL {
  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== RAPORT_ADAPTER_HOST ||
    url.pathname !== RAPORT_ADAPTER_PATH ||
    url.search !== '?action=status' ||
    url.username ||
    url.password
  ) {
    throw new Error('RAPORT_ADAPTER_URL tidak mengarah ke endpoint Raport yang diizinkan.');
  }
  return url;
}

export function signRaportAdapterRequest(method: string, pathAndQuery: string, timestamp: string, secret: string): string {
  return createHmac('sha256', secret)
    .update([method.toUpperCase(), pathAndQuery, timestamp].join('\n'), 'utf8')
    .digest('hex');
}

export async function getRaportIntegrationStatus(): Promise<Record<string, unknown>> {
  const rawUrl = process.env.RAPORT_ADAPTER_URL ?? '';
  const secret = process.env.RAPORT_ADAPTER_SECRET ?? '';
  const bypass = process.env.RAPORT_VERCEL_PROTECTION_BYPASS ?? '';

  if (!/^[a-f0-9]{64}$/.test(secret) || bypass.length < 32) {
    throw new Error('Kredensial adapter Raport belum lengkap.');
  }

  const url = validateRaportAdapterUrl(rawUrl);
  const timestamp = String(Date.now());
  const signature = signRaportAdapterRequest('GET', url.pathname + url.search, timestamp, secret);

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'x-ahim-timestamp': timestamp,
      'x-ahim-signature': signature,
      'x-vercel-protection-bypass': bypass
    },
    signal: AbortSignal.timeout(10000),
    redirect: 'error'
  });

  if (!response.ok) throw new Error(`Raport adapter merespons HTTP ${response.status}.`);
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Respons adapter Raport bukan JSON.');
  }

  const data = await response.json() as Record<string, unknown>;
  if (
    data.service !== 'Raport Integrasi 2026' ||
    data.adapter !== 'ahim-v1' ||
    data.authentication !== 'verified'
  ) {
    throw new Error('Respons adapter Raport tidak lolos verifikasi kontrak.');
  }

  return data;
}
