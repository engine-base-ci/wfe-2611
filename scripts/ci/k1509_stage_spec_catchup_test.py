#!/usr/bin/env python3
"""K-1509：段 v1.0.4 の全部の CI の前に、段の枝 i/v1.0.4 の設計図（チケットの md・決定ログ・API の本体 01_チケット.md）を
切る段 c/v1.0.4 の今の版にそろえ、要件一覧と spec-sync の記録を作り直す（範囲の回 47369269539 の spec の赤）。
  CI-001 木と切る段の枝の差（`git diff --name-only <c/v1.0.4> -- 11_tickets 01_hearing/決定ログ_進行中.md 08_api/phase1/01_チケット.md`
         から build_index.py の生成物 3 つを除いた物）が 0 件。一覧は決まった字で持たない（c が進むたびに古くなるため・チケットの手順 1 と同じ命令）
  CI-002 API の本体 08_api/phase1/01_チケット.md に、G74 の本体への直の足し 5 行（K-1423 の優先度の段の口 4 行・K-1488 の作るの行）が無く、
         分かれ目の字の作るの行が在る（squash が「分かれ目の版に戻した物」を落とすと、ここで赤になる）
  CI-003 spec-sync の直近の記録（.qa/spec-sync/*/result.json の並びの最後）が PASS で、決定ログの印が木の版とも切る段の枝の版とも同じ
  CI-004 CI-001〜003 の見分け（使い捨ての木と作った字）：本体の 5 行と作るの行の在りなし・記録の並びの最後・印の違いを拾い、同じ物は拾わない
切る段の版の中身は写さない：比べる相手は git の枝 c/v1.0.4（手元の枝か origin/c/v1.0.4）。枝の在りかと blob の比べは K-1502 の試験の関数を使う。
寿命：段 v1.0.4 の締めのための物。台に c/v1.0.4 が無いと CI-001・CI-003 は LookupError で赤。次の版の段（c/v1.0.5）の初めに、
K-1502・K-1506 の試験と一緒に PM が切る直しのチケットでこの試験と結線（g65.d・ci_scope.d の K-1509）を外す。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import glob
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
from k1502_stage_cut_sync_test import CUT, cut_ref, git  # noqa: E402

LOG = "01_hearing/決定ログ_進行中.md"
BODY = "08_api/phase1/01_チケット.md"
# 置く物の在りか（チケットの手順 1 の L と同じ）と、置かずに build_index.py で作る生成物（c の版は切る段で作り直さず古い）
PATHS = ["11_tickets", LOG, BODY]
GENERATED = ("11_tickets/README.md", "11_tickets/tickets.csv", "11_tickets/tickets.json")
# G74（body_append_gate）が範囲の回 47369269539 で本体への直の足しと出した 5 行の字（中身は断片 01_チケット.d/K-1423.md・K-437.md に在る）
GONE = [
    "| `POST /ticket_priorities` |",
    "| `PATCH /ticket_priorities/:id` |",
    "| `DELETE /ticket_priorities/:id?move_to=<uuid>` |",
    "| `POST /ticket_priorities/order` |",
    "E-CONF-040・無い段は 404 E-PAGE-001・K-1488",
]
# 分かれ目 ad73716a97 の字の作るの行（K-1488 の行をこの字に戻す）
KEEP = "| 作る（画面で・下書き）・スマホの作る・はじめての見本 | 作る | `POST /tickets` | A99・A98 |"
RECORDS = pathlib.Path(".qa") / "spec-sync"
STAMP_KEY = "sources_sha256"


def stage_drift(root: pathlib.Path, ref: str, base: str | None = None,
                paths: list[str] = PATHS, generated: tuple[str, ...] = GENERATED) -> list[str]:
    """base（無ければ木の中身）と切る段の枝 ref の差のファイル（片方にだけ在るも出る）から生成物を除いた物。空ならそろっている。
    チケットの手順 1 の `git diff --name-only i/v1.0.4 c/v1.0.4 -- …` と同じ命令（git が失敗すれば CalledProcessError）"""
    out = git(root, "diff", "--name-only", "-z", *([base] if base else []), ref, "--", *paths)
    return sorted(f for f in out.split("\0") if f and f not in generated)


def body_hits(text: str) -> list[str]:
    """本体の字に残る G74 の行と、無くなった分かれ目の作るの行。空ならそろっている"""
    return [s for s in GONE if s in text] + ([] if KEEP in text else [f"無い: {KEEP}"])


def latest_record(root: pathlib.Path) -> pathlib.Path:
    """spec-sync の直近の記録（spec_sync_record.py check と同じ：result.json の在る名前の並びの最後）。無ければ LookupError"""
    runs = sorted(glob.glob(str(root / RECORDS / "*" / "result.json")))
    if not runs:
        raise LookupError(f"spec-sync の記録（{RECORDS}/<名前>/result.json）が 1 つも無い")
    return pathlib.Path(runs[-1])


def sha_text(data: bytes) -> str:
    """spec_sync_record.py の file_sha256 と同じ印（改行は \\n にそろえる）"""
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def blob_sha(root: pathlib.Path, ref: str, path: str) -> str:
    """枝 ref の path の中身の印。無ければ CalledProcessError（比べずに緑にしない）"""
    data = subprocess.run(["git", "show", f"{ref}:{path}"], cwd=root, capture_output=True, check=True).stdout
    return sha_text(data)


def stamp_problems(record: pathlib.Path, path: str, want: dict[str, str]) -> list[str]:
    """記録が PASS でない・path の印が want のどれかと違う、を出す。空ならそろっている"""
    rec = json.loads(record.read_text(encoding="utf-8"))
    out = [] if str(rec.get("status", "")).startswith("PASS") else [f"PASS でない: {str(rec.get('status', ''))[:60]}"]
    got = (rec.get(STAMP_KEY) or {}).get(path)
    out += [f"{name} の印と違う（記録 {str(got)[:12]}・{name} {sha[:12]}）" for name, sha in want.items() if got != sha]
    return out


class StageSpecCatchupTest(unittest.TestCase):
    def test_K1509_CI_001_files_match_cut(self) -> None:
        """K1509-CI-001 木と切る段の枝の差（11_tickets・決定ログ・本体。生成物 3 つを除く）が 0 件"""
        for f in (LOG, BODY, *GENERATED):   # 在りかの字が違って空の差になり、比べずに緑にならないように
            self.assertTrue((ROOT / f).is_file(), f"{f} が木に無い")
        self.assertEqual(stage_drift(ROOT, cut_ref(ROOT)), [], "切る段で直した設計図が段の枝で古い版のまま（手順 1・2 の命令で置き直す）")

    def test_K1509_CI_002_body_back_to_fork(self) -> None:
        """K1509-CI-002 本体 01_チケット.md に G74 の 5 行が無く、分かれ目の字の作るの行が在る"""
        text = (ROOT / BODY).read_text(encoding="utf-8")
        self.assertEqual(body_hits(text), [], "本体への直の足しが段の枝に残る（squash が戻しを運ばなかった）")

    def test_K1509_CI_003_spec_sync_record_fresh(self) -> None:
        """K1509-CI-003 直近の spec-sync の記録が PASS で、決定ログの印が木の版・切る段の枝の版と同じ"""
        want = {"木": sha_text((ROOT / LOG).read_bytes()), CUT: blob_sha(ROOT, cut_ref(ROOT), LOG)}
        self.assertEqual(stamp_problems(latest_record(ROOT), LOG, want), [], "spec-sync の記録が決定ログを合わせる前の物")

    def test_K1509_CI_004_checks_on_throwaway(self) -> None:
        """K1509-CI-004 使い捨ての木と作った字：本体の行・記録の並び・印の違いだけを拾う"""
        old = "\n".join([*GONE[:4], "| 作る（画面で・下書き）・スマホの作る・はじめての見本 | 作る（状態を選べる） | `POST /tickets`（"
                         + GONE[4] + "） | A99・A98 |"])
        self.assertEqual(len(body_hits(old)), 6)
        self.assertEqual(body_hits("前\n" + KEEP + "\n後"), [])
        self.assertEqual(body_hits(GONE[0] + "\n" + KEEP), [GONE[0]])
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            with self.assertRaises(LookupError):
                latest_record(r)
            (r / RECORDS / "KN-50").mkdir(parents=True)
            (r / RECORDS / "KN-50" / "spec-sync-orchestrator.patch").write_text("x", encoding="utf-8")
            for name, sha, status in (("2026-11-30-pm-sync", "old", "PASS（A すべて緑）"),
                                      ("2026-12-05-v104-s2", "new", "PASS（A すべて緑）")):
                (r / RECORDS / name).mkdir(parents=True)
                (r / RECORDS / name / "result.json").write_text(
                    json.dumps({"status": status, STAMP_KEY: {LOG: sha}}), encoding="utf-8")
            last = latest_record(r)
            self.assertEqual(last.parent.name, "2026-12-05-v104-s2")
            self.assertEqual(stamp_problems(last, LOG, {"木": "new", CUT: "new"}), [])
            self.assertEqual(len(stamp_problems(last, LOG, {"木": "new", CUT: "newer"})), 1)
            older = r / RECORDS / "2026-11-30-pm-sync" / "result.json"
            self.assertEqual(len(stamp_problems(older, LOG, {"木": "new", CUT: "new"})), 2)
            older.write_text(json.dumps({"status": "FAIL", STAMP_KEY: {LOG: "new"}}), encoding="utf-8")
            self.assertEqual(len(stamp_problems(older, LOG, {"木": "new"})), 1)
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            git(r, "init", "-q", "-b", "main")
            git(r, "config", "user.email", "t@example.invalid")
            git(r, "config", "user.name", "t")
            (r / "log.md").write_text("D-1\r\n", encoding="utf-8", newline="")
            (r / "t").mkdir()
            for f in ("t/K-1.md", "t/K-9.md", "t/README.md", "other.md"):
                (r / f).write_text("old\n", encoding="utf-8")
            git(r, "add", "-A")
            git(r, "commit", "-qm", "base")
            git(r, "checkout", "-q", "-b", CUT)
            (r / "log.md").write_text("D-1\nD-2\n", encoding="utf-8")
            for f in ("t/K-1.md", "t/K-2.md", "t/README.md", "other.md"):   # c で直した md・c で足した md・生成物・在りかの外
                (r / f).write_text("cut\n", encoding="utf-8")
            git(r, "add", "-A")
            git(r, "commit", "-qm", "cut")
            git(r, "checkout", "-q", "main")
            ref = cut_ref(r)
            self.assertEqual(blob_sha(r, "main", "log.md"), sha_text(b"D-1\n"))
            self.assertNotEqual(blob_sha(r, ref, "log.md"), sha_text((r / "log.md").read_bytes()))
            paths, gen = ["t", "log.md"], ("t/README.md",)
            want = ["log.md", "t/K-1.md", "t/K-2.md"]   # 生成物と在りかの外は出さず、c にだけ在る md は出す・同じ t/K-9.md は出さない
            self.assertEqual(stage_drift(r, ref, paths=paths, generated=gen), want)
            self.assertEqual(stage_drift(r, ref, base="main", paths=paths, generated=gen), want)   # 手順 1 の枝と枝の形
            git(r, "checkout", ref, "--", *want)   # 手順 2 の形（一覧をそのまま置く）
            self.assertEqual(blob_sha(r, ref, "log.md"), sha_text((r / "log.md").read_bytes()))
            self.assertEqual(stage_drift(r, ref, paths=paths, generated=gen), [])
            (r / "t" / "K-9.md").unlink()   # 木にだけ無くなった md も差に出る
            self.assertEqual(stage_drift(r, ref, paths=paths, generated=gen), ["t/K-9.md"])
            with self.assertRaises(subprocess.CalledProcessError):
                stage_drift(r, "refs/heads/no-such", paths=paths, generated=gen)
            with self.assertRaises(subprocess.CalledProcessError):
                blob_sha(r, ref, "no-such.md")


if __name__ == "__main__":
    unittest.main()
