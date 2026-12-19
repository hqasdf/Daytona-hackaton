from datetime import UTC, datetime, timedelta
import sqlite3

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.persistence import Store
from app.providers.execution import Preview


def test_preview_scoped_ephemeral_and_replayable(tmp_path):
    settings = Settings(database_path=tmp_path / "preview.sqlite3")
    with TestClient(create_app(settings)) as client:
        store = client.app.state.store
        pid = store.create_project("First", "Campus meals")["id"]
        other = store.create_project("Second", "Bike sharing")["id"]
        rid = store.start(pid, "demo")[0]["id"]
        store.begin(rid)
        path = f"/api/v1/projects/{pid}/runs/{rid}/preview"
        assert client.get(path).json()["status"] == "pending"
        url = "https://example.invalid/?token=private-preview"
        store.publish_preview(rid, "daytona", Preview(url, datetime.now(UTC) + timedelta(minutes=1), 8000))
        response = client.get(path)
        assert response.headers["cache-control"] == "no-store"
        assert response.json()["url"] == url
        assert client.get(path.replace(pid, other)).status_code == 404
        event = store.events(pid, rid, 0)[-1]
        assert event["type"] == "preview.updated"
        assert event["data"] == response.json()
        with sqlite3.connect(store.path) as db:
            assert all("private-preview" not in row[0] for row in db.execute("SELECT data FROM events"))
        assert Store(store.path).preview(pid, rid)["status"] == "expired"
        store.revoke_preview(rid)
        assert client.get(path).json()["status"] == "expired"
        assert store.events(pid, rid, 0)[-1]["data"]["url"] is None


def test_expired_link_never_returned(tmp_path):
    store = Store(tmp_path / "expired.sqlite3")
    pid = store.create_project("Example", "Campus meals")["id"]
    rid = store.start(pid, "demo")[0]["id"]
    store.begin(rid)
    store.publish_preview(rid, "daytona", Preview("https://example.invalid/", datetime.now(UTC) - timedelta(seconds=1), 8000))
    assert store.preview(pid, rid)["url"] is None
    assert store.events(pid, rid, 0)[-1]["data"]["status"] == "expired"
