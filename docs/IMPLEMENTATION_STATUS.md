# Implementation status

## Stage 0 — Project foundation and repository setup

**Completed and verified on 2026-12-19.**

### Implemented

- Next.js 16.5.3, React 19.3.1, TypeScript and Tailwind CSS 4 foundation.
- FastAPI 0.168.3 with Python 3.13 and uv lockfile.
- Modular frontend and backend entry points, validated backend configuration and explicit local CORS.
- Real `GET /health` response and a frontend connection indicator with retry and bounded timeout.
- Backend-only optional credentials and ignored local environment files.
- Shared architecture, planned API contracts, provider designs, development instructions and setup commands.
- Six backend tests covering health, CORS, configuration validation, credential-free startup and environment overrides.

### Verification

| Check | Result |
|---|---|
| `npm ci --dry-run --offline` | Passed; lockfile accepted |
| `npm run lint` | Passed with zero lint findings |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, static routes generated |
| `uv lock --check --offline` | Passed |
| `uv run --locked --offline python -m unittest discover -s tests -v` | 6 tests passed |
| Backend server startup | Passed at localhost:8000 |
| Frontend dev server startup | Passed at localhost:3000 |
| `curl -fsS -i -H 'Origin: http://localhost:3000' http://localhost:8000/health` | 200 OK, correct CORS header and health JSON |
| Browser test | StartupOS rendered and displayed Connected; backend logged GET /health 200 |
| Credential-free startup | Passed with API key variables unset and local env files absent |
| Git ignore checks | Local env files, databases, caches and installed dependencies ignored; examples and lockfiles eligible |
| `npm audit --omit=dev --json` | 0 known runtime dependency vulnerabilities at verification time |

Both development servers were stopped after verification.

### Implementation decisions and follow-up

- Webpack is selected for Next.js builds and dev because Turbopack attempted an internal port bind prohibited by the managed verification environment. Webpack completed successfully.
- The initial Next.js version reported a known vulnerability and was upgraded to 16.5.3 before final verification. ESLint 9 remains selected for Next's lint plugins' peer compatibility; the installer reported a deprecation warning. Re-evaluate this when the plugins support newer ESLint releases.
- Next.js automatic nested AGENTS file and agent-upgrade workflow generation are disabled so the repository root development policy controls changes. Dependency advisories can be checked explicitly with npm audit.
- No database migrations were needed. Persistence, AI agents, orchestration, research integrations and execution providers remain future-stage designs.
- Missing Qwen and Daytona credentials are not Stage 0 blockers. Live provider connectivity, available model, Daytona SDK compatibility and sandbox permissions remain unverified. Docker and mock execution provider implementations are pending their approved stages.
- The repository uses separate frontend and backend ownership, with shared contract changes reviewed by both developers. The foundation is ready for review and an authorized commit on the team base branch.

### Recommended next stage

Stage 1 — Infrastructure validation. Validate real integrations when credentials become available, implement the agreed provider boundaries under the next approved plan, and allow both developers to proceed using clearly labelled development fixtures.

## Stage 1 — Provider infrastructure

**Qwen and Daytona Cloud verified live on 2026-12-19. Docker remains unverified.**

The `feature/backend-stage-1` branch adds async Qwen, Docker and Daytona Cloud adapters in
`backend/app/providers/`, factory selection, shared validation and provider tests. Runtime
dependencies and development tests use the backend uv lockfile. FastAPI retains the loaded
settings on app state. No migrations, frontend changes or changes to the HTTP contract.

Qwen validates JSON against the caller's Pydantic schema and limits transient retries to
two within a total deadline. Execution adapters accept backend-selected arguments, bound
command time and output, and return captured stdout and stderr. Docker uses network-disabled
containers and a loopback-only static file relay. Open its preview on the Docker host.
Daytona uses a private sandbox, blocked egress and a temporary signed preview. Both target
a ten-minute sandbox lifetime. The Python images serve static assets. JavaScript runtime
testing, workflow orchestration and frontend preview integration belong to subsequent stages.

### Local setup and verification

Use the Git-ignored root `.env`. Set `LLM_PROVIDER=qwen`, `QWEN_API_KEY`, the matching
`QWEN_BASE_URL` ending in `/v1`, and a non-thinking JSON-capable `QWEN_MODEL`.
Choose `EXECUTION_PROVIDER=docker` with a running Linux Docker engine, or
`EXECUTION_PROVIDER=daytona` with `DAYTONA_API_KEY`. Set `DAYTONA_API_URL=https://app.daytona.io/api`
for v0 accounts. Leave the URL blank for v2. The v0 adapter also requests auto-stop
after five idle minutes and deletion on stop.
Replace legacy Stage 0 `mock` selectors when copying the template. They disable provider
use. Missing credentials allow health checks to start and fail explicitly on provider use.

From `backend/`, `uv lock --check --offline` passed. Running
`uv run --locked --offline python -m pytest -q -rs` passed 30 tests and skipped three live
checks. The existing unittest discovery command ran 18 tests with three skips. Those
tests overlap the pytest count.

Run each live check separately from `backend/` once access is available. Cloud checks
consume provider usage. The sandbox tests use temporary resources and request cleanup.

```powershell
$env:RUN_LIVE_QWEN = '1'
uv run --locked python -m pytest -q tests/test_qwen.py -k live_structured_output
Remove-Item Env:RUN_LIVE_QWEN

$env:RUN_LIVE_DOCKER = '1'
uv run --locked python -m pytest -q tests/test_docker.py -k live_container
Remove-Item Env:RUN_LIVE_DOCKER

$env:RUN_LIVE_DAYTONA = '1'
uv run --locked python -m pytest -q tests/test_daytona.py -k live_sandbox
Remove-Item Env:RUN_LIVE_DAYTONA
```

With RUN_LIVE_QWEN and RUN_LIVE_DAYTONA enabled, the locked pytest suite passed
32 tests and skipped only live Docker. Singapore qwen-flash returned a valid structured
response. The configured account authenticated via app.daytona.io using the SDK v0 extra.
The temporary sandbox passed upload, listing, download, non-root execution, stdout and
stderr capture, a blocked symlink write, signed preview retrieval with exact HTML comparison,
and cleanup. The v2 endpoint rejected this account. Docker CLI was unavailable.
Stage 3 can use the verified Qwen and Daytona path.

Suggested commit — `feat(backend): add live Qwen, Docker and Daytona providers`.

## Stage 3 — Five specialised agents

**Verified on 2026-12-19 with Qwen Flash and Daytona.**

The local `feature/backend-stage-3` branch carries the unstaged Stage 1 work.
`backend/app/agents/` contains the shared typed interface and separate Manager,
Research, Product, Developer and QA prompts and schemas. Each role uses
`await RoleAgent(provider).run(validated_input)` and returns the provider result
with validated content. A malformed model response permits one schema retry.
The Manager preserves the founder's wording. Research labels hypotheses and
rejects citation links. Product supplies criteria. Developer returns three
linked static files and accepts prior source with repair evidence. The backend
derives the QA verdict from the supplied checks.

The Stage 3 tests are in `backend/tests/test_strategy.py`, `test_product.py`,
`test_developer.py`, `test_qa.py` and `test_live_agents.py`. From `backend/` run

```powershell
uv run --locked --offline python -m pytest -q -rs
$env:RUN_LIVE_AGENTS = '1'
try { .\.venv\Scripts\python.exe -B -m pytest tests/test_live_agents.py -s -q --tb=short --show-capture=no }
finally { Remove-Item Env:RUN_LIVE_AGENTS }
```

The offline run passed 54 tests and skipped four opt-in live checks. The live
agent test passed separately in 40.98 seconds using real provider credits.
CampusBites produced an execution plan, market hypotheses, four acceptance
criteria and three files. Daytona returned all files byte-for-byte and the
signed preview returned HTTP 200 with the expected 1,521-byte HTML. Cleanup ran
before the QA call. QA correctly reported partial coverage. Search, price
filtering, mobile layout and currency rendering still require functional checks.
No live repair cycle was exercised. Generated content remains untrusted.

The sequence runs inside the integration test. Stage 4 will persist and coordinate
runs. No database migration or API contract change is required for Stage 3.
To roll back this stage, remove only the new agent package, its five test modules
and this stage report, preserving the earlier provider changes.

Suggested commit — `feat(backend): add five typed Qwen agents and live sandbox verification`.

## Stage 4 — Local workflow and persistence

**Verified through the local API on 2026-12-19.** The local feature/backend-stage-4
branch includes the earlier unstaged Stage 1 and Stage 3 work.

- backend/app/persistence.py creates SQLite tables for projects, runs, tasks, events,
  sandbox metadata, check evidence and artifact bytes on first start. The default
  backend/startupos.sqlite3 is ignored by Git. DATABASE_PATH selects an alternate file.
- backend/app/orchestration/worker.py serializes workflows, enforces a ten-minute
  deadline, cancels queued and running work and finalizes interrupted runs on restart.
  A separate SQLite lease prevents a second local server from recovering active jobs.
- backend/app/orchestration/pipeline.py passes validated results between five agents,
  allows one additional agent attempt for transient provider errors, archives the
  prototype, verifies it in a temporary sandbox, cleans up and records QA coverage.
- backend/app/api/projects.py, app/main.py and app/core/config.py expose all nine
  project routes from the Stage 0 API proposal. See /docs on the running API.
  tests/test_persistence.py and tests/test_routes.py cover concurrency, project
  boundaries, invalid requests, recovery, CORS, artifact downloads and event replay.
  tests/test_health.py uses an isolated test database.

### Frontend handoff

Use http://localhost:8000 from the local frontend. Create a project with POST
/api/v1/projects and JSON containing name and idea. POST {} to
/api/v1/projects/{project_id}/runs with Idempotency-Key. Reuse the key only when
retrying that start. A conflicting active run returns 409. Append the returned
run ID to the runs path. GET that URL for the snapshot and append /events for
EventSource. Subscribe to run.status, run.progress, agent.status, log.appended,
artifact.created and run.error. Close EventSource on terminal run.status and
refresh the snapshot. Reconnect with Last-Event-ID for replay. POST /cancel to stop
a run. GET /artifacts and use each download_path relative to the API origin.
The preview endpoint reports unavailable after temporary verification. Persistent
interactive preview is Stage 5. Use this local-only API on a trusted computer.

### Evidence and rollback

From backend, uv run --locked --offline python -m pytest -q -rs passed 63 tests with
four optional live checks skipped. Separately, a live HTTP run through Uvicorn with
Qwen Flash and Daytona reached 100 percent. All five roles succeeded on attempt one.
The client resumed the stream and received 23 ordered events in that run. Sandbox
lifecycle log events were added subsequently. All five artifacts downloaded. The
2,801-byte ZIP contained the three expected files. Daytona returned the same files
and an HTTP 200 matching the 1,241-byte HTML. QA reported partial functional coverage.
Verified duplicate key handling, conflicting starts, queued and active cancellation,
and replay of the terminal event plus ZIP retrieval after restarting the server.
Browser behavior and repair remain for later stages. The frontend is independently
owned and has not been connected here.

Stop the server before rolling back. Preserve the SQLite database and its sidecar
files. Revert the Stage 4 modules and lifespan wiring together while retaining
the Stage 1 settings and Stage 3 roles. No destructive migration was performed.

Suggested commit — feat(backend): persist and stream cancellable five-agent workflows
## Stage 2 — Hackathon frontend demonstration

**Demonstration scope completed on 2026-12-19.**

The reduced scope uses a landing page and one tabbed Mission Control dashboard. The frontend demonstrates idea submission, five animated agent cards, a simulated progress/event stream, research, business strategy, product requirements, an interactive sample application preview and QA/repair results. No project persistence is used. All model, research, execution and QA data in the demo is explicitly simulated; no live agent or sandbox calls are made.

### Verification

| Check | Result |
|---|---|
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed |
| `npm run dev` | Started successfully at localhost:3000 |
| Browser demonstration | Landing, idea submission, empty states, simulated workflow, all six tabs, agent transitions and sample booking interaction passed |
| Mobile layout | 390px viewport tested, no page overflow, navigation works |
| Browser console | No errors during the scripted walkthrough |

Screenshots were captured under the ignored local `artifacts/stage2/` directory. The frontend lives in the current shared checkout as requested; existing backend dependency changes are separate prior work. No files were staged or committed.

### Integration requirements

The API client and SSE handlers follow the proposed contract. Future integration requires the project, run, artifact, preview and event endpoints from the backend. Live generation, real execution, external research verification and actual QA are pending backend integration. Project state resets on a full page reload by design.

## Stage 7 — Frontend integration

**Frontend implementation and integration smoke tests complete. A full live Qwen/Daytona demonstration remains pending local provider credentials.**

The existing landing page and Mission Control layout now support explicit live and demo modes. Live mode creates projects and starts/cancels runs through the existing REST client, consumes actual SSE events, refreshes terminal run snapshots, and retrieves backend artifacts. The live project URL restores the persisted project after reload. The frontend renders the real research hypotheses, Manager plan, monetisation hypotheses, product specification and QA evidence, including partial verification. Artifact downloads use the backend download path.

The preview supports an available backend URL in a restricted iframe. The current Stage 4 backend reports unavailable after sandbox cleanup, so the frontend also reads its generated three-file source ZIP, combines the HTML/CSS/JS into an iframe document with restricted CSP and no same-origin privileges, and exposes the ZIP and individual source files. This is browser rendering of actual source, not proof of a running Daytona sandbox or successful functional QA.

### Verification

- ESLint, TypeScript checking and production build passed.
- With the real FastAPI app and a temporary database, project creation, workflow initiation, SSE status updates and explicit missing-Qwen-configuration failure passed.
- A separate temporary test fixture used actual FastAPI routes, pipeline, SQLite and SSE with a deterministic test model and source-manifest check. All five role transitions, actual artifact transport and schema-specific rendering, interactive ZIP-derived iframe, source viewer, archive download, QA evidence and live-project reload passed.
- Explicit demo fallback completed with the existing booking sample. Browser reported no errors during the fixture walkthrough.
- The live provider configuration remained absent locally. The fixture did not perform live Qwen, Docker or Daytona calls. Both isolated test servers were stopped.

The frontend and its lockfile were changed. No backend files or shared API routes were modified. Use the existing backend setup and configure credentials securely before starting a real live run.

## Roadmap

| Stage | Description | Status |
|---|---|---|
| 0 | Project foundation and repository setup | Complete |
| 1 | Qwen, Docker and Daytona infrastructure | Qwen and Daytona verified live, Docker pending |
| 2 | Frontend foundation and workspace interface | Pending |
| 3 | Individual AI agents | Verified with Qwen and Daytona |
| 4 | Multi-agent orchestration | Verified via local API |
| 1 | Qwen and Daytona infrastructure validation | Pending approval |
| 2 | Frontend foundation and workspace interface | Hackathon demo complete |
| 3 | Individual AI agents | Pending |
| 4 | Multi-agent orchestration | Pending |
| 5 | Isolated application generation and execution | Pending |
| 6 | Automated QA and bounded repair | Pending |
| 7 | Complete frontend-backend integration | Implemented; live provider run pending configuration |
| 8 | Enhanced startup business intelligence | Pending |
| 9 | Testing, security and reliability | Pending |
| 10 | Demo and presentation preparation | Pending |
