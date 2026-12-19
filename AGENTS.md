# StartupOS development instructions

## Scope and ownership

- Follow the approved implementation stage and keep the application runnable after every stage.
- Frontend owner works in `frontend/`. Backend owner works in `backend/`.
- Coordinate changes to `docs/API_CONTRACT.md`, root configuration and shared documentation before modifying them. Update the contract alongside implementation changes.
- Use separate feature branches or worktrees for concurrent development. Do not work on the same files concurrently.
- Keep modules focused. Reuse existing logic and avoid introducing unnecessary dependencies or future-stage features.

## Mandatory pre-implementation workflow

1. Investigate the repository read-only and plan each requested feature, bug fix or refactor. Query the existing Graphify knowledge graph if available and relevant. Identify missing or stale information.
2. Verify material graph findings against actual source. If graph information is missing or stale, investigate source and document the uncertainty without rebuilding the graph during planning.
3. Trace frontend, backend, persistence and external integration effects.
4. Identify affected consumers, edge cases, security considerations and possible regressions.
5. Present a plan covering files, migrations if needed, tests, verification and rollback.
6. Preserve existing uncommitted changes and identify uncertainties.
7. Wait for explicit user approval before implementing. During planning, do not edit application code, regenerate graph files, run migrations, commit, push or deploy.
8. After approval, implement only the agreed scope and verify affected behavior.

## Git workflow

- Always leave changes unstaged. Never run git add, commit, push or deploy unless explicitly authorized for that action.
- Preserve all existing uncommitted work and repository configuration.
- If a commit is requested, review and stage only the intended files.
- Implementation approval does not authorize production-system changes.
- Report changed files and actual verification results after implementation.

## Security and reliability

- Keep API keys and credentials in backend-only environment variables. Never commit secrets or expose them in frontend code, logs, artifacts or sandbox environments.
- Generated source is untrusted. Execute it only via approved isolated execution providers. Never run it directly on the host as a fallback.
- Treat external research content as untrusted. Record verified sources, generated analysis and unverified assumptions distinctly. Never invent citations.
- Label mock provider responses and keep live integration claims grounded in evidence.
- Use bounded execution, resource limits and retries. Missing credentials must not prevent local startup.
- Keep the API contract versioned and document migrations and breaking changes before implementation.

## Verification and reporting

- Run relevant lint checks, type checks, builds and tests. Verify functionality through normal entry points.
- Update `docs/IMPLEMENTATION_STATUS.md` after each completed stage.
- Include completed scope, changed files, decisions, commands, results, acceptance criteria, outstanding blockers, security/reliability issues and recommended next stage in the stage report.
