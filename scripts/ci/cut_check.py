#!/usr/bin/env python3
"""切る段の機械の検査の Kaname 側の口（ticket-flow の cut.scope_cmd・cut.prior_tests_cmd・cut.smoke・K-55 で足した）。

ticket-flow の cutcheck.py が、切る段の枝の写し（一時の作業場所）の根で流す。どれも本線のコードは変えない。

  python3 scripts/ci/cut_check.py scope --ticket K-xxx --files <changes: の物…>
      changes: を「変えたファイル」と見なして ci_scope.py の範囲の決め方（plan）に渡し、
      頭の欄に要る affects（変えたパッケージ）と ci_wide（範囲を広げる理由）を JSON で出す
      先に head と同じ検査を流し、赤なら head と同じ出力で 1（JSON は出さない）。--no-head で head を流さない
  python3 scripts/ci/cut_check.py head --ticket K-xxx --files <運ぶ物…>
      切る段の記録の前に、そのチケットについて段の全部の CI でしか見ていなかった検査を切る段の木で流す（K-1361）：
      ① G68（canvas_field_gate.py --no-base の赤のうち、その番号を名乗る物。G68 が読む物を運ぶ葉は全部）
      ② 範囲の地図（K107-CS-032・K248-G57-002 の未登録の読み手と data_links に無い道を、その葉の物だけに）
      ③ 実在（KC5：screens・apis・choke_points）
      ④ tests: の字の検査（scripts/ci/k*_test.py と DB を使わない k<数> の .test.ts）の赤のうち、作る人に直す道の無い物
         （読めない・changes: にも依存の葉にも無いモジュールを読む・changes: のどれも読まないのに赤）
      赤は全部を標準出力に 1 回で出して 1。緑は知らせを標準エラーに出して 0。KANAME_CUT_HEAD=1 の回（入れ子）は ④ を流さない
  python3 scripts/ci/cut_check.py prior --files <changes: の物…>
      changes: のファイルを使う前からの試験（import で辿れる試験＋道を文字で書いている試験）を JSON の並びで出す
      ほぼ全部の試験が読む共通の入口（COMMON_ENTRIES）とパッケージの束ね口（packages/<名>/src/index.ts）は探す元から外し、標準エラーに出す
  python3 scripts/ci/cut_check.py smoke --junit <出す道> --tests <tests: の物…>
      使い捨ての DB を作って migration を当て、新しい試験（vitest の物）を JUnit の報告つきで流し、DB を消す。
      見るのは準備・後片付けの赤だけ（判定は cutcheck.py）。画面の試験（apps/web/tests の .spec.ts）は流さない（口と画面の台が要るため）

  python3 scripts/ci/cut_check.py wait --files <tests:・carry: の物…>
      渡された画面の試験（apps/web/tests の .spec.ts）に、K-1379 の類 ① の決まり（apps/web/test/_lib/wait-class.ts の readNow）を当てる。
      当たれば <道>:<行> を出して 1 で終わる（cut.scope_cmd の後ろに && でつなぎ、cut-review を止める・cut.shapes の行の字では記録の名前を拾えないため）

写しの作業場所には部品（node_modules）が無いので、smoke は lock のとおりに入れてから流す（scope と prior は部品を使わない。head の ④ は vitest の試験か node_modules を字に持つ試験があるときだけ入れる）。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import pathlib
import shutil
import subprocess
import sys
import uuid

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ci_scope  # noqa: E402

PG_CONTAINER = "kaname-pg"
PG_PORT = 55433
TEXT_TEST_SUFFIXES = (".test.ts", ".test.tsx", ".test.mjs", ".test.js", ".spec.ts", ".spec.tsx", ".spec.mjs", "_test.py")
PACKAGE_ROOT = re.compile(r"^(?:apps|packages)/[^/]+/")
MIN_REL = 15   # パッケージの根からの道で照らすときの最短の長さ（src/index.ts のような短い道で無関係の試験を拾わない）
# 共通の入口：ほぼ全部の試験が読む（口の入口・契約の fuzz の的・範囲の地図・エラーの一覧・画面と口の表）。
#   changes: に在るだけで前からの試験が 50〜64 件出て、1 件ずつ「替える／替えない」を書く意味が無くなる（行き過ぎ・PM 2026-11-18）ので、探す元から外す。
#   外した物は標準エラーに出す（黙って外さない）。ここへの響きは作る段の CI（チケットの範囲）が見る
COMMON_ENTRIES = (
    "apps/api/src/server.ts",
    "apps/api/src/app.ts",
    "apps/api/test/fuzz/server.ts",
    "scripts/ci/ci_scope.json",
    "07_qa/test-specs/errors.json",
    "05_flow/screen_api.py",
)
# パッケージの束ね口（packages/<名>/src/index.ts）：「@kaname/<名>」の import は全部ここに解けるので、共通の入口と同じに外す
#   （段 2 の K-309 では packages/auth/src/index.ts だけで 35 件出ていた）
PACKAGE_BARREL = re.compile(r"^packages/[^/]+/src/index\.ts$")
# 共通の表のチケットごとの置き場（K-325）：下に置く K-xxx.* は、その表と同じく共通の入口として外す
COMMON_DIRS = (
    "05_flow/screen_api.d/",
    "scripts/ci/contract_shape.d/",
    "07_qa/test-specs/errors.d/",
    "07_qa/test-plan/ears-elsewhere.d/",
    "scripts/ci/ci_scope.d/",
    # 口の登録の一覧と閉じる道の断片（K-326）：口を足すチケットの皆が読む
    "apps/api/src/hooks/all.generated.ts",
    "packages/auth/src/disabled-paths.d/",
    # CI の段の命令の並び（K-376）：自己試験を足すチケットの皆が触る
    "scripts/ci/g65.d/",
    "scripts/ci/g47.d/",
)


def _common(path: str) -> bool:
    return path in COMMON_ENTRIES or path.startswith(COMMON_DIRS) or bool(PACKAGE_BARREL.match(path))


def repo_root() -> pathlib.Path:
    return pathlib.Path(subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip())


def install_deps(root: pathlib.Path) -> None:
    """写しに部品（node_modules）を入れる。lock のとおりに、手元の置き場から（速い・網に出ない）。
    本の作業場所の node_modules を指す印にはしない（本の作業場所は lock より古いことがあり、新しい部品が無くて落ちた・2026-11-18）"""
    if (root / "node_modules" / ".modules.yaml").is_file():
        return
    r = subprocess.run(["pnpm", "install", "--frozen-lockfile", "--prefer-offline"], cwd=root, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"★ 部品を入れられない（pnpm install が {r.returncode}）：{(r.stdout + r.stderr)[-800:]}")


# ---------------------------------------------------------------- scope
def scope(ticket: str, files: list[str]) -> dict:
    root = repo_root()
    rules = ci_scope.load_rules(str(root / "scripts" / "ci" / "ci_scope.json"))
    changes = [ci_scope.Change("M" if (root / f).exists() else "A", f, None) for f in files]
    saved = (ci_scope.changed_files, ci_scope.date_only, ci_scope._migration_list_only, ci_scope.subject_ids)
    ci_scope.changed_files = lambda *_a, **_k: changes
    ci_scope.date_only = lambda *_a, **_k: []
    ci_scope._migration_list_only = lambda _r, _b, _h, _ru, added, *_x: bool(added)
    ci_scope.subject_ids = lambda *_a, **_k: ([ticket], [])
    try:
        p = ci_scope.plan(str(root), "0" * 40, "HEAD", "auto", rules, str(root / "11_tickets"),
                          lambda fs: {f: [] for f in fs}, lambda: [], ticket=ticket)
    finally:
        ci_scope.changed_files, ci_scope.date_only, ci_scope._migration_list_only, ci_scope.subject_ids = saved
    wide = sorted({c for c, _ in p["wide_reasons"]})
    unmapped = sorted({x for c, x in p["full_reasons"] if c == "unmapped"})
    return {"affects": p["changed_packages"], "ci_wide": wide, "unmapped": unmapped}


# ---------------------------------------------------------------- prior
#   「使う」は、試験のファイルがそのファイルを直に import している（＝そのファイルを名指しで確かめている）か、道を文字で書いている物。
#   import を辿り切ると（vitest related）、口の入口を 1 つ変えただけで口の試験のほぼ全部が出て、1 件ずつの判断が意味を失うので辿らない。
#   直に import していない試験への響きは、作る段の CI（チケットの範囲＝vitest related）が見る。
SPEC = re.compile(r"""(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*|vi\.mock\(\s*)["']([^"']+)["']""")
RESOLVE_EXT = ("", ".ts", ".tsx", ".mts", "/index.ts", "/index.tsx")


def _resolve(root: pathlib.Path, test: str, spec: str) -> str | None:
    if spec.startswith("."):
        base = (root / test).parent / spec
    elif spec.startswith("@/"):
        base = root / "apps" / "web" / spec[2:]
    elif spec.startswith("@kaname/"):
        pkg, _, sub = spec[len("@kaname/"):].partition("/")
        cand = [root / "packages" / pkg, root / "apps" / pkg]
        d = next((c for c in cand if c.is_dir()), None)
        if d is None:
            return None
        base = d / "src" / (sub or "index")
    else:
        return None
    stem = str(base)
    if stem.endswith((".js", ".mjs")):
        stem = stem.rsplit(".", 1)[0]
    for ext in RESOLVE_EXT:
        p = pathlib.Path(stem + ext)
        if p.is_file():
            try:
                return str(p.resolve().relative_to(root.resolve()))
            except ValueError:
                return None
    return None


def _is_test(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    return path.endswith(TEXT_TEST_SUFFIXES) or (name.startswith("test_") and name.endswith(".py"))


def _ls(root: pathlib.Path, *paths: str) -> list[str]:
    # -z で読む（日本語の名前のファイルが "\346…" の形に化けて読み落とさない・TP-TOOL-01）
    out = subprocess.run(["git", "ls-files", "-z", "--", *paths], cwd=root, capture_output=True, text=True, check=True).stdout
    return [x for x in out.split("\0") if x]


def prior(files: list[str]) -> list[str]:
    root = repo_root()
    want: set[str] = set()
    skipped: list[str] = []
    for f in files:
        if (root / f).is_file():
            want.add(f)
        elif (root / f).is_dir():
            inside = _ls(root, f)   # フォルダは中のファイルに開く（黙って捨てない）
            want.update(inside)
            if not inside:
                skipped.append(f)
        else:
            skipped.append(f)   # まだ無い（これから足す）ファイル：使う前からの試験は無い
    if skipped:
        print("まだ無いので照らさない：" + "、".join(skipped), file=sys.stderr)
    common = sorted(f for f in want if _common(f))
    if common:
        want -= set(common)
        print("共通の入口なので照らさない（作る段の CI が見る）：" + "、".join(common), file=sys.stderr)
    # 文字で照らす道：根からの道と、パッケージの根からの道（試験が join(WEB, "app/…") のように相対で書く物）
    needles = {f: [f] + ([PACKAGE_ROOT.sub("", f)] if PACKAGE_ROOT.match(f) and len(PACKAGE_ROOT.sub("", f)) >= MIN_REL else [])
               for f in want}
    tests = [t for t in _ls(root) if _is_test(t)]
    found: set[str] = set()
    for t in tests:
        try:
            text = (root / t).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if any(n in text for ns in needles.values() for n in ns):
            found.add(t)
            continue
        for spec in SPEC.findall(text):
            if _resolve(root, t, spec) in want:
                found.add(t)
                break
    return sorted(found - set(files) - want)


# ---------------------------------------------------------------- smoke
def _psql(sql: str) -> None:
    subprocess.run(["docker", "exec", PG_CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qc", sql],
                   check=True, capture_output=True, text=True)


def _empty_junit(path: pathlib.Path, note: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f'<?xml version="1.0"?>\n<testsuites name="{note}" tests="0" failures="0" errors="0"></testsuites>\n', encoding="utf-8")


def smoke(junit: str, tests: list[str]) -> int:
    root = repo_root()
    out = pathlib.Path(junit).resolve()
    vt = [t for t in tests if ci_scope.match(t, ci_scope.TEST_GLOBS)]
    if not vt:
        _empty_junit(out, "vitest の試験なし（画面の試験は流さない）")
        return 0
    install_deps(root)
    db = f"kaname_tmp_cut_{uuid.uuid4().hex[:8]}"
    url = f"postgres://postgres:postgres@127.0.0.1:{PG_PORT}/{db}"
    env = {**os.environ, "DATABASE_URL": url, "DATABASE_URL_ADMIN": url}
    _psql(f"create database {db}")
    try:
        mig = subprocess.run(["pnpm", "-s", "db:migrate"], cwd=root, env=env, capture_output=True, text=True)
        if mig.returncode != 0:
            print((mig.stdout + mig.stderr)[-2000:], file=sys.stderr)
            return mig.returncode   # JUnit を出さない＝準備で落ちたと見なされる
        r = subprocess.run(["pnpm", "exec", "vitest", "run", "--no-file-parallelism", "--reporter=junit", f"--outputFile={out}", *vt],
                           cwd=root, env=env, capture_output=True, text=True)
        print((r.stdout + r.stderr)[-1500:])
        return 0
    finally:
        _psql(f"drop database if exists {db} with (force)")


# ---------------------------------------------------------------- head（K-1361）
#   切る段の記録（cut-review）の前に、段の全部の CI でしか見ていなかった頭の欄と字の検査を、そのチケットの分だけ切る段の木で流す。
#   ① G68（canvas_field_gate）② 範囲の地図（K107-CS-032・K248-G57-002）③ 実在（KC5）④ その葉の字の検査。赤は全部集めて 1 回で出す
MERGED = ("確認中", "完了")
NESTED_ENV = "KANAME_CUT_HEAD"
CHILD_DROP = ("DATABASE_URL", "DATABASE_URL_ADMIN", "TICKET_FLOW_JUNIT")
CHOKE = {f"C{i}" for i in range(1, 9)}
TAGS = ("G68", "K107-CS-032", "KC5", "字の検査")
HEAD_SHOW = 10      # 赤の回に出す件数（cut-review は最後の 12 行しか見せない）
LINE_MAX = 400
PY_TIMEOUT = 120
VITEST_TIMEOUT = 300
G68_READS = re.compile(r"^(?:04_design/fidelity\.json|scripts/ci/canvas_field_ledger\.json|apps/web/app/\(dev\)/dev/mock/[^/]+/mocks\.tsx)$")
PY_TEXT_TEST = re.compile(r"^scripts/ci/k[^/]*_test\.py$")
VITEST_NAME = re.compile(r"^k\d+[-_.]")
DB_IMPORT = (".harness", "@kaname/db", "packages/db/test/")
UNREADABLE_VT = ("Transform failed", "SyntaxError")
NO_MODULE = re.compile(r"No module named '([^']+)'")
LOAD_FAIL = re.compile(r"Failed to load url (\S+)" r"|Cannot find module '([^']+)'" r'|Failed to resolve import "([^"]+)"')
PY_IMPORT = re.compile(r"^\s*(?:import\s+([\w.]+)|from\s+([\w.]+)\s+import)", re.M)


def _p(tag: str, text: str) -> tuple[str, str]:
    return tag, " ".join(text.split("\n"))


def _ticket(root: pathlib.Path, tid: str) -> dict | None:
    p = root / "11_tickets" / f"{tid}.md"
    if not p.is_file():
        return None
    try:
        return ci_scope.parse_ticket(str(p))
    except (SystemExit, OSError, UnicodeDecodeError) as e:
        return {"id": tid, "_bad": str(e)}


def _list(t: dict, key: str) -> list[str]:
    v = t.get(key, [])
    return [x for x in v if x] if isinstance(v, list) else []


# ---- ① G68
def canvas_problems(root: pathlib.Path, tid: str, files: list[str], notes: list[str]) -> list[tuple[str, str]]:
    gate = root / "scripts" / "ci" / "canvas_field_gate.py"
    if not gate.is_file():
        return [_p("G68", "scripts/ci/canvas_field_gate.py が無い（G68 を流せない）")]
    try:
        r = subprocess.run([sys.executable, str(gate), "--root", str(root), "--no-base"], cwd=root,
                           capture_output=True, text=True, timeout=PY_TIMEOUT)
    except (OSError, subprocess.TimeoutExpired) as e:
        return [_p("G68", f"canvas_field_gate.py を流せない：{e}")]
    if r.returncode == 0:
        return []
    rows = [ln for ln in (r.stdout + r.stderr).splitlines() if ln.startswith("  - ")]
    if not rows:
        tail = ((r.stdout + r.stderr).strip().splitlines() or ["（出力なし）"])[-1]
        return [_p("G68", f"canvas_field_gate が {r.returncode} で終わり、判じられない：{tail}")]
    if any(G68_READS.match(f) for f in files):
        return [_p("G68", ln.strip()) for ln in rows]   # G68 が読む物を運ぶ葉は、ほかのチケットの赤も生んだかもしれない
    own = re.compile(rf"(?<![A-Za-z0-9-]){re.escape(tid)}(?!\d)")
    mine = [ln for ln in rows if own.search(ln)]
    if len(mine) < len(rows):
        notes.append(f"G68：ほかのチケットの赤 {len(rows) - len(mine)} 件（この葉の物ではないので数えない）")
    return [_p("G68", ln.strip()) for ln in mine]


# ---- ② 範囲の地図
def _scope_rules(root: pathlib.Path) -> dict:
    """ci_scope.json に ci_scope.d/*.json の data_links・reads_ok・no_test_paths を重ねる（生成物は切る段の木で古いことがある）"""
    rel = "scripts/ci/ci_scope.json"
    try:
        rules = ci_scope.load_rules(str(root / rel))
    except (OSError, ValueError) as e:
        raise ValueError(f"{rel} が読めない（{e}）") from None
    links, ok, ntp = list(rules["data_links"]), dict(rules["reads_ok"]), list(rules["no_test_paths"])
    for p in sorted((root / "scripts" / "ci" / "ci_scope.d").glob("*.json")):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            raise ValueError(f"scripts/ci/ci_scope.d/{p.name} が読めない（{e}）") from None
        if not isinstance(d, dict):
            raise ValueError(f"scripts/ci/ci_scope.d/{p.name} が読めない（オブジェクトでない）")
        links += [x for x in d.get("data_links", []) if isinstance(x, dict) and isinstance(x.get("paths"), list)]
        ok.update(d.get("reads_ok", {}) if isinstance(d.get("reads_ok"), dict) else {})
        ntp += [x for x in d.get("no_test_paths", []) if isinstance(x, str) and x not in ntp]
    return {**rules, "data_links": links, "reads_ok": ok, "no_test_paths": ntp}


def scope_map_problems(root: pathlib.Path, tid: str, files: list[str]) -> list[tuple[str, str]]:
    try:
        rules = _scope_rules(root)
    except ValueError as e:
        return [_p("K107-CS-032", str(e))]
    mine = sorted({f for f in files if f.startswith(("apps/", "packages/")) and f.endswith(ci_scope.SCAN_EXT) and (root / f).is_file()})
    if not mine:
        return []
    saved = ci_scope.walk_files
    ci_scope.walk_files = lambda *_a, **_k: list(mine)   # 2 つの関数の決めのまま、歩くファイルだけをこの葉の物に差し替える
    try:
        readers = ci_scope.unmapped_readers(str(root), rules)
        reads = ci_scope.no_test_path_reads(str(root), rules)
    finally:
        ci_scope.walk_files = saved
    where = f"scripts/ci/ci_scope.d/{tid}.json"
    out = [_p("K107-CS-032", f"{f} が読む印を持つのに範囲の地図に無い（K107-CS-032・K248-G57-002）：{where} の data_links か reads_ok に書く")
           for f in readers]
    out += [_p("K107-CS-032", f"{f} が試験の読まない道 {p} を字で読む（K107-CS-032・K248-G57-002）：{where} の data_links の paths に足す")
            for f, p in reads]
    return out


# ---- ③ 実在（KC5）
def _json(root: pathlib.Path, rel: str) -> dict:
    try:
        d = json.loads((root / rel).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise ValueError(f"{rel} が読めない（{e}）") from None
    if not isinstance(d, dict):
        raise ValueError(f"{rel} が読めない（オブジェクトでない）")
    return d


def _contract_source(path: str) -> bool:
    return path.startswith("05_flow/screen_api.d/") or (path.startswith("08_api/") and path != "08_api/endpoints.json")


def exist_problems(root: pathlib.Path, tid: str, head: dict, files: list[str]) -> list[tuple[str, str]]:
    try:
        flow = _json(root, "05_flow/flow.json")
        eps = _json(root, "08_api/endpoints.json")
        v1 = {s.get("id") for s in flow.get("screens", []) if isinstance(s, dict) and s.get("release") == "v1"}
        ops = {e.get("operation_id") for e in eps.get("endpoints", []) if isinstance(e, dict)}
    except (ValueError, AttributeError, TypeError) as e:
        return [_p("KC5", str(e))]
    tests = set(_list(head, "tests")) | set(_list(head, "carry"))
    srcs = sorted({f for f in set(_list(head, "changes")) | (set(files) - tests) if _contract_source(f) and (root / f).is_file()})
    text = "\n".join((root / f).read_text(encoding="utf-8", errors="replace") for f in srcs)
    bad = [f"{tid}:{s}" for s in _list(head, "screens") if s not in v1]
    bad += [f"{tid}:{o}" for o in _list(head, "apis")
            if o not in ops and not re.search(rf"(?<![A-Za-z0-9_]){re.escape(o)}(?![A-Za-z0-9_])", text)]
    bad += [f"{tid}:{c}" for c in _list(head, "choke_points") if c not in CHOKE]
    return [_p("KC5", f"無い画面・口・関門 {b}（KC5）") for b in bad]


# ---- ④ 字の検査
def text_tests(root: pathlib.Path, tests: list[str]) -> tuple[list[str], list[str]]:
    """tests: のうち切る段の木で流す字の検査：（python の並び, vitest の並び）。どちらも並べ替え・在るファイルだけ"""
    try:
        markers = [re.compile(m) for m in json.loads((root / "scripts/ci/ci_scope.json").read_text(encoding="utf-8"))["db"]["markers"]]
    except (OSError, ValueError, KeyError, TypeError, re.error):
        markers = []
    py, vt = [], []
    for t in sorted(set(tests)):
        if not (root / t).is_file():
            continue
        if PY_TEXT_TEST.match(t):
            py.append(t)
            continue
        if not (ci_scope.match(t, ci_scope.TEST_GLOBS) and VITEST_NAME.match(t.rsplit("/", 1)[-1])):
            continue
        text = (root / t).read_text(encoding="utf-8", errors="replace")
        if any(m.search(text) for m in markers) or any(x in s for s in SPEC.findall(text) for x in DB_IMPORT):
            continue
        vt.append(t)
    return py, vt


def _child_env() -> dict:
    env = {k: v for k, v in os.environ.items() if k not in CHILD_DROP}
    return {**env, "CI": "1", NESTED_ENV: "1"}


def _strip_ext(path: str) -> str:
    for ext in (".ts", ".tsx", ".mts", ".mjs", ".js", ".py"):
        if path.endswith(ext):
            return path[: -len(ext)]
    return path


def _spec_path(test: str, spec: str) -> str | None:
    """import の指し先を根からの道（拡張子なし）にする。まだ無いファイルも道で比べる（在るかは見ない）"""
    if spec.startswith("."):
        base = os.path.normpath(os.path.join(os.path.dirname(test), spec))
    elif spec.startswith("@/"):
        base = "apps/web/" + spec[2:]
    elif spec.startswith("@kaname/"):
        pkg, _, sub = spec[len("@kaname/"):].partition("/")
        base = f"packages/{pkg}/src/{sub or 'index'}"
    else:
        return None
    return _strip_ext(base.replace(os.sep, "/"))


def refers(root: pathlib.Path, test: str, changes: list[str]) -> bool:
    """試験が当て（changes:）のどれかを読むか：字の道・import の指し先・python の import の名前"""
    try:
        text = (root / test).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    for c in changes:
        rel = PACKAGE_ROOT.sub("", c)
        if c in text or (PACKAGE_ROOT.match(c) and len(rel) >= MIN_REL and rel in text):
            return True
    want = {_strip_ext(c) for c in changes} | {_strip_ext(c)[: -len("/index")] for c in changes if _strip_ext(c).endswith("/index")}
    for spec in SPEC.findall(text):
        p = _spec_path(test, spec)
        if p and (p in want or (spec.startswith("@kaname/") and p.replace("packages/", "apps/", 1) in want)):
            return True
    stems = {pathlib.Path(c).stem for c in changes if c.endswith(".py")}
    return any((a or b).split(".")[-1] in stems or (a or b).split(".")[0] in stems for a, b in PY_IMPORT.findall(text))


def _tail(text: str, n: int = 3) -> str:
    return "／".join(ln.strip() for ln in text.strip().splitlines()[-n:] if ln.strip())


def _no_way(f: str, output: str) -> str:
    return f"{f}：字の検査が切る段の木で赤で、changes: のどの物も読まない（直す道が無い）：{_tail(output)}"


def _judge_py(root: pathlib.Path, f: str, output: str, changes: list[str], notes: list[str]) -> str | None:
    stems = {pathlib.Path(c).stem for c in changes if c.endswith(".py")}
    missing = NO_MODULE.findall(output)
    if missing:
        name = missing[-1]
        if {name, name.split(".")[0], name.split(".")[-1]} & stems:
            notes.append(f"実装待ち：{f}（無いモジュール {name} は changes: か依存の葉が作る）")
            return None
        return f"{f}：無いモジュール {name} を読む（changes: にも依存の葉にも無い・直す道が無い）"
    if refers(root, f, changes):
        notes.append(f"実装待ち：{f}（changes: か依存の葉の物を読む）")
        return None
    return _no_way(f, output)


def run_python(root: pathlib.Path, files: list[str], changes: list[str], timeout: int = PY_TIMEOUT,
               notes: list[str] | None = None) -> list[str]:
    notes = [] if notes is None else notes
    out: list[str] = []
    for f in files:
        try:
            compile((root / f).read_text(encoding="utf-8"), f, "exec")
        except (SyntaxError, ValueError, OSError, UnicodeDecodeError) as e:   # SyntaxError・IndentationError・TabError
            out.append(f"{f}：試験のファイルが読めない（{type(e).__name__}: {e}）")
            continue
        try:
            r = subprocess.run([sys.executable, f], cwd=root, env=_child_env(), capture_output=True, text=True, timeout=timeout)
            code, output = r.returncode, r.stdout + r.stderr
        except subprocess.TimeoutExpired:
            code, output = 1, f"時間切れ（{timeout} 秒）"
        except OSError as e:
            out.append(f"{f}：試験を起こせない：{e}")
            continue
        if code == 0:
            continue
        bad = _judge_py(root, f, output, changes, notes)
        if bad:
            out.append(bad)
    return out


def _junit(path: pathlib.Path) -> dict[str, list[str]] | None:
    """記録 → {ファイル: 失敗の文}（出たファイルは失敗が無くても鍵を持つ）。読めなければ None"""
    import xml.etree.ElementTree as ET  # noqa: PLC0415
    try:
        tree = ET.parse(path)
    except (OSError, ET.ParseError):
        return None
    got: dict[str, list[str]] = {}
    for suite in tree.iter("testsuite"):
        if suite.get("name"):
            got.setdefault(suite.get("name"), [])
    for case in tree.iter("testcase"):
        name = case.get("classname") or ""
        msgs = got.setdefault(name, [])
        for bad in list(case.iter("failure")) + list(case.iter("error")):
            msgs.append(" ".join(x for x in (bad.get("message"), bad.text) if x))
    return got


def _judge_vt(root: pathlib.Path, f: str, msgs: list[str], changes: list[str], notes: list[str]) -> str | None:
    text = "\n".join(msgs)
    if any(x in text for x in UNREADABLE_VT):
        return f"{f}：試験のファイルが読めない：{_tail(text)}"
    stems = {pathlib.Path(c).stem for c in changes}
    for m in LOAD_FAIL.finditer(text):
        target = next(x for x in m.groups() if x)
        if pathlib.Path(target.split("?")[0]).stem in stems or _strip_ext(pathlib.Path(target).name) in stems:
            notes.append(f"実装待ち：{f}（読み込めない {target} は changes: か依存の葉が作る）")
            return None
    if refers(root, f, changes):
        notes.append(f"実装待ち：{f}（changes: か依存の葉の物を読む）")
        return None
    return _no_way(f, text)


def run_vitest(root: pathlib.Path, files: list[str], changes: list[str], notes: list[str] | None = None) -> list[str]:
    notes = [] if notes is None else notes
    if not files:
        return []
    try:
        install_deps(root)
    except (SystemExit, OSError) as e:
        return [f"部品を入れられない：{e}"]
    import tempfile  # noqa: PLC0415
    with tempfile.TemporaryDirectory() as d:
        rep = pathlib.Path(d) / "head-vitest.xml"
        argv = ["pnpm", "exec", "vitest", "run", "--no-file-parallelism", "--reporter=junit", f"--outputFile={rep}", *files]
        try:
            subprocess.run(argv, cwd=root, env=_child_env(), capture_output=True, text=True, timeout=VITEST_TIMEOUT)
        except subprocess.TimeoutExpired:
            return [f"vitest が時間切れ（{VITEST_TIMEOUT} 秒）"]
        except OSError as e:
            return [f"vitest を起こせない：{e}"]
        got = _junit(rep)
    if got is None:
        return ["vitest の記録が出なかった（字の検査を判じられない）"]
    out: list[str] = []
    for f in files:
        if f not in got:
            out.append(f"{f}：vitest の記録に無い")
        elif got[f]:
            bad = _judge_vt(root, f, got[f], changes, notes)
            if bad:
                out.append(bad)
    return out


def _targets(root: pathlib.Path, head: dict, files: list[str]) -> list[str]:
    """実装待ちと数える物：自分の changes:（と --files の試験でない物）と、depends_on をたどった取り込み済みでない依存の葉の changes:"""
    tests = set(_list(head, "tests")) | set(_list(head, "carry"))
    out = set(_list(head, "changes")) | (set(files) - tests)
    seen: set[str] = set()
    todo = list(_list(head, "depends_on"))
    while todo:
        dep = todo.pop()
        if dep in seen:
            continue
        seen.add(dep)
        t = _ticket(root, dep)
        if not t or "_bad" in t:
            continue
        todo += _list(t, "depends_on")
        if t.get("stage") not in MERGED:
            out |= set(_list(t, "changes"))
    return sorted(out)


def text_problems(root: pathlib.Path, head: dict, files: list[str], notes: list[str]) -> list[tuple[str, str]]:
    if os.environ.get(NESTED_ENV) == "1":
        notes.append("入れ子の回なので字の検査は流さない（KANAME_CUT_HEAD=1）")
        return []
    py, vt = text_tests(root, _list(head, "tests"))
    if not py and not vt:
        return []
    changes = _targets(root, head, files)
    if any("node_modules" in (root / f).read_text(encoding="utf-8", errors="replace") for f in py):
        try:
            install_deps(root)
        except (SystemExit, OSError) as e:
            return [_p("字の検査", f"部品を入れられない：{e}")]
    bad = run_python(root, py, changes, notes=notes) + run_vitest(root, vt, changes, notes=notes)
    return [_p("字の検査", b) for b in bad]


def head_check(root: pathlib.Path, tid: str, files: list[str]) -> tuple[list[tuple[str, str]], list[str], bool]:
    """（赤の並び (見出し, 文), 知らせ, 取り込み済みか）"""
    head = _ticket(root, tid)
    if head is None:
        return [("頭の欄", f"{tid}：11_tickets に無い")], [], False
    if "_bad" in head:
        return [("頭の欄", f"{tid}：11_tickets/{tid}.md が読めない（{head['_bad']}）")], [], False
    if head.get("stage") in MERGED:
        return [], [f"{tid} は取り込み済みなので見ない"], True
    carried = sorted(set(files) | set(_list(head, "tests")) | set(_list(head, "changes")) | set(_list(head, "carry")))
    notes: list[str] = []
    bad = canvas_problems(root, tid, carried, notes)
    bad += scope_map_problems(root, tid, carried)
    bad += exist_problems(root, tid, head, files)
    bad += text_problems(root, head, files, notes)
    return bad, notes, False


def head_problems(root: pathlib.Path, tid: str, files: list[str]) -> list[str]:
    return [f"[{tag}] {text}" for tag, text in head_check(root, tid, files)[0]]


def _cut(line: str) -> str:
    return line if len(line) <= LINE_MAX else line[: LINE_MAX - 1] + "…"


def head(tid: str, files: list[str]) -> int:
    """赤は全部を標準出力に（知らせ → 赤 → 最後の行）、標準エラーは空で 1。緑は知らせと OK を標準エラーに出して 0"""
    bad, notes, _merged = head_check(repo_root(), tid, files)
    if not bad:
        for n in notes:
            print(_cut(n), file=sys.stderr)
        print("cut_check head：OK（G68・範囲の地図・実在・字の検査）", file=sys.stderr)
        return 0
    counts = "・".join(f"{t} {sum(1 for x, _ in bad if x == t)}" for t in TAGS)
    lines = [f"[{t}] {x}" for t, x in bad]
    if len(lines) > HEAD_SHOW:
        shown = lines[:HEAD_SHOW]
        last = f"cut_check head：赤 {len(lines)} 件（{counts}）・ほか {len(lines) - HEAD_SHOW} 件は切る段の木で cut_check.py head を流すと全部出る"
    else:
        shown = notes + lines
        last = f"cut_check head：赤 {len(lines)} 件（{counts}）"
    for ln in shown:
        print(_cut(ln))
    print(last)
    return 1


WAIT_JS = """
import { readFileSync } from "node:fs";
const { readNow } = await import(process.argv[1]);
let n = 0;
for (const f of process.argv.slice(2)) for (const l of readNow(readFileSync(f, "utf8"), f)) { n++; console.log(`${f}:${l}`); }
process.exit(n ? 1 : 0);
"""


def node_bin() -> str:
    """node（22 以上・型を落として .ts を読む）：PATH の物か、nvm の v22 の物"""
    for c in [os.environ.get("KANAME_NODE", ""), shutil.which("node") or "",
              *sorted(map(str, pathlib.Path.home().glob(".nvm/versions/node/v22.*/bin/node")), reverse=True)]:
        if not c:
            continue
        r = subprocess.run([c, "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True)
        if r.returncode == 0 and int(r.stdout.strip() or 0) >= 22:
            return c
    raise SystemExit("cut_check.py wait：node 22 以上が見つからない（KANAME_NODE で道を渡す）")


def wait(files: list[str]) -> int:
    """K-1379 の類 ① の決まりを、渡された画面の試験に当てる（当たれば <道>:<行> を出して 1）"""
    root = pathlib.Path.cwd()
    specs = [f for f in files if f.startswith("apps/web/tests/") and f.endswith(".spec.ts") and (root / f).is_file()]
    if not specs:
        return 0
    lib = (root / "apps/web/test/_lib/wait-class.ts").resolve()
    if not lib.is_file():   # K-1379 が入っていない段の枝の木：見ずに通す（cut.scope_cmd は段をまたいで 1 つ）
        print("cut_check.py wait：apps/web/test/_lib/wait-class.ts が無い木なので、類 ① の決まりは見ない", file=sys.stderr)
        return 0
    r = subprocess.run([node_bin(), "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", WAIT_JS,
                        str(lib), *[str(root / f) for f in specs]], capture_output=True, text=True)
    if r.returncode == 0:
        return 0
    hits = [x.replace(str(root) + "/", "") for x in r.stdout.splitlines() if x.strip()]
    print("類 ① の決まり（K-1379・作り物の口の記録を poll せずに読んで 1 件以上・中身を期待する文）に当たる所：", file=sys.stderr)
    print("\n".join(hits) if hits else r.stderr[-1500:], file=sys.stderr)
    return 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="cut_check.py")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scope")
    s.add_argument("--ticket", required=True)
    s.add_argument("--files", nargs="*", default=[])
    s.add_argument("--no-head", action="store_true", help="頭の欄と字の検査（head）を流さずに範囲だけを出す")
    h = sub.add_parser("head")
    h.add_argument("--ticket", required=True)
    h.add_argument("--files", nargs="*", default=[])
    p = sub.add_parser("prior")
    p.add_argument("--files", nargs="*", default=[])
    w = sub.add_parser("wait")
    w.add_argument("--files", nargs="*", default=[])
    m = sub.add_parser("smoke")
    m.add_argument("--junit", required=True)
    m.add_argument("--tests", nargs="*", default=[])
    a = ap.parse_args(argv)
    if a.cmd == "head":
        return head(a.ticket, a.files)
    if a.cmd == "scope":
        if not a.no_head and head(a.ticket, a.files) != 0:
            return 1   # 赤は head が出した。範囲の JSON は出さない（cut-review が止まる）
        print(json.dumps(scope(a.ticket, a.files), ensure_ascii=False))
        return 0
    if a.cmd == "prior":
        print(json.dumps(prior(a.files), ensure_ascii=False))
        return 0
    if a.cmd == "wait":
        return wait(a.files)
    return smoke(a.junit, a.tests)


if __name__ == "__main__":
    sys.exit(main())
