-- AHIM MCP Server schema. Run this once in the Neon SQL Editor.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS ahim_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  base_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'pending', 'maintenance', 'disabled')),
  capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ahim_integration_base_url_https CHECK (base_url IS NULL OR base_url ~ '^https://')
);
CREATE INDEX IF NOT EXISTS ahim_integrations_status_idx ON ahim_integrations(status);
CREATE INDEX IF NOT EXISTS ahim_integrations_category_idx ON ahim_integrations(category);

CREATE TABLE IF NOT EXISTS ahim_integration_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_id UUID NOT NULL REFERENCES ahim_integrations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (char_length(event_type) BETWEEN 2 AND 80),
  actor TEXT NOT NULL DEFAULT 'system',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ahim_integration_events_integration_created_idx
  ON ahim_integration_events(integration_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ahim_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ahim_audit_logs_created_idx ON ahim_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS ahim_audit_logs_actor_idx ON ahim_audit_logs(actor);

CREATE TABLE IF NOT EXISTS ahim_mcp_rate_limits (
  bucket_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket_key, window_start)
);

INSERT INTO ahim_integrations (slug, name, description, category, status, capabilities)
VALUES
  ('raport-integrasi-2026', 'Raport Integrasi 2026', 'Sistem rapor dan administrasi nilai sekolah.', 'education', 'pending', '["registry","grades","reports"]'::jsonb),
  ('abu-mumtaz-ai', 'Abu Mumtaz AI', 'Workspace AI dan produktivitas.', 'ai', 'pending', '["registry","workspace"]'::jsonb),
  ('ahim-smart-generator', 'AHIM Smart Generator', 'Generator perangkat pembelajaran dan administrasi asesmen.', 'education', 'pending', '["registry","content-generation"]'::jsonb),
  ('simak-guru', 'SIMAK GURU', 'Monitoring aktivitas dan kinerja guru.', 'education', 'pending', '["registry","teacher-monitoring"]'::jsonb),
  ('risetai-academic-studio', 'RisetAI Academic Studio', 'Riset akademik dan analisis data.', 'research', 'pending', '["registry","research","analytics"]'::jsonb)
ON CONFLICT (slug) DO NOTHING;
