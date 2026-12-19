# AHIM MCP Server

Centralized Model Context Protocol gateway for the AHIM application ecosystem.

**Stack:** Node.js 22+, TypeScript, MCP TypeScript SDK v2, Vercel Functions, Neon PostgreSQL.

## Included

- Remote MCP endpoint: `POST/GET/DELETE /api/mcp` using the official MCP SDK v2 Streamable HTTP handler.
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
| `raport_integration_status` | Yes | Yes | Check authenticated Raport adapter status (metadata only) |

The registry stores application metadata only. Registering an application does **not** grant access to its database or API. Add a dedicated authenticated adapter for each application before exposing operational data. Never put application credentials in registry metadata.

The Raport adapter exposes **status metadata only**. It does not return student identities, PINs, grades, or report contents. Operational academic-data tools require a separate user-scoped authorization design and a configured Raport data bridge; do not expose them through generic MCP tools.

## 1. Neon setup

1. Open Neon Console and choose the database/branch for AHIM MCP Server.
2. Open **SQL Editor**.
3. Paste and run the complete contents of `db/schema.sql`.
4. Copy the connection string from Neon **Connect**. Use the pooled connection string for serverless runtime where available.

## 2. Vercel environment variables

Set the following for Production, Preview, and Development as appropriate:

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `MCP_READ_TOKEN` | Independent 32-byte random secret |
| `MCP_ADMIN_TOKEN` | Different independent 32-byte random secret |
| `MCP_ALLOWED_ORIGINS` | Comma-separated browser origins; optional for server-to-server clients |
| `APP_ENV` | `production` |

Generate two independent tokens locally (run twice):

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Never commit `.env` or paste tokens into prompts, source code, or logs.

## 3. Deploy

The repository is connected to Vercel. Pushes to `main` trigger a deployment. Vercel Functions use Node.js 22 and the Singapore region (`sin1`).

## 4. Verify

Open `https://ahim-mcp-server.vercel.app/api/health`. It should report `status: ok` and database `connected` after the Neon variables and schema are configured.

MCP endpoint:

`https://ahim-mcp-server.vercel.app/api/mcp`

Authentication header:

`Authorization: Bearer YOUR_MCP_READ_TOKEN`

Use the admin token only for trusted administrative operations.

## 5. Local checks

```powershell
npm install
npm test
npm run typecheck
npx vercel dev
```

## 6. Remote MCP smoke test

Run this from a trusted Windows computer with Node.js 22+ and internet access. Use the Reader token from your secure credential store; never commit it or paste it into source files.

```powershell
$env:MCP_SERVER_URL = "https://ahim-mcp-server.vercel.app/api/mcp"
$env:MCP_READ_TOKEN = "PASTE_READER_TOKEN_HERE"
npm install
npm run mcp:smoke
Remove-Item Env:MCP_READ_TOKEN
```

The script verifies the remote MCP handshake, discovers all eight tools, calls the live status and integration registry tools, and confirms that a Reader token cannot invoke an administrator-only operation.

## Security and production notes

- Use separate read and admin tokens; rotate immediately if exposed.
- Use a dedicated Neon database/branch and least-privilege database role.
- Rate limiting uses a Neon-backed per-minute bucket.
- Keep integration URLs HTTPS-only. The registry must not become an arbitrary URL fetch proxy.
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
