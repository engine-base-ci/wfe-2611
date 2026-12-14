#!/usr/bin/env python3
"""K-716 の形の試験：段 10 の統合テスト（apps/e2e/staging/k716-f9.spec.ts）と道具（_lib/f9-steps.ts）の置き場・名前・行 ID・
逃げ道が無いこと・DB と環境の値を読まないこと・招待のリンクを記録に出さないこと・画面の名前を持つこと。行 ID は K716-FM-NNN。
staging にはつながない（試験の本体が流れるのは、main から手で起こす staging-e2e.yml の回だけ）。チケットの CI（G65）で流れる"""
from __future__ import annotations

import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
LIB = STAGING / "_lib"
SPEC = STAGING / "k716-f9.spec.ts"
STEPS = ROOT / "apps/e2e/staging/_lib/f9-steps.ts"   # 道を字で持つ（切る段の字の検査がこの試験の当て＝K-1555 の changes: を読むと分かる）
TICKET = ROOT / "11_tickets" / "K-716.md"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-716.txt"
ROW = r"K716-STG-\d{2}"
WITH_TEST = ["K716-STG-01", "K716-STG-02", "K716-STG-03", "K716-STG-04"]   # 試験を持つ行
NO_TEST = ["K716-STG-05", "K716-STG-06", "K716-STG-07", "K716-STG-08"]     # staging では作れない行（理由つきで試験を持たない）
HUMAN = ["K716-H-001", "K716-H-002", "K716-H-003"]                          # 人が確かめる行
MAX_TEST_MS = 480_000                                                       # 1 本の上限（AI の輪を回す 02 は 8 分・K-65 と同じ）


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で赤にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def titles() -> list[str]:
    return re.findall(r'^test\(\s*"([^"]+)"', read(SPEC), flags=re.M)


def body_of(name: str) -> str:
    return read(SPEC).split(f'test("{name}"', 1)[1].split("\ntest(", 1)[0]


class F9StagingShape(unittest.TestCase):
    def test_K716_FM_001_place_and_imports(self) -> None:
        self.assertTrue(SPEC.is_file(), "統合テストの試験が置き場の直下に在る（設定の testMatch k<数>-… に当たる名前）")
        self.assertRegex(SPEC.relative_to(STAGING.parent).as_posix(), r"^staging/k\d+-[^/]+\.spec\.ts$")
        self.assertTrue(STEPS.is_file(), "段 10 の画面の 1 歩は _lib/f9-steps.ts に置く")
        for p in (SPEC, STEPS):
            for target in re.findall(r"""(?:from|import\(|require\()\s*["']([^"']+)["']""", read(p)):
                self.assertNotRegex(target, r"journeys|apps/web|\.\./\.\./web|packages/",
                                    f"{p.name}：前の通し・画面の試験の道具・製品の部品を読まない（{target}）")

    def test_K716_FM_002_row_ids(self) -> None:
        ids = [n.split(" ")[0] for n in titles()]
        self.assertEqual(ids, WITH_TEST, "試験の名前の頭は行 ID。01〜04 が 1 本ずつ、この順")
        self.assertEqual(len(re.findall(r"^test\(", read(SPEC), flags=re.M)), len(WITH_TEST), "名前を読めなかった試験が無い")
        self.assertNotRegex(read(SPEC), r"^\s*(test\.describe|describe)\(", "入れ子にしない（名前の頭が行 ID のまま記録に出る）")
        doc = read(TICKET)
        rows = re.findall(rf"^\| ({ROW}) \|", doc, flags=re.M)
        self.assertEqual(sorted(set(rows)), sorted(WITH_TEST + NO_TEST), "チケットの行の表と、試験を持つ行・持たない行が合う")
        skip = re.search(r"```judge-skip\n(.*?)```", doc, flags=re.S)
        self.assertIsNotNone(skip, "チケットに、チケットの CI で判定しない行の訳（judge-skip）が在る")
        skipped = re.findall(rf"^- ({ROW}|K716-H-\d{{3}}): \S", skip.group(1), flags=re.M)
        self.assertEqual(sorted(skipped), sorted(WITH_TEST + NO_TEST + HUMAN), "staging の回・人が決める行は、どれも訳つきで judge-skip に在る")

    def test_K716_FM_003_no_way_around(self) -> None:
        banned = {
            r"\btest\.(skip|fixme|fail|only)\b|\bdescribe\.(skip|only|fixme)\b": "飛ばす・赤を見込む・1 本だけ流す",
            r"waitForTimeout\(": "固定の待ち",
            r"\.route\(|routeFromHAR|\.fulfill\(": "口の答えを網の手前で作る",
            r"\.catch\(\s*\(\s*\)\s*=>\s*(undefined|\{\s*\})": "失敗の握りつぶし",
            r"x-forwarded-for": "送り元の付け替え",
        }
        for p in (SPEC, STEPS):
            for pattern, why in banned.items():
                self.assertNotRegex(code(p), pattern, f"{p.name}：{why}")
        self.assertNotRegex(code(SPEC), r"(?<!test\.)\bsetTimeout\(", "試験の中で時間で待たない（test.setTimeout は別）")
        for name in titles():
            self.assertGreaterEqual(len(re.findall(r"\bexpect(?:\.poll)?\(", body_of(name))), 8,
                                    f"{name.split(' ')[0]}：確かめを持つ（空の試験で緑にしない）")

    def test_K716_FM_004_never_reads_db_or_env(self) -> None:
        for p in (SPEC, STEPS):
            text = code(p)
            self.assertNotRegex(text, r"""from\s+["']pg["']|\bDATABASE|\badmin\(|\bnew\s+Client\(|postgres(ql)?://""",
                                f"{p.name}：DB につながない（確かめは画面・口の読み直し・Resend の記録だけ）")
            self.assertNotRegex(text, r"process\.env|\benv\[", f"{p.name}：環境の値を読まない（読むのは site.ts・resend.ts だけ）")

    def test_K716_FM_005_nothing_secret_in_records(self) -> None:
        for p in (SPEC, STEPS):
            text = code(p)
            self.assertNotRegex(text, r"\bconsole\.\w+\(|\.attach\(|\.screenshot\(|tracing\.", f"{p.name}：標準出力・写し・添え物を残さない")
            self.assertNotRegex(text, r"vercel\.app|supabase\.co|https://[a-z0-9.-]+\.[a-z]{2,}", f"{p.name}：住所を書かない")
            self.assertNotRegex(text, r"toHaveURL\(|waitForURL\(", f"{p.name}：住所そのものを比べない（道を比べる）")
            domains = set(re.findall(r"@([a-z0-9-]+(?:\.[a-z0-9-]+)+)\b", text))
            self.assertEqual(domains, set(), f"{p.name}：宛先を書かない（宛先は steps.ts の person だけが作る）")
        self.assertIn("person(", code(SPEC), "人は steps.ts の person で作る（宛先は Resend の試験用・パスワードは伏せる形）")
        self.assertNotRegex(code(SPEC), r"password\s*:", "試験の中でパスワードを作らない")

    def test_K716_FM_006_invite_link_is_hidden(self) -> None:
        planted = ("K716-STG-01 招く: Error: page.goto: net::ERR_FAILED at "
                   "https://web.k716-shape.example.test/invite/AbCdEfGhIjKlMnOpQrStUvWx_123-xyz\n")
        script = ("import('./apps/e2e/staging/_lib/scrub.mjs').then(async (m) => {"
                  " let s = ''; for await (const c of process.stdin) s += c; process.stdout.write(m.scrub(s, {})); })")
        out = subprocess.run(["node", "--input-type=module", "-e", script], input=planted, text=True,
                             capture_output=True, cwd=ROOT, check=True).stdout
        self.assertNotIn("AbCdEfGhIjKlMnOpQrStUvWx_123-xyz", out, "招待のリンクの印を伏せる")
        self.assertIn("/invite/［伏せた］", out)
        self.assertIn("K716-STG-01", out, "試験の名前（行 ID）は残す")

    def test_K716_FM_007_time_limits(self) -> None:
        for name in titles():
            limits = [int(x.replace("_", "")) for x in re.findall(r"test\.setTimeout\(([\d_]+)\)", body_of(name))]
            self.assertEqual(len(limits), 1, f"{name.split(' ')[0]}：上限を 1 つ持つ")
            self.assertLessEqual(limits[0], MAX_TEST_MS, f"{name.split(' ')[0]}：1 本の上限は 8 分まで")

    def test_K716_FM_008_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-716.txt）に命令が在る")
        lines = [ln.strip() for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k716_staging_spec_test.py"], "1 行 1 命令・この形の試験だけ")

    def test_K716_FM_009_screen_names(self) -> None:
        # 決め手の画面の名前（下絵 v2 と各画面の葉の仕様の表）が道具に在る。staging の最初の回で違えば直すのは道具
        names = ["ナレッジの木", "会社の棚", "自分の棚", "の棚にページかフォルダを足す", "ページかフォルダを足す", "書き始める", "1 行の説明",
                 "書き終える", "似たページがあります", "このまま作る", "必ず守る", "写して直す", "見直すページ", "まだ完了にできません",
                 "種別を足す", "状態を足す", "項目を足す", "どの種別で出すか", "チケットの設定", "k-f10m-toggle", "/knowledge?view=admin&list=review"]
        steps = code(STEPS)   # 注に書いた名前では通らない（K-1555 の精査 F2 と同じ類）
        for n in names:
            self.assertIn(n, steps, f"f9-steps.ts に画面の名前「{n}」が在る")
        for path in ("/knowledge/tree", "/knowledge_pages/", "/knowledge/review", "/tickets/", "/ticket_kinds", "/ticket_stages", "/ticket-fields"):
            self.assertIn(path, steps, f"f9-steps.ts に口の道 {path} が在る")

    def test_K716_FM_010_bind_checks_run_in_g65(self) -> None:
        # 生成の試験の結びの確認は K-723（ナレッジの口）と K-724（設定の口）が持ち、どちらも G65 で流れる
        for ticket, script in (("K-723", "k723_ears_bind_test.py"), ("K-724", "k724_ears_bind_test.py")):
            f = ROOT / "scripts" / "ci" / "g65.d" / f"{ticket}.txt"
            self.assertTrue(f.is_file(), f"{ticket} の G65 の命令が在る")
            self.assertEqual([ln.strip() for ln in read(f).splitlines() if ln.strip()], [f"python3 scripts/ci/{script}"])
            self.assertTrue((ROOT / "scripts" / "ci" / script).is_file(), f"{script} が在る")
            self.assertTrue((ROOT / "11_tickets" / f"{ticket}.md").is_file(), f"{ticket} の md が在る")


    # ---------------------------------------------------------------- K-1555（v1.0.5.2）：道具と試験を本線の画面に合わせた後、古い形に戻らない・道具の名前が画面に在る
    def test_K1555_FM_001_no_stale_shapes(self) -> None:
        steps = code(STEPS)
        stale = {
            r"\.selectOption\(": "selectOption（種別・担当者は共通の選ぶ欄 KSelect・K-1442。<select> ではない）",
            r"getByRole\(\s*\"textbox\",\s*\{\s*name:\s*\"期限\"": "textbox「期限」（作る面の期限は共通の日付の欄 DateField・K-1443）",
            r"getByRole\(\s*\"option\"": "option を自分で探す（選ぶ欄は共通の歩 kPick で選ぶ・本人の行は「自分」が付く・K-1442）",
            r"\bliveOn\b": "liveOn（PC をつないだ後は共通の歩 pcRow・pcPill で「使える」を待つ・PM の決め 2026-12-14）",
            r"k-f9m-head": "グループの行の古い class（K-818 で k-f10m-toggle）",
        }
        for pattern, why in stale.items():
            self.assertNotRegex(steps, pattern, f"f9-steps.ts に今の画面に無い形が残る：{why}")
        imported = re.search(r"import\s*\{([^}]*)\}\s*from\s*\"\./steps\"", steps)
        self.assertIsNotNone(imported, "f9-steps.ts は共通の歩を ./steps から読む")
        names = set(re.findall(r"\b\w+\b", imported.group(1)))
        for n in ("fillDue", "kPick", "pcRow", "pcPill"):
            self.assertIn(n, names, f"共通の歩 {n} を ./steps から読む（写さない・R-079）")
        bodies: dict[str, str] = {}
        for fn, need in (
            # 書きかけの作る面から道で離れる：beforeunload の小窓を「離れる」で受ける（K-1471・ほかの種類の小窓は受けない）
            ("fillCreateBasics", (r"\bfillDue\(", r"\bkPick\(", r'\.on\(\s*"dialog"', r'"beforeunload"', r"\.accept\(\)")),
            ("chooseKind", (r"\bkPick\(",)),
            ("connectPc", (r"\bpcPill\(\s*pcRow\(", r"\"使える\"", r'toHaveAttribute\(\s*"data-state",\s*"live"',
                           r'getByRole\(\s*"dialog",\s*\{\s*name:\s*"PC をつなぐ"', r"toHaveCount\(0\)")),
        ):
            parts = steps.split(f"export async function {fn}", 1)
            self.assertEqual(len(parts), 2, f"{fn} が在る")
            body = parts[1].split("\nexport ", 1)[0]
            bodies[fn] = body
            for rx in need:
                self.assertRegex(body, rx, f"{fn} の中に {rx} が在る")
        # 小窓「PC をつなぐ」が消えるのを待ってから「戻る」を押す（押せる形を待つ・R-044）
        pc = bodies["connectPc"]
        gone = re.search(r'getByRole\(\s*"dialog",\s*\{\s*name:\s*"PC をつなぐ"', pc)
        back = re.search(r'name:\s*"戻る"', pc)
        self.assertIsNotNone(back, "connectPc は「戻る」を押す")
        self.assertLess(gone.start(), back.start(), "connectPc は小窓「PC をつなぐ」の待ちが「戻る」の押しより前")
        self.assertLess(pc.index("toHaveCount(0)"), back.start(), "connectPc は小窓が消える（toHaveCount(0)）のを「戻る」の前に待つ")
        self.assertNotIn("見られない", code(SPEC), "ほかの会社のページは E-PAGE-002 の字（「見られない」は画面に出ない）")

    def test_K1555_FM_002_tool_names_exist_on_screen(self) -> None:
        web = ROOT / "apps" / "web"
        where = {
            "k-f10m-toggle": web / "features" / "F10" / "members" / "views.tsx",
            "k-inv-sub": web / "features" / "F10" / "members" / "views.tsx",
            'title="PC をつなぐ"': web / "features" / "F3" / "connect-pc" / "connect-dialog.tsx",
            "この画面を見る権限がありません": ROOT / "07_qa" / "test-specs" / "errors.d" / "_base.json",
        }
        steps, spec = code(STEPS), code(SPEC)   # 注に書いた名前では通らない（実装の前から緑にならない）
        for name, path in where.items():
            self.assertIn(name, read(path), f"画面のコード {path.relative_to(ROOT)} に名前「{name}」が無い（画面が替わった：道具を直す）")
        # 小窓の名前は引用符まで見る（「PC をつなぐの画面が開く」の字の頭では通らない）
        for name in ("k-f10m-toggle", "k-inv-sub", '"PC をつなぐ"'):
            self.assertIn(name, steps, f"f9-steps.ts が名前「{name}」を使う")
        self.assertIn("この画面を見る権限がありません", spec, "試験は E-PAGE-002 の字で見る")

if __name__ == "__main__":
    unittest.main()
