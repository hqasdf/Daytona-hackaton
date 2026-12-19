import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.persistence import ROLES, Store, StoreError


@pytest.fixture
def project(tmp_path):
    store = Store(tmp_path / "data.sqlite3")
    return store, store.create_project("CampusBites", "Find affordable meals.")["id"]


def test_concurrent_start_and_conflicting_key(project):
    store, pid = project
    with ThreadPoolExecutor(max_workers=6) as pool:
        starts = list(pool.map(lambda _: store.start(pid, "same"), range(12)))
    assert sum(created for _, created in starts) == 1
    assert len({run["id"] for run, _ in starts}) == 1
    with pytest.raises(StoreError) as exc:
        store.start(pid, "different")
    assert exc.value.status == 409
    assert exc.value.code == "RUN_ALREADY_ACTIVE"


def test_success_and_replay_after_reopen(project):
    store, pid = project
    run, _ = store.start(pid, "key")
    rid = run["id"]
    assert store.begin(rid)
    assert not store.begin(rid)
    store.task(rid, "manager", "running", 1, "Started")
    store.task(rid, "manager", "retrying", 1, "Transient error")
    with pytest.raises(StoreError):
        store.task(rid, "manager", "running", 1, "Stale attempt")
    for role in ROLES:
        attempt = 2 if role == "manager" else 1
        store.task(rid, role, "running", attempt, "Started")
        store.task(rid, role, "succeeded", attempt, "Done")
    metadata = store.artifact(rid, "source_archive", "bundle.zip", "application/zip", b"123", "qwen")
    final = store.finish(rid, "succeeded")
    reopened = Store(store.path)
    assert reopened.project(pid)["latest_run"] == final
    assert reopened.start(pid, "key") == (final, False)
    assert final["artifacts"] == [metadata]
    assert final["progress_percent"] == 100
    assert reopened.download(pid, rid, metadata["id"]) == (metadata, b"123")
    events = reopened.events(pid, rid, 0)
    assert events[-1]["data"]["status"] == "succeeded"
    assert [e["sequence"] for e in events] == list(range(1, len(events) + 1))
    assert reopened.events(pid, rid, 3) == events[3:]
    assert reopened.events(pid, rid, len(events)) == []
    with pytest.raises(StoreError) as exc:
        reopened.events(pid, rid, len(events) + 1)
    assert exc.value.code == "EVENT_HISTORY_UNAVAILABLE"
    assert reopened.cancel(pid, rid) == final
    assert reopened.start(pid, "another")[1]


def test_cancellation_preserves_cleanup_and_evidence(project):
    store, pid = project
    rid = store.start(pid, "key")[0]["id"]
    store.begin(rid)
    store.task(rid, "manager", "running", 1, "Started")
    store.sandbox(rid, "daytona", "env", "active")
    check = {"passed": False, "name": "preview"}
    store.checks(rid, [check])
    assert store.cancel(pid, rid)["status"] == "cancelling"
    with pytest.raises(StoreError):
        store.task(rid, "manager", "succeeded", 1, "Late")
    store.sandbox(rid, "daytona", "env", "cleaned")
    logs = [e["data"] for e in store.events(pid, rid, 0) if e["type"] == "log.appended"]
    assert [log["text"] for log in logs] == [
        "Verification sandbox active.", "Verification sandbox cleaned."
    ]
    result = store.finish(rid, "succeeded")
    assert result["status"] == "cancelled"
    assert result["agents"][0]["status"] == "cancelled"
    assert all(t["status"] == "skipped" for t in result["agents"][1:])
    assert store.finish(rid, "failed") == result
    with pytest.raises(StoreError):
        store.checks(rid, [check])
    assert store.preview(pid, rid)["url"] is None
    with sqlite3.connect(store.path) as db:
        assert db.execute("SELECT state FROM sandboxes").fetchall() == [("cleaned",)]
        assert json.loads(db.execute("SELECT evidence FROM test_results").fetchone()[0]) == check


def test_cross_project_access_and_recovery(project):
    store, pid = project
    other = store.create_project("B", "Another project")["id"]
    rid = store.start(pid, "a")[0]["id"]
    second = store.start(other, "a")[0]["id"]
    store.cancel(other, second)
    for method in (store.run, store.cancel, store.preview):
        with pytest.raises(StoreError) as exc:
            method(other, rid)
        assert exc.value.status == 404
    with pytest.raises(StoreError):
        store.events(other, rid, 0)
    with pytest.raises(StoreError):
        store.download(other, rid, "unknown")
    assert store.recover() == 2
    assert store.recover() == 0
    assert store.run(pid, rid)["error"]["code"] == "RUN_INTERRUPTED"
    assert store.run(other, second)["status"] == "cancelled"
