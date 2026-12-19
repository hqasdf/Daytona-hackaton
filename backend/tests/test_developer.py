import pytest
from pydantic import ValidationError

from app.agents.developer import DeveloperInput, RepairRequest, SourceFile, SourceManifest
from app.agents.product import ProductSpec


PAGE = '<link href="./styles.css" rel="stylesheet"><script src="app.js" defer></script>'


def test_static_manifest_uses_backend_startup():
    files = {"index.html": PAGE, "styles.css": "p{color:navy}", "app.js": "let label='🍜';"}
    manifest = SourceManifest(files=[SourceFile(path=p, content=c) for p, c in files.items()])
    assert manifest.as_files() == {p: c.encode() for p, c in files.items()}
    assert manifest.entrypoint == "index.html"
    assert manifest.port == 8000
    with pytest.raises(ValidationError):
        SourceManifest.model_validate({**manifest.model_dump(), "command": "run"})


@pytest.mark.parametrize("path", ["../app.js", "/index.html", ".env", "server.py"])
def test_only_static_paths_allowed(path):
    with pytest.raises(ValidationError):
        SourceFile(path=path, content="x")


@pytest.mark.parametrize("text", [" ", "\x00", "x" * 32_001])
def test_invalid_source_text(text):
    with pytest.raises(ValidationError):
        SourceFile(path="app.js", content=text)


@pytest.mark.parametrize("page", ["<html></html>", PAGE + '<base href="https://example.org/">',
                                  PAGE.replace("app.js", "https://example.org/app.js")])
def test_invalid_entrypoint(page):
    with pytest.raises(ValidationError):
        SourceManifest(files=[
            SourceFile(path="index.html", content=page),
            SourceFile(path="styles.css", content="p{}"),
            SourceFile(path="app.js", content="void 0"),
        ])


def test_duplicate_paths_rejected():
    file = SourceFile(path="index.html", content=PAGE)
    with pytest.raises(ValidationError):
        SourceManifest(files=[file, file, file])


def test_repair_needs_evidence():
    with pytest.raises(ValidationError):
        RepairRequest(instructions=["Fix the error"], logs=" ")


def test_repair_requires_previous_source_and_evidence_together():
    spec = ProductSpec(
        name="Counter", goal="Count clicks", features=["Increment"],
        user_stories=["I can count clicks"], acceptance_criteria=["One click displays 1"],
        design_direction="A large button",
    )
    source = SourceManifest(files=[
        SourceFile(path="index.html", content=PAGE),
        SourceFile(path="styles.css", content="button{}"),
        SourceFile(path="app.js", content="void 0"),
    ])
    assert DeveloperInput(spec=spec).repair is None
    with pytest.raises(ValidationError):
        DeveloperInput(spec=spec, previous=source)
