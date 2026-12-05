#!/usr/bin/env python3
"""K-1324 の試験：お知らせの試験で、1 つの行（体）の時刻（始まり・終わり・出す日時）を別々の Date.now() から作っていたので、
2 つの呼び出しの間で 1ms 進むと始まりと終わりの差がずれ、差をちょうどの値で比べる行が揺れていた
（段 PM-sync の全部の CI 46230956842 で K997-J-007 が expected 3600001 to be 3600000）。
1 つの行の時刻は、どれも 1 つの基準の時刻（t0）から作る。

  python3 scripts/ci/k1324_notice_time_base_test.py      行 ID は K1324-TIME-NNN（11_tickets/K-1324.md の行の表と 1 対 1）

テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
F12 = ROOT / "apps" / "api" / "test" / "features" / "F12"
HARNESSES = {"notice.harness.ts": "ago", "ops-notice.harness.ts": "at"}
PAIR_FILES = ["flow-notice-band.test.ts", "ops-notices-write.test.ts"]


def read(name: str) -> str:
    return (F12 / name).read_text(encoding="utf-8")


def notice_body(src: str) -> str:
    """notice 関数（`const notice: … = async (o = {}) => {` から次の `\n  };`）の中身。"""
    m = re.search(r"const notice: \w+\[\"notice\"\] = async \(o = \{\}\) => \{\n(.*?)\n  \};", src, re.S)
    assert m, "notice 関数が見つからない"
    return m.group(1)


PAIR = re.compile(r"maintenance_from: *([a-zA-Z]+\([^()]*\))[^\n]*(?:\n[^\n]*)?maintenance_to: *([a-zA-Z]+\([^()]*\))")


def pairs(src: str) -> list[tuple[str, str]]:
    """始まりと終わりを同じ体（同じ行か次の行）に時刻の手伝いで書く組。"""
    return PAIR.findall(src)


def base_of(call: str) -> str | None:
    """時刻の手伝いの呼び出し `at(3600, t0)` の 2 つ目の引数（基準）。無ければ None。"""
    args = [a.strip() for a in call[call.index("(") + 1 : -1].split(",")]
    return args[1] if len(args) == 2 else None


class K1324(unittest.TestCase):
    def test_K1324_TIME_001_harness_helper_takes_base_and_notice_reads_clock_once(self) -> None:
        for name, fn in HARNESSES.items():
            src = read(name)
            # 時刻の手伝いは基準の時刻を引数で受け、自分では時計を読まない
            helper = re.search(rf"const {fn} = \(([^)]*)\) =>\n?(.*?)\n", src, re.S)
            self.assertIsNotNone(helper, name)
            self.assertIn("base: number", helper.group(1), name)
            self.assertNotIn("Date.now()", helper.group(2), name)
            body = notice_body(src)
            # notice の中で時計を読むのは 1 回だけ（t0）・時刻の手伝いはどれも t0 を渡す
            self.assertEqual(body.count("Date.now()"), 1, name)
            self.assertIn("const t0 = Date.now();", body, name)
            calls = re.findall(rf"\b{fn}\(([^()]*(?:\([^()]*\))?[^()]*)\)", body)
            self.assertGreaterEqual(len(calls), 3, (name, calls))
            for c in calls:
                self.assertTrue(c.rstrip().endswith(", t0"), (name, c))

    def test_K1324_TIME_002_pairs_in_notice_tests_pass_one_base(self) -> None:
        # 始まりと終わりを同じ体に書く所（改行をまたいでも）は、どちらも同じ基準 t0 を渡す
        n = 0
        for name in PAIR_FILES:
            got = pairs(read(name))
            self.assertGreaterEqual(len(got), 2, name)  # 両方のファイルに 2 組ずつ在る（何も見ずに緑にしない）
            for f, t in got:
                n += 1
                self.assertEqual(base_of(f), "t0", (name, f, t))
                self.assertEqual(base_of(t), "t0", (name, f, t))
        self.assertEqual(n, 4)

    def test_K1324_TIME_003_single_time_bodies_are_left_as_is(self) -> None:
        # 始まりだけ・終わりだけの体（1 つの時刻なので差は出ない）は基準を渡さなくてよい。数を固定して、組が隠れていないかを見る
        src = read("ops-notices-write.test.ts")
        singles = [m.group(0) for m in re.finditer(r"maintenance_(from|to): at\((?:[^(),]*)\)", src)]
        self.assertEqual(len(singles), 3, singles)

    def test_K1324_TIME_004_no_sibling_pair_reads_clock_twice(self) -> None:
        # 試験の木の全部（口の試験と画面の試験のファイル。画面の本体は入力の字を変えるだけで時計を読まない）で、始まりと終わりの組を基準なしの時刻の手伝いで作る所が無い
        q = subprocess.run(["git", "grep", "-lE", r"maintenance_from", "--", "apps/api/test", "apps/web/**/*.test.ts", "apps/web/**/*.test.tsx"],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(q.returncode, 0, q.stderr)
        files = q.stdout.split()
        self.assertGreaterEqual(len(files), 4, files)  # 探した所が在る
        bad = []
        for f in files:
            for a, b in pairs((ROOT / f).read_text(encoding="utf-8")):
                if base_of(a) is None or base_of(a) != base_of(b):
                    bad.append((f, a, b))
        self.assertEqual(bad, [])

    def test_K1324_TIME_005_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1324_notice_time_base_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1324.txt"])


if __name__ == "__main__":
    unittest.main()
