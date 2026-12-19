# StartupOS architecture

## Scope

StartupOS turns a business idea into research, an MVP specification, source code, test results and a runnable prototype. Stage 0 establishes the two-service foundation. All workflow and provider designs below are proposed for later approved stages.

## System boundaries

```mermaid
flowchart LR
    FE[Next.js frontend] <-->|REST / SSE| API[FastAPI API]
    API --> DB[(SQLite)]
    API --> O[Orchestration engine]
    O --> A[Manager / Research / Product / Developer / QA]
    A --> L[LLM provider]
    A --> R[Research provider]
    O --> E[Execution provider]
    L --> Q[Qwen or development mock]
    E --> D[Daytona / Docker / development mock]
    O --> DB
```

The frontend owns navigation, project and workflow views, progress displays, artifact downloads and preview controls. It speaks the contract in [API_CONTRACT.md](API_CONTRACT.md). The backend owns service configuration, validation, persistence, run state, provider calls and authorization decisions. External credentials remain server-side.

Stage 0 implements a frontend connection indicator and a FastAPI liveness route. They work independently of external integrations. The initial frontend is a foundation for the future Mission Control interface.

| Directory | Responsibility |
|---|---|
| `frontend/src/app/` | Next.js routes, layouts and styles |
| `frontend/src/components/` | Reusable UI components |
| `frontend/src/lib/` | Typed API clients and shared frontend logic |
| `backend/app/api/` | Routes and HTTP request/response handling |
| `backend/app/core/` | Configuration and shared backend policy |
| `backend/tests/` | Automated backend tests |
| `docs/` | Shared contracts, decisions and progress |

Introduce `backend/app/schemas/`, `agents/`, `orchestration/`, `providers/` and `persistence/` as each becomes necessary in approved stages. Keep domain schemas independent of provider SDKs.

## Provider abstractions (proposed)

Implement asynchronous provider interfaces in the backend with typed request and result models. Construction belongs in a provider factory using validated settings. Agents and orchestration depend on interfaces.

### Execution provider

The execution interface exposes the following operations. Names and shapes are proposed and SDK-independent.

| Operation | Input | Output |
|---|---|---|
| `create_environment` | run ID, approved image/runtime, CPU/memory/disk limits, TTL, network policy | environment ID and state |
| `write_files` | environment ID, relative paths and file bytes | success or typed failure |
| `read_file` | environment ID, relative path and byte limit | bounded bytes |
| `list_files` | environment ID, relative directory and limits | file metadata |
| `execute` | environment ID, command arguments, working directory, timeout | command ID, exit code, state, bounded output or timeout |
| `stream_logs` | environment ID, command ID, cursor | asynchronous log records |
| `cancel_command` | environment ID, command ID | terminal command state |
| `get_preview` | environment ID, port, requested lifetime | preview URL, expiry and availability |
| `cleanup` | environment ID | idempotent cleanup result |

Each result carries provider identity and mode (`live` or `mock`). Translate provider-specific failures into stable error codes with retryability. Sandbox-relative paths must reject traversal and unsafe symlinks. Limit command duration, output, resources and concurrent environments. Restrict network access and keep credentials out of generated code environments. Persist source artifacts before ending an environment and bound preview lifetime. Keep cleanup retryable and reconcile leaked environments after interruptions.

- `DaytonaExecutionProvider` uses the managed sandbox SDK. Validate SDK compatibility, allocation, networking, file transfer, commands, preview and cleanup in Stage 1 or later approved stages.
- `DockerExecutionProvider` uses a local Docker runtime when available. Use resource-constrained, non-privileged containers and restricted mounts/network access. Never mount the Docker socket or backend secrets into generated applications.
- `MockExecutionProvider` is a development/testing fixture that supplies explicit simulated outcomes. It must never claim real execution or produce a fake live preview.

No implementation or fallback to unrestricted host execution is part of Stage 0.

### LLM provider

`LLMProvider.generate(request) -> LLMResult` accepts messages, an optional structured output schema, model options and a deadline. Results contain structured content or a typed failure, provider/model identity, mode and usage metadata when available. Validate structured data using Pydantic regardless of model-side validation. Bound tokens, timeouts and repair/retry attempts.

Qwen is the preferred live provider. Its endpoint, model identifier and key are backend settings. A future mock provider returns deterministic, labelled fixtures for tests and development. Missing live credentials should give a clear error at provider use time. Application liveness is independent of model readiness.

### Research provider

`ResearchProvider.search(request) -> ResearchResult` accepts a topic, query, source/result limits and deadline. Results contain retrieved source records and retrieval status. A source record has a stable ID, title, URL, publisher when available, retrieval timestamp, supporting excerpt or evidence metadata, and verification status. A verified source means the service retrieved and checked that source for the attributed information. It does not guarantee the underlying claim is true.

The Research Agent should produce separate collections for evidence-backed findings (with retrieved source IDs), AI-generated analysis (with evidence references where applicable) and unverified assumptions. Failed retrieval remains visible. Mock sources use explicit mock provenance and cannot count as verified sources. External content is untrusted data and cannot grant permissions or change agent instructions.

## Workflow and persistence (proposed)

The orchestrator runs Manager, Research, Product, Developer and QA steps according to dependencies. Persist project, workflow run, agent attempt, artifact, sandbox/environment reference and progress events in SQLite. Use transactions for state transitions and durable event sequence numbers. A single local worker is sufficient for the MVP; prevent duplicate workflow starts and concurrent conflicting transitions. Preserve terminal states and recover interrupted work through explicit retry or cancellation policies. SQLite schema and migrations belong to a later stage.

The QA step receives actual execution and test evidence, with bounded repair attempts sent to Developer. Save both successful and failed results. Mock and live runs retain provenance throughout.

SSE transmits persisted progress, with replay on reconnection. REST exposes current project state independently of the open stream. The frontend handles cancellation, partial results and failure display from the contract.

Live application previews should use isolated origins and expiring access links. Store artifact metadata separately from sandbox state and avoid trusted parent access by generated applications.

## Collaboration

Frontend and backend developers own their corresponding directories. Review shared contract changes together before implementation. Use separate feature branches or worktrees after the initial foundation commit. Lockfiles belong to each service. Stage 0 requires Node.js 24, Python 3.13 and uv; Qwen, Daytona and Docker are not needed for startup.
