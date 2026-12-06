#!/usr/bin/env python3
"""spec_sync_record.py — spec-sync の記録を監査の出力から機械で書き、古いかを「中身の印」で確かめる。

  python3 spec_sync_record.py write  --project-root <根> [--payload <監査の JSON>] [--day <名前>] [--change <文>] [--dry-run]
  python3 spec_sync_record.py check  --project-root <根>
  python3 spec_sync_record.py fingerprint --project-root <根> <グロブ>...   # 実機の証拠に入れる印（tier_d の evidence）

記録は <根>/.qa/spec-sync/<日付>/result.json。古さはファイルの更新時刻では見ない（git が取り出す順で入れ替わり、
同じ時刻で取り出すといつも緑になる）。監査した正本（spec-dependencies.yaml の decision_traceability.sources）の
中身の sha256（改行は \\n にそろえる）を記録に書き、check で今の中身と比べる。

write：監査の台帳（audit-manifest.yaml）の全段が pass のときだけ、印を最初から入れて 1 回で書く。
       1 段でも fail・skipped・欠けなら何も書かず 1。同じ名前の記録は上書きしない。PASS と書かせる引数は持たない。
check：記録が無い・読めない・PASS でない・印が無い・印が今の正本と違う → 1。同じ → 0。
"""
from __future__ import annotations

import argparse
import datetime
import glob
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
VALIDATOR = HERE / "spec-validator.py"
RECORDS = Path(".qa") / "spec-sync"
STAMP_KEY = "sources_sha256"


class RecordError(Exception):
    pass


def file_sha256(path: Path) -> str | None:
    """中身の sha256。無ければ None。改行コードの違いは中身の違いにしない。"""
    try:
        return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    except OSError:
        return None


def files_sha256(root: Path, patterns: list[str]) -> str:
    """グロブに当たるファイル全部の印（道と中身の組を道の順に並べた sha256）。時刻は見ない。"""
    rels = sorted({os.path.relpath(f, root) for p in patterns
                   for f in glob.glob(str(root / p), recursive=True) if os.path.isfile(f)})
    h = hashlib.sha256()
    for rel in rels:
        h.update(f"{rel}\0{file_sha256(root / rel)}\n".encode("utf-8"))
    return h.hexdigest()


def _validator():
    spec = importlib.util.spec_from_file_location("spec_validator", VALIDATOR)
    if spec is None or spec.loader is None:
        raise RecordError(f"{VALIDATOR} が読み込めない")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def source_stamps(root: Path) -> dict[str, str | None]:
    """依存マップが正本と名指しするファイルごとの印。名指しが無ければ止める（黙って緑にしない）。"""
    v = _validator()
    dep = v.find_first(root, v.DEFAULT_DEP_PATHS)
    if dep is None:
        raise RecordError("依存マップ（spec-dependencies.yaml）が無い")
    srcs = ((v.load_yaml(dep).get("decision_traceability") or {}).get("sources") or [])
    rels = sorted({str(s.get("file")) for s in srcs if isinstance(s, dict) and s.get("file")})
    if not rels:
        raise RecordError(f"{dep.name} の decision_traceability.sources に正本が無い。古さを比べる物が無い")
    return {rel: file_sha256(root / rel) for rel in rels}


def circular_layers(root: Path) -> list[str]:
    """layer_checks の中で記録の確かめ（このスクリプトの check）を回す行。
    write は L の層が緑のときしか書かないので、L の中に check があると、正本が 1 字変わった時点で二度と書けなくなる。"""
    v = _validator()
    dep = v.find_first(root, v.DEFAULT_DEP_PATHS)
    if dep is None:
        return []
    rows = v.load_yaml(dep).get("layer_checks") or []
    bad = []
    for r in rows if isinstance(rows, list) else []:
        cmd = str((r or {}).get("check") or "") if isinstance(r, dict) else ""
        if Path(__file__).name in cmd and " check" in cmd:
            bad.append(str(r.get("file") or r.get("layer") or cmd))
    return bad


def tier_results(payload: dict, source: str) -> list[dict]:
    """台帳の全段が pass か。段の名前は台帳から読む（決め打ちしない）。"""
    v = _validator()
    man = v.load_yaml(HERE / v.MANIFEST_NAME)
    ext = payload.get("external_tiers") if isinstance(payload.get("external_tiers"), dict) else {}
    out, bad = [], []
    for t in man.get("tiers") or []:
        tid = str(t.get("id"))
        if tid in ext:
            where, entry = f"external_tiers.{tid}", ext[tid]
        else:
            where, entry = str(t.get("symbol")), payload.get(str(t.get("symbol")))
        st = str(entry.get("status", "")) if isinstance(entry, dict) else ""
        if st != "pass":
            bad.append(f"{tid}（{st or '欠け'}）")
        else:
            out.append({"tier": tid, "status": "pass", "detail": f"{source}・{where}"})
    if not out or bad:
        raise RecordError("監査が緑でない段: " + ("・".join(bad) or "段が無い") + "。記録は書かない")
    return out


def load_payload(root: Path, payload_path: Path | None) -> tuple[dict, str]:
    if payload_path is not None:
        try:
            data = json.loads(payload_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            raise RecordError(f"監査の JSON が読めない: {payload_path}（{e}）") from e
        source = f"--payload {payload_path.name}"
    else:
        done = subprocess.run([sys.executable, str(VALIDATOR), "--project-root", str(root), "--json-output"],
                              capture_output=True, text=True, cwd=str(root))
        try:
            data = json.loads(done.stdout)
        except ValueError as e:
            raise RecordError(f"spec-validator.py の出力が JSON でない（終わりの値 {done.returncode}）: "
                              f"{done.stderr[-300:]}") from e
        source = "spec-validator.py --json-output"
    if not isinstance(data, dict):
        raise RecordError("監査の JSON が辞書でない")
    return data, source


def write(root: Path, payload_path: Path | None, day: str, change: str, dry: bool) -> str:
    if not day or "/" in day or day in (".", ".."):
        raise RecordError(f"--day の名前が使えない: {day!r}")
    loop = circular_layers(root)
    if loop:
        raise RecordError(f"layer_checks に記録の確かめ（{Path(__file__).name} check）がある: {loop}。"
                          "L の層から外し、CI の段の頭か done_when に置く（L に置くと正本が変わった時点で二度と書けない）")
    data, source = load_payload(root, payload_path)
    checks = tier_results(data, source)
    stamps = source_stamps(root)
    missing = [rel for rel, s in stamps.items() if s is None]
    if missing:
        raise RecordError(f"正本が無いので印が作れない: {missing}。記録は書かない")
    now = datetime.datetime.now().replace(microsecond=0)
    record = {
        "status": "PASS（" + "・".join(c["tier"] for c in checks) + " すべて緑）",
        "written_by": "spec_sync_record.py write",
        "executed_at": now.isoformat(),
        "change": change,
        "audit_executed_at": str(data.get("executed_at", "")),
        "checks": checks,
        STAMP_KEY: stamps,
    }
    text = json.dumps(record, ensure_ascii=False, indent=1) + "\n"
    if dry:
        return text
    target = root / RECORDS / day / "result.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        with open(target, "x", encoding="utf-8") as f:   # 在れば上書きしない
            f.write(text)
    except FileExistsError as e:
        raise RecordError(f"同じ名前の記録が在る: {target.relative_to(root)}。上書きしない（--day で別の名前に）") from e
    return f"OK — 書いた：{target.relative_to(root)}（{record['status']}）"


def check(root: Path) -> str:
    runs = sorted(glob.glob(str(root / RECORDS / "*" / "result.json")))
    if not runs:
        raise RecordError(f"spec-sync の記録（{RECORDS}/<日付>/result.json）が 1 つも無い")
    latest = os.path.relpath(runs[-1], root)
    try:
        rec = json.loads(Path(runs[-1]).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise RecordError(f"記録が読めない: {latest}（{e}）") from e
    if not isinstance(rec, dict):
        raise RecordError(f"記録が読めない（辞書でない）: {latest}")
    status = str(rec.get("status", ""))
    if not status.startswith("PASS"):
        raise RecordError(f"直近の spec-sync が PASS でない: {latest} status={status[:60]}")
    got = rec.get(STAMP_KEY)
    if not isinstance(got, dict) or not got:
        raise RecordError(f"記録に正本の印（{STAMP_KEY}）が無い: {latest}。spec_sync_record.py write で書き直す")
    now = source_stamps(root)
    changed = sorted(rel for rel in set(now) | set(got) if now.get(rel) != got.get(rel))
    if changed:
        raise RecordError(f"正本 {changed} が直近の spec-sync（{latest}）の後に変わっている。spec-sync を回し直す")
    return f"OK — {latest}（{status[:60]}）"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="spec-sync の記録を書く・中身の印で古さを確かめる")
    sub = ap.add_subparsers(dest="cmd", required=True)
    w = sub.add_parser("write", help="spec-validator.py を流し、台帳の全段が pass のときだけ印つきの記録を書く")
    w.add_argument("--project-root", default=".")
    w.add_argument("--payload", help="監査の JSON（spec-validator.py --json-output の出力）。無ければ流す")
    w.add_argument("--day", default=datetime.date.today().isoformat())
    w.add_argument("--change", default="spec-sync の監査を流した結果を機械で記録した")
    w.add_argument("--dry-run", action="store_true")
    c = sub.add_parser("check", help="直近の記録が PASS で、正本の中身が記録の印と同じか")
    c.add_argument("--project-root", default=".")
    f = sub.add_parser("fingerprint", help="グロブに当たるファイルの印を出す（実機の証拠の inputs_sha256）")
    f.add_argument("--project-root", default=".")
    f.add_argument("patterns", nargs="+")
    a = ap.parse_args(argv)
    root = Path(os.path.abspath(a.project_root))
    try:
        if a.cmd == "write":
            msg = write(root, Path(os.path.abspath(a.payload)) if a.payload else None, a.day, a.change, a.dry_run)
        elif a.cmd == "check":
            msg = check(root)
        else:
            msg = files_sha256(root, a.patterns)
    except RecordError as e:
        print(f"FAIL — {e}")
        return 1
    print(msg, end="" if msg.endswith("\n") else "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
