#!/usr/bin/env python3
"""合わせてよいかの確かめ tf-gate（templates/tf-gate.yml・pull_request）。決めるのは GitHub：置き場のルールがこの 1 つの確かめ（GitHub Actions の物だけ）を必須にし、
承認は GitHub の仕組みそのもの（r/** は承認 0 件＋コード所有者の承認必須・本線は承認 1 件必須）。この台本は承認を読まない
（必須の確かめは同じ名前の一番新しい回だけを見る・だから回の流し直し（attempt が 1 でない）は赤・tf-redesign 29 N1）。手元の bundle.py done とフック tests_lock.py も同じ物を呼ぶ。

  tf_gate.py scope --base <sha> --head <sha> --base-ref <枝> --head-ref <枝>     PR の種類と CI の入力（GITHUB_OUTPUT の形で出す）
  tf_gate.py check --base <sha> --head <sha> --base-ref <枝> --head-ref <枝> --tested <sha> --junit <dir>
                   --prepare-result <結果> --test-result <結果> --repo <置き場> --pr <番号> [--out <verdict.json>]

持ち主の集合は owners() の 1 つの一覧（CODEOWNERS の形・後に当たる行が勝つ）。CODEOWNERS・push のルール（trust.py）・この判定は全部ここから作る：
既定は全部が持ち主の物で、設定 code_paths（束で変えてよい実装の道の型の一覧・既定は無い：無い・空なら赤）だけが外れる。試験・チケット・確かめ・
設定・部品の入れ方・取り込んだ部品の置き場は中でも持ち主に戻る（新しく作る物も）。code_paths と持ち主の物は重ねない（在るファイルが両方に当たれば
setup.py check と毎回の照らしが赤・overlap_problems）。CI が動かす物は名指しを読んで追わない：code_paths を実装の道だけにして外に置く。
PR が求める物（束か版のチケットの行）は demand() の 1 つの一覧で、CI の入力（scope・fields_of）と判定（check）の両方がそこから作る。
読む物は全部、合わせる先（base）の木（この台本・gate.json・束の並び・チケット。切る段と版の PR は守られた r/<版> から出た head）。
PR の種類：束（b/<版>-<番> → r/<版>）・切る段（cut/<版> → r/<版>）・版（r/<版> → 本線）・写し（tf-ci/<印> → 本線・.github/ci の下だけ・
setup.py sync-ci が開く・試験は流さない・持ち主の承認は GitHub が求める）・切る段の検査（cutcheck/<版か係の枝> → c/<版>・合わせない・試験は流さない・38）・
本線の直し（tf-fix/<名前> → 本線・.github の下と設定 generators.list[].sources（.github/workflows を作る生成器の道）だけ・管理者が上げる・試験は流さない・
持ち主の承認は GitHub が求める・tf-redesign 39）・追いつき（tf-sync/<版> → r/<版>・head は r/<版> の先頭と GitHub の本線の先頭を親に持つ
合わせのコミット・bundle.py catchup が開く・試験は流さない・持ち主の承認は r/** のコード所有者が求める・tf-redesign 41・44）。見る物：
① 束が変えたのは持ち主の無いファイルだけで、束のチケットの changes: の中（設定 generators の出力は持ち主の物でも積めて、行 tf-regen-<名前> の pass を求める・R-301。
  切る段の PR も出力は持ち主の付かない物でも積め、そのときだけ CI を流して同じ行を求める・R-320）
② 切る段が変えたのは持ち主の物だけ（持ち主の承認は GitHub が求める）・
どの PR もシンボリックリンクと別の置き場（submodule）を入れない
③ 束か版のチケットの行が JUnit で全部 pass（チケットごとに行が 1 本以上） ④ CI が流した木（--tested）＝合わせる先の木＋変えたファイル
⑤ 同じ head に開いた PR は 1 本・head は同じ置き場（fork でない）・前の束は入っていて自分はまだ入っていない
⑥ CODEOWNERS を GitHub が全部読めて、持ち主（approvers）が置き場に書ける（コード所有者の承認が黙って要らなくならない）。
⑧ 切る段の PR は、足したか変えたチケットの md がチケットの型に合う（設定 tickets.template_from の版から・R-336・案1）。
⑨ 切る段の PR の束の並びのチケットの全部に、切る段の検査（flow.py cut-review --check の全部）の緑の結果が在る（検査の PR の回の結果を読む・R-338）。
   cutcheck の workflow を必須にする置き場のルールは足さない（必須の確かめは tf-gate だけ）。
⑦ 追いつきの PR は head の親がちょうど 2 つ（合わせる先の先頭と GitHub の本線の先頭）で、木が 2 つを git merge-tree で合わせた木と同じ（ほかの物を混ぜない）。
git の失敗・読めない物・欠けた物は全部赤。
"""
from __future__ import annotations

import argparse
import functools
import io
import json
import os
import pathlib
import posixpath
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）
from common import VERSION, FlowError, check_head, cut_head, head_name, header_scalar, merge_tree, parse_ticket, path_hits, sync_head, ticket_id  # noqa: E402

CONFIG = ".github/ticket-flow/gate.json"
GUARD = (".github/", ".claude/", "/ticket-flow.yaml")     # 管理者が本線に直接入れる物（どの PR でも変えない）
PUSH = (".github/workflows/", ".github/actions/", ".github/ticket-flow/", ".github/CODEOWNERS")   # push のルールで守る道（workflow の定義・持ち主の一覧・gate.json）
CI_COPY = ".github/ci/"                                    # 担当が push できる .github の下（スキルの写しと CI の台本・写しの PR だけが変える・tf-redesign 36）
NO_TEST = ("cut", "ci", "cutcheck", "fix", "catchup")      # 試験を流さない PR の種類（切る段・写し・切る段の検査・本線の直し・追いつき）
TESTS = ("test/", "tests/", "__tests__/", "spec/", "*.test.*", "*.spec.*", "test_*.py", "*_test.py", "*_test.go", "*_test.rs")   # 試験の道（設定 tests_paths で足す・common.is_test も同じ一覧）
# code_paths の中でも持ち主に戻す物（試験の道具・設定・部品の入れ方・取り込んだ部品の置き場）。設定 gate_deny で足せる
OWNED = (".*", "*.toml", "*.ini", "*.cfg", "*.lock", "*.lockb", "*.pth", "*.mk", "*.config.*", "package.json", "package-lock.json", "pnpm-lock.yaml",
         "pnpm-workspace.yaml", "tsconfig*.json", "requirements*.txt", "Pipfile*", "go.mod", "go.sum", "conftest.py", "noxfile.py", "setup.py",
         "sitecustomize.py", "usercustomize.py", "Makefile", "makefile", "GNUmakefile", "Dockerfile*", "docker-compose*", "jest.setup.*",
         "setupTests.*", "__mocks__/", "node_modules/", "vendor/", "bower_components/", ".venv/", "venv/", "site-packages/", "__pycache__/",
         "dist/", "build/", "coverage/")
WIDE = ("tf-probe", "tf-probe/tf-probe.tf-probe")          # code_paths の型がこれに当たれば広すぎる（どの名前・どの拡張子にも当たる）
DEMAND = ("{tickets}", "{rows}")                           # 束の CI の入力が必ず持つ物（tf-gate が求める行と同じ一覧を CI に渡す）
SCOPE = (("{base}",), ("{pending}", "{pending_tests}"))     # 束の CI の入力が必ず持つ物：差の元と、まだ入っていない束（R-302）
BAD_CHARS = re.compile(r"[\s\[\]!#\\{}]")                  # CODEOWNERS が黙って飛ばす行の字
CTRL = re.compile(r"[\x00-\x1f\x7f]")                       # 道に許さない字（改行・タブなど。正規表現の当て外しと CODEOWNERS の読み違いを作る）
REF = re.compile(r"[A-Za-z0-9._/-]{1,120}")
BAD_CASE = ("failure", "error", "skipped", "flakyFailure", "flakyError", "rerunFailure", "rerunError")
WHY: dict[str, str] = {}   # 落ちた testcase の名前 → 落ちた訳（赤の紙が元ごとにまとめる・R-362）
SEEN: dict = {"suites": set(), "rows": {}}   # 流れた試験の組（classname）と行ごとの結果（記録 verdict.json に残す・R-364）


def gate_config(cfg: dict) -> dict:
    """gate.json の中身（setup.py gate が書く・手元は同じ物を設定から作る）。道の字と code_paths の形はここで確かめる"""
    b, t = cfg.get("bundle") or {}, cfg["tickets"]
    if not isinstance(cfg.get("code_paths"), list) or not cfg["code_paths"] or not all(isinstance(x, str) for x in cfg["code_paths"]):
        raise FlowError("設定 code_paths（束で変えてよい実装の道の型の一覧）が無いか空か一覧でない。既定は無い：プロジェクトごとに実装の道だけを書く")
    g = {"tickets": t, "tests": test_globs(cfg), "code_paths": list(cfg["code_paths"]),
         "changes_ignore": list(cfg.get("changes_ignore") or []), "mainline": cfg.get("remote_mainline") or cfg["mainline"],
         "approvers": [str(x).lstrip("@") for x in cfg.get("approvers") or []], "deny": list(cfg.get("gate_deny") or []), "approvals": str(cfg.get("approvals_mode") or ""), "wake_cmd": str((cfg.get("events") or {}).get("wake_cmd") or ""), "staging": __import__("stageplan").gate_staging(cfg), "stage_plan": __import__("stageplan").conf(cfg),
         "plan": b.get("file") or f"{t['dir'].rstrip('/')}/bundles/{{version}}.yaml",
         "generators": generators(cfg), "gen_outputs": gen_outputs(cfg),
         "ci_fields": b.get("ci_fields") or {}, "full_fields": b.get("full_fields") or {}, "catchup_fields": b.get("catchup_fields") or {}, "merged_red_ok": {str(k): str(x) for k, x in (b.get("merged_red_ok") or {}).items()},
         **{k: (cfg.get("ci") or {}).get(k) or d for k, d in (("skip_ok", {}), ("min_jobs", []), ("full_only", {}))}, "author_rx": str((cfg.get("commit") or {}).get("author_pattern") or ""),
         "template_off": str((cfg.get("rules_off") or {}).get("R-336") or ""),   # 型を持たないと決めた答え（入れる前だけ。一度入れたら ⑧ が履歴で止める）
         "title_rx": (str((cfg.get("commit") or {}).get("pattern") or "").replace("{id}", rf"(?:[A-Za-z]\w*-\d+|{VERSION}(?:-\d+)?)")),
         "max_minutes": [float((cfg.get("ci") or {}).get(k, d)) for k, d in (("max_minutes", 10), ("max_job_minutes", 6))]}
    bad = [p for p in [*g["code_paths"], *g["tests"], *g["deny"]] if not p or BAD_CHARS.search(p) or CTRL.search(p)]
    bad += [p for p in g["code_paths"] if p not in bad and any(hits([p], w) for w in WIDE)]
    if bad:
        raise FlowError(f"設定の道 {', '.join(map(repr, bad))} が使えない（空白・[ ] ! # \\ {{ }} は CODEOWNERS が黙って飛ばす。"
                        "code_paths はどの名前にも当たる型（* ・** ・**/*）にしない：外は全部持ち主の物）")
    kw = dict.fromkeys(("bundle", "version", "tickets", "rows", "base", "pending", "pending_tests"), "")
    for k in ("ci_fields", "full_fields", "catchup_fields"):
        try:
            [str(x).format(**kw) for x in g[k].values()]
        except (KeyError, IndexError, ValueError) as e:
            raise FlowError(f"設定 bundle.{k} の {{…}} が使えない（{e}）。使えるのは {{bundle}} {{version}} {{tickets}} {{rows}} {{base}} {{pending}} {{pending_tests}}")
    if g["ci_fields"] and not any(d in str(x) for x in g["ci_fields"].values() for d in DEMAND):
        raise FlowError("設定 bundle.ci_fields に {tickets} か {rows} が無い（束の CI は tf-gate が求める行と同じ一覧で流す。別に書かない）")
    if g["ci_fields"] and not all(any(d in str(x) for x in g["ci_fields"].values() for d in want) for want in SCOPE):
        raise FlowError("設定 bundle.ci_fields に {base} と、{pending} か {pending_tests} が要る。束の CI は束に当たる検査だけ（{base} からの差で選ぶ）を流し、"
                        "同じ版でまだ入っていない束のチケットの試験を流さない（references/ci-contract.md・R-302）")
    return g


def generators(cfg: dict) -> list[str]:
    """生成器の台本の道（設定 generators.list[].sources・gen.sources・本線の直しの PR が .github と一緒に変えてよい物）。形が違えば赤"""
    import gen  # noqa: PLC0415  手元だけ（台の tf-gate は gate.json を読む）
    v = gen.sources(cfg)
    bad = [x for x in v if not isinstance(x, str) or not x.strip() or BAD_CHARS.search(x) or CTRL.search(x) or ".." in x.split("/")
           or any(hits([x], w) for w in WIDE) or (hits(GUARD, x) and not x.startswith(".github/"))]
    if bad:
        raise FlowError(f"設定 generators.list[].sources の道 {', '.join(map(repr, bad))} が使えない（空白・[ ] ! # \\ {{ }}・..・どの名前にも当たる型・"
                        ".claude と ticket-flow.yaml は置かない）")
    return v


def gen_outputs(cfg: dict) -> dict[str, list[str]]:
    """生成器の名前 → .github の外の出力（gen.outputs）。束の PR はこれを変えてよく、そのとき行 tf-regen-<名前> の pass を求める（R-301）"""
    import gen  # noqa: PLC0415
    out = gen.outputs(cfg)
    bad = [x for xs in out.values() for x in xs if CTRL.search(x) or ".." in x.split("/") or hits(GUARD, x)]
    if bad:
        raise FlowError(f"設定 generators.list[].outputs の道 {', '.join(map(repr, bad))} が使えない（制御の字・..・.claude・ticket-flow.yaml）")
    return out


def test_globs(cfg: dict) -> list[str]:
    """試験の道の 1 つの一覧（CODEOWNERS の形）：持ち主の一覧（owners）・凍結（frozen）・common.is_test が全部これを使う"""
    return list(dict.fromkeys([*TESTS, *(cfg.get("tests_paths") or [])]))


@functools.lru_cache(maxsize=4096)
def _rx(p: str) -> re.Pattern:
    """CODEOWNERS の 1 行の形 → 正規表現（/ で始まるか途中に / があれば根から・末の / は置き場・** は階層をまたぐ・根からの * の行は下の階層に当てない）"""
    anchored, body, out, i = p.startswith("/") or "/" in p.rstrip("/"), p.strip("/"), "", 0
    while i < len(body):
        step = next(((s, r) for s, r in (("**/", "(?:.*/)?"), ("**", ".*"), ("*", "[^/]*"), ("?", "[^/]")) if body.startswith(s, i)), (body[i], re.escape(body[i])))
        out, i = out + step[1], i + len(step[0])
    tail = "/.*" if p.endswith("/") else "" if anchored and any(ch in body.rsplit("/", 1)[-1] for ch in "*?") else "(?:/.*)?"
    return re.compile(("" if anchored else "(?:.*/)?") + out + tail, re.S)


def last(rules: list[tuple[str, object]], f: str) -> object:
    """当たる行のうち最後の物の値（CODEOWNERS と同じ・当たらなければ None）"""
    return next((v for p, v in reversed(rules) if _rx(p).fullmatch(f)), None)


def hits(pats, f: str) -> bool:
    return any(_rx(p).fullmatch(f) for p in pats)


def held(g: dict) -> list[str]:
    """code_paths の中でも持ち主に戻す物（試験・チケット・束の並び・守りのファイル・設定と部品の入れ方・gate_deny）"""
    return list(dict.fromkeys([*g["tests"], f"/{g['tickets']['dir'].strip('/')}/", "/" + g["plan"].replace("{version}", "*"), *GUARD, *OWNED, *g["deny"]]))


def owners(g: dict) -> list[tuple[str, bool]]:
    """承認の集合の 1 つの一覧：(道, 持ち主の承認が要るか)。CODEOWNERS・push のルール・凍結（frozen）・フック tests_lock は全部ここから作る。持ち主の無い行は code_paths だけ（免除の行を足さない）"""
    return [("*", True), *((p, False) for p in g["code_paths"]), *((p, True) for p in held(g))]


def frozen(g: dict, f: str) -> bool:
    """承認の要るファイル＝持ち主の物＝CODEOWNERS で持ち主の付くファイル（同じ一覧の最後に当たる行）。束の PR では変えない・切る段の PR だけが変える"""
    return bool(last(owners(g), f))


def git(root: pathlib.Path, *a: str) -> str:
    """git を呼ぶ（名前は引用符なしの UTF-8）。失敗は赤（空の一覧で緑にしない）"""
    r = subprocess.run(["git", "-c", "core.quotePath=false", "-C", str(root), *a], capture_output=True, text=True, encoding="utf-8", errors="surrogateescape")
    if r.returncode != 0:
        raise FlowError(f"git {' '.join(a[:2])} が失敗した：{r.stderr.strip()[:200]}")
    return r.stdout


def show(root: pathlib.Path, rev: str, path: str) -> str | None:
    """木 rev の道の中身。無ければ None・git の失敗（rev が無い・読めない）は赤（無いと読み違えて緑にしない）"""
    run = lambda *a: subprocess.run(["git", "--literal-pathspecs", "-C", str(root), *a], capture_output=True, text=True, encoding="utf-8", errors="replace")  # noqa: E731
    r = run("ls-tree", "-z", "--full-tree", rev, "--", path)
    if r.returncode == 0 and not r.stdout:
        return None
    r = r if r.returncode else run("show", f"{rev}:{path}")
    if r.returncode != 0:
        raise FlowError(f"git の {rev[:12]}:{path} の読みが失敗した：{r.stderr.strip()[:200]}")
    return r.stdout


def tree(root: pathlib.Path, rev: str) -> dict[str, tuple[str, str]]:
    """木の全部：道 → (mode, sha)"""
    out = {}
    for ent in git(root, "ls-tree", "-r", "-z", "--full-tree", rev).split("\0"):
        if ent:
            meta, path = ent.split("\t", 1)
            out[path] = (meta.split()[0], meta.split()[2])
    return out


def changed(root: pathlib.Path, base: str, head: str, trees: bool = False) -> dict[str, tuple[str, str]]:
    """分かれ目から head までに変えたファイル → head の (mode, sha)（消したら ("000000", "")）。-z で読む（日本語・空白・引用符の名前）。trees（版の PR）は木と木の差：r/<版> への合わせは squash なので分かれ目が古いまま残り、中身が本線と同じ守りのファイルを「変えた」と読む（R-334）"""
    parts, out = git(root, "diff", "-z", "--raw", "--no-renames", "--no-abbrev", f"{base}{'..' if trees else '...'}{head}").split("\0"), {}
    for meta, path in zip(parts[0::2], parts[1::2]):
        if meta.startswith(":"):
            m = meta[1:].split()
            out[path] = (m[1], "" if m[1] == "000000" else m[3])
    return out


def overlap_problems(root: pathlib.Path, rev: str, g: dict) -> list[str]:
    """code_paths と持ち主の物を重ねない：木 rev の在るファイルが code_paths と持ち主に戻す物（試験の形の外）の両方に当たれば赤。CI が動かす物は名指しを読んで追わない：code_paths を実装の道だけにすれば、台本・設定は外（持ち主の物）に残る。守りの道（GUARD・.github/ の下のスキルの写しも）は ② がどの PR でも止めるので、重なりに数えない"""
    keep = [p for p in held(g) if p not in g["tests"]]
    bad = sorted(f for f in tree(root, rev) if hits(g["code_paths"], f) and hits(keep, f) and not hits(GUARD, f))
    return [f"code_paths（{', '.join(g['code_paths'])}）が持ち主の物と重なる：{', '.join(bad[:8])}{f' ほか {len(bad) - 8} 本' if len(bad) > 8 else ''}。"
            "code_paths を実装の道だけに狭める（設定・台本・部品の入れ方を code_paths の外に置く）"] if bad else []


def target(g: dict, base_ref: str, head_ref: str) -> tuple[str, str, str]:
    """PR の枝 → (種類, 版, 束)。枝の名前は字を確かめてから使う（任意の字を命令に混ぜない）"""
    for r in (base_ref, head_ref):
        if not REF.fullmatch(r or "") or ".." in r:
            raise FlowError(f"PR の枝の名前 {r!r} に使えない字がある")
    if (m := re.fullmatch(r"b/((.+)-\d+)", head_ref)) and base_ref == f"r/{m.group(2)}":
        return "bundle", m.group(2), m.group(1)
    if (x := head_name(cut_head, head_ref)) and base_ref == f"r/{x}":
        return "cut", x, ""
    if (x := head_name(check_head, head_ref)) and (m := re.fullmatch(r"c/(.+)", base_ref)) and (x == m.group(1) or x.startswith(m.group(1) + "-")):
        return "cutcheck", m.group(1), ""                                      # 係の枝ごとの検査の PR（cutcheck/<版>-<係> → c/<版>）も
    if (m := re.fullmatch(r"r/(.+)", head_ref)) and base_ref == g["mainline"]:
        return "full", m.group(1), ""
    if re.fullmatch(r"tf-ci/.+", head_ref) and base_ref == g["mainline"]:
        return "ci", "", ""
    if re.fullmatch(r"tf-fix/.+", head_ref) and base_ref == g["mainline"]:
        return "fix", "", ""
    if (x := head_name(sync_head, head_ref)) and base_ref == f"r/{x}":
        return "catchup", x, ""
    raise FlowError(f"PR {head_ref} → {base_ref} は束（b/<版>-<番> → r/<版>）・切る段（{cut_head('<版>')} → r/<版>）・版（r/<版> → {g['mainline']}）・"
                    f"写し（tf-ci/<印> → {g['mainline']}）・切る段の検査（{check_head('<版>')} → c/<版>）・"
                    f"本線の直し（tf-fix/<名前> → {g['mainline']}・.github と generators.list[].sources だけ）・"
                    f"追いつき（{sync_head('<版>')} → r/<版>・bundle.py catchup）のどれでもない")


def tickets_of(root: pathlib.Path, g: dict, kind: str, v: str, b: str, at: str) -> tuple[list[str], dict, list[str]]:
    """(束か版のチケット, チケット → 中身, 束の前の束)。束の並びもチケットも木 at から読む"""
    text = show(root, at, g["plan"].format(version=v))
    if text is None:
        raise FlowError(f"{at[:12]} に束の並び {g['plan'].format(version=v)} が無い（bundle.py plan {v} --write の切る段の PR を承認して入れる）")
    items = [it for it in json.loads(text).get("bundles") or [] if kind != "bundle" or it["id"] == b]
    ids = [t for it in items for t in it.get("tickets") or []]
    if not ids:
        raise FlowError(f"束 {b or v} は r/{v} の束の並びに無い")
    t = g["tickets"]
    md_of = lambda tid: show(root, at, f"{t['dir']}/{t['file'].format(id=tid)}") or ""  # noqa: E731
    out = {}
    for tid in ids:
        md, anc = md_of(tid), []
        if not md:
            raise FlowError(f"チケット {tid} が {at[:12]} の木に無い")
        while (p := header_scalar(md if not anc else md_of(anc[-1]), t["fields"].get("parent", "parent"))) and p not in anc and len(anc) < 10:
            anc.append(p)
        out[tid] = parse_ticket(md, tid, g, anc)
    return ids, out, sorted({d for it in items for d in it.get("depends_on") or []}) if kind == "bundle" else []


def demand(root: pathlib.Path, g: dict, base: str, head: str, base_ref: str, head_ref: str) -> dict:
    """PR が求める物の 1 つの一覧：{"kind", "version", "bundle", "ids", "mds", "rows", "deps"}。束の並びとチケットは、束なら合わせる先、切る段と版なら head の木から読む。CI の入力（fields_of）と判定（check）は両方ここから作る（別に書かない）"""
    kind, v, b = target(g, base_ref, head_ref)
    if kind in ("ci", "cutcheck", "fix", "catchup"):   # 写し・切る段の検査・本線の直し・追いつきの PR はチケットの行を求めない（変えてよい道は ② が見る・検査の PR は台の cutcheck.yml が流す）
        return {"kind": kind, "version": v, "bundle": b, "ids": [], "mds": {}, "deps": [], "rows": [], "ci": kind == "catchup" and bool(g.get("catchup_fields"))}
    ids, mds, deps = tickets_of(root, g, kind, v, b, base if kind == "bundle" else head)
    regen = regen_of(g, changed(root, base, head)) if kind in ("bundle", "cut") else []
    pend = pending(root, g, v, b, base) if kind == "bundle" else pending(root, g, v, "", base, head) if kind == "cut" and regen else {}
    return {"kind": kind, "version": v, "bundle": b, "ids": ids, "mds": mds, "deps": deps, "rows": [r for t in ids for r in mds[t]["rows"]], "regen": regen, "incomplete": __import__("gatemore").bundles_left(root, g, kind, v, head),
            "pending": sorted(pend), "pending_tests": sorted({f for t in pend.values() for f in t["tests"] or []})}


def regen_of(g: dict, files: dict) -> list[str]:
    """PR が変えた生成器の出力の生成器の名前（gate.json の gen_outputs）。束と切る段の PR は出力を持ち主の物でも持ち主の付かない物でも積め、そのとき CI の行 tf-regen-<名前> の pass を求める（R-301・R-320）"""
    return sorted({n for f, new in files.items() if not hits(GUARD, f) and new[0] in ("100644", "100755", "000000")
                   for n, outs in (g.get("gen_outputs") or {}).items() if any(path_hits(f, o) and not o.startswith(f.rstrip("/") + "/") for o in outs)})


gen_output = lambda g, f: bool(regen_of(g, {f: ("100644",)}))  # noqa: E731  道 f が生成器の出力か（守りのファイルは除く・出力を下に持つフォルダは出力でない）


def runs_ci(info: dict) -> bool:
    """CI（試験）を流す PR か：試験を流さない種類（NO_TEST）でも、切る段の PR が生成器の出力を積んだら tf-regen の行のために流す（R-320）"""
    return (info["kind"] not in NO_TEST and not info.get("incomplete")) or bool(info.get("ci")) or (info["kind"] == "cut" and bool(info.get("regen")))   # 束が揃う前の版の PR は流さない・追いつきは設定 bundle.catchup_fields が在れば流す（R-364）


def pending(root: pathlib.Path, g: dict, v: str, b: str, base: str, at: str = "") -> dict:
    """同じ版でまだ r/<版> に入っていない束（自分の外）のチケット → 中身。切る段は版の全部の試験を r/<版> に置くので、束の CI はこの試験を流さない（入っていない束の実装が無いので必ず赤・2026-12-09 代表「直せよ」）。入ったかは合わせる先の first-parent の合わせのコミットの trailer TF-Bundle（bundle.open_pr が squash の文に書く）。読み違えて入っていない物を入ったと見れば試験が流れて赤になるだけ（緩む向きに倒れない）。版の PR は全部を流す。切る段の PR（b は空）は束の並びとチケットを head の木 at から読む（入っていない束の全部・R-320）"""
    text = show(root, at or base, g["plan"].format(version=v)) or "{}"
    done = set(git(root, "log", "--first-parent", "--format=%(trailers:key=TF-Bundle,valueonly)", base).split())
    others = [it for it in json.loads(text).get("bundles") or [] if it["id"] != b and it["id"] not in done]
    if not others:
        return {}
    _ids, mds, _d = tickets_of(root, g, "full", v, "", at or base)
    return {t: mds[t] for it in others for t in it.get("tickets") or [] if t in mds}


def fields_of(g: dict, info: dict, base: str) -> dict[str, str]:
    """CI の入力（tf-gate.yml の with: に渡る）：束は bundle.ci_fields・版は bundle.full_fields に demand の一覧を埋める。切る段は試験を流さない（生成器の出力を積んだ切る段は束の ci_fields で、チケットの行を求めず・入っていない束の試験を流さず、tf-regen の行のために流す・R-320）"""
    if not runs_ci(info):
        return {}
    cut = info["kind"] == "cut"
    kw = {"bundle": info["bundle"], "version": info["version"], "tickets": "" if cut else " ".join(info["ids"]), "rows": "" if cut else " ".join(info["rows"]), "base": base,
          "pending": " ".join(info.get("pending") or []), "pending_tests": " ".join(info.get("pending_tests") or [])}
    return {k: str(x).format(**kw) for k, x in (g["ci_fields"] if info["kind"] in ("bundle", "cut") else g.get("catchup_fields") or {} if info["kind"] == "catchup" else g["full_fields"]).items()}


def scope_problems(root: pathlib.Path, g: dict, base: str, head: str, base_ref: str, head_ref: str) -> tuple[list[str], dict]:
    """① と ②（PR の種類ごと）。赤の訳と demand の一覧"""
    files = changed(root, base, head, target(g, base_ref, head_ref)[0] == "full")   # 枝の名前の字を確かめてから git に渡す
    info = demand(root, g, base, head, base_ref, head_ref)
    kind, ids, mds = info["kind"], info["ids"], info["mds"]
    probs = [] if files else ["この PR は何も変えていない（変える物の無い PR は出さない）"]
    if kind == "catchup":                         # 追いつきは本線の PR が見た物と r/<版> の合わせ：道は見ず、親と木を check（⑦）が見る
        return probs, info
    probs += [f"② 道 {f!r} に改行・タブなどの制御の字がある（道は印字できる字だけ）" for f in files if CTRL.search(f)]
    copy = lambda f: kind == "ci" and f.startswith(CI_COPY)  # noqa: E731  写しの PR が変えてよいのは .github/ci の下だけ
    gens = g.get("generators") or []
    fix = lambda f: kind == "fix" and (f.startswith(".github/") or any(path_hits(f, x) for x in gens))  # noqa: E731  本線の直しは .github と生成器だけ
    probs += [f"② 守りのファイル {f} を変えた（確かめの定義・フック・設定は管理者が本線に直接入れる・.github の直しは本線の直しの PR tf-fix/<名前> で）"
              for f in files if hits(GUARD, f) and not copy(f) and not fix(f)]
    probs += [f"② 写しの PR（tf-ci/…）が {CI_COPY} の外の {f} を変えた（写しの PR は {CI_COPY} の下だけ・setup.py sync-ci）"
              for f in files if kind == "ci" and not copy(f) and not hits(GUARD, f)]
    probs += [f"② 本線の直しの PR（tf-fix/…）が .github/ と設定 generators.list[].sources（{', '.join(gens) or '無い'}）の外の {f} を変えた"
              for f in files if kind == "fix" and not fix(f) and not hits(GUARD, f)]
    probs += [f"② {f} は{'シンボリックリンク' if new[0] == '120000' else '別の置き場（submodule）'}。PR に入れない（持ち主の承認でも差分の中身が見えない）"
              for f, new in files.items() if new[0] not in ("100644", "100755", "000000")]
    if kind == "cut":                             # 切る段は持ち主の物だけ＝変えたファイルは全部 CODEOWNERS で持ち主が付く（GitHub が持ち主の承認を求める）
        probs += [f"② 切る段の PR に持ち主の付かないファイル {f}（code_paths の中＝実装）がある。実装は束の PR で入れる"   # 生成器の出力は積める（R-320）
                  for f in files if not frozen(g, f) and not gen_output(g, f)]
        probs += template_problems(root, g, base, head, target(g, base_ref, head_ref)[1], cut_want(root, g, base, files, ids))
    if kind != "bundle":
        return probs, info
    changes, at_base = [ch for t in ids for ch in mds[t]["changes"] or []], tree(root, base)
    for f, new in files.items():
        if hits(GUARD, f) or new[0] not in ("100644", "100755", "000000"):
            continue
        if gen_output(g, f):                      # 生成器の出力：持ち主の物でも積める。CI の行 tf-regen-<名前> が同じかを決める（R-301・demand の regen）
            continue
        if frozen(g, f):
            if at_base.get(f) != (new if new[0] != "000000" else None):
                probs.append(f"② {f} は承認の要るファイル（持ち主の物：code_paths の外か、試験・登録先・チケット・設定・部品の入れ方）で、合わせる先 {base_ref} と違う"
                             "（中身か mode）。変えるなら切る段で直して切る段の PR を持ち主に承認してもらう")
        elif not any(path_hits(f, x) for x in [*g["changes_ignore"], *changes]):
            probs.append(f"① {f} は束のチケット（{', '.join(ids)}）の changes: の外（要る物なら切る段で changes: に足す）")
    return probs, info


def cut_want(root: pathlib.Path, g: dict, base: str, files: dict, ids: list[str] | tuple = ()) -> dict[str, str]:
    """切る段の PR で見るチケット（道 → ID）：この版の束の並びのチケット全部（ids）と、この PR で新しく足したチケット。前からある別の版のチケット（親の直しなど）は見ない（⑧ が使う）"""
    t = g["tickets"]
    want = {t["dir"].rstrip("/") + "/" + t["file"].format(id=x): x for x in ids}
    for f, new in files.items():
        k = ticket_id(g, f) if f.rpartition("/")[0] == t["dir"].rstrip("/") else None
        if k and new[0] != "000000" and show(root, base, f) is None:
            want.setdefault(f, k)
    return want


def template_problems(root: pathlib.Path, g: dict, base: str, head: str, v: str, want: dict[str, str]) -> list[str]:
    """⑧ 切る段の PR で足したか変えたチケットの md に、チケットの型（R-336・template_rules）を当てる（案1：cut-review を飛ばしても型の赤で合わせられない）。
    template_from が無い・前より後ろにずらした（gate.json の履歴）は赤。それより前の版の PR は型を見ない。検査は cut-review --check と同じ関数（template_rules.check。gate.py の表の検査は tf-gate から呼ばない：表は 1 つ・test_g5）"""
    import types  # noqa: PLC0415
    import template_rules  # noqa: PLC0415  台では合わせる先のスキルの写し（.github/ci/tf）から読む
    t = g["tickets"]
    seen = template_rules.floor(root, base, CONFIG, lambda s: ((json.loads(s or "null") or {}).get("tickets") or {}).get("template_from") or "")
    probs = [f"⑧ {x}" for x in template_rules.floor_problems(str(t.get("template_from") or ""), seen, CONFIG)]
    if not t.get("template_from"):
        return probs if probs or g.get("template_off") else [f"⑧ {CONFIG} に template_from が無い（チケットの型の検査を外せない・R-336。管理者が setup.py gate の物を入れ直す）"]
    c = types.SimpleNamespace(cfg={"tickets": t, "changes_ignore": g.get("changes_ignore") or []})
    for f, tid in sorted(want.items()):
        md = show(root, head, f)
        if md is None:
            probs.append(f"⑧ {f} が head に読めない")
            continue
        tk = parse_ticket(md, tid, {"tickets": t})
        try:
            got = template_rules.check(c, tid, md, tk, f"r/{v}", lambda x: show(root, head, x))
        except FlowError as e:
            got = [str(e)]
        probs += [f"⑧ {tid} のチケットの型（R-336）：{x}" for x in got]
    return probs


def cut_ctx(root: pathlib.Path, base: str):
    """合わせる先の木の設定（ticket-flow.yaml・PR では変えられない守りのファイル）で作る、切る段の検査の読み用の入れ物（root と cfg だけ・状態は持たない）"""
    from common import DEFAULTS, Ctx, _merge, _yaml  # noqa: PLC0415
    text = show(root, base, "ticket-flow.yaml")
    if text is None:
        raise FlowError(f"合わせる先 {base[:12]} に ticket-flow.yaml が無い（⑨ が切る段の検査の設定を読めない）")
    c = Ctx.__new__(Ctx)
    c.root, c.cfg = root, _merge(DEFAULTS, _yaml(text))
    return c


def cut_reader(root: pathlib.Path, base: str, repo: str, v: str):
    """⑨ が読む物：切る段の検査の PR（cutcheck/<版か係> → c/<版>）の回の結果を、チケットごとに新しい順で返す口。回の一覧は workflow cutcheck.yml の物だけを 1 回読む（tf-gate の回で埋もれない）"""
    import cutstage  # noqa: PLC0415
    c, box, memo = cut_ctx(root, base), [], {}

    def read(tid: str):
        if not box:
            got = _api(f"repos/{repo}/actions/workflows/cutcheck.yml/runs?event=pull_request&per_page=100", many=False).get("workflow_runs") or []
            box.append(cutstage.lane_runs(c, got, v)[0])
        return (text for text, _run, _art in cutstage.run_texts(c, repo, box[0], tid, memo))
    return read


def proof_problems(root: pathlib.Path, g: dict, base: str, head: str, v: str, want: dict[str, str], read) -> list[str]:
    """⑨ 切る段の PR の束の並びのチケット（作る物の全部。束に入っていないチケットは作れない＝束に入る時に求める）の 1 本ずつに、切る段の検査（flow.py cut-review --check：型・行・重い検査・枝ごとの検査の全部）の緑の結果が在るか（R-338）。
    cut-review を飛ばして切る段の PR を出しても、型のほかの検査の赤を残しても、必須の確かめ tf-gate が赤になる（置き場のルールを足さない：必須なのは tf-gate だけ）。
    使う結果は、検査の PR の 1 回目の回・合わせる先と同じスキルの写しで流した物（スキル <印>）・チケットの md と試験と carry: の中身（印 <ID> {…}）がこの PR の head と同じ物のうち一番新しい 1 つ。
    検査そのものは流し直さない（DB の要る重い検査は検査の PR の回が準備つきで流した物を使う・R-225 と同じ読み方。gate.py の表の検査は tf-gate から呼ばない・test_g5）"""
    import cutcheck  # noqa: PLC0415
    import cutstage  # noqa: PLC0415
    import gate  # noqa: PLC0415
    if not want:
        return []
    if read is None:
        return ["⑨ 切る段の検査の回の結果を読めていない（GitHub の事実が無い）"]
    c = cut_ctx(root, base)
    mine, probs = f"スキル {cutstage.skill_mark(c)}", []
    again = (f"flow.py cut-review <ID> --cut c/{v} --check を流して緑にし、切る段の PR を出し直す（bundle.py plan {v} --write。中身が同じなら setup.py regate <PR の番号>）")
    for f, tid in sorted(want.items()):
        seen, text, drift = 0, None, cutcheck.search_drift(c, tid, head)   # この PR の head の木で数え直した件数のずれ（R-352）
        for got in read(tid):
            seen += 1
            m = re.search(rf"^印 {re.escape(tid)} (\{{.*\}})$", got, re.M)
            if re.search(rf"^{mine}$", got, re.M) and m and (bl := json.loads(m.group(1))).get(cutcheck.DRIFT) == drift and same_blobs(root, g, head, f, bl):
                text = got
                break
        if text is None and drift and seen:
            probs.append(f"⑨ {tid}：切る段の検査の緑の後に、ほかのチケットが入って ```search の件数が合わなくなった（チケットが同じでも前の緑は使わない・R-352）。件数を数え直して直し、{again}")
            continue
        if text is None:
            probs.append(f"⑨ {tid}：切る段の検査の緑が無い（" + (f"結果 {seen} 個はどれも、この PR のチケット・試験の中身か今のスキルの写しで流した物でない" if seen
                         else "検査の PR の回に結果が無い：cut-review を飛ばした切る段の PR は合わせない") + f"・R-338）。{again}")
            continue
        if not re.search(rf"^OK  {re.escape(tid)}$", text, re.M):
            probs.append(f"⑨ {tid}：切る段の検査が赤（R-338）。赤を全部直して {again}\n{cutstage.red_text(text, tid)}".rstrip())
            continue
        m = re.search(rf"^結果 {re.escape(tid)} (\{{.*\}})$", text, re.M)
        lack = gate.heavy_missing(c, json.loads(m.group(1))) if m else ["関門の結果"]
        if lack:
            probs.append(f"⑨ {tid}：切る段の検査の結果に {', '.join(lack)} が無い（重い検査を流していない台の結果は使わない・R-338）。台の設定を合わせて {again}")
    return probs


def same_blobs(root: pathlib.Path, g: dict, head: str, md: str, blobs: dict) -> bool:
    """検査の回が見た物（印：道 → blob）が、この PR の head の物と同じか。チケットの md は必ず同じ。ほかの物（試験・carry:）は head に在れば同じ中身・head に無いのは持ち主の付かない物（実装＝束の PR で入る）だけ"""
    at = tree(root, head)
    if not isinstance(blobs, dict) or md not in blobs:
        return False
    return all(at[f][1] == b if f in at else (f != md and not frozen(g, f)) for f, b in blobs.items() if not f.startswith("/"))   # /search は道でない（件数のずれ・proof_problems が照らす）


def tree_problems(root: pathlib.Path, base: str, head: str, tested: str) -> list[str]:
    """④ CI が流した木が、合わせる先の木に変えたファイルだけを重ねた物と同じか（PR の木をそのまま流さない・最新の上に載っているか）"""
    want = tree(root, base)
    for f, new in changed(root, base, head).items():
        if new[0] == "000000":
            want.pop(f, None)
        else:
            want[f] = new
    return [] if tested and tree(root, tested) == want else [f"④ CI が流した木（{tested[:12]}）が、合わせる先の木＋この PR で変えたファイルと違う（合わせる先の最新の上に載せ直す）"]


def _has_id(name: str, rid: str) -> bool:
    """名前が行 ID を語として含む（K1-API-01 は K1-API-010 に当てない）"""
    return re.search(rf"(?<![0-9A-Za-z]){re.escape(rid)}(?![0-9A-Za-z])", name) is not None


def judge(junit_dir: pathlib.Path, rows: list[str], free: bool = False) -> tuple[dict, list[str], list[str]]:
    """JUnit の記録だけで行ごとに判定する。行 ID を名前に含む testcase が 1 つも無い行は「流れていない」。skip・再実行で通った物（flaky・rerun）も赤。行が 0 本なら赤。3 つ目は、どの行にも当たらない落ちた testcase（行の外の赤・赤は全部まとめて返すため）"""
    if not rows and not free:   # free：行を持たない追いつきの PR（落ちた testcase が 1 つでもあれば赤・R-364）
        raise FlowError("束か版のチケットに判定する行が 1 つも無い（行の無い PR は緑にしない）")
    cases = WHY.clear() or SEEN.update(suites=set(), rows={}) or []
    for f in pathlib.Path(junit_dir).rglob("*.xml"):
        try:
            root = ET.parse(f).getroot()
        except ET.ParseError as e:
            raise FlowError(f"JUnit の記録 {f.name} が読めない：{e}")
        for tc in root.iter("testcase"):
            cases.append((f"{tc.get('classname', '')} {tc.get('name', '')}", next((ch.tag for ch in tc if ch.tag in BAD_CASE), None))) or WHY.update({cases[-1][0].strip(): (ch.get("message") or ch.text or "").strip()[:300] for ch in tc if ch.tag in BAD_CASE[:2]}) or SEEN["suites"].add(tc.get("classname") or "")
    if not cases:
        raise FlowError("JUnit の記録に testcase が 1 つも無い（取り寄せに失敗したか、workflow が記録を出していない）")
    out, probs = {}, []
    for r in rows:   # 行 ID は試験の名前に入れる。名前に - を使えない言語（Python など）は _ で書くので、どちらでも当てる
        hit = [bad for name, bad in cases if _has_id(name, r) or _has_id(name, r.replace("-", "_"))]
        out[r] = "missing" if not hit else next((b for b in hit if b), "pass")
        if out[r] != "pass":
            probs.append(f"{r}：{'流れていない' if out[r] == 'missing' else out[r]}")
    outside = [f"{name.strip()}：{bad}" for name, bad in cases if bad and bad != "skipped"
               and not any(_has_id(name, r) or _has_id(name, r.replace("-", "_")) for r in rows)]
    return SEEN["rows"].update(out) or out, probs, outside


def _api(path: str, many: bool = True):
    """GitHub の API を読む（gate が自分で読む・ルールの組の効き方に頼らない）。読めなければ赤"""
    r = subprocess.run(["gh", "api", *(["--paginate", "--slurp"] if many else []), path], capture_output=True, text=True)
    if r.returncode != 0:
        raise FlowError(f"GitHub の {path} が読めない：{r.stderr.strip()[:200]}")
    got = json.loads(r.stdout or ("[]" if many else "{}"))
    return [x for page in got for x in page] if many else got


def owner_facts(repo: str, approvers: list[str]) -> dict:
    """コード所有者の読み：GitHub が CODEOWNERS で読めなかった行（codeowners/errors）と、持ち主（approvers）ごとの置き場の権限（admin・write・read・none）"""
    errs = _api(f"repos/{repo}/codeowners/errors", many=False).get("errors") or []
    return {"codeowners": [f"{e.get('line')}行 {str(e.get('message', ''))[:80]}" for e in errs],
            "owners": {x: str(_api(f"repos/{repo}/collaborators/{x}/permission", many=False).get("permission") or "") for x in approvers}}


def owner_problems(fx: dict) -> list[str]:
    """⑥ の赤（tf-gate と毎回の照らしの両方がこれを使う）。読めない行・書けない持ち主・持ち主 0 人は、コード所有者の承認が黙って要らなくなる形"""
    probs = [f"⑥ CODEOWNERS に GitHub が読めない行がある（その行の持ち主の承認が要らなくなる）：{e}" for e in fx["codeowners"]]
    probs += [f"⑥ 持ち主 {x} が置き場に書けない（{r or '読めない'}・GitHub はその持ち主の承認を求めない）" for x, r in fx["owners"].items() if r not in ("admin", "write")]
    return probs + ([] if fx["owners"] else ["⑥ 持ち主（設定 approvers）が無い"])


def facts(repo: str, number: str, head: str, base_ref: str, approvers: list[str], mainline: str = "") -> dict:
    """tf-gate が読む GitHub の事実：同じ head に開いた PR の番号・合わせる先に入った束・PR の head が別の置き場（fork）か・コード所有者の読み・（追いつきの PR だけ）GitHub の本線の先頭"""
    tip = {"mainline": ((_api(f"repos/{repo}/branches/{mainline}", many=False).get("commit") or {}).get("sha") or "")} if mainline else {}
    merged = [p["head"]["ref"][2:] for p in _api(f"repos/{repo}/pulls?state=closed&base={base_ref}&per_page=100") if p.get("merged_at")]
    prs = sorted(p.get("number") for p in _api(f"repos/{repo}/commits/{head}/pulls") if p.get("state") == "open" and ((p.get("head") or {}).get("sha") or head) == head)   # 先頭がこのコミットの PR だけ（重ねた束は含むだけ・R-364）
    me, run = _api(f"repos/{repo}/pulls/{number}", many=False), os.environ.get("GITHUB_RUN_ID", "")
    jobs = _api(f"repos/{repo}/actions/runs/{run}/jobs?per_page=100", many=False).get("jobs") or [] if run.isdigit() else []
    return {"prs": prs, "merged": merged, "fork": ((me.get("head") or {}).get("repo") or {}).get("full_name") != repo, "title": me.get("title") or "",
            "jobs": jobs, **owner_facts(repo, approvers), **tip}


def inherited(repo: str, root: pathlib.Path, head: str, tested: str) -> str:
    """① 版の PR：r/<版> の先頭を作った PR の tf-gate の回が緑で、試験を流した木（記録 verdict.json の tree）が今の木と同じなら、その回の番号（その回の記録を引き継ぎ、全部の CI を同じ木で 2 回流さない・R-330）。無いか読めなければ空（流す）"""
    tree = git(root, "rev-parse", f"{tested}^{{tree}}") if tested else ""
    try:
        for p in [p for p in _api(f"repos/{repo}/commits/{head}/pulls") if tree and p.get("merge_commit_sha") == head]:
            runs = _api(f"repos/{repo}/actions/runs?event=pull_request&head_sha={p['head']['sha']}&per_page=100", many=False).get("workflow_runs") or []
            for run in sorted((r for r in runs if r.get("name") == "tf-gate" and r.get("conclusion") == "success"), key=lambda r: -r["id"])[:1]:
                for art in [x for x in _api(f"repos/{repo}/actions/runs/{run['id']}/artifacts?per_page=100", many=False).get("artifacts") or [] if x.get("name") == "tf-gate" and not x.get("expired")]:
                    v = json.loads(zipfile.ZipFile(io.BytesIO(subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{art['id']}/zip"], capture_output=True).stdout)).read("verdict.json"))
                    if v.get("ok") and v.get("tree") == tree:
                        return str(run["id"])
    except (FlowError, zipfile.BadZipFile, KeyError, ValueError):
        return ""                                       # 読めなければ引き継がない（流す）
    return ""


def time_problems(g: dict, fx: dict | None) -> list[str]:
    """② 全部の CI の壁の時間と組ごとの時間の上限（設定 ci.max_minutes 既定 10・ci.max_job_minutes 既定 6）。超えた組は、組の名と前の回の時間から出した割り数を出す（R-331）"""
    from datetime import datetime, timezone  # noqa: PLC0415
    at = lambda x: datetime.fromisoformat(x.replace("Z", "+00:00"))  # noqa: E731
    jobs, (wall_max, job_max) = [j for j in (fx or {}).get("jobs") or [] if j.get("started_at")], g.get("max_minutes") or (10, 6)
    mins = {j["name"]: (at(j["completed_at"]) - at(j["started_at"])).total_seconds() / 60 for j in jobs if j.get("completed_at")}
    fam: dict[str, list[float]] = {}
    for n, m in mins.items():
        fam.setdefault(re.sub(r"[\s(_/-]*\d+(?:/\d+)?\)?$", "", n), []).append(m)
    wall = (datetime.now(timezone.utc) - min(at(j["started_at"]) for j in jobs)).total_seconds() / 60 if jobs else 0
    out = [f"② 全部の CI の壁の時間 {wall:.1f} 分が上限 {wall_max:g} 分（設定 ci.max_minutes）を超えた（長い組："
           + "・".join(f"{n} {m:.1f} 分" for n, m in sorted(mins.items(), key=lambda x: -x[1])[:4]) + "）。待たなくてよい組は needs で待たせない"] if wall > wall_max else []
    return out + [f"② 組 {f}（{len(ms)} 台・最長 {max(ms):.1f} 分）が組の上限 {job_max:g} 分（設定 ci.max_job_minutes）を超えた。割り方を増やす："
                  f"{-(-len(ms) * max(ms) // job_max):.0f} 台以上（この回の時間から・割り振りは assets/ci/split_by_time.py）" for f, ms in fam.items() if max(ms) > job_max]


def fact_problems(info: dict, fx: dict | None) -> list[str]:
    """⑤ の赤。事実が無ければ赤。回の流し直しは check が attempt で赤にする（揺れで緑を引けない）"""
    if fx is None:
        return ["⑤ GitHub の事実（同じ head の PR・入った束・head の置き場）を読めていない"]
    probs = [f"⑤ 同じ head に開いた PR が {len(fx['prs'])} 本ある（#{', #'.join(map(str, fx['prs']))}・必須の確かめの結果が PR ごとに分かれない。"
             "1 本にする：ほかは管理者が閉じる）"] if len(fx["prs"]) != 1 else []
    probs += ["⑤ PR の head が別の置き場（fork）にある（head の木の守り・push のルールが効かない）"] if fx["fork"] else []
    probs += [f"⑤ 束 {info['bundle']} は r/{info['version']} に入っている（入った束の名前で出し直さない）"] if info["kind"] == "bundle" and info["bundle"] in fx["merged"] else []
    miss = [d for d in info["deps"] if d not in fx["merged"]]
    return probs + owner_problems(fx) + ([f"⑤ 前の束 {', '.join(miss)} が r/{info['version']} にまだ入っていない（順を飛ばさない）"] if miss else [])


def catchup_problems(root: pathlib.Path, base: str, head: str, fx: dict | None) -> list[str]:
    """⑦ 追いつきの PR（tf-sync/<版> → r/<版>）：head の親がちょうど 2 つ（合わせる先の先頭 base と GitHub の本線の先頭）で、木が 2 つを merge_tree で合わせた木と同じ（catchup が作った形だけ・手で作った物は赤）"""
    tip = (fx or {}).get("mainline") or ""
    if not tip:
        return ["⑦ GitHub の本線の先頭を読めていない（追いつきの PR は head の親と木を本線の先頭と照らす）"]
    redo = "（手で作らない・bundle.py catchup で作り直す）"
    try:
        parents = git(root, "rev-list", "--parents", "-n1", head).split()[1:]
        if len(parents) != 2 or set(parents) != {base, tip}:
            return [f"⑦ 追いつきの PR の head（{head[:12]}）の親 {[p[:12] for p in parents]} が、合わせる先の先頭（{base[:12]}）と " f"GitHub の本線の先頭（{tip[:12]}）のちょうど 2 つでない{redo}"]
        want, clash = merge_tree(root, base, tip)
        got = git(root, "rev-parse", f"{head}^{{tree}}").strip()
    except FlowError as e:
        return [f"⑦ 追いつきの PR の head（{head[:12]}）の親と木を読めない：{e}"]
    if clash:
        return [f"⑦ 合わせる先と本線がぶつかる（{', '.join(clash[:5])}）。追いつきは手で解かない"]
    return [] if got == want else [f"⑦ 追いつきの PR の head（{head[:12]}）の木が、合わせる先と本線の先頭を合わせた木と違う（ほかの物を混ぜない）{redo}"]


def check(root: pathlib.Path, g: dict, base: str, head: str, base_ref: str, head_ref: str, junit: pathlib.Path, tested: str,
          prepare_result: str = "success", test_result: str = "success", fx: dict | None = None, attempt: str = "1") -> dict:
    """① 〜 ⑤ と ⑦（追いつき）を全部見て、赤を全部まとめて返す（{"ok", "kind", "scope", "reds"（チケット → 行の赤）, "outside", "steps"}）。承認は見ない（GitHub）。集計：前の組（prepare・test）が全部 success（試験を流さない種類 NO_TEST は test が skipped）でなければ赤。回の流し直し（attempt が 1 でない・分からない）は赤：必須の確かめは同じ名前の一番新しい回だけを見るので、流し直しの緑で前の赤を消させない"""
    res = SEEN.update(suites=set(), rows={}) or {"ok": False, "kind": "", "scope": [], "reds": {}, "outside": [], "steps": []}
    if attempt != "1":
        res["steps"].append(f"回の流し直し（attempt {attempt or '?'}）は赤。必須の確かめは同じ名前の一番新しい回だけを見るので、" "流し直しの緑で前の赤を消させない。流し直しは新しいコミットで（新しい回）")
    try:
        res["kind"] = kind = target(g, base_ref, head_ref)[0]
        res["scope"], info = scope_problems(root, g, base, head, base_ref, head_ref)
        res["scope"] += fact_problems(info, fx) + __import__("approvals").problems(root, g, info, base, head, fx) + (catchup_problems(root, base, head, fx) if kind == "catchup" else []) + __import__("gatemore").problems(root, g, info, base, head, fx)
        if kind == "cut":
            t = g["tickets"]   # ⑨ が緑を求めるのは束の並びのチケット（作る物）。依存・親のチケットの文（読むだけの写し）は束に入る時に求める
            res["scope"] += proof_problems(root, g, base, head, info["version"], {f"{t['dir'].rstrip('/')}/{t['file'].format(id=x)}": x for x in info["ids"]},
                                           (fx or {}).get("cutcheck"))
        inh = (fx or {}).get("inherit") or ""
        want_test = "success" if runs_ci(info) and not inh else "skipped"
        res["scope"] += [f"① 全部の CI を同じ木で 2 回流した（r/{info['version']} の先頭を作った PR の回 {inh} が同じ木で緑。版の PR は流さずその記録を引き継ぐ・R-330）"] if inh and test_result != "skipped" else []
        res["scope"] += time_problems(g, fx) if runs_ci(info) and not inh else []
        res["scope"] += [f"⑤ 本線の直しの PR の件名 {fx['title'][:60]!r} が設定 commit.pattern の形でない（頭に直すチケットの番号か版・束の印。"
                         "持ち主が画面で合わせても件名は本線に残る・R-332）"] if kind == "fix" and fx and g.get("title_rx") and not re.search(g["title_rx"], fx["title"]) else []
        res.update({"tree": git(root, "rev-parse", f"{tested}^{{tree}}")} if runs_ci(info) and tested else {})
        res["steps"] += [f"組 {n} が {r}（{w} でなければ赤）" for n, r, w in (("prepare", prepare_result, "success"), ("test", test_result, want_test)) if r != w]
        if runs_ci(info):
            res["scope"] += tree_problems(root, base, head, tested)
            mds = {} if kind == "cut" else info["mds"]   # 切る段はチケットの行を求めない（実装は束の PR で入る）。生成器の行だけ（R-320）
            res["scope"] += [f"③ チケット {t} に判定する行が無い（行の無いチケットを束で緑にしない）" for t in mds if not mds[t]["rows"]]
            regen = [f"tf-regen-{n}" for n in info.get("regen") or []]
            rows, _p, res["outside"] = judge(junit, [r for t in mds.values() for r in t["rows"]] + regen, kind == "catchup")
            res["scope"] += __import__("gatemore").after(g, info, fx, SEEN["suites"])
            res["reds"] = {tid: bad for tid, t in [*mds.items(), ("生成物", {"rows": regen})]
                           if (bad := [f"{r}：{'流れていない' if rows[r] == 'missing' else rows[r]}" for r in t["rows"] if rows[r] != "pass"])}
    except FlowError as e:
        res["steps"].append(str(e))
    res["ok"], res["why"], res["suites"], res["rows"] = not any(res[k] for k in ("scope", "reds", "outside", "steps")), dict(WHY), sorted(SEEN["suites"]), dict(SEEN["rows"])
    return res


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("cmd", choices=["scope", "check"])
    for k in ("--base", "--head", "--base-ref", "--head-ref"):
        ap.add_argument(k, required=True)
    for k, d in (("--root", "."), ("--junit", "junit"), ("--tested", ""), ("--prepare-result", "success"), ("--test-result", "success"),
                 ("--repo", ""), ("--pr", ""), ("--out", ""), ("--attempt", os.environ.get("GITHUB_RUN_ATTEMPT", ""))):
        ap.add_argument(k, default=d)
    a = ap.parse_args()
    root = pathlib.Path(a.root).resolve()
    try:
        g = json.loads(show(root, a.base, CONFIG) or "null") or {}
        if not g:
            raise FlowError(f"合わせる先 {a.base[:12]} に {CONFIG} が無い（管理者が setup.py gate の物を入れる）")
        kind, v, _b = target(g, a.base_ref, a.head_ref)  # 枝の名前の字を確かめてから API の道に使う
        inh = inherited(a.repo, root, a.head, a.tested) if a.repo and kind == "full" else ""
        if a.cmd == "scope":   # 標準出力は GITHUB_OUTPUT に足す物だけ（赤の文を混ぜない・tf-redesign 39）
            info = demand(root, g, a.base, a.head, a.base_ref, a.head_ref)
            sys.stdout.write(output_lines({"run": "true" if runs_ci(info) and not inh else "false", "inherit": inh,
                                           "fields": json.dumps(fields_of(g, info, a.base), ensure_ascii=False)}))
            return 0
        fx = facts(a.repo, a.pr, a.head, a.base_ref, g["approvers"], g["mainline"] if kind == "catchup" else "") if a.repo and a.pr.isdigit() else None
        if fx is not None:
            fx = {**fx, "inherit": inh, **({"reviews": _api(f"repos/{a.repo}/pulls/{a.pr}/reviews")} if g.get("approvals") == "two" else {}), **({"cutcheck": cut_reader(root, a.base, a.repo, v)} if kind == "cut" else {}), **__import__("gatemore").facts(a.repo, g, kind, v)}
        res = check(root, g, a.base, a.head, a.base_ref, a.head_ref, pathlib.Path(a.junit), a.tested, a.prepare_result, a.test_result, fx, a.attempt)
    except FlowError as e:
        if a.cmd == "scope":
            return red_out([str(e)])
        res = {"ok": False, "kind": "", "scope": [], "reds": {}, "outside": [], "steps": [str(e)]}
    if a.out:
        pathlib.Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        pathlib.Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    reds = [*res.get("scope", []), *(f"{t}：{r}" for t, rs in res.get("reds", {}).items() for r in rs), *res.get("outside", []), *res.get("steps", [])]
    for x in reds:
        print(f"赤 — {x}")
    print("緑：合わせてよい" if res["ok"] else "赤：合わせない")
    summary(reds, res["ok"])
    return 0 if res["ok"] else 1


def output_lines(d: dict[str, str]) -> str:
    """GITHUB_OUTPUT に足す形：1 行の値は `名前=値`、改行を含む値は `名前<<区切り` … `区切り`（区切りは値に無い字）。名前は字を確かめる"""
    out = []
    for k, v in d.items():
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]*", k):
            raise FlowError(f"GITHUB_OUTPUT の名前 {k!r} が使えない")
        if "\n" not in v and "\r" not in v:
            out.append(f"{k}={v}\n")
            continue
        delim = "tf_eof_" + os.urandom(8).hex()
        while delim in v:
            delim = "tf_eof_" + os.urandom(8).hex()
        out.append(f"{k}<<{delim}\n{v}\n{delim}\n")
    return "".join(out)


def summary(reds: list[str], ok: bool) -> None:
    """job の要約（GITHUB_STEP_SUMMARY）に結果と赤の訳を書く（回の頁で読める）。台の外では書かない"""
    p = os.environ.get("GITHUB_STEP_SUMMARY")
    if p:
        with open(p, "a", encoding="utf-8") as f:
            f.write(("### tf-gate：緑（合わせてよい）\n" if ok else "### tf-gate：赤（合わせない）\n") + "".join(f"- {x}\n" for x in reds))


def red_out(reds: list[str]) -> int:
    """scope の赤：標準出力（GITHUB_OUTPUT）には何も書かず、訳は標準エラーと job の要約へ。終わり方 1（組が落ちる）"""
    for x in reds:
        print(f"赤 — {x}", file=sys.stderr)
    summary(reds, False)
    return 1


if __name__ == "__main__":
    os.environ.setdefault("GH_PROMPT_DISABLED", "1")
    sys.exit(main())
