"""Source-independent local document intake. Network adapters supply bytes, never paths."""
import asyncio
import json
import re
import shutil
import tempfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx
from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import ollama, rag


def safe_name(name: str) -> str:
    name = re.sub(r'[^\w. ()+-]', '_', name).strip(' .')
    if not name or len(name.encode()) > 180 or name.split('.')[0].upper() in {
        'CON', 'NUL', 'AUX', 'PRN', *(f'{x}{n}' for x in ('COM', 'LPT') for n in range(10))
    }:
        raise ValueError("Ungültiger Datei- oder Ordnername.")
    return name


class Workflow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    storeOriginal: bool = False
    attachments: bool = True
    includeBody: bool = False
    extract: bool = False
    classify: bool = False
    autoAssign: bool = False
    index: bool = False
    destination: str = Field("Eingang", max_length=120)
    documentType: str = Field("", max_length=48)
    tags: list[str] = Field(default_factory=list, max_length=20)

    @model_validator(mode="after")
    def validate_actions(self):
        for part in self.destination.split("/") + ([self.documentType] if self.documentType else []):
            if safe_name(part) != part:
                raise ValueError("Nur relative Unterordner und einfache Typnamen verwenden.")
        self.tags = list(dict.fromkeys(tag.strip() for tag in self.tags))
        if not (self.attachments or self.includeBody or self.storeOriginal):
            raise ValueError("Mindestens eine Quelle auswählen.")
        if not (self.attachments or self.includeBody) and (self.extract or self.classify or self.autoAssign or self.index):
            raise ValueError("Zur Verarbeitung Anhänge oder Nachrichtentext auswählen.")
        if any(not tag.strip() or len(tag) > 48 for tag in self.tags):
            raise ValueError("Tags müssen 1 bis 48 Zeichen lang sein.")
        return self


@dataclass(frozen=True)
class Intake:
    files: list[tuple[str, bytes]]
    metadata: dict[str, str]
    body: str = ""
    original: bytes | None = None


def classify(text: str) -> str:
    for label, pattern in (
        ("Rechnung", r"rechnung|invoice|zahlungsziel"),
        ("Versicherung", r"versicherung|police|insurance"),
        ("Vertrag", r"vertrag|contract|vereinbarung"),
    ):
        if re.search(pattern, text, re.I):
            return label
    return "Sonstiges"


def write_json(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def store(intake: Intake, workflow: Workflow) -> Path:
    """Commit a complete delivery before acknowledging it to the sender."""
    root = rag.DATA_DIR / "inbox"
    destination = root / workflow.destination
    if not destination.resolve().is_relative_to(root.resolve()) or root.is_symlink():
        raise ValueError("Ungültiger Zielordner.")
    destination.mkdir(parents=True, exist_ok=True)
    delivery = destination / uuid4().hex
    stage = Path(tempfile.mkdtemp(dir=destination, prefix=".incoming-"))
    try:
        if workflow.storeOriginal and intake.original:
            (stage / "original.eml").write_bytes(intake.original)
        files = list(intake.files) if workflow.attachments else []
        if workflow.includeBody and intake.body.strip():
            files.append(("Nachricht.txt", intake.body.encode()))
        if not files and not (stage / "original.eml").exists():
            raise ValueError("Keine passenden Inhalte für diese Route.")
        paths = []
        for i, (name, data) in enumerate(files, 1):
            try:
                filename = safe_name(name.replace("\\", "/").split("/")[-1])
            except ValueError:
                filename = "Anhang.bin"
            if Path(filename).suffix.lower() not in rag.KIND_BY_SUFFIX:
                filename += ".bin"
            path = stage / f"{i:03}-{filename}"
            path.write_bytes(data)
            paths.append(path.name)
        write_json(stage / "manifest.json", {
            "created": datetime.now(timezone.utc).isoformat(), "metadata": intake.metadata,
            "workflow": workflow.model_dump(), "files": paths, "status": "wartet",
        })
        stage.rename(delivery)
        return delivery
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise


def process(delivery: Path, manifest: dict):
    """Use the same readers as folder indexing. Metadata stays next to the files."""
    workflow = Workflow.model_validate(manifest["workflow"])
    records, details = [], []
    for filename in manifest["files"]:
        path = delivery / filename
        if not path.exists() and workflow.autoAssign:
            # Nach einem Abbruch zwischen Verschieben und Aktualisieren des Manifests.
            path = next((p / path.name for p in delivery.iterdir()
                         if p.is_dir() and (p / path.name).is_file()), path)
        if not path.is_file() or not path.resolve().is_relative_to(delivery.resolve()) or path.is_symlink():
            raise ValueError("Ungültiger Dokumentpfad.")
        readable = path.suffix.lower() in rag.KIND_BY_SUFFIX
        needs_text = workflow.extract or workflow.classify or workflow.index or (
            workflow.autoAssign and not workflow.documentType)
        record = rag.read_document(path, delivery, str(delivery)) if readable and needs_text else None
        text = "\n".join("\n".join(p["paragraphs"]) for p in record["pageText"]) if record else ""
        kind = workflow.documentType
        if not kind and (workflow.classify or workflow.autoAssign):
            kind = classify(path.name + "\n" + text)
        tags = list(dict.fromkeys(workflow.tags + ([kind] if kind else [])))
        if workflow.autoAssign and path.parent == delivery:
            target = delivery / kind / path.name
            if target.parent.is_symlink():
                raise ValueError("Ungültiges Ziel.")
            target.parent.mkdir(exist_ok=True)
            path.rename(target)
            path = target
            if record:
                record.update(rag.file_identity(path, str(path.parent)))
        info = {"file": path.relative_to(delivery).as_posix(), "type": kind, "tags": tags}
        if needs_text and (not record or record["status"] != "indexed"):
            info["warning"] = "Kein lesbarer Text oder nicht unterstütztes Format."
        if record and record["status"] == "indexed":
            if workflow.extract:
                info.update(pages=record["pageCount"], excerpt=record["excerpt"],
                            dates=re.findall(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b", text)[:30],
                            amounts=re.findall(r"\b[\d.,]+\s*(?:€|EUR|USD)", text)[:30])
            record["tags"] = tags
            records.append(record)
        details.append(info)
    manifest["documents"] = details
    manifest["files"] = [item["file"] for item in details]
    return records


async def execute(path: Path, manifest: dict) -> bool:
    """Process a stored intake, optionally adding its readable documents to local search."""
    records = await asyncio.to_thread(process, path, manifest)
    indexed = bool(records and manifest["workflow"]["index"])
    if indexed:
        async with httpx.AsyncClient(base_url=rag._base_url, timeout=10, trust_env=False) as api:
            model = await ollama.embedding_model(api, local_only=True)
        if not model:
            raise rag.IndexProblem("Embedding-Modell fehlt.")
        await asyncio.to_thread(rag.import_documents, records, model)
    manifest["status"] = "indexiert" if indexed else "gespeichert"
    if any("warning" in d for d in manifest["documents"]):
        manifest["status"] += " · nicht alle Dateien lesbar"
    return indexed
