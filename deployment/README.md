# Bizmaker hosted builds

The hosted Next.js UI posts a project name and idea to the same-origin Python function
at /api/build. A private bearer code gates all generation. The function calls the same
five agents as the local FastAPI worker, verifies the files in Daytona, then releases
the sandbox. Each request has its own temporary SQLite store. Results stay in the
current browser tab. Download the ZIP before closing it.

For a production deployment, run deployment/prepare.ps1 with a fresh -Destination
using PowerShell 7. Link that directory to the existing Vercel project and deploy
from there with the Vercel CLI. The project requires three sensitive production
variables, QWEN_API_KEY, DAYTONA_API_KEY and STARTUPOS_BUILD_CODE. Keep all three
out of the client bundle and repository. Rotate the team code and redeploy if shared
outside the team. Anyone with the code can consume credits. There is no per-user
quota. The build deadline is 250 seconds plus cleanup.

The local application still uses localhost:8000 with persistent projects, progress
events and cancellation. The hosted build waits for the final response and does not
support progress streaming or cancellation.
