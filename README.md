# Bizmaker

[Open Bizmaker](https://bizmaker-sg.vercel.app) · [Try the saved example](https://bizmaker-sg.vercel.app/live?example=campusbites)

Hosted builds require a private team code. Download your source ZIP before closing the tab. See [remote setup](deployment/README.md).

Bizmaker turns a startup idea into a browser prototype and four reports.

Five Qwen agents plan the work, propose market hypotheses, specify the product, generate source files and review verification evidence. Daytona runs the prototype in an isolated sandbox.

## Prerequisites

- Node.js 24 LTS and npm
- Python 3.13 (uv can install it)
- uv
- Git

No Qwen or Daytona credentials are required for the current stage.

## Setup

Run these commands from the repository root:

```sh
test -e .env || cp .env.example .env
cd frontend
npm ci
cd ../backend
uv sync --locked
cd ..
```

If Python 3.13 is unavailable, run `uv python install 3.13` before syncing.

Use the root `.env` for backend configuration. Operating-system environment variables override file values. Set QWEN_API_KEY and DAYTONA_API_KEY for live builds. The frontend uses `http://localhost:8000` by default. To override it, create `frontend/.env.local` containing only the public API origin:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

Never place API credentials in the frontend environment. Backend CORS accepts the localhost and 127.0.0.1 frontend origins on port 3000 by default. Update `CORS_ORIGINS` (a JSON list of explicit origins) if you change the frontend origin.

## Run locally

Terminal 1, from the root:

```sh
cd backend
uv run --locked uvicorn app.main:app --host localhost --port 8000
```

Terminal 2, from the root:

```sh
cd frontend
npm run dev -- --port 3000
```

Open http://localhost:3000 and check the backend connection indicator. The API documentation is at http://localhost:8000/docs.

```sh
curl -fsS http://localhost:8000/health
```

Expected response: `{"status":"ok","service":"startupos-api"}`

## Verification

From the repository root:

```sh
cd frontend
npm run lint
npm run typecheck
npm run build
cd ../backend
uv run --locked python -m unittest discover -s tests -v
```

## Collaboration

Work on dedicated feature branches and review changes before merging into main.

- Fetch the shared base: `git fetch origin`
- Frontend owner: `git switch -c feature/frontend-foundation origin/stage-0`
- Backend owner: `git switch -c feature/backend-foundation origin/stage-0`

Alternatively, create separate worktrees after the initial commit. Keep changes in the assigned service and coordinate shared API contract changes.

See [architecture](docs/ARCHITECTURE.md), [API contract](docs/API_CONTRACT.md), [implementation status](docs/IMPLEMENTATION_STATUS.md) and [development instructions](AGENTS.md).
