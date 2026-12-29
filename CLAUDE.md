# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

JPI MCP Server is a Model Context Protocol (MCP) server that provides 72 tools for interacting with the Just Plan It (JPI) job scheduling and resource management API. It enables AI assistants to manage jobs, tasks, resources, templates, and components in the JPI system.

## Commands

```bash
# Build
npm run build

# Development (watch mode)
npm run dev

# Test (builds first; Node's own runner, a stand-in API, never the real one)
npm test

# Run locally (requires JPI_API_TOKEN)
JPI_API_TOKEN=your-token npm start
```

## Architecture

```
src/
├── index.ts       # MCP server setup, tool definitions (72 tools), and request handlers
├── calendar.ts    # Calendar exceptions: checks, merge, reset, verification. No network, no MCP imports
├── client.ts      # JpiClient class - HTTP client for JPI API v1
└── types/         # TypeScript types matching JPI API schemas
    ├── index.ts   # Re-exports all types
    ├── enums.ts   # OrderStatus, Strategy, TaskStatus, EventType, etc.
    ├── schemas.ts # Common schemas (Identifier, HyperLink, etc.)
    ├── jobs.ts    # GetJob, PostJob, PatchJob, GetTask, PostTask, etc.
    ├── components.ts
    ├── templates.ts
    ├── resources.ts
    ├── settings.ts
    └── events.ts
```

### Key Patterns

- **Tool naming**: All tools prefixed with `jpi_` (e.g., `jpi_list_jobs`, `jpi_create_job`)
- **API pattern**: GET/POST/PATCH/DELETE for CRUD; batch endpoints use `/batch` suffix
- **Type naming**: `Get*` for responses, `Post*` for create, `Patch*` for update
- **Time units**: All time fields in API responses are in SECONDS (not minutes)
- **Entity references**: JCR = Job Component Reference, TCR = Template Component Reference

### JpiClient

The `JpiClient` class in `client.ts` wraps all JPI API endpoints with typed methods. It handles:
- Bearer token authentication
- Error handling via `JpiApiError` class
- JSON serialization/deserialization

### Tool Categories

| Category | Tools | Endpoints |
|----------|-------|-----------|
| Components | 9 | CRUD + tasks |
| Jobs | 27 | CRUD + tasks + JCRs + batch + summary |
| Templates | 13 | CRUD + tasks + TCRs |
| Events | 2 | Change tracking |
| Resources | 5 | CRUD |
| Resource calendar exceptions | 3 | List / set / reset single days (read, PATCH the whole list, read back). The PATCH merges by date and cannot delete a day, so a reset rewrites the day with its weekday hours |
| Resource Groups | 5 | CRUD |
| Resource Categories | 5 | CRUD |
| Settings | 2 | Get/Update |

## Configuration

Environment variables:
- `JPI_API_TOKEN` (required): JPI API bearer token
- `JPI_BASE_URL` (optional): Defaults to `https://api.just-plan-it.com`

## Tool annotations and the local build (1.0.3)

- Every entry in `const tools` carries `annotations`. A new read tool must be `readOnlyHint: true`; a new write tool `readOnlyHint: false` (and `destructiveHint: true` if it deletes). Claude Code's plan mode prompts for every tool that is not `readOnlyHint: true`, whatever the user's allow rules say.
- Claude Code on Pete's Mac runs `node <this repo>/dist/index.js` (configured in `~/.claude.json` and GVTTime's `.mcp.json`), not the npm package. **After editing `src/`, run `npm run build`** or the change never reaches it.
- npm `latest` is still 1.0.2. Publishing 1.0.3+ is optional (see `MCPupdateInstruction.md`).
