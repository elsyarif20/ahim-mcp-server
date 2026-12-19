# AHIM MCP Server

Centralized Model Context Protocol gateway for the AHIM application ecosystem.

**Stack:** Node.js 22+, TypeScript, MCP TypeScript SDK v2, Vercel Functions, Neon PostgreSQL.

## What is included

- Remote MCP endpoint: `POST/GET/DELETE /api/mcp` using Streamable HTTP.
- Health endpoint: `GET /api/health`.
- Neon registry for integrations, event records, audit logs, and DB-backed rate limits.
- Separate reader and administrator bearer tokens.
- Host/Origin checks, HTTPS-only integration URLs, Zod input validation, parameterized SQL, no-store responses.
- Seed registry entries for initial AHIM applications.

## MCP tools

| Tool | Reader | Admin | Purpose |
|---|---:|---:|---|
| `ahim_system_status` | Yes | Yes | Check service and Neon connectivity |
| `list_integrations` | Yes | Yes | List registered applications |
| `get_integration` | Yes | Yes | Get one integration by slug |
| `list_recent_events` | Yes | Yes | Read integration event history |
| `register_integration` | No | Yes | Register an application |
| `update_integration_status` | No | Yes | Change application status |
| `record_integration_event` | No | Yes | Record an application event |
| `get_audit_summary` | No | Yes | Read administrative audit history |

The initial registry is metadata only. Registering an application does **not** grant access to its database or API. Add a dedicated, authenticated adapter for each application before exposing operational data. Do not put application credentials in registry metadata.

## 1. Local setup (Windows PowerShell)

Install Node.js 22 LTS or newer, then:

```powershell
cd ahim-mcp-server
npm install
Copy-Item .env.example .env
```

Generate two independent secrets (run twice):

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set the generated values in `.env` as `MCP_READ_TOKEN` and `MCP_ADMIN_TOKEN`. Set `DATABASE_URL` to the Neon connection string. Never commit `.env`.

Run the project locally using Vercel CLI:

```powershell
npx vercel dev
```

## 2. Create Neon schema

1. Open Neon Console and select the database/branch intended for AHIM MCP Server.
2. Open **SQL Editor**.
3. Paste and run the complete contents of `db/schema.sql`.
4. Confirm the required AHIM tables exist.
5. Copy the connection string from Neon **Connect**. Use the pooled connection string for serverless runtime where available.

## 3. Configure Vercel

Connect this repository to a Vercel project named `ahim-mcp-server`. Set these Environment Variables for the environments you use:

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `MCP_READ_TOKEN` | Independent 32-byte random secret |
| `MCP_ADMIN_TOKEN` | Different independent 32-byte random secret |
| `MCP_ALLOWED_ORIGINS` | Comma-separated browser origins; optional for server-to-server clients |
| `APP_ENV` | `production` |

Do not commit `.env` or expose tokens in logs, source code, or tool arguments. Redeploy after changing environment variables.

## 4. Verify deployment

Open `https://YOUR-DEPLOYMENT.vercel.app/api/health`. The service should report `status: ok` and database `connected` after Neon is configured.

Connect an MCP client to `https://YOUR-DEPLOYMENT.vercel.app/api/mcp` using an HTTP Authorization header:

```text
Authorization: Bearer YOUR_MCP_READ_TOKEN
```

Use `MCP_ADMIN_TOKEN` only for authorized administrative operations.

## 5. Run checks

```powershell
npm test
npm run typecheck
```

## Security and production notes

- Use separate read and admin tokens, and rotate them immediately if exposed.
- Use a dedicated Neon database/branch and least-privilege database role.
- Rate limiting uses a Neon-backed per-minute bucket.
- Keep integration URLs HTTPS-only. The registry stores metadata and must not become an arbitrary URL fetch proxy.
- Avoid placing student personal data, passwords, API keys, or sensitive payloads in event metadata.
- Before connecting school data, add application-specific adapters with explicit scopes, tenant boundaries, row-level authorization, data minimization, and audit trails.
- Do not expose student records through generic SQL/query tools.

## Integration roadmap

1. Registry and security foundation.
2. Add an authenticated adapter for Raport Integrasi 2026.
3. Add adapters for AHIM Smart Generator, SIMAK GURU, Abu Mumtaz AI, and RisetAI Academic Studio.
4. Store service credentials only in Vercel environment variables or a secrets manager.
5. Add contract tests and verify permissions with test accounts before production use.

## Architecture

```text
ChatGPT / Claude / MCP Client
          |
          | Streamable HTTP + Bearer token
          v
Vercel Function: /api/mcp
          |
          +-- Auth + Origin/Host validation + rate limit
          +-- MCP tools
          |
          v
Neon PostgreSQL
  - ahim_integrations
  - ahim_integration_events
  - ahim_audit_logs
  - ahim_mcp_rate_limits
          |
          v
Application-specific adapters (to be added)
```
