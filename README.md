# JPI MCP Server

Model Context Protocol (MCP) server for [Just Plan It (JPI)](https://just-plan-it.com) API integration. This server enables AI assistants to interact with the JPI job scheduling and resource management system.

## Features

- **72 MCP Tools** covering all JPI API endpoints
- Full CRUD operations for all JPI entities
- Batch operations for efficient bulk updates
- Cross-job task operations
- Type-safe TypeScript implementation
- Comprehensive error handling

## Quick Start

### Prerequisites

- Node.js 18+
- A JPI API token (get from [Just Plan It](https://just-plan-it.com))

### Claude Code CLI

```bash
claude mcp add jpi \
  --transport stdio \
  --env JPI_API_TOKEN=your-api-token-here \
  --scope user \
  -- npx -y jpi-mcp
```

### Claude Desktop

Add to your Claude Desktop configuration file:

```json
{
  "mcpServers": {
    "jpi": {
      "command": "npx",
      "args": ["-y", "jpi-mcp"],
      "env": {
        "JPI_API_TOKEN": "your-api-token-here"
      }
    }
  }
}
```

### Direct CLI Usage

For other CLI tools or direct shell usage:

**Unix/macOS/Linux:**
```bash
JPI_API_TOKEN=your-token npx -y jpi-mcp
```

**Windows PowerShell:**
```powershell
$env:JPI_API_TOKEN="your-token"; npx -y jpi-mcp
```

**Windows CMD:**
```cmd
set JPI_API_TOKEN=your-token && npx -y jpi-mcp
```

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `JPI_API_TOKEN` | Yes | - | Your JPI API token |
| `JPI_BASE_URL` | No | `https://api.just-plan-it.com` | JPI API base URL |

## Architecture

```
jpi-mcp/
├── src/
│   ├── index.ts          # MCP server setup, 72 tool definitions, request handlers
│   ├── calendar.ts       # Calendar exceptions: checks, merge, reset, verification (no network)
│   ├── client.ts         # JpiClient class - HTTP client for JPI API v1
│   └── types/            # TypeScript types matching JPI API schemas
│       ├── index.ts      # Re-exports all types
│       ├── enums.ts      # OrderStatus, Strategy, TaskStatus, EventType, etc.
│       ├── schemas.ts    # Common schemas (Identifier, HyperLink, ResourceGroupConstraint)
│       ├── jobs.ts       # Job, Task, JobComponentReference types
│       ├── components.ts # Component, ComponentTask types
│       ├── templates.ts  # JobTemplate, TemplateTask, TemplateComponentReference types
│       ├── resources.ts  # Resource, ResourceGroup, ResourceCategory types
│       ├── settings.ts   # Application settings types
│       └── events.ts     # JPI event/change log types
└── package.json
```

## Key Concepts

### Jobs & Tasks
- **Job**: A production order or work order containing one or more tasks
- **Task**: A single operation within a job (e.g., cutting, welding, painting)
- **Predecessors**: Tasks that must complete before a task can start
- **TaskConnections**: Linked tasks for scheduling coordination

### Components & References
- **Component**: A reusable template of tasks that can be referenced by jobs
- **JCR (Job Component Reference)**: Links a component to a job, creating tasks automatically
- **TCR (Template Component Reference)**: Links a component to a job template

### Resource Hierarchy
```
Resource Categories
    └── Resource Groups
            └── Resources (machines, workers, etc.)
```

### Time Units
**IMPORTANT:** All time fields in the JPI API are in **SECONDS**, not minutes.

| Field | Unit | Example |
|-------|------|---------|
| `ProductionTimePerUnit` | seconds | `3600` = 1 hour |
| `SetupTime` | seconds | `900` = 15 minutes |
| `TeardownTime` | seconds | `600` = 10 minutes |
| `TransferTime` | seconds | `300` = 5 minutes |

### Field Naming Convention
All API fields use **PascalCase** to match the JPI API exactly (e.g., `DueDate`, `TaskNo`, `ResourceGroupConstraints`).

## Available Tools (72 Total)

> **1.1.0 — calendar exceptions, one day at a time.** A day could only be changed through `jpi_update_resource` with a `CalendarExceptions` list, and reading the calendar meant `jpi_get_resource` with all its `LoadData`. Three tools take that over: `jpi_list_calendar_exceptions` (the weekday hours and the exceptions in a date range, no `LoadData`), `jpi_set_calendar_exceptions` (add or replace days on up to 20 resources) and `jpi_reset_calendar_exceptions` (give a day its weekday hours back). What JPI's `PATCH` does with the list is not documented; measured against the live API, it **merges by date**: a day sent is added or replaces the day on that date, a day left out stays, an empty list changes nothing, and so **the API cannot delete an exception**, only JPI's own screen can (the 1.0.4 note below says the list is replaced: it is not). A reset therefore does not remove the entry: it rewrites it with the resource's own weekday hours and a note, the day plans like a normal day, and the entry stays listed in JPI until somebody deletes it there. A `WorkTime` of `null` is stored as `""`, a closed day, so the tools refuse it. Set and reset read the list, send all of it back and read it again: a write counts as `verified` only when the read-back shows the wanted days as sent and every other day as it was, and the run stops at the first resource where it does not. Both are a dry run unless `dry_run: false` is given. An exception gives the work time of the whole day (`""` closed, `"00:00-24:00"` all day); overtime usually needs the day on the machine and on the people who run it. `npm test` runs these rules against a stand-in for the API.
>
> **1.0.5 — creating a resource works end to end.** 1.0.4 got past the missing groups and then met JPI's `500` with an empty body: a new resource needs `CalendarExceptions`, though the schema calls it nullable. `jpi_create_resource` now sends an empty list when none is given. A failed call shows what JPI answered (the body was read twice, and every answer that was not JSON became `Body is unusable`). A list sent as its JSON text is taken as the list, for clients started before a list field was added.
>
> **1.0.4 — a resource can be created.** `jpi_create_resource` sent its group as `ResourceGroupGuid`, a name JPI does not know, so every call ended in `Required property "ResourceGroups" is not set`. It now takes `ResourceGroups` (GUIDs) and still accepts `ResourceGroupGuid` for one group; create the group first. `jpi_update_resource` also takes `ResourceGroups`, `WorktimesPerWeekday` and `CalendarExceptions` (each replaces its whole list). `jpi_create_resource_group` / `jpi_update_resource_group` send the category as `ResourceCategory`; before, it was dropped in silence and JPI made a category named after the group. A full day is `"00:00-24:00"`, a closed day `""`.
>
> **1.0.3 — tool annotations.** Every tool now carries MCP `annotations`: the 23 read tools (`jpi_api_info`, `jpi_get_*`, `jpi_list_*`) are `readOnlyHint: true`; writes are `readOnlyHint: false`, and `jpi_delete_*` are also `destructiveHint: true`. Claude Code's plan mode runs read-only tools without a permission prompt and still asks for writes. 1.0.3 also makes `jpi_list_jobs_at_risk` skip Finished jobs. 1.0.3 was never published on its own: it reaches npm inside 1.0.4. On the maintainer's machine, Claude Code runs this repo's `dist/index.js` directly.

### Helper (1 tool)
| Tool | Description |
|------|-------------|
| `jpi_api_info` | Get API information and available endpoints |

### Components (9 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_components` | List all components |
| `jpi_create_component` | Create a new component |
| `jpi_get_component` | Get a component by GUID |
| `jpi_update_component` | Update a component |
| `jpi_delete_component` | Delete a component |
| `jpi_get_component_task` | Get a component task |
| `jpi_add_component_task` | Add a task to a component |
| `jpi_update_component_task` | Update a component task |
| `jpi_delete_component_task` | Delete a component task |

### Jobs (27 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_jobs` | List all jobs |
| `jpi_list_jobs_summary` | List jobs without task details (~80% smaller) |
| `jpi_list_jobs_at_risk` | List jobs at risk of missing due dates |
| `jpi_create_job` | Create a new job with tasks |
| `jpi_get_job` | Get a job by GUID |
| `jpi_update_job` | Update a job |
| `jpi_delete_job` | Delete a job |
| `jpi_get_task` | Get a job task |
| `jpi_add_task` | Add a task to a job |
| `jpi_update_task` | Update a job task |
| `jpi_delete_task` | Delete a job task |
| `jpi_get_jcr` | Get a Job Component Reference |
| `jpi_add_jcr` | Add a JCR to a job |
| `jpi_update_jcr` | Update a JCR |
| `jpi_delete_jcr` | Delete a JCR |
| `jpi_create_jobs_batch` | Create multiple jobs |
| `jpi_update_jobs_batch` | Update multiple jobs |
| `jpi_delete_jobs_batch` | Delete multiple jobs |
| `jpi_add_tasks_batch` | Add multiple tasks to a job |
| `jpi_update_tasks_batch` | Update multiple tasks |
| `jpi_delete_tasks_batch` | Delete multiple tasks |
| `jpi_add_jcrs_batch` | Add multiple JCRs |
| `jpi_update_jcrs_batch` | Update multiple JCRs |
| `jpi_delete_jcrs_batch` | Delete multiple JCRs |
| `jpi_create_tasks_cross_jobs` | Create tasks across multiple jobs |
| `jpi_update_tasks_cross_jobs` | Update tasks across multiple jobs |
| `jpi_delete_tasks_cross_jobs` | Delete tasks across multiple jobs |

### Job Templates (13 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_templates` | List all templates |
| `jpi_create_template` | Create a new template |
| `jpi_get_template` | Get a template by GUID |
| `jpi_update_template` | Update a template |
| `jpi_delete_template` | Delete a template |
| `jpi_get_template_task` | Get a template task |
| `jpi_add_template_task` | Add a task to a template |
| `jpi_update_template_task` | Update a template task |
| `jpi_delete_template_task` | Delete a template task |
| `jpi_get_tcr` | Get a Template Component Reference |
| `jpi_add_tcr` | Add a TCR to a template |
| `jpi_update_tcr` | Update a TCR |
| `jpi_delete_tcr` | Delete a TCR |

### JPI Events (2 tools)
| Tool | Description |
|------|-------------|
| `jpi_get_events` | Get events (change log) after a timestamp |
| `jpi_get_events_filtered` | Get events filtered by type |

### Resource Categories (5 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_resource_categories` | List all categories |
| `jpi_create_resource_category` | Create a category |
| `jpi_get_resource_category` | Get a category |
| `jpi_update_resource_category` | Update a category |
| `jpi_delete_resource_category` | Delete a category |

### Resource Groups (5 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_resource_groups` | List all groups |
| `jpi_create_resource_group` | Create a group |
| `jpi_get_resource_group` | Get a group |
| `jpi_update_resource_group` | Update a group |
| `jpi_delete_resource_group` | Delete a group |

### Resources (5 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_resources` | List all resources |
| `jpi_create_resource` | Create a resource |
| `jpi_get_resource` | Get a resource |
| `jpi_update_resource` | Update a resource |
| `jpi_delete_resource` | Delete a resource |

### Resource Calendar Exceptions (3 tools)
| Tool | Description |
|------|-------------|
| `jpi_list_calendar_exceptions` | List a resource's weekday hours and its exceptions in a date range, without `LoadData` |
| `jpi_set_calendar_exceptions` | Add or replace single days on one or more resources, keeping the others; dry run by default, read back and verified |
| `jpi_reset_calendar_exceptions` | Give single days their weekday hours back (the API cannot delete an exception, so the entry is rewritten and stays listed); dry run by default, read back and verified |

An exception gives the work time of one whole day and replaces that day's weekday hours. Open a Saturday for overtime on a machine and its operator, first as a dry run:

```json
{
  "guids": ["machine-guid", "operator-guid"],
  "days": [
    { "Date": "2027-01-16", "WorkTime": "08:00-12:00 13:00-17:00", "Note": "overtime", "Category": "Extra Time" }
  ]
}
```

The answer lists, per resource, what would be `added` and `replaced` (`was` / `now`). Send the same call with `"dry_run": false` to write; each resource then reports `written` and `verified`, and a `problem` when the read-back is not what was sent. `"WorkTime": ""` closes the day (leave, holiday, machine down).

To undo a day, reset it: `jpi_reset_calendar_exceptions` with `{ "guids": [...], "dates": ["2027-01-16"] }` writes each resource's own hours for that weekday into the exception (a Saturday that is normally closed is closed again). JPI's API has no way to delete an exception, so the entry stays in JPI, with a note saying it was reset, until somebody deletes it there.

### Settings (2 tools)
| Tool | Description |
|------|-------------|
| `jpi_get_settings` | Get application settings |
| `jpi_update_settings` | Update settings |

## Usage Examples

### Create a Job with Tasks

```json
{
  "Name": "Production Order 001",
  "JobNo": "PO-001",
  "DueDate": "2024-12-31T17:00:00",
  "ReleaseDate": "2024-12-01T08:00:00",
  "Strategy": "Asap",
  "OrderStatus": "Released",
  "Customer": "ACME Corp",
  "Quantity": 100,
  "Tasks": [
    {
      "TaskNo": "T010",
      "Name": "Laser Cutting",
      "ProductionTimePerUnit": 60,
      "SetupTime": 900,
      "ResourceGroupConstraints": [
        {
          "ResourceGroup": "resource-group-guid-here"
        }
      ]
    },
    {
      "TaskNo": "T020",
      "Name": "Welding",
      "ProductionTimePerUnit": 120,
      "PredecessorTaskNos": ["T010"],
      "ResourceGroupConstraints": [
        {
          "ResourceGroup": "welding-group-guid"
        }
      ]
    }
  ]
}
```

### Update Task Status

```json
{
  "jobGuid": "job-guid-here",
  "taskGuid": "task-guid-here",
  "TaskStatus": "Started"
}
```

### Batch Create Jobs

```json
{
  "jobs": [
    { "Name": "Job 1", "Tasks": [...] },
    { "Name": "Job 2", "Tasks": [...] },
    { "Name": "Job 3", "Tasks": [...] }
  ]
}
```

## Enums & Types

### OrderStatus
| Value | Description |
|-------|-------------|
| `Quoted` | Job is quoted but not ordered |
| `Ordered` | Job is ordered but not released |
| `Released` | Job is released for production |
| `Standby` | Job is on standby |

### Strategy
| Value | Description |
|-------|-------------|
| `Asap` | Schedule as soon as possible |
| `Jit` | Just-in-time scheduling |
| `ASAP_PLUS` | ASAP with buffer |
| `JIT_PLUS` | JIT with buffer |

### TaskStatus
| Value | Description |
|-------|-------------|
| `Planned` | Task is planned |
| `Started` | Task has started |
| `Finished` | Task is complete |
| `None` | No status |
| `Standby` | Task is on standby |

## Error Handling

All tools return structured error responses:

```json
{
  "error": true,
  "status": 400,
  "statusText": "Bad Request",
  "message": "JPI API Error: 400 Bad Request",
  "body": {
    "details": "Validation failed for field 'Name'"
  }
}
```

## Development

### Build

```bash
npm run build
```

### Test

```bash
npm test
```

Builds, then runs `test/` with Node's own test runner. The tests use a stand-in for the API held in memory and never reach JPI.

### Watch Mode

```bash
npm run dev
```

### Run Locally

```bash
JPI_API_TOKEN=your-token npm start
```

### From Source

```bash
git clone https://github.com/anthropics/jpi-mcp.git
cd jpi-mcp
npm install
npm run build
npm start
```

## API Reference

This MCP server wraps the JPI REST API v1. For detailed API documentation:
- [**jpi-api.md**](./jpi-api.md) — full tool inventory (all 72 tools), endpoint map, entity model, JHQ linking, safety split, and deployment notes for reuse by external agents. **Note:** auth is the `X-Api-Key` header (not Bearer), and `JobNo` is not a v1 API field — see the corrections box at the top of that doc.
- [**hermes-deployment.md**](./hermes-deployment.md) — VPS deployment runbook (stdio / HTTP-bridge / direct-REST paths) for running this server behind a Hermes agent.
- [JPI API Swagger](https://api.just-plan-it.com/swagger)
- [Just Plan It Website](https://just-plan-it.com)

## License

MIT

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.
