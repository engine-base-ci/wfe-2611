#!/usr/bin/env python3
"""K-1355 の試験：画面を持つかを、人の宣言（canvas_none）ではなく changes: から canvas_field_gate が導く。

  python3 scripts/ci/k1355_canvas_derive_test.py      行 ID は K1355-CG-NNN（11_tickets/K-1355.md の行の表と 1 対 1）

導く決まり（scripts/ci/canvas_field_gate.py）：
  ・当てるのは、取り込み済み（確認中・完了）でなく子を持たないチケットのうち、changes: に画面のコードの置き場
    （apps/web/app|features|components|styles）の道があるものだけ。screens・area では当てない
  ・当てたチケットは「正のモック」＝ 空でない canvas: [<組の id>] か mock: [<状態の id>] を持つ。canvas: [] は正と数えない
  ・canvas_none は読まない（書いてあっても赤も緑も変えない）
  ・mock: と空でない canvas を混ぜると赤（canvas: [] は混ぜたと数えない）
  ・CI のチケットの回（--ticket と --ledger-base-ref）：正の無いチケットの分かれ目との差分に画面のコードがあれば赤
  ・段の全部の CI の回（--leaves "<葉の番号…>" と --ledger-base-ref）：葉ごとに、分かれ目からの合わせでないコミットのうち
    葉の取り込みのコミット（件名が「<葉の番号> merge: 葉の持ち物を段の枝に入れる」か、その後ろに（…）が付く物・ticket-flow の
    merge.py enter_leaf と stagefix.py）だけが変えたファイルから、生成物（ticket-flow.yaml の changes_ignore）を除いて見る。
    正の無い葉が画面のコードを変えていれば赤（取り込み済みの葉も見る）。段の側のコミット（設計図と生成物の「<最初の葉> docs: 段 …」・
    統合の枝への「<最初の葉> merge: 段 …」）は葉の番号を名乗っても数えない
    ・同じ回に、葉の取り込みのコミットが分かれ目から 1 つも無い葉があれば赤（件名の形が変わった・段の枝に入っていないを黙って緑にしない）
    ・統合の枝の回（分かれ目から「<最初の葉> merge: 段 <名> の持ち物を統合の枝に入れる」か「… を統合の枝に入れる（…）」がある・ticket-flow の
    integq.py）は、葉の取り込みが段ごとに 1 つにまとまるので葉ごとの差分と取り込みの数えを見ず、そう知らせて緑（黙って緑にしない）
  ・台帳：当たる台帳のチケットは正が無くても・canvas: [] でも未着手のあいだ緑。空でない canvas を書いたら「台帳から消す」で赤
作りもののチケットは tempfile の中に作る。git には GIT_ で始まる環境の値を除いて渡す。
"""
from __future__ import annotations

import ast
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GATE = HERE / "canvas_field_gate.py"
G65 = HERE / "g65.d" / "K-1355.txt"
WORKFLOW = ROOT / ".github" / "workflows" / "v3-gate.yml"
MOCK_REL = "apps/web/app/(dev)/dev/mock/f1/mocks.tsx"
LEAF_IN = "merge: 葉の持ち物を段の枝に入れる"   # 葉の取り込みの件名（ticket-flow の merge.py enter_leaf）
SCREEN_DIRS = ("apps/web/app/", "apps/web/features/F4/", "apps/web/components/k/", "apps/web/components/ui/",
               "apps/web/components/shell/", "apps/web/styles/")
NOT_SCREEN = ("scripts/ci/x.py", "apps/web/tests/k/x.spec.ts", "apps/web/lib/x.ts", "apps/api/src/x.ts", "04_design/canvas/X.dc.html")


def clean_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update({"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})
    return env


class Fake:
    def __init__(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="k1355-"))
        self.groups({})
        self.write("scripts/ci/canvas_field_ledger.json", json.dumps({"_doc": "試し", "entries": []}))

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def groups(self, owners: dict[str, str]) -> None:
        self.write("04_design/fidelity.json", json.dumps(
            {"_doc": "試し", "groups": [{"id": g, "owner": o, "enrolled": False} for g, o in owners.items()]}))

    def mocks(self, states: list[tuple[str, str]]) -> None:
        body = "".join(f'  {{ id: "{m}", screen: "login", label: "試し", ticket: "{o}" }},\n' for m, o in states)
        self.write(MOCK_REL, '"use client";\nexport const MOCKS: readonly MockEntry[] = [\n' + body + "];\n")

    def ledger(self, tickets: list[str]) -> None:
        self.write("scripts/ci/canvas_field_ledger.json", json.dumps(
            {"_doc": "試し", "entries": [{"ticket": t, "reason": "前からあるチケット"} for t in tickets]}, ensure_ascii=False))

    def ticket(self, tid: str, **head: str | None) -> None:
        """頭の欄は渡した物だけを書く（既定は stage: 未着手・screens: []・area: CI）。None は書かない"""
        fields = {"id": tid, "stage": "未着手", "screens": "[]", "area": "CI", **head}
        text = "---\n" + "".join(f"{k}: {v}\n" for k, v in fields.items() if v is not None) + "---\n\n## 目的\n\n試し\n"
        self.write(f"11_tickets/{tid}.md", text)

    def run(self, *extra: str) -> subprocess.CompletedProcess:
        args = extra or ("--no-base",)
        return subprocess.run([sys.executable, str(GATE), "--root", str(self.root), *args],
                              capture_output=True, text=True, env=clean_env(), cwd=self.root)

    def git(self, *a: str) -> None:
        subprocess.run(["git", *a], cwd=self.root, env=clean_env(), capture_output=True, text=True, check=True)

    def close(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()

    def tearDown(self) -> None:
        self.f.close()

    def red(self, r: subprocess.CompletedProcess, *needles: str) -> None:
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertNotIn("Traceback", r.stderr, r.stderr)
        for n in needles:
            self.assertIn(n, r.stdout, (n, r.stdout))

    def green(self, r: subprocess.CompletedProcess) -> None:
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("canvas_field_gate：OK", r.stdout, r.stdout)


class Derive(Base):
    def test_K1355_CG_001_screen_code_without_positive_is_red(self) -> None:
        """K1355-CG-001 changes に画面のコード（app・features・components/k・ui・shell・styles のどれか 1 つ）があり、canvas も mock も無いと 1。
        出力に番号・当たった道・書き方（canvas: [<組の id>] と mock: [<状態の id>]）が出る"""
        for d in SCREEN_DIRS:
            path = f"{d}x.tsx"
            self.f.ticket("K-9", changes=f"[{path}, scripts/ci/y.py]")
            with self.subTest(path=path):
                self.red(self.f.run(), "K-9", path, "canvas: [<組の id>]", "mock: [<状態の id>]")

    def test_K1355_CG_002_canvas_none_does_not_excuse(self) -> None:
        """K1355-CG-002 同じで canvas: [] と canvas_none: <訳> を書いても 1（訳は読まない）。赤の出力に canvas_none の字が無い（勧めない）"""
        self.f.ticket("K-9", canvas="[]", canvas_none="見た目を変えない（行き先の作りだけ）", changes="[apps/web/components/k/shell.tsx]")
        r = self.f.run()
        self.red(r, "K-9", "apps/web/components/k/shell.tsx", "mock: [<状態の id>]")
        self.assertNotIn("canvas_none", r.stdout)

    def test_K1355_CG_003_no_screen_code_needs_nothing(self) -> None:
        """K1355-CG-003 changes に画面のコードが無い（scripts・apps/web/tests・apps/web/lib・apps/api・04_design だけ）なら、canvas も mock も canvas_none も無くて 0"""
        for path in NOT_SCREEN:
            self.f.ticket("K-9", changes=f"[{path}]")
            with self.subTest(path=path):
                self.green(self.f.run())
        self.f.ticket("K-9", changes=None)
        self.green(self.f.run())

    def test_K1355_CG_004_old_declarations_are_ignored(self) -> None:
        """K1355-CG-004 changes に画面のコードが無いチケットは、前からの形（canvas: [] と canvas_none: <訳>）・canvas: [] だけ（前は「canvas が空」で赤）・
        canvas_none: が空、のどれでも 0（読まない）"""
        for head in ({"canvas": "[]", "canvas_none": "見た目を変えない"}, {"canvas": "[]"}, {"canvas": "[]", "canvas_none": ""}):
            self.f.ticket("K-9", changes="[scripts/ci/x.py]", **head)
            with self.subTest(head=head):
                self.green(self.f.run())

    def test_K1355_CG_005_screens_and_area_do_not_trigger(self) -> None:
        """K1355-CG-005 screens が空でない・area が「画面」で始まる（画面・画面の土台）だけで changes に画面のコードが無いなら、canvas も mock も無くて 0"""
        for head in ({"screens": "[tickets, login]"}, {"area": "画面"}, {"area": "画面の土台"},
                     {"screens": "[tickets]", "area": "画面", "changes": "[apps/api/src/x.ts]"}):
            self.f.ticket("K-9", **head)
            with self.subTest(head=head):
                self.green(self.f.run())

    def test_K1355_CG_006_mock_with_leftover_empty_canvas_is_green(self) -> None:
        """K1355-CG-006 changes に画面のコードがあり mock: [自分の状態] なら 0。canvas: [] と canvas_none が残っていても 0（空の canvas は混ぜたと数えない）"""
        self.f.mocks([("m1", "K-9")])
        self.f.ticket("K-9", mock="[m1]", changes="[apps/web/features/F1/x.tsx]")
        self.green(self.f.run())
        self.f.ticket("K-9", mock="[m1]", canvas="[]", canvas_none="見た目を変えない", changes="[apps/web/features/F1/x.tsx]")
        self.green(self.f.run())

    def test_K1355_CG_007_mock_with_groups_is_red(self) -> None:
        """K1355-CG-007 mock: と空でない canvas: [<組>] を混ぜると 1 で「mock と canvas を混ぜている」と番号を出す"""
        self.f.mocks([("m1", "K-9")])
        self.f.groups({"g1": "K-9"})
        self.f.ticket("K-9", mock="[m1]", canvas="[g1]", changes="[apps/web/features/F1/x.tsx]")
        self.red(self.f.run(), "K-9：mock と canvas を混ぜている")

    def test_K1355_CG_008_own_group_with_leftover_none_is_green(self) -> None:
        """K1355-CG-008 changes に画面のコードがあり canvas: [自分の組] なら 0。canvas_none が残っていても 0（前は「混ぜている」で赤）"""
        self.f.groups({"g1": "K-9"})
        self.f.ticket("K-9", canvas="[g1]", changes="[apps/web/features/F1/x.tsx]")
        self.green(self.f.run())
        self.f.ticket("K-9", canvas="[g1]", canvas_none="見た目を変えない", changes="[apps/web/features/F1/x.tsx]")
        self.green(self.f.run())

    def test_K1355_CG_012_merged_and_parent_not_applied(self) -> None:
        """K1355-CG-012 取り込み済み（確認中・完了）のチケットと子を持つ親は、changes に画面のコードがあり正が無くても 0"""
        for stage in ("確認中", "完了"):
            self.f.ticket("K-9", stage=stage, changes="[apps/web/features/F1/x.tsx]")
            with self.subTest(stage=stage):
                self.green(self.f.run())
        self.f.ticket("K-9", changes="[apps/web/features/F1/x.tsx]")
        self.f.ticket("K-10", parent="K-9", changes="[scripts/ci/x.py]")
        self.green(self.f.run())


class LedgerDerive(Base):
    def test_K1355_CG_014_ledgered_without_positive_is_green(self) -> None:
        """K1355-CG-014 台帳に載った・changes に画面のコードがある（当たる）未着手のチケットは、canvas も mock も無くて 0（「もう当たらない」の知らせも出ない）"""
        self.f.ticket("K-9", changes="[apps/web/features/F1/x.tsx]")
        self.f.ledger(["K-9"])
        r = self.f.run()
        self.green(r)
        self.assertNotIn("もう当たらない", r.stdout)

    def test_K1355_CG_015_ledgered_with_empty_canvas_is_green(self) -> None:
        """K1355-CG-015 同じ台帳のチケットが canvas: [] を書いても 0（空の canvas は「canvas を書いた」と数えない）。canvas_none が残っていても 0"""
        self.f.ledger(["K-9"])
        for head in ({"canvas": "[]"}, {"canvas": "[]", "canvas_none": "見た目を変えない"}):
            self.f.ticket("K-9", changes="[apps/web/features/F1/x.tsx]", **head)
            with self.subTest(head=head):
                self.green(self.f.run())

    def test_K1355_CG_016_ledgered_with_group_is_red(self) -> None:
        """K1355-CG-016 同じ台帳のチケットが canvas: [<自分の組>] を書けば 1 で「台帳の K-9 は canvas を書いた：台帳から消す」"""
        self.f.groups({"g1": "K-9"})
        self.f.ticket("K-9", canvas="[g1]", changes="[apps/web/features/F1/x.tsx]")
        self.f.ledger(["K-9"])
        self.red(self.f.run(), "台帳の K-9 は canvas を書いた：台帳から消す")


class DiffDerive(Base):
    def setUp(self) -> None:
        super().setUp()
        self.f.git("init", "-q")
        self.f.write("apps/web/tests/k/x.spec.ts", "// 前\n")
        self.f.ticket("K-9", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.git("tag", "base")

    def commit(self, rel: str) -> None:
        self.f.write(rel, "// 後\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "change")

    def test_K1355_CG_009_diff_screen_code_without_positive_is_red(self) -> None:
        """K1355-CG-009 --ticket の回：正の無いチケット（changes に画面のコードを書いていない）の分かれ目との差分が試験だけなら 0、
        画面のコードがあれば 1 で番号と道を出す。canvas: [] と canvas_none を書いても同じ 1。--ticket が無い回は差分を見ない"""
        self.commit("apps/web/tests/k/x.spec.ts")
        self.green(self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"))
        self.commit("apps/web/components/ui/x.tsx")
        self.red(self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"), "K-9", "apps/web/components/ui/x.tsx", "正のモックが無い")
        self.f.ticket("K-9", canvas="[]", canvas_none="見た目を変えない", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "none")
        r = self.f.run("--ledger-base-ref", "base", "--ticket", "K-9")
        self.red(r, "K-9", "apps/web/components/ui/x.tsx")
        self.assertNotIn("canvas_none", r.stdout)
        self.green(self.f.run("--ledger-base-ref", "base"))

    def test_K1355_CG_010_diff_with_mock_is_green(self) -> None:
        """K1355-CG-010 --ticket の回：mock: [自分の状態] を持つチケットは、差分に画面のコードがあっても 0"""
        self.f.mocks([("m1", "K-9")])
        self.f.ticket("K-9", mock="[m1]", changes="[apps/web/features/F1/x.tsx]")
        self.commit("apps/web/features/F1/x.tsx")
        self.green(self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"))


class LeavesDerive(Base):
    """段の全部の CI の回：stageq は ticket を渡さず leaves（葉の番号の並び）を渡す（ticket-flow の stageq.py full_ci・K-1305）"""

    def setUp(self) -> None:
        super().setUp()
        self.f.git("init", "-q")
        self.f.write("apps/web/tests/k/x.spec.ts", "// 前\n")
        self.f.ticket("K-9", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.ticket("K-10", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.write("ticket-flow.yaml", 'changes_ignore:\n  - "apps/web/styles/k-tokens.css"\n  - "apps/web/lib/built-routes.ts"\n')
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "K-1 base")
        self.f.git("tag", "base")

    def commit(self, rel: str, subject: str) -> None:
        self.f.write(rel, f"// {subject}\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", subject)

    def leaves(self, ids: str) -> subprocess.CompletedProcess:
        return self.f.run("--ledger-base-ref", "base", "--leaves", ids)

    def test_K1355_CG_017_leaf_commit_with_screen_code_is_red(self) -> None:
        """K1355-CG-017 葉 K-9 に正が無く、葉の取り込みのコミット「K-9 merge: 葉の持ち物を段の枝に入れる」が画面のコードを変えれば 1 で番号と道を出す。
        葉 K-10 の取り込みが試験だけ・葉の番号を名乗る段の側のコミット「K-9 docs: 段 …（段の全部の CI の前）」の画面のコード・
        「K-90 merge: 葉の持ち物を…」の画面のコードは K-9 にも K-10 にも数えない。--leaves が空なら見ない"""
        self.commit("apps/web/tests/k/x.spec.ts", f"K-10 {LEAF_IN}")
        self.commit("apps/web/tests/k/y.spec.ts", f"K-9 {LEAF_IN}")
        self.commit("apps/web/components/k/a.tsx", "K-9 docs: 段 v1.0.2 の設計図を切る段の今の版に合わせ、生成物を作る（段の全部の CI の前）")
        self.commit("apps/web/components/k/b.tsx", f"K-90 {LEAF_IN}")
        self.green(self.leaves("K-9 K-10"))
        self.commit("apps/web/components/k/shell.tsx", f"K-9 {LEAF_IN}")
        r = self.leaves("K-9 K-10")
        self.red(r, "K-9", "apps/web/components/k/shell.tsx", "正のモックが無い")
        self.assertNotIn("K-10：", r.stdout)
        self.assertNotIn("a.tsx", r.stdout)
        self.assertNotIn("b.tsx", r.stdout)
        self.assertNotIn("canvas_none", r.stdout)
        self.green(self.leaves(""))

    def test_K1355_CG_018_leaf_with_mock_green_merged_leaf_checked(self) -> None:
        """K1355-CG-018 mock: [自分の状態] を持つ葉は画面のコードの取り込みがあっても 0。正の無い葉は stage が確認中（段の枝に入った後）でも見て、
        ぶつかりを直した取り込み（件名の後ろに（ぶつかりを … が直した））の画面のコードで 1"""
        self.f.mocks([("m1", "K-9")])
        self.f.ticket("K-9", mock="[m1]", changes="[apps/web/features/F1/x.tsx]")
        self.commit("apps/web/features/F1/x.tsx", f"K-9 {LEAF_IN}")
        self.green(self.leaves("K-9"))
        self.f.ticket("K-10", stage="確認中", changes="[apps/web/tests/k/x.spec.ts]")
        self.commit("apps/web/features/F2/y.tsx", f"K-10 {LEAF_IN}（ぶつかりを v102-1 が直した）")
        self.red(self.leaves("K-9 K-10"), "K-10", "apps/web/features/F2/y.tsx")

    def test_K1355_CG_021_stage_side_and_generated_not_counted(self) -> None:
        """K1355-CG-021 正の無い最初の葉 K-9 を名乗る段の設計図のコミット（stageq の「K-9 docs: 段 … 生成物を作る（段の全部の CI の前）」）が
        生成物 apps/web/styles/k-tokens.css を変えても 0。葉の取り込み「K-9 merge: 葉の持ち物を段の枝に入れる」が生成物（changes_ignore の
        k-tokens.css・built-routes.ts）だけを変えても 0"""
        self.commit("apps/web/tests/k/x.spec.ts", f"K-10 {LEAF_IN}")
        self.commit("apps/web/styles/k-tokens.css", "K-9 docs: 段 v1.0.2 の設計図を切る段の今の版に合わせ、生成物を作る（段の全部の CI の前）")
        self.f.write("apps/web/lib/built-routes.ts", "// 作り直し\n")
        self.commit("apps/web/styles/k-tokens.css", f"K-9 {LEAF_IN}")
        self.green(self.leaves("K-9 K-10"))

    def test_K1355_CG_022_stage_leader_commit_not_counted(self) -> None:
        """K1355-CG-022 段の枝の回（K-9・K-10 の取り込みが試験だけ）で、段リーダーがぶつかりを解くコミット
        （stagefix の「K-9 merge: 段 v1.0.2 と <版> のぶつかりを段リーダー … が解く（読む物）」）が画面のコードを変えても、正の無い K-9 は 0。
        統合の枝の回の知らせは出ない（段の枝の回として見ている）"""
        self.commit("apps/web/tests/k/x.spec.ts", f"K-9 {LEAF_IN}")
        self.commit("apps/web/tests/k/x.spec.ts", f"K-10 {LEAF_IN}")
        self.commit("apps/web/features/F1/c.tsx", "K-9 merge: 段 v1.0.2 と abcd1234 のぶつかりを段リーダー v102-1 が解く（読む物）")
        r = self.leaves("K-9 K-10")
        self.green(r)
        self.assertNotIn("統合の枝の回", r.stdout)

    def test_K1355_CG_025_integration_run_skips_leaf_diffs_loudly(self) -> None:
        """K1355-CG-025 統合の枝の回：分かれ目から、段の持ち物を統合の枝に入れるコミット（integq の「K-9 merge: 段 段5 の持ち物を統合の枝に入れる」・
        ぶつかりを直した「K-9 merge: 段 段5 を統合の枝に入れる（ぶつかりを … が直した）」）だけがあり、葉の取り込みのコミットが無い。
        正の無い K-9 の画面のコードがあっても 0 で、「統合の枝の回」「葉ごとの差分は見ない」を知らせる（取り込みが見つからないの赤は出さない）。
        --leaves に無い番号はこの回でも 1"""
        for subject in ("K-9 merge: 段 段5 の持ち物を統合の枝に入れる", "K-9 merge: 段 段5 を統合の枝に入れる（ぶつかりを s5-1 が直した）"):
            with self.subTest(subject=subject):
                self.f.git("reset", "-q", "--hard", "base")
                self.commit("apps/web/features/F1/a.tsx", subject)
                r = self.leaves("K-9 K-10")
                self.green(r)
                self.assertIn("統合の枝の回", r.stdout)
                self.assertIn("葉ごとの差分は見ない", r.stdout)
                self.assertNotIn("取り込みのコミットが見つからない", r.stdout)
                self.red(self.leaves("K-9 K-404"), "--leaves の K-404 が 11_tickets に無い")

    def test_K1355_CG_023_missing_ignore_list_is_red(self) -> None:
        """K1355-CG-023 --leaves の回に ticket-flow.yaml が無い・changes_ignore が並びでないなら 1 で「ticket-flow.yaml」を出す（生成物を黙って数えない）。
        --leaves が空の回は読まずに 0"""
        for text in (None, "ci: {}\n", "changes_ignore: x\n"):
            path = self.f.root / "ticket-flow.yaml"
            if text is None:
                path.unlink()
            else:
                path.write_text(text, encoding="utf-8")
            with self.subTest(text=text):
                self.red(self.leaves("K-9"), "ticket-flow.yaml")
                self.green(self.leaves(""))

    def test_K1355_CG_024_leaf_without_ingest_commit_is_red(self) -> None:
        """K1355-CG-024 --leaves の葉のうち、分かれ目から葉の取り込みのコミット（件名の形）が 1 つも無い葉があれば 1 で
        「葉 <ID> の取り込みのコミットが見つからない：件名の形が変わったか、段の枝に入っていない」を出す（ticket-flow が件名の形を変えたとき・
        入っていない葉を渡したときに、葉のコミットを 0 件と数えて黙って緑にしない）。正のある葉でも見る。葉の番号を名乗る段の側のコミット・
        「K-90 merge: 葉の持ち物を…」・形の違う件名（「…段の枝へ入れる」）は取り込みに数えない。全部の葉に取り込みがあれば 0"""
        self.f.mocks([("m1", "K-9")])
        self.f.ticket("K-9", mock="[m1]", changes="[apps/web/features/F1/x.tsx]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "K-1 準備")
        self.commit("apps/web/tests/k/x.spec.ts", f"K-10 {LEAF_IN}")
        self.commit("apps/web/styles/k-tokens.css", "K-9 docs: 段 v1.0.2 の設計図を切る段の今の版に合わせ、生成物を作る（段の全部の CI の前）")
        self.commit("apps/web/tests/k/y.spec.ts", f"K-90 {LEAF_IN}")
        self.commit("apps/web/features/F1/x.tsx", "K-9 merge: 葉の持ち物を段の枝へ入れる")
        r = self.leaves("K-9 K-10")
        self.red(r, "葉 K-9 の取り込みのコミットが見つからない：件名の形が変わったか、段の枝に入っていない")
        self.assertNotIn("葉 K-10 の取り込みのコミットが見つからない", r.stdout)
        self.assertNotIn("K-10：", r.stdout)
        self.commit("apps/web/features/F1/x.tsx", f"K-9 {LEAF_IN}")
        self.green(self.leaves("K-9 K-10"))
        self.green(self.leaves(""))

    def test_K1355_CG_019_unknown_leaf_is_red(self) -> None:
        """K1355-CG-019 --leaves に 11_tickets に無い番号があれば 1 で「--leaves の K-404 が 11_tickets に無い」を出す（黙って見ずに緑にしない）。
        無い番号には「取り込みのコミットが見つからない」を重ねて出さない"""
        r = self.leaves("K-9 K-404")
        self.red(r, "--leaves の K-404 が 11_tickets に無い")
        self.assertNotIn("葉 K-404 の取り込み", r.stdout)


def code_strings(src: str) -> list[str]:
    """モジュール・関数・クラスの説明（docstring）を除いた字の定数"""
    tree = ast.parse(src)
    docs: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and node.body:
            first = node.body[0]
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant) and isinstance(first.value.value, str):
                docs.add(id(first.value))
    return [n.value for n in ast.walk(tree)
            if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in docs]


class Static(unittest.TestCase):
    def test_K1355_CG_011_gate_does_not_read_canvas_none(self) -> None:
        """K1355-CG-011 canvas_field_gate.py のコード（説明の字を除く字の定数・f 文字列の中も・--help の字も）に canvas_none の字が 0 件
        （欄を読まない・文で勧めない。canvas_none の字を書いてよいのは頭の docstring だけ）"""
        hits = [s for s in code_strings(GATE.read_text(encoding="utf-8")) if "canvas_none" in s]
        self.assertEqual(hits, [])

    def test_K1355_CG_013_wired_in_g65(self) -> None:
        """K1355-CG-013 CI の結線：scripts/ci/g65.d/K-1355.txt が `python3 scripts/ci/k1355_canvas_derive_test.py` の 1 行"""
        lines = [ln.strip() for ln in G65.read_text(encoding="utf-8").splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1355_canvas_derive_test.py"])


    def test_K1355_CG_020_g68_passes_leaves(self) -> None:
        """K1355-CG-020 CI の結線：v3-gate.yml の G68 の段が canvas_field_gate.py に --leaves "$CI_LEAVES" を渡し、env の CI_LEAVES が ${{ inputs.leaves }}。
        作り手 05_flow/build_testplan.py の G68 の行も同じ字を持つ（生成物だけを手で直していない）"""
        wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        steps = [s for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith("G68 ")]
        self.assertEqual(len(steps), 1)
        self.assertIn('canvas_field_gate.py --ledger-base-ref "$CI_BASE" --ticket "$CI_TICKET" --leaves "$CI_LEAVES"', steps[0]["run"])
        self.assertEqual(str(steps[0].get("env", {}).get("CI_LEAVES", "")).replace(" ", ""), "${{inputs.leaves}}")
        src = (ROOT / "05_flow" / "build_testplan.py").read_text(encoding="utf-8")
        g68 = [ln for ln in src.splitlines() if '"id": 68' in ln]
        self.assertEqual(len(g68), 1)
        self.assertIn('--leaves \\"$CI_LEAVES\\"', g68[0])
        self.assertIn("CI_LEAVES: ${{ inputs.leaves }}", g68[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
