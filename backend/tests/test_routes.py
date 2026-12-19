import json

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(database_path=tmp_path / "test.sqlite3"))) as test_client:
        yield test_client


PROJECTS = "/api/v1/projects"


def create(client):
    response = client.post(PROJECTS, json={"name": " CampusBites ", "idea": "Find cheap meals"})
    assert response.status_code == 201
    project = response.json()
    assert project["name"] == "CampusBites"
    assert project["latest_run"] is None
    return project["id"]


def test_invalid_input_and_missing_resources(client):
    for invalid in [
        {"name": " ", "idea": "private text"},
        {"name": "X", "idea": "a" * 1001},
        {"name": "X", "idea": "private text", "extra": "value"},
    ]:
        response = client.post(PROJECTS, json=invalid)
        assert response.status_code == 422
        assert "private text" not in response.text
        assert response.json()["error"]["code"] == "INVALID_REQUEST"
    missing = client.get(PROJECTS + "/missing")
    assert missing.status_code == 404
    assert missing.json()["error"]["request_id"]


def test_start_requires_idempotency_and_reuses_finished_run(client):
    url = f"{PROJECTS}/{create(client)}"
    assert client.post(url + "/runs", json={}).status_code == 422
    headers = {"Idempotency-Key": "first"}
    response = client.post(url + "/runs", headers=headers, json={})
    assert response.status_code == 202
    run_id = response.json()["id"]
    run_url = f"{url}/runs/{run_id}"
    # No credentials are set, so this real worker run should fail quickly.
    events = client.get(run_url + "/events")
    assert events.status_code == 200
    assert client.get(run_url).json()["status"] == "failed"
    assert client.get(url).json()["latest_run"]["id"] == run_id
    assert client.post(url + "/runs", headers=headers, json={}).json()["id"] == run_id
    assert client.post(run_url + "/cancel").json()["status"] == "failed"


def test_event_replay_and_artifact_scope(client):
    store = client.app.state.store
    project = create(client)
    other = create(client)
    run, created = store.start(project, "record")
    assert created
    rid = run["id"]
    url = f"{PROJECTS}/{project}/runs/{rid}"
    store.begin(rid)
    conflict = client.post(f"{PROJECTS}/{project}/runs", json={}, headers={"Idempotency-Key": "new"})
    assert conflict.status_code == 409
    store.artifact(rid, "development_log", "notes.txt", "text/plain", b"example", "daytona")
    store.cancel(project, rid)
    store.finish(rid, "cancelled")
    items = client.get(url + "/artifacts").json()["items"]
    assert len(items) == 1
    path = items[0]["download_path"]
    download = client.get(path)
    assert download.content == b"example"
    assert download.headers["content-disposition"].startswith("attachment")
    assert client.get(url + "/preview").json()["status"] == "unavailable"
    for target in [url, path, url + "/events", url + "/artifacts", url + "/preview"]:
        assert client.get(target.replace(project, other)).status_code == 404

    endpoint = url + "/events"
    response = client.get(endpoint)
    assert response.headers["content-type"].startswith("text/event-stream")
    records = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    assert [event["sequence"] for event in records] == list(range(1, len(records) + 1))
    assert records[-1]["type"] == "run.status"
    assert records[-1]["data"]["status"] == "cancelled"
    last = records[-1]["sequence"]
    replay = client.get(endpoint, headers={"Last-Event-ID": str(last - 1)})
    assert replay.text.startswith(f"id: {last}\nevent: run.status\n")
    assert client.get(endpoint, headers={"Last-Event-ID": str(last)}).content == b""
    assert client.get(endpoint, headers={"Last-Event-ID": str(last + 1)}).status_code == 409
    assert client.get(endpoint, headers={"Last-Event-ID": "-1"}).status_code == 422


def test_saved_source_only_for_completed_project(client):
    from io import BytesIO
    from zipfile import ZipFile

    store = client.app.state.store
    project, other = create(client), create(client)
    run, _ = store.start(project, "saved")
    rid = run["id"]
    store.begin(rid)
    path = f"{PROJECTS}/{project}/runs/{rid}/source"
    files = {"index.html": "<h1>Lunch</h1>", "styles.css": "body{}", "app.js": "let n=0"}
    content = BytesIO()
    with ZipFile(content, "w") as bundle:
        for name, text in files.items():
            bundle.writestr(name, text)
    store.artifact(rid, "source_archive", "app.zip", "application/zip", content.getvalue(), "daytona")
    assert client.get(path).status_code == 404
    for task in run["agents"]:
        store.task(rid, task["agent"], "running", 1, "Started")
        store.task(rid, task["agent"], "succeeded", 1, "Done")
    store.finish(rid, "succeeded")
    assert client.get(path.replace(project, other)).status_code == 404
    response = client.get(path)
    assert response.json() == files
    assert response.headers["cache-control"] == "no-store"


def test_worker_lease_blocks_competing_recovery(tmp_path):
    import sqlite3

    settings = Settings(database_path=tmp_path / "lease.sqlite3")
    with TestClient(create_app(settings)) as first:
        pid = create(first)
        run, _ = first.app.state.store.start(pid, "pending")
        with pytest.raises(sqlite3.OperationalError, match="locked"):
            with TestClient(create_app(settings)):
                pytest.fail("A second worker started")
        assert first.app.state.store.run(pid, run["id"])["status"] == "queued"
    with TestClient(create_app(settings)) as restarted:
        saved = restarted.get(f"{PROJECTS}/{pid}/runs/{run['id']}").json()
        assert saved["error"]["code"] == "RUN_INTERRUPTED"


def test_frontend_preflight(client):
    response = client.options(PROJECTS, headers={
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,idempotency-key,last-event-id",
    })
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
