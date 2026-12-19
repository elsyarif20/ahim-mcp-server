import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

const slugSchema = z.string().min(2).max(63).regex(/^[a-z0-9][a-z0-9-]+$/);
const baseUrlSchema = z.string().url().startsWith('https://');

describe('integration input validation', () => {
  it('accepts safe application slugs', () => {
    expect(slugSchema.safeParse('raport-integrasi-2026').success).toBe(true);
  });
  it('rejects SQL-like or malformed slugs', () => {
    expect(slugSchema.safeParse('Raport Integrasi').success).toBe(false);
    expect(slugSchema.safeParse('x; DROP TABLE').success).toBe(false);
  });
  it('requires HTTPS integration URLs', () => {
    expect(baseUrlSchema.safeParse('https://example.com').success).toBe(true);
    expect(baseUrlSchema.safeParse('http://localhost:3000').success).toBe(false);
  });
});
