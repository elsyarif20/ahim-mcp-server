import { describe, expect, it } from 'vitest';
import { signRaportAdapterRequest, validateRaportAdapterUrl } from '../src/lib/raport-adapter.js';

describe('Raport adapter connection policy', () => {
  it('accepts only the pinned HTTPS production status endpoint', () => {
    const url = validateRaportAdapterUrl('https://raport-asas-ganjil.vercel.app/api/ahim?action=status');
    expect(url.hostname).toBe('raport-asas-ganjil.vercel.app');
    expect(url.pathname).toBe('/api/ahim');
    expect(url.search).toBe('?action=status');
  });

  it('rejects other hosts, paths, protocols, and query actions', () => {
    for (const url of [
      'http://raport-asas-ganjil.vercel.app/api/ahim?action=status',
      'https://evil.example/api/ahim?action=status',
      'https://raport-asas-ganjil.vercel.app/api/raport?action=students',
      'https://raport-asas-ganjil.vercel.app/api/ahim?action=master-data',
      'https://raport-asas-ganjil.vercel.app/api/ahim?action=status&extra=1'
    ]) {
      expect(() => validateRaportAdapterUrl(url)).toThrow();
    }
  });

  it('produces a deterministic request signature bound to method, path, query, and timestamp', () => {
    const signature = signRaportAdapterRequest(
      'GET',
      '/api/ahim?action=status',
      '1797680000000',
      'a1'.repeat(32)
    );
    expect(signature).toMatch(/^[a-f0-9]{64}$/);
    expect(signRaportAdapterRequest(
      'GET',
      '/api/ahim?action=status',
      '1797680000000',
      'a1'.repeat(32)
    )).toBe(signature);
    expect(signRaportAdapterRequest(
      'GET',
      '/api/ahim?action=status',
      '1797680000001',
      'a1'.repeat(32)
    )).not.toBe(signature);
  });
});
