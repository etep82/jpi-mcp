# Deploying `jpi-mcp` for a Hermes agent on a VPS

A step-by-step runbook for running this MCP server on a Hostinger (or any) VPS so a **Hermes agent**
can use the JustPlanIt (JPI) tools. Pair this with [`jpi-api.md`](./jpi-api.md) (tool inventory, API
reference, safety split).

---

## TL;DR

**You do not "host" this server online.** It speaks **stdio** (a local process pipe), not HTTP — there
is no public URL, no domain, and no inbound port. You install it on the **same VPS as Hermes**, and
Hermes runs it as a local subprocess. The only thing that goes over the internet is the server's
**outbound HTTPS** call to JustPlanIt.

```
[ VPS: your Hostinger box ]

   Hermes agent  ──spawns (stdin/stdout)──▶  jpi-mcp  ──HTTPS :443──▶  api.just-plan-it.com
   (MCP client)                              (MCP server)   X-Api-Key
```

Requirements: Node ≥ 18, the `JPI_API_TOKEN`, and outbound TCP 443 to `api.just-plan-it.com`
(default on any VPS). **Not** required: public IP/domain, open inbound port, reverse proxy, TLS certs.

---

## 1. Prerequisites

```bash
node -v          # must be >= 18.0.0  (this server's engines requirement)
```

- **API token** — `JPI_API_TOKEN`. Store it in the VPS's environment / secret manager (systemd
  `EnvironmentFile`, PM2 ecosystem env, Docker secret, etc.). **Never** put it in an image layer,
  command-line args, logs, or git.
- **Optional** — `JPI_BASE_URL` (defaults to `https://api.just-plan-it.com`; only override for a
  proxy/test host).
- **Outbound reachability check** (replace nothing — the token comes from your env):

  ```bash
  export JPI_API_TOKEN='<your token>'
  curl -sS -o /dev/null -w 'HTTP %{http_code}\n' \
    https://api.just-plan-it.com/v1/jobs \
    -H "accept: application/json" \
    -H "X-Api-Key: $JPI_API_TOKEN"
  # Expect: HTTP 200  (401/403 = bad token; timeout = egress firewall blocking 443)
  ```

> Auth is the **`X-Api-Key`** header — **not** `Authorization: Bearer`. See the corrections box in
> [`jpi-api.md`](./jpi-api.md).

---

## 2. Which path do you need?

Look at how Hermes asks you to register an MCP server:

| Hermes MCP config wants… | Use |
|---|---|
| a **`command` + `args` + `env`** block (spawns a local process) | **Path A — stdio** (normal, recommended) |
| a **`url`** to a remote MCP endpoint (HTTP/SSE) | **Path B — HTTP bridge** |
| neither / you want no MCP layer | **Path C — direct REST** |

If unsure, share Hermes' MCP config format and this can be tailored exactly.

---

## Path A — stdio (recommended)

Hermes launches the server itself; you only install it and hand Hermes the command.

### A.1 Install on the VPS

Either run it on demand via `npx` (npm caches it after first run):

```bash
# smoke-test the published package boots
JPI_API_TOKEN='<your token>' npx -y jpi-mcp@1.0.2
# Expect on stderr:  JPI MCP Server running on stdio
# (Ctrl-C to stop — Hermes will be the one that launches it in production.)
```

…or build from source for a pinned, offline copy:

```bash
git clone <this-repo-url> jpi-mcp && cd jpi-mcp
npm install
npm run build
JPI_API_TOKEN='<your token>' node dist/index.js   # → "JPI MCP Server running on stdio"
```

> Pin the version (`jpi-mcp@1.0.2`) rather than floating `latest`, so a background `npx` update can't
> change behaviour under you.

### A.2 Register it in Hermes

Give Hermes the command, args, and env. Most hosts use the Claude-Desktop-style shape:

```jsonc
// plug this into Hermes' MCP-servers config (exact key names depend on Hermes)
{
  "jpi": {
    "command": "npx",
    "args": ["-y", "jpi-mcp@1.0.2"],
    "env": { "JPI_API_TOKEN": "<your token>" }
  }
}
```

If you built from source, use `"command": "node", "args": ["/abs/path/jpi-mcp/dist/index.js"]`.

That's it — no port, no URL, nothing exposed.

---

## Path B — HTTP/SSE bridge (only if Hermes needs a URL)

This server has **no built-in HTTP transport**, so wrap the stdio process with a stdio→HTTP proxy and
give Hermes the resulting **localhost** URL. Because Hermes is on the same box, bind to `127.0.0.1`
and keep the port off your public firewall.

```bash
# example with supergateway (or use mcp-proxy) — bind to loopback only
JPI_API_TOKEN='<your token>' \
npx -y supergateway \
  --stdio "npx -y jpi-mcp@1.0.2" \
  --host 127.0.0.1 \
  --port 8790
# Then point Hermes at:  http://127.0.0.1:8790/sse   (path depends on the bridge)
```

- **Do not** bind `0.0.0.0` or open the port in the Hostinger firewall — there is no reason to expose
  it; Hermes reaches it over loopback.
- Run the bridge under a process manager (systemd/PM2) so it restarts with the box.

---

## Path C — direct REST fallback (skip MCP)

If you'd rather not run an MCP layer at all, have Hermes call the JPI REST API directly. Everything it
needs is in [`jpi-api.md`](./jpi-api.md) §2:

- Base URL `https://api.just-plan-it.com/v1`, header `X-Api-Key: <token>`.
- Full endpoint map + entity schemas (§2, §3).

The **only** thing you lose vs. the MCP server is the two convenience aggregations
(`jpi_list_jobs_summary`, `jpi_list_jobs_at_risk`) — both are simple client-side logic you can
reproduce from `jpi-api.md` §3.6 (at-risk rule) against `GET /v1/jobs`.

---

## 3. Security & least privilege

- **No inbound exposure.** Path A opens nothing; Path B stays on `127.0.0.1`. Confirm with
  `ss -tlnp` — you should see no public listener for this service.
- **Token hygiene.** Keep `JPI_API_TOKEN` in the VPS secret/env store; never in git, images, args, or
  logs. Rotate it via the JustPlanIt web app if leaked.
- **Read-only first.** The server exposes **23 read-only** tools and **46 mutating** tools
  (create/update/delete/batch/cross-job + `jpi_update_settings`). Start Hermes with the **read set
  only** and withhold writes until Pete approves them — see the exact split in
  [`jpi-api.md`](./jpi-api.md) §4. The batch/cross-job deletes are the highest blast radius.

---

## 4. Verification checklist

1. `node -v` → ≥ 18. ✅
2. Outbound check (§1) returns **HTTP 200**. ✅
3. Boot smoke test prints `JPI MCP Server running on stdio` (Path A) — or the bridge serves its URL
   on `127.0.0.1` (Path B). ✅
4. First **read-only** call succeeds:
   - via MCP: Hermes runs `jpi_list_jobs_summary` (or `jpi_api_info`) and gets JSON back.
   - via REST (Path C): `GET /v1/jobs` returns `200` with a JSON array.
5. `ss -tlnp` shows **no public port** for the server/bridge. ✅

---

## 5. Gotchas (see `jpi-api.md` for detail)

- **Auth = `X-Api-Key`**, not Bearer.
- **`JobNo` is not a v1 API field** — link JPI jobs to GVT job numbers via `Job.Name` (or a labelled
  `CustomFieldValue*`). Details in `jpi-api.md` §3.9.
- **No webhooks** — poll `jpi_get_events` for change tracking.
- **All time fields are seconds.**

---

*Tailoring: the Hermes config block in Path A is generic. Share what "Hermes" is (its docs or MCP
config format) and this runbook can be made exact for your setup.*
