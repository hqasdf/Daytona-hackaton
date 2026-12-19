"""SQLite state for a single local workflow worker and concurrent HTTP requests."""

import json
import sqlite3
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

ROLES = ("manager", "research", "product", "developer", "qa")
TERMINAL = {"failed", "cancelled", "succeeded"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, idea TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
    request_key TEXT NOT NULL, status TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, started_at TEXT, finished_at TEXT,
    progress_percent INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0,
    error TEXT, UNIQUE(project_id, request_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS active_project ON runs(project_id)
    WHERE status IN ('queued','running','cancelling');
CREATE TABLE IF NOT EXISTS tasks (
    run_id TEXT REFERENCES runs(id), agent TEXT, status TEXT NOT NULL DEFAULT 'pending',
    attempt INTEGER NOT NULL DEFAULT 0, started_at TEXT, finished_at TEXT,
    message TEXT, error TEXT, PRIMARY KEY(run_id,agent)
);
CREATE TABLE IF NOT EXISTS events (
    run_id TEXT REFERENCES runs(id), sequence INTEGER, type TEXT NOT NULL,
    timestamp TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(run_id,sequence)
);
CREATE TABLE IF NOT EXISTS artifacts (
    id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id),
    metadata TEXT NOT NULL, content BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS run_artifacts ON artifacts(run_id);
CREATE TABLE IF NOT EXISTS sandboxes (
    run_id TEXT REFERENCES runs(id), provider TEXT, env_id TEXT, state TEXT NOT NULL,
    updated_at TEXT NOT NULL, PRIMARY KEY(run_id,provider,env_id)
);
CREATE TABLE IF NOT EXISTS test_results (
    run_id TEXT NOT NULL REFERENCES runs(id), recorded_at TEXT NOT NULL, evidence TEXT NOT NULL
);
"""


def _now():
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class StoreError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _one(db, query, args):
    row = db.execute(query, args).fetchone()
    if row is None:
        raise StoreError(404, "NOT_FOUND", "Resource not found.")
    return row


def _event(db, rid, kind, data):
    timestamp = _now()
    db.execute(
        """INSERT INTO events SELECT ?, COALESCE(MAX(sequence),0)+1, ?, ?, ?
           FROM events WHERE run_id=?""",
        (rid, kind, timestamp, json.dumps(data), rid),
    )
    db.execute("UPDATE runs SET updated_at=? WHERE id=?", (timestamp, rid))
    db.execute("UPDATE projects SET updated_at=? WHERE id=(SELECT project_id FROM runs WHERE id=?)",
               (timestamp, rid))


def _state(db, rid, pid=None):
    row = _one(db, "SELECT * FROM runs WHERE id=?", (rid,))
    if pid is not None and row["project_id"] != pid:
        raise StoreError(404, "NOT_FOUND", "Resource not found.")
    return row


def _running(db, rid):
    row = _state(db, rid)
    if row["status"] != "running":
        raise StoreError(409, "RUN_CLOSED", "Run is no longer running.")
    return row


def _snapshot(db, rid, pid=None):
    run = dict(_state(db, rid, pid))
    del run["request_key"]
    run["cancel_requested"] = bool(run["cancel_requested"])
    run["error"] = json.loads(run["error"]) if run["error"] else None
    run["agents"] = []
    for row in db.execute("SELECT * FROM tasks WHERE run_id=? ORDER BY rowid", (rid,)):
        agent = dict(row)
        del agent["run_id"]
        agent["error"] = json.loads(agent["error"]) if agent["error"] else None
        run["agents"].append(agent)
    run["artifacts"] = [
        json.loads(row[0]) for row in db.execute(
            "SELECT metadata FROM artifacts WHERE run_id=? ORDER BY rowid", (rid,)
        )
    ]
    return run


def _run_event(db, rid):
    row = _state(db, rid)
    data = {"status": row["status"], "progress_percent": row["progress_percent"]}
    if row["error"]:
        data["error"] = json.loads(row["error"])
        _event(db, rid, "run.error", data["error"])
    _event(db, rid, "run.status", data)


class Store:
    def __init__(self, path: Path):
        self._preview_urls: dict[str, str] = {}
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA)

    @contextmanager
    def _transaction(self, *, write=False):
        # Reserve the writer before checking idempotency or assigning event IDs.
        with closing(sqlite3.connect(self.path)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db

    def create_project(self, name, idea):
        pid, now = uuid4().hex, _now()
        with self._transaction(write=True) as db:
            db.execute("INSERT INTO projects VALUES(?,?,?,?,?)", (pid, name, idea, now, now))
            return dict(id=pid, name=name, idea=idea, created_at=now, updated_at=now, latest_run=None)

    def project(self, pid):
        with self._transaction() as db:
            project = dict(_one(db, "SELECT * FROM projects WHERE id=?", (pid,)))
            latest = db.execute(
                "SELECT id FROM runs WHERE project_id=? ORDER BY rowid DESC LIMIT 1", (pid,)
            ).fetchone()
            project["latest_run"] = _snapshot(db, latest[0]) if latest else None
            return project

    def start(self, pid, key):
        with self._transaction(write=True) as db:
            _one(db, "SELECT id FROM projects WHERE id=?", (pid,))
            existing = db.execute(
                "SELECT id FROM runs WHERE project_id=? AND request_key=?", (pid, key)
            ).fetchone()
            if existing:
                return _snapshot(db, existing[0]), False
            rid, now = uuid4().hex, _now()
            try:
                db.execute(
                    """INSERT INTO runs(id,project_id,request_key,status,created_at,updated_at)
                       VALUES(?,?,?,'queued',?,?)""", (rid, pid, key, now, now)
                )
            except sqlite3.IntegrityError:
                raise StoreError(409, "RUN_ALREADY_ACTIVE", "Project has an active run.") from None
            db.executemany("INSERT INTO tasks(run_id,agent) VALUES(?,?)", [(rid, a) for a in ROLES])
            _run_event(db, rid)
            return _snapshot(db, rid), True

    def run(self, pid, rid):
        with self._transaction() as db:
            return _snapshot(db, rid, pid)

    def begin(self, rid):
        with self._transaction(write=True) as db:
            if _state(db, rid)["status"] != "queued":
                return False
            db.execute("UPDATE runs SET status='running',started_at=? WHERE id=?", (_now(), rid))
            _run_event(db, rid)
            return True

    def cancel(self, pid, rid):
        with self._transaction(write=True) as db:
            if _state(db, rid, pid)["status"] in ("queued", "running"):
                db.execute("UPDATE runs SET status='cancelling',cancel_requested=1 WHERE id=?", (rid,))
                _run_event(db, rid)
            return _snapshot(db, rid)

    def events(self, pid, rid, after: int):
        with self._transaction() as db:
            _state(db, rid, pid)
            last = db.execute(
                "SELECT COALESCE(MAX(sequence),0) FROM events WHERE run_id=?", (rid,)
            ).fetchone()[0]
            if not 0 <= after <= last:
                raise StoreError(409, "EVENT_HISTORY_UNAVAILABLE", "Invalid event cursor.")
            rows = db.execute(
                "SELECT * FROM events WHERE run_id=? AND sequence>? ORDER BY sequence", (rid, after)
            ).fetchall()
            if len(rows) != last - after:
                raise StoreError(409, "EVENT_HISTORY_UNAVAILABLE", "Event history incomplete.")
            events = [{**row, "project_id": pid, "data": json.loads(row["data"])} for row in rows]
            for event in events:
                if event["type"] == "preview.updated":
                    event["data"] = self._resolve_preview(rid, event["data"])
            return events

    def artifact(self, rid, kind, name, media_type, content: bytes, provider):
        with self._transaction(write=True) as db:
            pid = _running(db, rid)["project_id"]
            aid = uuid4().hex
            metadata = dict(
                id=aid, project_id=pid, run_id=rid, type=kind, name=name, media_type=media_type,
                size_bytes=len(content), created_at=_now(), provider=provider, mode="live",
                download_path=f"/api/v1/projects/{pid}/runs/{rid}/artifacts/{aid}/download",
            )
            db.execute("INSERT INTO artifacts VALUES(?,?,?,?)", (aid, rid, json.dumps(metadata), content))
            _event(db, rid, "artifact.created", metadata)
            return metadata

    def download(self, pid, rid, aid):
        with self._transaction() as db:
            _state(db, rid, pid)
            row = _one(db, "SELECT metadata,content FROM artifacts WHERE id=? AND run_id=?", (aid, rid))
            return json.loads(row["metadata"]), row["content"]

    def sandbox(self, rid, provider, env_id, state):
        with self._transaction(write=True) as db:
            terminal = _state(db, rid)["status"] in TERMINAL
            if terminal and state not in ("cleaned", "cleanup_failed"):
                raise StoreError(409, "RUN_CLOSED", "Run has finished.")
            db.execute(
                """INSERT INTO sandboxes VALUES(?,?,?,?,?)
                   ON CONFLICT(run_id,provider,env_id) DO UPDATE SET
                   state=excluded.state,updated_at=excluded.updated_at""",
                (rid, provider, env_id, state, _now()),
            )
            if terminal:
                return
            task = _one(db, "SELECT attempt FROM tasks WHERE run_id=? AND agent='developer'", (rid,))
            _event(db, rid, "log.appended", dict(
                agent="developer", attempt=task["attempt"], stream="system",
                text=f"Verification sandbox {state.replace('_', ' ')}.", provider=provider, mode="live",
            ))

    def checks(self, rid, items):
        with self._transaction(write=True) as db:
            _running(db, rid)
            db.executemany("INSERT INTO test_results VALUES(?,?,?)",
                           [(rid, _now(), json.dumps(item)) for item in items])

    def publish_preview(self, rid, provider, preview):
        # Persist replay metadata only. A signed link grants temporary access.
        with self._transaction(write=True) as db:
            _running(db, rid)
            _event(db, rid, "preview.updated", dict(
                status="available", url=None, expires_at=preview.expires_at.isoformat(),
                provider=provider, mode="live", port=preview.port, reason=None,
            ))
            self._preview_urls[rid] = preview.url

    def revoke_preview(self, rid):
        self._preview_urls.pop(rid, None)

    def _resolve_preview(self, rid, data):
        url = self._preview_urls.get(rid)
        if url and datetime.fromisoformat(data["expires_at"]) > datetime.now(UTC):
            return {**data, "url": url}
        return {**data, "status": "expired", "url": None, "reason": "Preview session ended."}

    def preview(self, pid, rid):
        with self._transaction() as db:
            run = _state(db, rid, pid)
            event = db.execute(
                "SELECT data FROM events WHERE run_id=? AND type='preview.updated' ORDER BY sequence DESC LIMIT 1",
                (rid,),
            ).fetchone()
            if event:
                return self._resolve_preview(rid, json.loads(event[0]))
            last = db.execute(
                "SELECT provider FROM sandboxes WHERE run_id=? ORDER BY rowid DESC LIMIT 1", (rid,)
            ).fetchone()
            pending = run["status"] in ("queued", "running")
            return dict(status="pending" if pending else "unavailable", url=None,
                        expires_at=None, port=None, provider=last[0] if last else None, mode="live",
                        reason="Waiting for verification." if pending else "No active preview for this run.")

    def task(self, rid, agent, status, attempt, message):
        with self._transaction(write=True) as db:
            _running(db, rid)
            row = _one(db, "SELECT * FROM tasks WHERE run_id=? AND agent=?", (rid, agent))
            if status == "running":
                valid = row["status"] in ("pending", "retrying") and attempt == row["attempt"] + 1
            else:
                valid = (
                    row["status"] == "running" and attempt == row["attempt"]
                    and status in ("succeeded", "failed", "retrying")
                )
            if not valid:
                raise StoreError(409, "INVALID_TRANSITION", "Invalid task transition.")
            self._change_task(db, row, status, attempt, message)
            if status == "succeeded":
                count = db.execute(
                    "SELECT COUNT(*) FROM tasks WHERE run_id=? AND status='succeeded'", (rid,)
                ).fetchone()[0]
                progress = count * 100 // len(ROLES)
                db.execute("UPDATE runs SET progress_percent=? WHERE id=?", (progress, rid))
                _event(db, rid, "run.progress", {"progress_percent": progress, "message": message})

    @staticmethod
    def _change_task(db, row, status, attempt, message, error=None):
        rid, agent = row["run_id"], row["agent"]
        now = _now()
        started = now if status == "running" else row["started_at"]
        db.execute(
            """UPDATE tasks SET status=?,attempt=?,message=?,started_at=?,finished_at=?,error=?
               WHERE run_id=? AND agent=?""",
            (status, attempt, message, started, None if status == "running" else now,
             json.dumps(error) if error else None, rid, agent),
        )
        data = dict(agent=agent, status=status, attempt=attempt, message=message)
        if error:
            data["error"] = error
        _event(db, rid, "agent.status", data)

    def _finish(self, db, rid, status, error):
        row = _state(db, rid)
        if row["status"] in TERMINAL:
            return
        if row["cancel_requested"]:
            status, error = "cancelled", None
        if status not in TERMINAL:
            raise ValueError("Expected a terminal run status.")
        tasks = db.execute("SELECT * FROM tasks WHERE run_id=? ORDER BY rowid", (rid,)).fetchall()
        if status == "succeeded" and any(task["status"] != "succeeded" for task in tasks):
            raise StoreError(409, "INCOMPLETE_RUN", "Agent tasks have not all succeeded.")
        for task in tasks:
            if task["status"] == "pending":
                self._change_task(db, task, "skipped", 0, "Run ended before the task started.")
            elif task["status"] in ("running", "retrying"):
                self._change_task(db, task, status, task["attempt"], f"Run {status}.", error)
        db.execute("UPDATE runs SET status=?,finished_at=?,error=? WHERE id=?",
                   (status, _now(), json.dumps(error) if error else None, rid))
        _run_event(db, rid)

    def finish(self, rid, status, error=None):
        with self._transaction(write=True) as db:
            self._finish(db, rid, status, error)
            return _snapshot(db, rid)

    def recover(self):
        """Only call during startup, before accepting requests in the single worker."""
        with self._transaction(write=True) as db:
            interrupted = db.execute(
                "SELECT id FROM runs WHERE status IN ('queued','running','cancelling')"
            ).fetchall()
            for row in interrupted:
                self._finish(db, row["id"], "failed", dict(
                    code="RUN_INTERRUPTED", message="Worker stopped before completion.",
                    retryable=True, details={}, request_id=row["id"],
                ))
            return len(interrupted)
