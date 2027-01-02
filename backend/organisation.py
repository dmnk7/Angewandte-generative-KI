"""One managed index root. Persist intent before touching files, then reconcile by file identity."""
import hashlib
import json
import os
import stat
import tempfile
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx

from . import ollama, rag
from .categories import Schema


class Conflict(rag.IndexProblem):
    pass


def _file(name):
    return rag.DATA_DIR / "organisation" / (name + ".json")


def _read(name):
    path = _file(name)
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def _write(name, data):
    path = _file(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False)
        handle.flush()
        os.fsync(handle.fileno())
    tmp.replace(path)


def _root():
    folders = rag._catalog["folders"]
    if not folders:
        raise Conflict("Zuerst einen Dokumentordner indexieren.")
    root = rag._resolve_folder(folders[0])
    data = rag.DATA_DIR.resolve()
    if (Path.home().is_relative_to(root) or root == root.parent or data.is_relative_to(root)
            or root.is_relative_to(data) or Path(__file__).resolve().is_relative_to(root)):
        raise Conflict("Bitte einen separaten Dokumentordner verwenden.")
    return root


def _check_overlap(root, extra=None):
    if extra is None:
        extra = (Path(folder).expanduser().resolve() for folder in rag._catalog["folders"][1:])
    for folder in extra:
        if folder.is_relative_to(root) or root.is_relative_to(folder):
            raise Conflict("Hauptordner und weitere Indexordner dürfen sich nicht überschneiden.")


def check_index_roots(roots):
    state = _read("state")
    if _read("pending"):
        raise Conflict("Zuerst unter Organisation den unterbrochenen Vorgang fortsetzen.")
    if state.get("active"):
        root = _root()
        _verify_root(root, state)
        _check_overlap(root, roots[1:])
        files, dirs = _tree(root)
        _verify_documents(state, files)
        _check_mail(root, dirs)
    if state.get("active") and (not roots or str(roots[0]) != state["root"]):
        raise Conflict("Vor einem Wechsel des Hauptordners zuerst Rewind ausführen.")


def _identity(path):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024:
        raise Conflict(f"Verknüpfung im Dokumentordner: {path.name}")
    return [info.st_dev, info.st_ino]


def _stamp(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode):
        raise Conflict(f"Keine reguläre Datei: {path.name}")
    return _identity(path) + [info.st_size, info.st_mtime_ns]


def _verify_root(root, state):
    if str(root) != state["root"] or _identity(root) != state["rootId"]:
        raise Conflict("Der Dokumentordner wurde ersetzt oder verschoben.")


def _inside(root, relative):
    parts = relative.split("/")
    if any(not part or part in (".", "..") or "\\" in part or ":" in part for part in parts):
        raise Conflict("Ungültiger relativer Pfad.")
    path = root
    for part in parts:
        path = path / part
        if os.path.lexists(path):
            if _identity(path)[0] != root.stat().st_dev:
                raise Conflict("Anderes Dateisystem im Dokumentordner.")
    if not path.resolve().is_relative_to(root):
        raise Conflict("Pfad außerhalb des Dokumentordners.")
    return path


def _tree(root):
    files, dirs = {}, []
    device = root.stat().st_dev

    def visit(folder):
        for path in sorted(folder.iterdir()):
            if path.name.startswith((".", "~$")) or path.name in rag.SKIP_DIRS:
                continue
            relative = path.relative_to(root).as_posix()
            if _identity(path)[0] != device:
                raise Conflict("Anderes Dateisystem: " + relative)
            if path.is_dir():
                dirs.append(relative)
                visit(path)
            else:
                if path.stat().st_nlink > 1:
                    raise Conflict("Mehrfach verknüpfte Datei: " + relative)
                files[relative] = _stamp(path)
    visit(root)
    return files, dirs


def _key(path):
    return unicodedata.normalize("NFC", path).casefold()


def _parents(name):
    return {p.as_posix() for p in Path(name).parents if p != Path(".")}


def _validate(root, files, dirs, moves):
    occupied = {_key(p) for p in [*files, *dirs]}
    targets = set()
    for move in moves:
        source, target = move["source"], move["target"]
        _inside(root, source)
        dest = _inside(root, target)
        key = _key(target)
        if key in targets or (source != target and (key in occupied or os.path.lexists(dest))):
            raise Conflict("Ziel bereits belegt oder doppelt: " + target)
        targets.add(key)
    blocked = targets | {_key(p) for p in files}
    for move in moves:
        if any(_key(p) in blocked for p in _parents(move["target"])):
            raise Conflict("Datei blockiert Zielordner: " + move["target"])


def _records():
    return {d["path"]: d for d in rag._catalog["documents"]}


def _verify_documents(state, files):
    for entry in state.get("documents", {}).values():
        path = entry["current"]
        if files.get(path) != entry["stamp"]:
            raise Conflict(f"Datei fehlt, wurde verändert oder extern verschoben: {path}")


def _classify(schema, record, model, email, cache):
    key = json.dumps([record["path"], _stamp(Path(record["path"])), record["version"],
                      record.get("emailId"), schema.version, model])
    if key not in cache:
        choice = schema.classify(record, email, model, rag._base_url)
        cache[key] = schema.resolve(choice)
        _write("classifications", cache)
    return schema.resolve(cache[key])


def _check_mail(root, dirs):
    for folder in dirs:
        if folder.startswith("Import-") and "/" not in folder and (root / folder / ".processing").is_file():
            raise Conflict("Mail-Import noch nicht abgeschlossen. Eingang prüfen: " + folder)


def _revision(root):
    pairs = sorted((path, d["id"]) for path, d in _records().items() if Path(path).is_relative_to(root))
    return hashlib.sha256(json.dumps(pairs).encode()).hexdigest()


def _plan(action, model="", automatic=False, only=None, fresh=None):
    state = _read("state")
    root = _root()
    active = state.get("active", False)
    if action == "organise":
        _check_overlap(root)
    if active != (action != "organise"):
        raise Conflict("Der Organisationsstatus hat sich geändert.")
    if _read("pending"):
        raise Conflict("Unterbrochener Vorgang vorhanden.")
    if active:
        _verify_root(root, state)
    files, dirs = _tree(root)
    if active:
        _verify_documents(state, files)
    _check_mail(root, dirs)
    schema = Schema() if action == "organise" or (action == "add" and state["automatic"]) else None
    records = _records()
    emails = {d["emailId"]: rag._page_text(d["pageText"][0]) for d in records.values()
              if d.get("email") and d.get("pageText")}
    for path in records:
        if Path(path).is_relative_to(root):
            relative = Path(path).relative_to(root).as_posix()
            if relative not in files:
                raise Conflict("Indexierte Datei fehlt: " + relative)
    operation = uuid4().hex
    if not active:
        state = dict(root=str(root), rootId=_identity(root), cycle=operation, originalDirs=dirs,
                     documents={}, model=model, automatic=automatic, active=True)
    tracked = {d["current"]: key for key, d in state["documents"].items()}
    cache = _read("classifications")
    moves, changes = [], {}
    for name, stamp in files.items():
        doc_id = tracked.get(name)
        if action == "add" and (doc_id or (only is not None and name not in only)):
            continue
        path = root / name
        supported = path.suffix.lower() in rag.KIND_BY_SUFFIX
        record = records.get(str(path))
        if record and record["version"][1:] != [stamp[3], stamp[2]]:
            raise Conflict("Datei seit Indexierung geändert: " + name)
        if doc_id and record and record["id"] != doc_id:
            raise Conflict("Abweichende Dokument-ID: " + name)
        if action == "add" and not supported:
            continue
        if supported and not record:
            ollama.check_endpoint(httpx.URL(rag._base_url), True)
        if action != "rewind" and supported and not record:
            record = rag.read_document(path, root, rag._display_path(root))
            if fresh is not None:
                fresh[record["id"]] = record
        doc_id = doc_id or (record["id"] if record else "doc-" + uuid4().hex)
        entry = state["documents"].get(doc_id, dict(original=name, inSnapshot=not active, stamp=stamp))
        target = name
        if action == "rewind":
            target = entry["original"] if entry["inSnapshot"] else "New Documents/" + name
        elif supported and schema:
            email = emails.get(record.get("emailId"), "")
            category = _classify(schema, record, state["model"], email, cache)
            target = schema.paths[category] + "/" + path.name
            entry.update(categoryId=category, categorySchema=schema.version)
        entry.update(current=target, operation=operation)
        changes[doc_id] = entry
        moves.append(dict(id=doc_id, source=name, target=target, categoryId=entry.get("categoryId"),
                          original=entry["inSnapshot"]))
    _validate(root, files, dirs, moves)
    final = set(files) - {m["source"] for m in moves}
    final.update(m["target"] for m in moves)
    required = {d for name in final for d in _parents(name)}
    if action == "rewind":
        required.update(state["originalDirs"])
        final_files = {_key(f) for f in final}
        if any(_key(d) in final_files for d in state["originalDirs"]):
            raise Conflict("Datei blockiert die ursprüngliche Ordnerstruktur.")
    if action == "add":
        required.update(set(dirs) - {p for m in moves for p in _parents(m["source"])})
    return dict(revision=_revision(root), schema=schema.version if schema else None,
                id=operation, action=action, cycle=state["cycle"], root=str(root), rootId=state["rootId"],
                model=state["model"], automatic=state["automatic"], originalDirs=state["originalDirs"],
                created=datetime.now(timezone.utc).isoformat(), files=files, before=dirs,
                directories=sorted(required), changes=changes, moves=moves)


def public(plan):
    return {k: plan[k] for k in ("id", "action", "root", "directories", "moves", "model", "automatic")}


def preview(action, model, automatic):
    with rag._index_lock:
        plan = _plan(action, model, automatic)
        _write("preview", plan)
        return public(plan)


def _move(root, move, stamp):
    source = _inside(root, move["source"])
    dest = _inside(root, move["target"])
    if source.name != dest.name:
        raise Conflict("Dateiname darf nicht geändert werden.")
    if os.path.lexists(dest):
        if _stamp(dest) != stamp:
            raise Conflict("Zieldatei wurde ersetzt: " + move["target"])
        if source == dest or not os.path.lexists(source):
            return
    else:
        if not source.exists() or _stamp(source) != stamp:
            raise Conflict("Quelle wurde geändert: " + move["source"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        _inside(root, move["target"])
        # Exclusive create, same inode. A crash between link and unlink is resumable.
        os.link(source, dest, follow_symlinks=False)
    if _stamp(source) != stamp or _stamp(dest) != stamp or not source.samefile(dest):
        raise Conflict("Dateikonflikt: " + move["source"])
    source.unlink()


def _finish(plan, fresh=None):
    root = _root()
    _verify_root(root, plan)
    # On a retry check every remaining source and completed destination first.
    for move in plan["moves"]:
        stamp = plan["files"][move["source"]]
        paths = {_inside(root, move[field]) for field in ("source", "target")}
        present = [path for path in paths if os.path.lexists(path)]
        if not present or any(_stamp(path) != stamp for path in present):
            raise Conflict("Quelle oder Ziel fehlt oder wurde ersetzt: " + move["source"])
    for move in plan["moves"]:
        _move(root, move, plan["files"][move["source"]])
    for directory in plan["directories"]:
        _inside(root, directory).mkdir(parents=True, exist_ok=True)
    for directory in sorted(set(plan["before"]) - set(plan["directories"]), key=lambda p: -p.count("/")):
        path = _inside(root, directory)
        if path.is_dir() and not any(path.iterdir()):
            path.rmdir()
    changes = plan["changes"]
    for entry in changes.values():
        target = _inside(root, entry["current"])
        if _stamp(target) != entry["stamp"]:
            raise Conflict("Zieldatei wurde verändert: " + entry["current"])
    # Add only previously unseen documents. Existing vectors get metadata updates only.
    known = {item["id"] for item in rag._catalog["documents"]}
    additions = []
    for key, entry in changes.items():
        path = _inside(root, entry["current"])
        if key not in known and path.suffix.lower() in rag.KIND_BY_SUFFIX:
            record = (fresh or {}).get(key) or rag.read_document(path, root, rag._display_path(root))
            record.update(path=str(path), folder=rag._display_path(path.parent))
            record.update(id=key, categoryId=entry.get("categoryId"), categorySchema=entry.get("categorySchema"))
            additions.append(record)
    if additions:
        ollama.check_endpoint(httpx.URL(rag._base_url), True)
        rag.import_documents(additions, rag._catalog["embeddingModel"], imported=False)
    rag.relocate(root, changes)
    previous = _read("state")
    state = {k: plan[k] for k in ("root", "rootId", "cycle", "model", "automatic", "originalDirs")}
    state["active"] = plan["action"] != "rewind"
    state["last"] = plan["id"]
    state["documents"] = {**(previous["documents"] if plan["action"] == "add" else {}), **changes}
    _write("state", state)
    _file("monitor").unlink(missing_ok=True)
    omit = {"files", "before"}
    if plan["action"] == "add":
        omit.update({"originalDirs", "directories"})
    _write("history/" + plan["id"], {k: v for k, v in plan.items() if k not in omit})
    _file("preview").unlink(missing_ok=True)
    _file("pending").unlink()


def _begin(root, plan):
    # Fail before committing a journal on filesystems that cannot move without overwrite.
    if any(m["source"] != m["target"] for m in plan["moves"]):
        with tempfile.TemporaryDirectory(dir=root, prefix=".link-test-") as tmp:
            source = Path(tmp) / "probe"
            source.touch()
            try:
                os.link(source, Path(tmp) / "linked")
            except OSError as exc:
                raise Conflict("Der Dokumentordner muss Hardlinks unterstützen.") from exc
    _write("pending", plan)


def confirm(token):
    with rag._index_lock:
        plan = _read("pending")
        if not plan:
            plan = _read("preview")
            if not plan or token != plan["id"]:
                raise Conflict("Vorschau nicht mehr gültig.")
            root = _root()
            _verify_root(root, plan)
            if plan["action"] == "organise":
                _check_overlap(root)
            if _revision(root) != plan["revision"]:
                raise Conflict("Index geändert. Neue Vorschau erstellen.")
            if plan["schema"] and Schema().version != plan["schema"]:
                raise Conflict("Schema geändert. Neue Vorschau erstellen.")
            if _tree(root) != (plan["files"], plan["before"]):
                raise Conflict("Dokumentordner hat sich geändert. Neue Vorschau erstellen.")
            _validate(root, plan["files"], plan["before"], plan["moves"])
            _begin(root, plan)
        if token != plan["id"]:
            raise Conflict("Anderer Vorgang offen.")
        _finish(plan)


def status():
    state, pending = _read("state"), _read("pending")
    error = _read("monitor").get("error")
    try:
        categories = Schema().data["categories"]
    except (ValueError, KeyError, TypeError, OSError):
        # Restoring a saved snapshot must remain possible without the classification schema.
        categories = []
        error = "categories.json fehlt oder ist ungültig."
    return dict(active=state.get("active", False), automatic=state.get("automatic", False),
                root=state.get("root") if state.get("active") else next(iter(rag._catalog["folders"]), ""),
                model=state.get("model"), last=state.get("last"), count=len(state.get("documents", {})),
                pending=public(pending) if pending else None, categories=categories, error=error)


def automatic(enabled):
    with rag._index_lock:
        state = _read("state")
        if not state.get("active") or _read("pending"):
            raise Conflict("Keine aktive Organisation oder Vorgang offen.")
        state["automatic"] = enabled
        _write("state", state)
        _file("preview").unlink(missing_ok=True)


def intake_root(*, manual=False):
    state = _read("state")
    if state.get("active") and (manual or state["automatic"]) and not _read("pending"):
        root = _root()
        _verify_root(root, state)
        return root


def upload(name, data, expected_folder=None):
    with rag._index_lock:
        state = _read("state")
        if _read("pending"):
            raise Conflict("Zuerst die Organisation abschließen.")
        root = _root()
        if expected_folder is not None and expected_folder != rag._catalog["folders"][0]:
            raise Conflict("Dokumentordner hat sich geändert. Bitte erneut auswählen.")
        if state.get("active"):
            _verify_root(root, state)
            _verify_documents(state, _tree(root)[0])
        ollama.check_endpoint(httpx.URL(rag._base_url), True)
        if (not name or name.startswith((".", "~$")) or "/" in name or
                Path(name).suffix.lower() not in rag.KIND_BY_SUFFIX or len(data) > rag.MAX_FILE_BYTES):
            raise Conflict("Dateiname, Dateiformat oder Größe ungültig.")
        dest = _inside(root, name)
        if os.path.lexists(dest) or str(dest) in _records():
            raise Conflict("Datei bereits vorhanden oder im Index erfasst.")
        with tempfile.TemporaryDirectory(dir=root, prefix=".upload-") as tmp:
            stage = Path(tmp) / "file"
            stage.write_bytes(data)
            os.link(stage, dest)
        try:
            if state.get("active"):
                scan({name}, manual=True)
            else:
                record = rag.read_document(dest, root, rag._display_path(root))
                rag.import_documents([record], rag._catalog["embeddingModel"], imported=False)
        except Exception as exc:
            raise Conflict(f"Datei gespeichert. Ablage prüfen: {name} ({exc})") from exc


def scan(only=None, *, manual=False):
    with rag._index_lock:
        root = intake_root(manual=manual)
        if not root:
            return
        state = _read("state")
        files, _ = _tree(root)
        _verify_documents(state, files)
        existing = {d["current"] for d in state["documents"].values()}
        new = {name for name, stamp in files.items() if name not in existing
               and Path(name).suffix.lower() in rag.KIND_BY_SUFFIX
               and (name in only if only is not None else time.time_ns() - stamp[3] > 10**10)}
        if new:
            fresh = {}
            plan = _plan("add", only=new, fresh=fresh)
            if _tree(root) != (plan["files"], plan["before"]):
                raise Conflict("Dokumentordner hat sich während der Verarbeitung geändert.")
            _begin(root, plan)
            _finish(plan, fresh)


def mail_root(expected):
    state = _read("state")
    root = _root()
    _verify_root(root, state)
    if not state["active"] or str(root) != expected:
        raise Conflict("Dokumentordner für Mail-Import geändert.")
    return root
