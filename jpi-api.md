# JPI MCP + JustPlanIt API Reference (for a Hermes VPS agent)

**Purpose.** One authoritative reference so a Hermes agent (running on a Hostinger VPS) can drive
the `jpi-mcp` server — or call the JustPlanIt (JPI) REST API directly — safely and read-only until
writes are explicitly approved.

**Method.** Facts below are taken from the checked-in source (`src/index.ts`, `src/client.ts`,
`src/types/`), the bundled OpenAPI extract (`api_reference_final_v4.md`), and — for the items that
source could not settle — the **live vendor OpenAPI spec** fetched during authoring from
`https://api.just-plan-it.com/swagger/v1/swagger.json` (openapi 3.0.1, title "just plan it API",
version v1, 29 paths). Where the live spec is the source, it is called out inline. Nothing here is
extrapolated; unresolved items are marked **UNCERTAIN** with how to verify.

---

## 0. Read this first — corrections & conventions

| Topic | Correct fact | What's wrong elsewhere |
|---|---|---|
| **Auth** | Header `X-Api-Key: <token>` (live spec `securitySchemes.X-Api-Key`, type `apiKey`, in `header`; and `src/client.ts:86`). | `README.md` and `CLAUDE.md` imply `Authorization: Bearer`. **That is wrong** — it is an API key header, not OAuth/Bearer. |
| **`JobNo`** | **Not a field in the live v1 API.** Live `GetJob`/`PostJob`/`PatchJob` have **no** `JobNo` property (verified against the live spec). | The MCP tool `jpi_create_job` exposes a `JobNo` param, the TS type `src/types/jobs.ts:359` declares `JobNo`, and `FieldselectionguidForjobandTaks.md` shows `JobNo` populated — all of these describe a **non-API (shopfloor/desktop export) field**. Sending `JobNo` to create/update is silently dropped; reading it back yields nothing. |
| **Event type filter** | Live `EventType` enum = `None, Create, Delete, StatusChanged, DueDateChanged, BufferChanged, …Changed` (26 values). | `jpi_get_events_filtered`'s `eventType` enum in `src/index.ts:708` lists `JobCreated/JobUpdated/JobDeleted/…` — **those values do not exist in the live API** and will not match. See §1 note. |
| **Resource load** | **Available.** Each `GetResource` embeds `LoadData: GetResourceLoadData[]` (`Date`, `Capacity`, `Load`, `Idle` — all in seconds) — returned by `jpi_list_resources` / `jpi_get_resource`. | (No prior doc claimed otherwise; noted because it's easy to miss.) |
| **Time units** | **All durations are SECONDS** (SetupTime, ProductionTimePerUnit, LoadData, etc.). | — |
| **Field casing** | API/JSON fields are **PascalCase** (`DueDate`, `TaskNo`). Tool *path* args are camelCase (`jobGuid`, `taskGuid`). | — |
| **Field guide caveat** | `FieldselectionguidForjobandTaks.md` mixes real-API fields with shopfloor/desktop-only fields (`JobNo`, `ExecuteStatus` string values, `BaselineWaitTime`, etc.). Trust the live schema over the guide. | — |

---

## 1. MCP tool inventory (72 tools)

Legend — **Access**: `R` = read-only, `W` = create/update (mutates), `D` = delete (mutates).
All tools return the raw JPI JSON (the server does `JSON.stringify` of the API response), except the
six marked **†** which are computed by the server. On error every tool returns
`{ error:true, status, statusText, message, body }` instead of throwing.

Params: `name:type` — **bold** = required. Path-style args (`guid`, `jobGuid`, `taskGuid`, …) are
required route params. Body fields are passed through to the API as-is.

### Helper (1)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_api_info` **†** | Static description of the API (name, version, baseUrl, category counts, `totalEndpoints:69`). | none | Hardcoded object. **No network call.** | R | — (client-side) |

### Components (9) — `GetComponent { Guid, Name, Tasks[], HyperLinks[] }`

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_components` | List all components. | none | `GetComponent[]` | R | `GET /v1/components` |
| `jpi_get_component` | One component. | **guid** | `GetComponent` | R | `GET /v1/components/{guid}` |
| `jpi_create_component` | Create component + tasks. | **Name**, `Tasks[]` (each: **TaskNo**, **ResourceGroupConstraints**, Name, ProductionTimePerUnit) | `GetComponent` | W | `POST /v1/components` |
| `jpi_update_component` | Rename component. | **guid**, Name | `GetComponent` | W | `PATCH /v1/components/{guid}` |
| `jpi_delete_component` | Delete component. | **guid** | `GetComponent[]` | D | `DELETE /v1/components/{guid}` |
| `jpi_get_component_task` | One component task. | **componentGuid**, **taskGuid** | `GetComponentTask` | R | `GET /v1/components/{guid}/task/{taskGuid}` |
| `jpi_add_component_task` | Add task to component. | **componentGuid**, **TaskNo**, **ResourceGroupConstraints**, Name, ProductionTimePerUnit, SetupTime, TeardownTime | `GetComponentTask` | W | `POST /v1/components/{guid}/task` |
| `jpi_update_component_task` | Update component task. | **componentGuid**, **taskGuid**, Name, ProductionTimePerUnit, SetupTime, TeardownTime | `GetComponentTask` | W | `PATCH /v1/components/{guid}/task/{taskGuid}` |
| `jpi_delete_component_task` | Delete component task. | **componentGuid**, **taskGuid** | `GetComponent` | D | `DELETE /v1/components/{guid}/task/{taskGuid}` |

### Jobs (27) — `GetJob` (see §3.1), `GetTask` (§3.2), `GetJobComponentReference` (§3.4)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_jobs` | All jobs **with full task detail**. Large payload. | none | `GetJob[]` | R | `GET /v1/jobs` |
| `jpi_list_jobs_summary` **†** | Jobs minus `Tasks`/`ComponentReferences`, plus computed `TaskCount`. ~80% smaller. | none | `GetJob-minus-tasks[]` | R | `GET /v1/jobs` (server strips fields) |
| `jpi_list_jobs_at_risk` **†** | Active jobs at risk (see §3.6). Minimal fields. | `bufferThreshold:number` (default `1.0`) | Trimmed job objects | R | `GET /v1/jobs` (server filters/maps). ⚠ output includes `JobNo` which is always empty — see §0. |
| `jpi_get_job` | One job. | **guid** | `GetJob` | R | `GET /v1/jobs/{guid}` |
| `jpi_create_job` | Create job + tasks. | **Name**, **Tasks[]**, DueDate, ReleaseDate, Strategy(enum), OrderStatus(enum), Customer, Quantity, ~~JobNo~~ (ignored by API) | `GetJob` | W | `POST /v1/jobs` |
| `jpi_update_job` | Update job header. | **guid**, Name, DueDate, ReleaseDate, OrderStatus, Strategy, Customer, Quantity | `GetJob` | W | `PATCH /v1/jobs/{guid}` |
| `jpi_delete_job` | Delete job. | **guid** | `GetJob[]` | D | `DELETE /v1/jobs/{guid}` |
| `jpi_get_task` | One job task. | **jobGuid**, **taskGuid** | `GetTask` | R | `GET /v1/jobs/{guid}/task/{taskGuid}` |
| `jpi_add_task` | Add task to job. | **jobGuid**, **TaskNo**, **ResourceGroupConstraints**, Name, ProductionTimePerUnit, SetupTime, TeardownTime, TransferTime, Quantity, PredecessorTaskNos[] | `GetTask` | W | `POST /v1/jobs/{guid}/task` |
| `jpi_update_task` | Update job task (incl. status). | **jobGuid**, **taskGuid**, Name, ProductionTimePerUnit, SetupTime, TeardownTime, TaskStatus(enum), StartNotEarlierThan, EndNotLaterThan | `GetTask` | W | `PATCH /v1/jobs/{guid}/task/{taskGuid}` |
| `jpi_delete_task` | Delete job task. | **jobGuid**, **taskGuid** | `GetJob` | D | `DELETE /v1/jobs/{guid}/task/{taskGuid}` |
| `jpi_get_jcr` | One JCR. | **jobGuid**, **jcrGuid** | `GetJobComponentReference` | R | `GET /v1/jobs/{guid}/jcr/{jcrGuid}` |
| `jpi_add_jcr` | Attach component to job. | **jobGuid**, **ComponentGuid**, TaskNo, Quantity, PredecessorTaskNos[] | `GetJobComponentReference` | W | `POST /v1/jobs/{guid}/jcr` |
| `jpi_update_jcr` | Update JCR. | **jobGuid**, **jcrGuid**, TaskNo, Quantity, PredecessorTaskNos[] | `GetJobComponentReference` | W | `PATCH /v1/jobs/{guid}/jcr/{jcrGuid}` |
| `jpi_delete_jcr` | Delete JCR. | **jobGuid**, **jcrGuid** | `GetJob` | D | `DELETE /v1/jobs/{guid}/jcr/{jcrGuid}` |
| `jpi_create_jobs_batch` | Create many jobs. | **jobs[]** | `GetJob[]` | W | `POST /v1/jobs/batch` |
| `jpi_update_jobs_batch` | Update many jobs. | **jobs[]** | `GetJob[]` | W | `PATCH /v1/jobs/batch` |
| `jpi_delete_jobs_batch` | Delete many jobs. | **guids[]** | `GetJob[]` | D | `DELETE /v1/jobs/batch` (ids in body) |
| `jpi_add_tasks_batch` | Add many tasks to one job. | **jobGuid**, **tasks[]** | `GetTask[]` | W | `POST /v1/jobs/{guid}/task/batch` |
| `jpi_update_tasks_batch` | Update many tasks in one job. | **jobGuid**, **tasks[]** | `GetTask[]` | W | `PATCH /v1/jobs/{guid}/task/batch` |
| `jpi_delete_tasks_batch` | Delete many tasks in one job. | **jobGuid**, **taskGuids[]** | `GetJob` | D | `DELETE /v1/jobs/{guid}/task/batch` (ids in body) |
| `jpi_add_jcrs_batch` | Add many JCRs to one job. | **jobGuid**, **jcrs[]** | `GetJobComponentReference[]` | W | `POST /v1/jobs/{guid}/jcr/batch` |
| `jpi_update_jcrs_batch` | Update many JCRs. | **jobGuid**, **jcrs[]** | `GetJobComponentReference[]` | W | `PATCH /v1/jobs/{guid}/jcr/batch` |
| `jpi_delete_jcrs_batch` | Delete many JCRs. | **jobGuid**, **jcrGuids[]** | `GetJob` | D | `DELETE /v1/jobs/{guid}/jcr/batch` (ids in body) |
| `jpi_create_tasks_cross_jobs` | Create tasks spanning jobs (each item carries its own jobGuid). | **tasks[]** | `GetJob[]` | W | `POST /v1/jobs/tasks/batch` |
| `jpi_update_tasks_cross_jobs` | Update tasks spanning jobs. | **tasks[]** | `GetTask[]` | W | `PATCH /v1/jobs/tasks/batch` |
| `jpi_delete_tasks_cross_jobs` | Delete tasks spanning jobs. | **taskGuids[]** | `GetJob[]` | D | `DELETE /v1/jobs/tasks/batch` (ids in body) |

### Job Templates (13) — `GetJobTemplate` (§3.5), `GetTemplateComponentReference` (§3.4)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_templates` | All templates. | none | `GetJobTemplate[]` | R | `GET /v1/jobtemplates` |
| `jpi_get_template` | One template. | **guid** | `GetJobTemplate` | R | `GET /v1/jobtemplates/{guid}` |
| `jpi_create_template` | Create template. | **Name**, HyperLinks[] | `GetJobTemplate` | W | `POST /v1/jobtemplates` |
| `jpi_update_template` | Rename template. | **guid**, Name | `GetJobTemplate` | W | `PATCH /v1/jobtemplates/{guid}` |
| `jpi_delete_template` | Delete template. | **guid** | `GetJobTemplate[]` | D | `DELETE /v1/jobtemplates/{guid}` |
| `jpi_get_template_task` | One template task. | **templateGuid**, **taskGuid** | `GetJobTemplateTask` | R | `GET /v1/jobtemplates/{guid}/task/{taskGuid}` |
| `jpi_add_template_task` | Add task to template. | **templateGuid**, **TaskNo**, **ResourceGroupConstraints**, Name, ProductionTimePerUnit, SetupTime, TeardownTime | `GetJobTemplateTask` | W | `POST /v1/jobtemplates/{guid}/task` |
| `jpi_update_template_task` | Update template task. | **templateGuid**, **taskGuid**, Name, ProductionTimePerUnit, SetupTime, TeardownTime | `GetJobTemplateTask` | W | `PATCH /v1/jobtemplates/{guid}/task/{taskGuid}` |
| `jpi_delete_template_task` | Delete template task. | **templateGuid**, **taskGuid** | `GetJobTemplate` | D | `DELETE /v1/jobtemplates/{guid}/task/{taskGuid}` |
| `jpi_get_tcr` | One TCR. | **templateGuid**, **tcrGuid** | `GetTemplateComponentReference` | R | `GET /v1/jobtemplates/{guid}/tcr/{tcrGuid}` |
| `jpi_add_tcr` | Attach component to template. | **templateGuid**, **ComponentGuid**, Quantity | `GetTemplateComponentReference` | W | `POST /v1/jobtemplates/{guid}/tcr` |
| `jpi_update_tcr` | Update TCR. | **templateGuid**, **tcrGuid**, Quantity | `GetTemplateComponentReference` | W | `PATCH /v1/jobtemplates/{guid}/tcr/{tcrGuid}` |
| `jpi_delete_tcr` | Delete TCR. | **templateGuid**, **tcrGuid** | `GetJobTemplate` | D | `DELETE /v1/jobtemplates/{guid}/tcr/{tcrGuid}` |

### JPI Events (2) — `JPIEventEntity` (§3.7)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_get_events` | Change log after a timestamp. | **createdAfter** (ISO 8601) | `JPIEventEntity[]` | R | `GET /v1/jpievents/{createdAfter}` |
| `jpi_get_events_filtered` | Change log after a timestamp, one event type. | **createdAfter**, **eventType** | `JPIEventEntity[]` | R | `GET /v1/jpievents/{createdAfter},{eventType}` |

> ⚠ **`jpi_get_events_filtered` enum bug.** The tool advertises `eventType` values
> `JobCreated / JobUpdated / TaskDeleted / …`. The **live API `EventType` enum does not contain those**;
> its values are `None, AssignedResourcesChanged, BufferChanged, Create, CycleTimeChanged, Delete,
> DueDateChanged, DueDateExceededChanged, EndDateChanged, NameChanged, NoChanged,
> OperatorNoteExistenceChanged, ProcessTimeChanged, QuantityChanged, ReleaseDateChanged,
> RunTimePerUnitChanged, SequenceNumberChanged, SetupTimeChanged, ShopfloorApproved,
> ShopfloorDataChanged, StartDateChanged, StatusChanged, TeardownTimeChanged, ThroughputTimeChanged,
> TimeConstraintChanged, TransferTimeChanged`. The *object type* (Job vs Task) is a **separate**
> field on the event (`EventObject` / `ObjectType`), not part of `EventType`. **Hermes should prefer
> `jpi_get_events` (unfiltered) and filter client-side on `ObjectType` + `EventType`.** Verify exact
> filter-string syntax against the live API before relying on the filtered tool.

### Resource Categories (5) — `GetResourceCategory { Guid, Name, ResourceGroups[] }`

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_resource_categories` | All categories. | none | `GetResourceCategory[]` | R | `GET /v1/resourcecategories` |
| `jpi_get_resource_category` | One category. | **guid** | `GetResourceCategory` | R | `GET /v1/resourcecategories/{guid}` |
| `jpi_create_resource_category` | Create. | **Name** | `GetResourceCategory` | W | `POST /v1/resourcecategories` |
| `jpi_update_resource_category` | Rename. | **guid**, Name | `GetResourceCategory` | W | `PATCH /v1/resourcecategories/{guid}` |
| `jpi_delete_resource_category` | Delete. | **guid** | `GetResourceCategory[]` | D | `DELETE /v1/resourcecategories/{guid}` |

### Resource Groups (5) — `GetResourceGroup { Guid, Name, ResourceCategory, Resources[] }`

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_resource_groups` | All groups. | none | `GetResourceGroup[]` | R | `GET /v1/resourcegroups` |
| `jpi_get_resource_group` | One group. | **guid** | `GetResourceGroup` | R | `GET /v1/resourcegroups/{guid}` |
| `jpi_create_resource_group` | Create. Without a category JPI makes one named after the group. | **Name**, ResourceCategoryGuid (sent as `ResourceCategory`), Resources[] | `GetResourceGroup` | W | `POST /v1/resourcegroups` |
| `jpi_update_resource_group` | Update. `Resources[]` replaces the whole list. | **guid**, Name, ResourceCategoryGuid (sent as `ResourceCategory`), Resources[] | `GetResourceGroup` | W | `PATCH /v1/resourcegroups/{guid}` |
| `jpi_delete_resource_group` | Delete. | **guid** | `GetResourceGroup[]` | D | `DELETE /v1/resourcegroups/{guid}` |

### Resources (5) — `GetResource` (§3.3, includes `LoadData[]`)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_resources` | All resources (**incl. `LoadData` load/capacity per day**). | none | `GetResource[]` | R | `GET /v1/resources` |
| `jpi_get_resource` | One resource (incl. `LoadData`). | **guid** | `GetResource` | R | `GET /v1/resources/{guid}` |
| `jpi_create_resource` | Create. JPI refuses a resource without its groups: create the group first. | **Name**, **WorktimesPerWeekday[]**, **ResourceGroups[]** (or ResourceGroupGuid for one), Capacity, Finite, CalendarExceptions[] (sent as `[]` when left out: JPI answers 500 without it) | `GetResource` | W | `POST /v1/resources` |
| `jpi_update_resource` | Update. `ResourceGroups[]` and `WorktimesPerWeekday[]` each replace the whole list. `CalendarExceptions[]` does **not**: JPI merges it into the calendar by date (a day sent replaces that day, days left out stay, nothing is removed; verified 1.1.0). For calendar days use the three calendar tools below. | **guid**, Name, Capacity, Finite, Disabled, ResourceGroups[], WorktimesPerWeekday[], CalendarExceptions[] | `GetResource` | W | `PATCH /v1/resources/{guid}` |
| `jpi_delete_resource` | Delete. | **guid** | `GetResource[]` | D | `DELETE /v1/resources/{guid}` |

### Resource calendar exceptions (3, since 1.1.0) — one day at a time

An exception is `{ Date: "2027-01-16T00:00:00", WorkTime, Note, Category }`: one per date per resource, and it gives
the work time of that **whole day** in place of the weekday hours. `WorkTime`: `""` = closed all day; otherwise
segments `HH:MM-HH:MM` separated by one space (`"08:10-10:00 10:10-12:00 13:00-15:00 15:10-17:30"`); all day is
`"00:00-24:00"`. `Category` is sent unchanged and any text is accepted; values seen: `""`, `null`, `"Vacation"`,
`"Maintenance"`, `"Extra Time"`, `"Sick leave"`, `"Miscellaneous"`.

JPI has **no endpoint for one exception**: the list lives on the resource and goes through
`PATCH /v1/resources/{guid}`. What that PATCH does with `CalendarExceptions` is not in JPI's documentation; this is
what the live API did when it was measured for 1.1.0:

| Sent | What JPI did |
|---|---|
| A list of one new day | **Merged by date:** the day was added, the days already there stayed. |
| The same date again | That day's `WorkTime`, `Note` and `Category` were replaced. |
| An empty list `[]` | Nothing changed. A day left out of the list is **not** removed. |
| `WorkTime: null` | Stored as `""`, a **closed** day; `Note` and `Category` came back absent. Never a removal. |
| `Note: ""`, `Category: ""` | Accepted, read back as `""`. |
| (read-back) | The days come back sorted by date. |

So **the API cannot delete an exception**; only JPI's own screen (Master data → Calendar exceptions) can. The tools
below follow from that. Set and reset still read the resource, send the **whole** resulting list, read the resource
again and compare: right under a merging PATCH and under a replacing one, so a change on JPI's side shows up as
`verified: false` and not as a lost calendar. `verified: true` means the read-back shows the days that were sent as
sent and every other day as it was.

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_list_calendar_exceptions` **†** | Weekday hours and the exceptions in a date range, sorted by date. Never `LoadData` (which makes `jpi_get_resource` about 95 KB). | **guid**, from, to (`YYYY-MM-DD`, both included, both optional) | `{ Guid, Name, WorktimesPerWeekday, total, exceptions[] }` (`total` counts all, not only the range) | R | `GET /v1/resources/{guid}` (server trims) |
| `jpi_set_calendar_exceptions` **†** | Add days, or replace the day on the same date (note and category included), on each resource in turn. Every other exception is sent back exactly as it was read. | **guids[]** (≤ 20), **days[]** (≤ 60) of { **Date**, **WorkTime**, Note, Category }, dry_run (default `true`) | `{ dry_run, results[], written_guids[], stopped_at?, not_attempted?, next? }`; per resource `{ Guid, Name, before_total, after_total, added[], replaced[{ Date, was, now }], written, verified, problem? }` | W | `GET` → `PATCH /v1/resources/{guid}` `{ CalendarExceptions }` → `GET` |
| `jpi_reset_calendar_exceptions` **†** | Give days that have an exception their normal hours back. Does **not** remove the entry: it rewrites it with the resource's own `WorktimesPerWeekday` hours for that date's weekday, `Category: ""` and a note saying it was reset. A date without an exception is left alone (`not_found`). | **guids[]** (≤ 20), **dates[]** (≤ 60), dry_run (default `true`) | Same envelope plus `left_in_jpi` (a sentence: the entries stay listed until deleted in JPI); per resource `{ Guid, Name, before_total, after_total, reset[{ Date, was, now }], not_found[], written, verified, problem? }` | W | `GET` → `PATCH /v1/resources/{guid}` `{ CalendarExceptions }` → `GET` |

- **Dry run first.** Without `dry_run: false` nothing is written and the result has `written: false`, `verified: false`.
- **The run stops at the first resource that cannot be read, written or verified.** `written_guids` names the ones
  already written, `stopped_at` the one that failed, `not_attempted` the rest.
- **Refused before any request** (the answer is `{ error: "<what is wrong>" }` with `isError`): a date that is not
  `YYYY-MM-DD` / `YYYY-MM-DDT00:00:00` or not on the calendar, the same date or GUID twice, more than 20 GUIDs or
  60 days, a `WorkTime` that is not text (JPI would store it as a closed day) or not in the form above (segment start
  before end, early to late, no overlap, `24:00` only as an end), a field other than the four.
- **Not written at all:** a resource whose answer has no `CalendarExceptions` list, or whose list already has two
  entries on one date.
- **Reset, in detail.** The weekday is worked out from the date alone (no clock, no time zone). A weekday that is
  closed (`""`) stays closed: resetting an overtime Sunday closes it again. A resource with no entry, or no hours,
  for that weekday is refused whole (`problem`), nothing is written for it and the run stops there. After a reset
  `after_total` equals `before_total`: the entry is still listed in JPI, planning like a normal day, until somebody
  deletes it there. It holds the hours as they were at the reset: if the weekday hours change later, reset the day
  again or delete the entry.
- **Overtime** usually needs the day on the machine and on the people who run it, so one call takes several GUIDs.
- `""` and `null` count as the same value when the read-back is compared; the order of the list does not count.

### Settings (2) — `GetSettings` (§3.8)

| Tool | Purpose | Params | Returns | Access | Vendor endpoint |
|---|---|---|---|---|---|
| `jpi_get_settings` | Read app settings (custom-field labels, planning horizon, locale, …). | none | `GetSettings` | R | `GET /v1/settings` |
| `jpi_update_settings` | Update settings. | PlanningStart, PlanningHorizon, Locale (none required) | `GetSettings` | W | `PATCH /v1/settings` |

---

## 2. Underlying JustPlanIt REST API

| Aspect | Value |
|---|---|
| **Base URL** | `https://api.just-plan-it.com` (env `JPI_BASE_URL` override; trailing slash stripped). Paths are `/v1/...`, so effective base is `https://api.just-plan-it.com/v1`. The live spec has **no `servers` array**, so this base is taken from the vendor's usage docs + client default. |
| **Version** | `v1` (single version; path-prefixed). |
| **Auth** | Header `X-Api-Key: <token>` on every request. Live spec `securitySchemes`: `{ type: apiKey, in: header, name: X-Api-Key }`, applied globally. |
| **Token creation** | Obtained from the Just Plan It web app (per README, "get from Just Plan It"). Exact UI steps to mint/rotate a key are **UNCERTAIN** — verify at `just-plan-it.com` / in-app settings or with JPI support. Never commit or log the token. |
| **Content types** | `Accept: application/json`; `Content-Type: application/json` sent only when a body is present. |
| **Pagination** | **NOT AVAILABLE.** No `page/limit/offset/skip/top` params anywhere; `GET /v1/jobs` (and all list endpoints) take no query parameters (confirmed against live spec). List calls return the entire collection. Mitigation = the server-side `jpi_list_jobs_summary` / `jpi_list_jobs_at_risk` reducers, or field-trim client-side. |
| **Rate limits / quotas** | **UNCERTAIN (none documented).** The live spec contains no rate-limit info; the client has no `429`/`Retry-After` handling. Assume limits *may* exist and add your own backoff. Verify with JPI support. |
| **Error format** | Non-2xx → the MCP client throws `JpiApiError` and each tool returns: `{ error:true, status:<int>, statusText:<str>, message:"JPI API Error: <status> <statusText>", body:<parsed error payload or raw text> }`. No retry/backoff is built in. |
| **Webhooks / push** | **NOT AVAILABLE.** No webhook/callback definitions in the spec. Nearest alternative = **poll** `jpi_get_events` with an advancing `createdAfter` cursor (the only change feed). |
| **Sandbox / environments** | **UNCERTAIN.** Only mechanism is overriding `JPI_BASE_URL`; the spec exposes no separate sandbox host. Verify with JPI before assuming a test environment exists. |
| **Transport (MCP)** | The `jpi-mcp` server speaks **stdio** (`StdioServerTransport`). There is **no HTTP/SSE MCP transport** — a client must spawn it as a subprocess. |

### Endpoint map (29 live paths)

```
Components         GET/POST /v1/components ; GET/PATCH/DELETE /v1/components/{guid}
                   GET/DELETE/PATCH /v1/components/{guid}/task/{taskGuid} ; POST /v1/components/{guid}/task
Jobs               GET/POST /v1/jobs ; GET/PATCH/DELETE /v1/jobs/{guid}
                   GET/PATCH/DELETE /v1/jobs/{guid}/task/{taskGuid} ; POST /v1/jobs/{guid}/task
                   GET/PATCH/DELETE /v1/jobs/{guid}/jcr/{jcrGuid} ; POST /v1/jobs/{guid}/jcr
                   POST/PATCH/DELETE /v1/jobs/batch
                   POST/PATCH/DELETE /v1/jobs/{guid}/task/batch
                   POST/PATCH/DELETE /v1/jobs/{guid}/jcr/batch
                   POST/PATCH/DELETE /v1/jobs/tasks/batch          (cross-job)
Templates          GET/POST /v1/jobtemplates ; GET/PATCH/DELETE /v1/jobtemplates/{guid}
                   GET/PATCH/DELETE /v1/jobtemplates/{guid}/task/{taskGuid} ; POST /v1/jobtemplates/{guid}/task
                   GET/PATCH/DELETE /v1/jobtemplates/{guid}/tcr/{tcrGuid} ; POST /v1/jobtemplates/{guid}/tcr
Events             GET /v1/jpievents/{createdAfter}
                   GET /v1/jpievents/{createdAfter},{eventType}     (filter is a comma path segment, NOT a query param)
ResourceCategories GET/POST /v1/resourcecategories ; GET/PATCH/DELETE /v1/resourcecategories/{guid}
ResourceGroups     GET/POST /v1/resourcegroups ; GET/PATCH/DELETE /v1/resourcegroups/{guid}
Resources          GET/POST /v1/resources ; GET/PATCH/DELETE /v1/resources/{guid}
Settings           GET/PATCH /v1/settings
```

Notes: batch DELETE endpoints carry the id array **in the request body**. `GET /v1/jobs/{guid}/task`
is **POST-only** (add task) — there is no "list tasks in job" endpoint; tasks arrive embedded in
`GetJob.Tasks`.

### Direct cURL example (no token shown)

```bash
curl -X GET "https://api.just-plan-it.com/v1/jobs" \
  -H "accept: application/json" \
  -H "X-Api-Key: $JPI_API_TOKEN"
```

---

## 3. Entity model & linking

### 3.1 Job — `GetJob` (live schema, 58 properties)

Identity & description: `Guid` (uuid, JPI internal id) · `Name` · `Customer` · `JobNote` (free text) ·
`Sales` · `Quantity` · `CustomFieldValue1..10` (free text; labels defined in Settings).
Status/strategy: `OrderStatus` · `ExecuteStatus` · `Strategy` · `AppliedStrategy` · `Automatic` ·
`SequenceNumber`.
Dates/risk: `DueDate` · `ReleaseDate` · `PlannedStart` · `PlannedEnd` · `ProcessingStart` ·
`ProcessingEnd` · `IsDueDateExceeded` · `DueDateBuffer` · `BufferLevel` · `Buffer` ·
`MaxRemainingCycleTime` · `JobProgress` (+ `*Residual` and `Baseline*` comparison copies).
Links: `Tasks: GetTask[]` · `ComponentReferences: GetJobComponentReference[]` (the JCRs) ·
`Predecessors: Identifier[]` · `Successors: Identifier[]` · `Template: Identifier` ·
`CreatedFromTemplate` · `HyperLinks: {Name, Content}[]`.
Provenance: `Guid` (id) · `CreationDate` (created timestamp). **No author/updated-by field.**
> Confirmed against the live spec: there is **no `JobNo`** property. Do not rely on it.

### 3.2 Task — `GetTask` (live schema)

Identity: `Guid` · `TaskNo` (e.g. `T010`) · `Name` · `TaskNote` · `CustomFieldValue1..10`.
Status: `TaskStatus` (`Planned/Started/Finished/None/Standby`) · `MarkedAsStatus` · `Progress` ·
`OverloadIndicator` · `TaskOnHold`.
Times (**seconds**): `ProductionTimePerUnit` · `SetupTime` · `TeardownTime` · `TransferTime` ·
`ProcessTime` · `RemainingProcessTime` · `ProcessingRemainingTime` · `WaitingTime` · `FromNow`.
Schedule: `Start` · `End` · `PlannedStart` · `PlannedEnd` · `ProductionTimeStart/End` ·
`SetupTimeStart/End` · `TeardownTimeStart/End` · `TransferTimeStart/End`.
Constraints/dependencies: `StartNotEarlierThan` (ASAP) · `EndNotLaterThan` (JIT) ·
`Predecessors: Identifier[]` · `TaskConnections: Identifier[]` · `ComponentPredecessors: Identifier[]`.
Resources: `AssignedResources: Identifier[]` · `ResourceGroupConstraints[]` ·
`OperatorProcessingResources[]`.
Quantities: `Quantity` · `SendAheadQuantity` · `TotalDoneQuantity` · `ShopfloorTotalDoneQuantity`.
Provenance: `Guid` (id) · `LastUpdatedBy` (author — but only the *shopfloor-feedback* user; may be
null) · `ShopfloorReferenceDate` (last feedback time). No generic created/modified stamp.

### 3.3 Resource / Group / Category

- `GetResource`: `Guid` · `Name` · `Capacity` · `Finite` · `Disabled` · `OverloadIndicator` ·
  `ResourceGroups: Identifier[]` · `ResourceCalendarGuid` · `WorktimesPerWeekday[]` ·
  `CalendarExceptions[]` · `CustomFieldValue1..10` · **`LoadData: GetResourceLoadData[]`** where each
  entry = `{ Date, Capacity(sec), Load(sec), Idle(sec) }`. This is the resource-load feed.
- `GetResourceGroup`: `Guid` · `Name` · `ResourceCategory: Identifier` · `Resources: Identifier[]`.
- `GetResourceCategory`: `Guid` · `Name` · `ResourceGroups: Identifier[]`.
Hierarchy: **Category → Group → Resource**. Provenance on all three = `Guid` only (no author/time).

### 3.4 JCR & TCR — component reference records

These are **not** "custom reference" free-text fields. A **JCR** (`GetJobComponentReference`) attaches
a reusable Component into a Job and **auto-creates the Component's tasks in that job**; a **TCR**
(`GetTemplateComponentReference`) does the same for a Template.

- `GetJobComponentReference`: `Guid` · `Component: Identifier` · `TaskNo` (string, live) ·
  `Quantity` · `Predecessors` (routing) · `CreatedTasks: Identifier[]` · `PatchWarnings`.
- `GetTemplateComponentReference`: `Guid` · `Component: Identifier` · `TaskNo` · `Quantity` ·
  `Predecessors: string[]` · `CreatedTasks: Identifier[]`.
Neither carries notes, tags, or custom fields — **a JHQ number cannot be stored on a JCR/TCR.**
Provenance = `Guid` only.

### 3.5 Template & Component

- `GetJobTemplate`: `Guid` · `Name` · `Tasks: GetJobTemplateTask[]` · `TemplateComponentReferences[]`
  · `Strategy` · `DueDateBuffer` · `HyperLinks[]` · `CustomFieldValue1..10`.
- `GetComponent`: `Guid` · `Name` · `Tasks: GetComponentTask[]` · `HyperLinks[]`. (Custom fields live
  on the child `GetComponentTask`, not the component.)
Provenance on both = `Guid` only.

### 3.6 Scheduling data Hermes can use (read side)

- **Due / at-risk:** `DueDate`, `ReleaseDate`, `PlannedStart/End`, `ProcessingStart/End`,
  `IsDueDateExceeded`, `BufferLevel` (**< 0 = already late**), `Buffer`, `MaxRemainingCycleTime`,
  `JobProgress`, `ExecuteStatus`, `SequenceNumber`.
- **`jpi_list_jobs_at_risk` rule** (server-side): a job is "at risk" when
  `ExecuteStatus !== 'Finished' AND (IsDueDateExceeded OR BufferLevel < bufferThreshold)`, default
  `bufferThreshold = 1.0`. Output also carries `TaskCount`, `FinishedTaskCount`, `PlannedTaskCount`.
- **Task sequencing/dependencies:** `Predecessors`, `TaskConnections`, `ComponentPredecessors`,
  `StartNotEarlierThan`, `EndNotLaterThan`. On create/update, dependencies are expressed by
  `PredecessorTaskNos: string[]` (task numbers, not GUIDs).
- **Resource load:** `GetResource.LoadData[]` → per-day `Capacity`/`Load`/`Idle` (seconds). Derive
  utilization as `Load / Capacity`.
- **All durations are seconds.**

### 3.7 Event — `JPIEventEntity` (audit / change feed)

`ObjectGuid` (id of the changed record) · `ObjectType` (`Job`, `Task`, `Resource`, …) · `ObjectName`
· `ParentName` · `CustomerName` · **`User` (author of the change)** · `EventType` (what changed) ·
`EventObject` · `PrevValue` → `Value` (before/after) · timestamps `Timestamp`, `CreatedAt`,
`myCreatedAt`. This is the **only** place a per-change author is recorded — Jobs/Tasks/Components do
not store edit history. Read via `jpi_get_events` (poll with an advancing `createdAfter`).

### 3.8 Settings — `GetSettings`

Custom-field label definitions `JobCustomField1..10`, `TaskCustomField1..10`,
`ResourceCustomField1..10` (each `{ Name, DefaultValue }`), plus `PlanningStart`, `PlanningHorizon`
(weeks), `Locale`, strategy defaults, approval workflow, execute-tracking mode, etc. Read this first
to learn which `CustomFieldValue*` slot means what in this tenant.

### 3.9 Linking JPI records to the canonical GVT job number (JHQ2606001)

**Canonical link = `Job.Name`.** In GVT's live data the job's `Name` holds the JHQ number
(observed pattern e.g. `JHQxxxxxxx`). Sub-jobs (`JHQ2606001-1`) follow the **same naming convention
with a `-N` suffix** — there is no parent/child job field in the API; only `Predecessors`/
`Successors` (arrays of job `Identifier`s) relate jobs.

- **`JobNo` is NOT usable** — it is not a field in the live v1 API (see §0). Anything relying on it
  will read/write nothing.
- **Fallback / secondary key:** a labelled **`CustomFieldValue1..10`** on the Job (define its meaning
  in Settings, e.g. label `JobCustomField1 = "JHQ Number"`). Use this only if `Name` cannot carry the
  number. JCR/TCR cannot hold it (§3.4).
- **Sub-job matching:** to find sub-jobs of `JHQ2606001`, match jobs whose `Name` starts with
  `JHQ2606001` (`JHQ2606001`, `JHQ2606001-1`, …). This is a **string convention, not a modelled
  relationship** — validate it holds in this tenant before depending on it.
- **ChronoTask / Wrike:** **no link exists** in this codebase or the JPI API — there is no field, tag,
  or reference that maps a JPI job to a ChronoTask or Wrike record. Any cross-system correlation must
  be done externally (e.g. match on the JHQ number that each system stores independently).

### 3.10 Provenance summary

| Record | Source id | Author | Timestamp |
|---|---|---|---|
| Job | `Guid` | **none** (use Events) | `CreationDate` |
| Task | `Guid` | `LastUpdatedBy` (shopfloor user only; may be null) | `ShopfloorReferenceDate`; schedule dates |
| Resource / Group / Category | `Guid` | none | none |
| Component / ComponentTask | `Guid` | none | none |
| Template / TemplateTask | `Guid` | none | none |
| JCR / TCR | `Guid` | none | none |
| Event | `ObjectGuid` (+`ObjectType`,`ObjectName`) | **`User`** | `Timestamp` / `CreatedAt` / `myCreatedAt` |

---

## 4. Safety split (autonomous read set vs. mutating set)

**Give Hermes the READ set only until Pete approves writes.** All read tools are GETs or pure
server-side computation — **none have hidden side effects.**

**READ-ONLY (safe, 24 tools):**
`jpi_api_info`, `jpi_list_components`, `jpi_get_component`, `jpi_get_component_task`,
`jpi_list_jobs`, `jpi_list_jobs_summary`, `jpi_list_jobs_at_risk`, `jpi_get_job`, `jpi_get_task`,
`jpi_get_jcr`, `jpi_list_templates`, `jpi_get_template`, `jpi_get_template_task`, `jpi_get_tcr`,
`jpi_get_events`, `jpi_get_events_filtered`, `jpi_list_resource_categories`,
`jpi_get_resource_category`, `jpi_list_resource_groups`, `jpi_get_resource_group`,
`jpi_list_resources`, `jpi_get_resource`, `jpi_list_calendar_exceptions`, `jpi_get_settings`.
(`jpi_list_jobs_summary` and `jpi_list_jobs_at_risk` are computed locally from `GET /v1/jobs` —
read-only, no writes.)

**MUTATING — withhold until approved (48 tools):** every `create_*`, `update_*`, `delete_*`,
`add_*`, all `*_batch`, all `*_cross_jobs`, `jpi_set_calendar_exceptions`, `jpi_reset_calendar_exceptions`
(both write only with `dry_run: false`), and **`jpi_update_settings`**.

**Highest blast radius (require explicit per-call confirmation even after writes are enabled):**
`jpi_delete_jobs_batch`, `jpi_delete_tasks_batch`, `jpi_delete_jcrs_batch`,
`jpi_delete_tasks_cross_jobs`, `jpi_update_jobs_batch`, `jpi_update_tasks_cross_jobs`,
`jpi_update_settings` (tenant-wide config).

**Looks read-only but isn't:** none. But note the naming trap — `jpi_get_events_filtered` is read-only
despite the enum bug; and any `update_*`/`add_*` is a write even when it "just" sets a status.

---

## 5. Deployment notes (VPS)

**Can this MCP server run on the Hostinger VPS?** Yes.

- **Runtime:** Node.js ≥ 18 (`package.json` engines). ESM module.
- **Dependencies:** only `@modelcontextprotocol/sdk` and `zod` (tiny footprint).
- **Install/run:** `npx -y jpi-mcp` (published as `jpi-mcp` v1.0.2, bin `jpi-mcp` → `dist/index.js`),
  or clone + `npm install && npm run build && npm start`.
- **Secrets:** exactly one — `JPI_API_TOKEN` (**required**; process exits 1 if missing). Optional
  `JPI_BASE_URL`. Provide the token via the VPS process manager's env/secret store; never bake it into
  an image, args, or logs.
- **Transport:** **stdio only.** Hermes must launch the server as a child process and speak MCP over
  stdin/stdout (or use an MCP stdio client adapter). There is no network port to expose/firewall.

**Recommendation:**

1. **Preferred — run the `jpi-mcp` server on the VPS** and have Hermes drive it over stdio. Reasons:
   you get the two token-saving reducers (`jpi_list_jobs_summary`, `jpi_list_jobs_at_risk`) for free,
   typed passthrough, a single dependency surface, and a clean read/write tool split to gate on. Cost:
   Hermes needs to manage a stdio subprocess and the 48 write tools must be withheld by policy.
2. **Alternative — Hermes calls the vendor REST API directly** (same `X-Api-Key`, endpoint map in §2).
   Choose this only if Hermes cannot manage a stdio subprocess or you want zero extra processes. Cost:
   you must reimplement `list_jobs_summary`/`list_jobs_at_risk` (they're client-side logic, §3.6), and
   you lose the MCP tool-gating convenience. Everything else is a thin HTTP call.

Either way, run **read-only first**; enable writes only behind Pete's approval and per-call
confirmation for the batch/delete tools.

---

## 6. Gaps table

| Capability | Status | Notes |
|---|---|---|
| Read jobs/tasks/resources/templates/components | **AVAILABLE** | Full CRUD via §1 tools; live spec confirmed. |
| Resource load / capacity / idle | **AVAILABLE** | `GetResource.LoadData[]` (Date/Capacity/Load/Idle, seconds) via `jpi_list_resources` / `jpi_get_resource`. No standalone load endpoint — it's embedded in the resource. |
| At-risk / due-date analysis | **AVAILABLE** | `jpi_list_jobs_at_risk` + fields `IsDueDateExceeded`, `BufferLevel`, `DueDate`, `PlannedEnd`. Logic is client-side (§3.6). |
| Task sequencing / dependencies | **AVAILABLE** | `Predecessors`, `TaskConnections`, `ComponentPredecessors`, `StartNotEarlierThan`, `EndNotLaterThan`; set via `PredecessorTaskNos`. |
| Change tracking / audit (who/when) | **PARTIAL** | Only via Events (`jpi_get_events`), which carry `User` + before/after. Jobs/Tasks themselves store no author (Task has shopfloor-only `LastUpdatedBy`). |
| Pagination | **NOT AVAILABLE** | No paging params; list endpoints return full collections. Mitigate with `*_summary` / `*_at_risk` reducers. |
| Webhooks / push notifications | **NOT AVAILABLE** | No callbacks in spec. Alternative: poll `jpi_get_events` with advancing `createdAfter`. |
| `JobNo` external-id field | **NOT AVAILABLE** | Not in live v1 `GetJob`/`PostJob`/`PatchJob`. Link via `Job.Name` (or a labelled `CustomFieldValue*`). The MCP `JobNo` param / TS type / field-guide are non-API artifacts. |
| Filtered events by object (Job/Task/…) | **PARTIAL** | `jpi_get_events_filtered` exists but its `eventType` enum values are wrong for the live API (§1 note). Use unfiltered `jpi_get_events` + client-side filter on `ObjectType`/`EventType`. |
| ChronoTask linkage | **NOT AVAILABLE** | No field/reference in JPI or this codebase. Correlate externally via the shared JHQ number. |
| Wrike linkage | **NOT AVAILABLE** | Same as above — no link exists. |
| Rate limits / quotas | **UNCERTAIN** | None documented in spec; no client-side handling. Verify with JPI support; add your own backoff. |
| Sandbox / test environment | **UNCERTAIN** | Only `JPI_BASE_URL` override; no sandbox host in spec. Verify with JPI. |
| Token creation / rotation flow | **UNCERTAIN** | Done in the JPI web app per README; exact steps not in repo/spec. Verify at just-plan-it.com. |
| HTTP/SSE MCP transport | **NOT AVAILABLE** | `jpi-mcp` is stdio-only; Hermes must spawn it as a subprocess (or call REST directly). |

---

*Anonymization: real emails/job numbers from tenant data have been replaced with placeholders
(`user@example.com`, `JHQxxxxxxx`). No API token appears in this document.*
*Verify UNCERTAIN rows against the live Swagger UI (`https://api.just-plan-it.com/swagger`) or JPI
support before depending on them.*
