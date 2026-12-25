#!/usr/bin/env python3
"""画面と文の言葉の検査（K-1595・D-192.12）：前の呼び方が戻ったら赤。

  python3 scripts/ci/wording_gate.py [--root <木の根>]   木の全部を見る（赤が 1 つでもあれば 1 で終わる）
  python3 scripts/ci/wording_gate.py --selftest          作りものの木で、赤を 1 つずつ起こせるか・通す物を通すか

決め（2026-12-24 本人）：チケットの「節目」は「マイルストーン」、会社がチケットに足す「項目」は「追加項目」と呼ぶ。
「項目」をほかの意味で使う所（期限・担当などの欄の総称・項目の変更・確認項目・試験の項目・台帳の項目 など）は変えない。

見る所（人に出る字の出どころ）：SCOPE のフォルダの .ts・.tsx・.mjs・.json・.md・.html・.css（試験・組み立てた物は見ない）。
W1 だけは、ほかに 2 つの所も見る（W1_ONLY）：キャンバス（04_design/canvas の絵と canvas_gen の作り手）と、
この呼び替えの移しより後の番号の DB の移し（packages/db/migrations の .sql。前の移しはその時の記録なので見ない）。
赤になるもの：
  W0 見る所のファイルが UTF-8 で読めない（黙って飛ばさない）
  W1 「節目」がある（注の中も）。通すのは 2 つだけ：製品の段取りの「節目①②③」（別の意味）と、
     ALLOW_W1 の字（DB の守りの引き金の断りの文。画面に出ない内の合図で、口が errcode と文で見分けている）
  W2 会社が足す項目の前の呼び方の句がある（注の中も）：会社の項目・会社が足す項目・会社が足した項目・会社で足す項目・
     ユーザー定義の項目・カスタム項目・独自項目。
     「別の会社の項目」のように「〜の会社の」と続く句（その会社の物、の意味）は当てない
  W3 会社が足す項目の画面の句が前の呼び方（注の中も）：「項目を足す」「項目「…」」「この項目を消す」。前が「追加」「確認」の物は通す。
     ほかの意味の決まった句（ALLOW_W3：台帳に項目を足す・戻せなかった項目「…」）も通す
  W4 会社が足す項目だけを扱うファイル（FIELD_ONLY）の、注でない行に「追加項目」「確認項目」でない「項目」がある
     （このファイルに出る「項目」は全部、会社が足す項目のこと。字を足すときに「追加項目」と書かせる）
  W5 ひらがなの「くわし」（くわしく・くわしい）がある（注の中も・K-1701）。「詳しく」「詳しい」と書く
"""
from __future__ import annotations

import argparse
import fnmatch
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent

# 人に出る字の出どころ（木の根からの道）
SCOPE = (
    "apps/api/src",
    "apps/web/app",
    "apps/web/features",
    "apps/web/components",
    "apps/web/lib",
    "apps/web/content",
    "apps/mcp-ui/cards",
    "apps/mcp-ui/lib",
    "apps/bridge/src",
    "packages/*/src",
    "07_qa/test-specs/errors.d",
)
EXT = (".ts", ".tsx", ".mjs", ".json", ".md", ".html", ".css")
SKIP_DIRS = {"node_modules", ".next", ".next-prod", "dist", "build", "coverage"}
SKIP_FILES = ("*.test.ts", "*.test.tsx", "*.spec.ts")

# W1 で通す字（ファイル → その字の並び）。足すときは訳を書く
ALLOW_W1 = {
    # DB の引き金 tickets_milestone_guard の断りの文（20261202130000_ticket_milestones.sql）。口はこの文と errcode 23503 で見分ける
    "apps/api/src/features/F4/create-ticket/hooks.ts": ('"節目が無い"', "文「節目が無い」"),
}

# W3 で通す句（ほかの意味の「項目」。足すときは訳を書く）
ALLOW_W3 = (
    "台帳に項目を足す",  # 台帳（記録の表）の列のこと。チケットの追加項目ではない
    "戻せなかった項目「",  # 項目の変更を戻す画面：期限・担当などの欄の総称（K-576）
)

# W1 だけを見る所：(木の根からの glob, 拡張子)。キャンバスの絵と作り手・この呼び替えより後の DB の移し
W1_ONLY = (
    ("04_design/canvas", (".html",)),
    ("04_design/canvas_gen", (".py", ".html", ".json")),
    ("packages/db/migrations", (".sql",)),
)
# DB の移しは、この番号より後の物だけを見る（この番号＝呼び替えの移し 20261224173000_wording_milestone_added_field.sql。
# それ自身は前の言葉を説明に書くので見ない。前の移しはその時の記録で、関数は後の移しが作り直す）
MIGRATION_AFTER = "20261224173000"

# W4：会社が足す項目だけを扱うファイル（glob）
FIELD_ONLY = (
    "apps/api/src/features/F9/settings/fields.ts",
    "apps/web/features/F4/items/custom-*.ts*",
    "apps/web/features/F4/items/field-*.ts*",
    "apps/web/features/F4/items/use-ticket-fields.ts",
    "07_qa/test-specs/errors.d/K-564.json",
    "07_qa/test-specs/errors.d/K-706.json",
    "07_qa/test-specs/errors.d/K-717.json",
    "apps/web/features/F9/settings/field-*.ts*",
    "apps/web/features/F9/settings/fields-*.ts*",
    "apps/web/features/F9/settings/use-field*.ts",
    "apps/web/features/F9/settings/views.tsx",
    "apps/api/src/mcp/tools/ticket_settings_kinds.ts",
    "apps/api/src/features/F4/ticket-fields/*.ts",
)

W1 = re.compile(r"節目(?![①②③])")
W2 = re.compile(r"(?<!の)会社の項目|会社[がで]足(?:す|した)項目|ユーザー定義の?項目|カスタム項目|独自項目")
W3 = re.compile(r"(?<!追加)(?<!確認)(?:この項目を消す|項目を足す|項目「)")
W4 = re.compile(r"(?<!追加)(?<!確認)項目")
W5 = re.compile(r"くわし")
COMMENT_LINE = re.compile(r"^\s*(?://|\*|/\*|\{/\*)")
TAIL_COMMENT = re.compile(r"\s//\s.*$")


def files(root: Path) -> list[Path]:
    out: list[Path] = []
    for pat in SCOPE:
        for base in sorted(root.glob(pat)):
            if not base.is_dir():
                continue
            for p in sorted(base.rglob("*")):
                if not p.is_file() or p.suffix not in EXT:
                    continue
                if any(part in SKIP_DIRS for part in p.relative_to(root).parts):
                    continue
                if any(fnmatch.fnmatch(p.name, s) for s in SKIP_FILES):
                    continue
                out.append(p)
    return out


def w1_files(root: Path) -> list[Path]:
    """W1 だけを見るファイル（キャンバス・後の番号の DB の移し）"""
    out: list[Path] = []
    for base_rel, exts in W1_ONLY:
        base = root / base_rel
        if not base.is_dir():
            continue
        for p in sorted(base.rglob("*")):
            if not p.is_file() or p.suffix not in exts:
                continue
            if base_rel == "packages/db/migrations" and not p.name[:14] > MIGRATION_AFTER:
                continue
            out.append(p)
    return out


def scan(root: Path) -> list[dict]:
    """赤の並び。1 つは {rule, file, line, text}"""
    found: list[dict] = []
    full = files(root)
    for p in full + w1_files(root):
        rel = p.relative_to(root).as_posix()
        w1_only = p not in full
        try:
            lines = p.read_bytes().decode("utf-8").split("\n")
        except UnicodeDecodeError as e:
            found.append({"rule": "W0", "file": rel, "line": 0, "text": f"UTF-8 で読めない（{e.reason}・{e.start} バイト目）"})
            continue
        allow = ALLOW_W1.get(rel, ())
        field_only = not w1_only and any(fnmatch.fnmatch(rel, g) for g in FIELD_ONLY)
        for i, raw in enumerate(lines, 1):
            if "節目" not in raw and "項目" not in raw and "くわし" not in raw:
                continue
            line = raw
            for a in allow:
                line = line.replace(a, "")
            hits: list[str] = []
            if W1.search(line):
                hits.append("W1")
            if not w1_only and W2.search(line):
                hits.append("W2")
            w3_line = line
            for a in ALLOW_W3:
                w3_line = w3_line.replace(a, "")
            if not w1_only and W3.search(w3_line):
                hits.append("W3")
            if field_only and not COMMENT_LINE.match(line) and W4.search(TAIL_COMMENT.sub("", line)):
                hits.append("W4")
            if not w1_only and W5.search(line):
                hits.append("W5")
            for rule in hits:
                found.append({"rule": rule, "file": rel, "line": i, "text": raw.strip()[:120]})
    return found


FIX = {
    "W0": "ファイルを UTF-8 で保存し直す（読めないファイルは見たことにしない）",
    "W1": "「節目」→「マイルストーン」",
    "W2": "会社が足す項目は「追加項目」と書く",
    "W3": "「追加項目を足す」「追加項目「…」」「この追加項目を消す」と書く",
    "W4": "このファイルの「項目」は会社が足す項目のこと。「追加項目」と書く",
    "W5": "「くわしく」→「詳しく」（漢字で書く）",
}


def report(found: list[dict]) -> int:
    for f in found:
        print(f"{f['rule']} {f['file']}:{f['line']}  {f['text']}\n    直し方：{FIX[f['rule']]}")
    if found:
        print(f"wording_gate：赤 {len(found)}（決め D-192.12・K-1595・K-1701）")
        return 1
    return 0


# ---------------------------------------------------------------- 自己試験
def _write(root: Path, rel: str, text: str | bytes) -> None:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(text if isinstance(text, bytes) else text.encode("utf-8"))


CASES: list[tuple[str, str, str | bytes, list[str]]] = [
    # (名前, ファイル, 中身, 出るはずの赤の rule の並び)
    ("節目の字", "apps/web/features/F7/a.tsx", 'const a = "節目";\n', ["W1"]),
    ("節目は注の中も", "apps/api/src/x.ts", "// 節目を読む\n", ["W1"]),
    ("エラーの文の節目", "07_qa/test-specs/errors.d/K-1.json", '{"message": "節目は 200 までです"}\n', ["W1"]),
    ("マイルストーンは通す", "apps/web/features/F7/b.tsx", 'const a = "マイルストーン";\n', []),
    ("製品の段取りの節目①は通す", "apps/web/features/F12/c.tsx", 'const a = "節目①は全社向け";\n', []),
    (
        "DB の断りの文は決めたファイルだけ通す",
        "apps/api/src/features/F4/create-ticket/hooks.ts",
        '/** 文「節目が無い」で見分ける */\nconst x = m.includes("節目が無い");\n',
        [],
    ),
    ("DB の断りの文もほかのファイルでは赤", "apps/api/src/y.ts", 'const x = m.includes("節目が無い");\n', ["W1"]),
    ("会社の項目", "apps/web/features/F4/d.tsx", 'const a = "会社の項目";\n', ["W2"]),
    ("会社が足す項目", "packages/billing/src/e.ts", "// 会社が足す項目\n", ["W2"]),
    ("会社が足した項目", "apps/web/lib/f.ts", 'const a = "会社が足した項目はまだありません";\n', ["W2"]),
    ("カスタム項目", "apps/mcp-ui/cards/g.ts", 'const a = "カスタム項目";\n', ["W2"]),
    ("別の会社の項目は当てない", "apps/api/src/h.ts", "// 別の会社の項目は 404\n", []),
    ("追加項目は通す", "apps/web/features/F4/i.tsx", 'const a = "追加項目";\n', []),
    ("項目を足す", "apps/web/features/F9/j.tsx", "<Button>項目を足す</Button>\n", ["W3"]),
    ("項目「…」", "apps/web/features/F9/k.tsx", "notify(`項目「${n}」を保存しました`);\n", ["W3"]),
    ("この項目を消す", "apps/web/features/F9/l.tsx", "<Button>この項目を消す…</Button>\n", ["W3"]),
    ("確認項目を足す・追加項目を足すは通す", "apps/web/features/F4/m.tsx", '"確認項目を足す"; "追加項目を足す"; `追加項目「${n}」`;\n', []),
    ("ほかの意味の項目は通す", "apps/web/features/F4/n.tsx", '"項目の変更"; "変える項目"; "試験の項目"; aria-label="項目";\n', []),
    (
        "会社が足す項目だけのファイルの裸の項目",
        "apps/web/features/F9/settings/fields-container.tsx",
        'const T = "値が入っている項目は、型を変えられません";\n',
        ["W4"],
    ),
    (
        "会社が足す項目だけのファイルでも注の行と行の後ろの注は通す",
        "apps/api/src/features/F4/ticket-fields/list.ts",
        '// 項目を読む口\nconst a = "追加項目の値を書く"; // 項目の値\n',
        [],
    ),
    ("試験のファイルは見ない", "apps/api/src/z.test.ts", 'const a = "節目";\n', []),
    ("見る所の外は見ない", "11_tickets/K-1.md", "節目・会社の項目\n", []),
    ("会社で足す項目", "apps/web/features/F4/o.tsx", "// 会社で足す項目\n", ["W2"]),
    ("ユーザー定義の項目", "apps/api/src/p.ts", 'const a = "ユーザー定義の項目";\n', ["W2"]),
    ("台帳に項目を足すは通す（台帳の列）", "apps/web/features/F8/q.tsx", 'const a = "台帳に項目を足す";\n', []),
    ("戻せなかった項目「…」は通す（欄の総称）", "apps/web/features/F4/r.tsx", "notify(`戻せなかった項目「${n}」`);\n", []),
    ("通す句の隣の前の呼び方は赤のまま", "apps/web/features/F4/s.tsx", '"台帳に項目を足す"; "項目を足す";\n', ["W3"]),
    ("読めない文字コードは赤", "apps/web/features/F4/t.tsx", "const a = 1;\n".encode() + "節目".encode("shift_jis"), ["W0"]),
    ("キャンバスの絵の節目", "04_design/canvas/X.dc.html", "<span>節目</span>\n", ["W1"]),
    ("キャンバスの作り手の節目", "04_design/canvas_gen/x.py", 's = "節目を足す"\n', ["W1"]),
    ("キャンバスの製品の段取りの節目②は通す", "04_design/canvas/Y.dc.html", "<span>節目②</span>\n", []),
    ("キャンバスは節目だけを見る（項目の句は見ない）", "04_design/canvas/Z.dc.html", "<span>項目を足す</span>\n", []),
    ("後の番号の DB の移しの節目", "packages/db/migrations/20270101000000_x.sql", "select '節目';\n", ["W1"]),
    ("前の番号の DB の移しは見ない（その時の記録）", "packages/db/migrations/20261202130000_x.sql", "select '節目';\n", []),
    ("呼び替えの移しそのものは見ない", "packages/db/migrations/20261224173000_wording.sql", "-- 節目 → マイルストーン\n", []),
    (
        "チケットの画面の追加項目の行のファイルの裸の項目",
        "apps/web/features/F4/items/custom-rows.tsx",
        'const T = "この項目は必須です";\n',
        ["W4"],
    ),
    ("ひらがなのくわしく", "apps/web/features/F10/u.tsx", "<b>くわしく</b>\n", ["W5"]),
    ("漢字の詳しくは通す", "apps/web/features/F10/v.tsx", "<b>詳しく</b>\n", []),
    ("設定の追加項目の口のファイルの裸の項目", "apps/api/src/features/F9/settings/fields.ts", 'const T = "項目が無い";\n', ["W4"]),
]


def selftest() -> int:
    ng = 0
    for name, rel, text, want in CASES:
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            _write(root, rel, text)
            got = sorted(f["rule"] for f in scan(root))
            ok = got == sorted(want)
            print(f"{'OK' if ok else 'NG'} {name}：{got}{'' if ok else f'（{sorted(want)} のはず）'}")
            ng += 0 if ok else 1
    print(f"wording_gate --selftest：{'緑' if ng == 0 else f'赤 {ng}'}（{len(CASES)} 例）")
    return 1 if ng else 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(ROOT))
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    root = Path(a.root)
    n = len(files(root)) + len(w1_files(root))
    if n == 0:
        print(f"wording_gate：見るファイルが 1 つも無い（{root}）。黙って緑にしない")
        return 1
    rc = report(scan(root))
    if rc == 0:
        print(f"wording_gate：緑（見たファイル {n}）")
    return rc


if __name__ == "__main__":
    sys.exit(main())
