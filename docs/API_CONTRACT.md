# StartupOS API contract

The local FastAPI backend implements the routes below. Use http://localhost:8000/docs for the running API. The homepage starts real runs at /live. The /workspace route is a separate sample.

## Conventions

- API origin defaults to `http://localhost:8000` and the frontend to `http://localhost:3000`.
- JSON over HTTP, UTF-8, opaque string identifiers and UTC ISO 8601 timestamps.
- REST returns a current snapshot. SSE conveys ordered, replayable updates.
- The backend validates all input and owns authoritative IDs and status changes. The frontend treats unknown enum values and missing optional fields gracefully.
- Future project and run operations require project-scoped access checks before shared deployment. Stage 0 is local development.
- Provider-backed results declare provider identity and mode (`live` or `mock`).

## Implemented health endpoint

`GET /health` returns HTTP 200 with:

```json
{"status":"ok","service":"startupos-api"}
```

This is process liveness. Provider connectivity has its own future validation.

## REST endpoints

| Method and path | Request | Success |
|---|---|---|
| POST /api/v1/projects | `{ "name": "string", "idea": "string" }` | 201 Project |
| GET /api/v1/projects/{project_id} | None | 200 Project with latest run, agents and artifact summaries |
| POST /api/v1/projects/{project_id}/runs | `{}` plus `Idempotency-Key` header | 202 Run |
| GET /api/v1/projects/{project_id}/runs/{run_id} | None | 200 Run snapshot |
| POST /api/v1/projects/{project_id}/runs/{run_id}/cancel | None | 202 Run with cancellation requested |
| GET /api/v1/projects/{project_id}/runs/{run_id}/events | Optional `Last-Event-ID` header | 200 SSE |
| GET /api/v1/projects/{project_id}/runs/{run_id}/artifacts | None | 200 `{"items":[Artifact]}` |
| GET /api/v1/projects/{project_id}/runs/{run_id}/artifacts/{artifact_id}/download | None | 200 file stream or 302 temporary download URL |
| GET /api/v1/projects/{project_id}/runs/{run_id}/preview | None | 200 Preview metadata |

Workflow initiation is idempotent for the same key and request. A conflicting active run returns 409. Cancellation is a requested transition that eventually becomes cancelled or reports a terminal outcome.

### Integration notes

- Trim project names to 1–120 characters and ideas to 1–1,000. Send JSON and a unique printable ASCII Idempotency-Key without spaces for every new run. Keep that key when retrying a start.
- Use EventSource on the run events URL. Listen for preview.updated, then GET preview again on reconnect or refresh. Close the stream at terminal run.status. The link can remain active after success.
- The preview URL is a temporary bearer link. Use it verbatim in the existing restricted iframe or a new tab with noreferrer. Keep it out of logs and storage. Disable the link at expires_at and refresh metadata. The provider can be null before allocation. Restarting the server ends access.
- Resolve artifact download_path against the API origin. For new runs, business_strategy.json provides customer_segments, differentiation, monetisation_hypotheses and validation_suggestions as arrays of strings, plus evidence_status set to unverified_hypotheses. Older saved runs may contain an execution plan instead.
- qa_report.json contains verdict (partial, failed or passed), summary, checks, failed_checks, unverified_criteria and repair_instructions. Each check includes name, kind, passed, evidence and nullable criterion. A successful run with partial QA means the source and HTTP checks succeeded while functionality remains unverified.

### Project

```json
{
  "id": "project_123",
  "name": "Example startup",
  "idea": "A tool for scheduling appointments",
  "created_at": "2026-12-19T07:00:00Z",
  "updated_at": "2026-12-19T07:00:00Z",
  "latest_run": null
}
```

### Run and agent execution

A Run has `id`, `project_id`, `status`, `created_at`, `updated_at`, nullable `started_at` and `finished_at`, nullable `progress_percent` (0–100), `cancel_requested`, `agents` (AgentExecution array), `artifacts` (Artifact array) and nullable `error`.

Run statuses are `queued`, `running`, `cancelling`, `succeeded`, `failed`, `cancelled`. An agent execution includes:

```json
{
  "agent": "developer",
  "status": "running",
  "attempt": 1,
  "started_at": "2026-12-19T07:05:00Z",
  "finished_at": null,
  "message": "Generating source files",
  "error": null
}
```

Agents are `manager`, `research`, `product`, `developer`, `qa`. Agent statuses are `pending`, `running`, `retrying`, `succeeded`, `failed`, `cancelled`, `skipped`. Attempts are one-based once execution starts and zero while pending. Failed attempts remain available in the event history. A retry creates a new attempt and respects the configured limit.

### Progress events

The SSE route uses `text/event-stream`. Each persisted event has a monotonically increasing integer sequence within its run, an event name, timestamp, project and run IDs, and a typed `data` object.

```text
id: 12
event: agent.status
data: {"sequence":12,"type":"agent.status","project_id":"project_123","run_id":"run_456","timestamp":"2026-12-19T07:05:00Z","data":{"agent":"developer","status":"running","attempt":1}}

```

| Event type | Data |
|---|---|
| run.status | status, progress_percent, optional error |
| agent.status | agent, status, attempt, optional message/error |
| run.progress | progress_percent, optional message |
| log.appended | agent, attempt, stream (stdout/stderr/system), text, provider, mode |
| artifact.created | Artifact metadata |
| preview.updated | Preview metadata |
| run.error | Error object |

Replay events after `Last-Event-ID`. Clients deduplicate by sequence and can fetch the run snapshot when replay is unavailable. A missing history should produce an explicit HTTP 409 before streaming. Heartbeats are SSE comments. Close the stream after terminal events and refresh the snapshot on reconnect. Error events describe a run failure; HTTP errors use the envelope below.

### Generated artifacts

```json
{
  "id": "artifact_789",
  "project_id": "project_123",
  "run_id": "run_456",
  "type": "product_requirements",
  "name": "requirements.json",
  "media_type": "application/json",
  "size_bytes": 1024,
  "created_at": "2026-12-19T07:07:00Z",
  "provider": "qwen",
  "mode": "live",
  "download_path": "/api/v1/projects/project_123/runs/run_456/artifacts/artifact_789/download"
}
```

Types include `research_report`, `business_strategy`, `product_requirements`, `design_spec`, `source_archive`, `development_log` and `qa_report`. Research report content separates retrieved sources, generated analysis and assumptions. QA reports retain actual evidence and mock provenance. Artifacts can remain available after sandbox cleanup.

### Preview metadata

```json
{
  "status": "available",
  "url": "https://preview.example.invalid/prototype",
  "expires_at": "2026-12-19T08:00:00Z",
  "provider": "daytona",
  "mode": "live",
  "port": 3000,
  "reason": null
}
```

The URL above is illustrative. Status values are `pending`, `available`, `unavailable`, `expired`. URL, expiry and port are nullable. A mock run returns unavailable with an explicit reason. Live preview URLs must be scoped, expiring and served on an isolated origin; avoid exposing provider secrets.

### Error format

HTTP failures use the following envelope.

```json
{
  "error": {
    "code": "PROVIDER_UNAVAILABLE",
    "message": "Execution provider could not be reached.",
    "retryable": true,
    "details": {},
    "request_id": "request_123"
  }
}
```

| HTTP status | Example error code |
|---|---|
| 400/422 | INVALID_REQUEST |
| 401/403 | UNAUTHORIZED / FORBIDDEN |
| 404 | NOT_FOUND |
| 409 | RUN_ALREADY_ACTIVE / EVENT_HISTORY_UNAVAILABLE |
| 429 | RATE_LIMITED |
| 502/503 | PROVIDER_UNAVAILABLE |
| 500 | INTERNAL_ERROR |

Error fields omit stack traces, credentials and raw internal exceptions. Field validation details can identify invalid input without echoing secrets.

### Saved application preview

`GET /api/v1/projects/{project_id}/runs/{run_id}/source` returns a JSON object
with UTF-8 strings keyed by `index.html`, `styles.css` and `app.js` for completed
successful builds. Unavailable builds return 404. Treat the contents as untrusted.
Render only in an isolated, opaque-origin sandbox. The signed preview is independent.
