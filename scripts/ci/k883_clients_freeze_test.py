#!/usr/bin/env python3
"""K-883 の試験：取引先の表（clients・client_contacts）を目録で凍結に移す（消さない・コードが使い始めたら flow_db_gate の FD3 で赤）。

  python3 scripts/ci/k883_clients_freeze_test.py      行 ID は K883-DB-NNN（チケット 11_tickets/K-883.md の表の行と 1 対 1）

見ること：目録（03_architecture/db-catalog.json）の区分と理由・凍結の範囲（client_groups は行の守りが読んでいるので今は凍結にしない・
client_requests と acceptances は依頼と検収で使うので骨格のまま）・使い始めたら赤になること（本物の検査の道具 check_catalog に、
わざと使うコードを渡す）・今のコードは使っていないこと・表は消さないこと（migration は変えない）・文書（ER 図・目録の写し）。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import flow_db_gate as G  # noqa: E402

CATALOG = ROOT / "03_architecture" / "db-catalog.json"
CATALOG_JSON = ROOT / "03_architecture" / "catalog.json"
CATALOG_MD = ROOT / "03_architecture" / "catalog.md"
ER = ROOT / "03_architecture" / "ER図.md"
MIGRATION_0074 = ROOT / "packages" / "db" / "migrations" / "0074_clients.sql"
FROZEN_NOW = ("clients", "client_contacts")
FROZEN_TOTAL = 62  # 今まで 60 ＋ この葉の 2 つ


def tables() -> dict[str, dict]:
    return json.loads(CATALOG.read_text(encoding="utf-8"))["tables"]


class ClientsFreeze(unittest.TestCase):
    def test_K883_DB_001_two_tables_frozen_with_reason(self) -> None:
        """目録で clients・client_contacts が frozen・理由に D-155.35（取引先を持たない）と「使わない」を書く"""
        t = tables()
        for name in FROZEN_NOW:
            self.assertEqual(t[name]["class"], "frozen", name)
            why = t[name]["why"]
            self.assertIn("D-155.35", why, name)
            self.assertIn("使わない", why, name)

    def test_K883_DB_002_range_of_the_freeze(self) -> None:
        """凍結の範囲：client_groups は今は凍結にしない（internal のまま・行の守りが読む）・client_requests と acceptances は skeleton のまま"""
        t = tables()
        self.assertEqual(t["client_groups"]["class"], "internal")
        self.assertEqual(t["client_requests"]["class"], "skeleton")
        self.assertEqual(t["acceptances"]["class"], "skeleton")

    def test_K883_DB_003_using_them_turns_red(self) -> None:
        """使い始めたら赤：本物の check_catalog に、2 つの表を使うコードを渡すと FD3 が表ごとに 1 件ずつ出る（ほかの表は出ない）"""
        cat = json.loads(CATALOG.read_text(encoding="utf-8"))
        refs = {"clients": {"apps/api/src/x.ts"}, "client_contacts": {"apps/api/src/y.ts"}, "client_requests": {"apps/api/src/z.ts"}}
        fails = G.check_catalog(cat, G.migration_tables(str(ROOT)), refs, set())
        fd3 = [f for f in fails if f.startswith("FD3")]
        self.assertEqual(len(fd3), 2, fd3)
        self.assertTrue(any("clients " in f for f in fd3), fd3)
        self.assertTrue(any("client_contacts" in f for f in fd3), fd3)
        self.assertEqual([f for f in fails if not f.startswith("FD3")], [], fails)

    def test_K883_DB_004_code_does_not_use_them_now(self) -> None:
        """今のコード（apps・packages の src）は 2 つの表を使っていない。flow_db_gate.py 本体が 0 で終わる"""
        refs = G.src_refs(str(ROOT))
        for name in FROZEN_NOW:
            self.assertNotIn(name, refs, f"{name} を使うコード：{sorted(refs.get(name, []))}")
        r = subprocess.run([sys.executable, "scripts/ci/flow_db_gate.py"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("FD3", r.stdout)

    def test_K883_DB_005_tables_are_kept(self) -> None:
        """消さない：migration で 2 つの表は作られたまま（drop が無い）・0074 は作る文を持ったまま"""
        made = G.migration_tables(str(ROOT))
        for name in FROZEN_NOW:
            self.assertIn(name, made, name)
        sql = MIGRATION_0074.read_text(encoding="utf-8")
        self.assertIn("create table if not exists clients (", sql)
        self.assertIn("create table if not exists client_contacts (", sql)
        self.assertNotRegex(sql.lower(), r"drop table")

    def test_K883_DB_006_er_notes(self) -> None:
        """ER 図：clients と client_contacts の行に「凍結（K-883」の字・client_groups の行には付けない"""
        lines = ER.read_text(encoding="utf-8").splitlines()
        row = {n: next(l for l in lines if l.startswith(f"| **`{n}`**")) for n in (*FROZEN_NOW, "client_groups")}
        for name in FROZEN_NOW:
            self.assertIn("凍結（K-883", row[name], name)
            self.assertIn("D-155.35", row[name], name)
        self.assertNotIn("凍結（K-883", row["client_groups"])

    def test_K883_DB_007_generated_catalog_follows(self) -> None:
        """目録の写し（catalog.json・catalog.md）：2 つの表が frozen・凍結の表の数が 62・名前の並びに 2 つが入る"""
        db = {d["table"]: d for d in json.loads(CATALOG_JSON.read_text(encoding="utf-8"))["db"]}
        for name in FROZEN_NOW:
            self.assertEqual(db[name]["class"], "frozen", name)
        self.assertEqual(db["client_groups"]["class"], "internal")
        md = CATALOG_MD.read_text(encoding="utf-8")
        m = re.search(r"^凍結の表（(\d+)）：(.*)$", md, re.M)
        self.assertIsNotNone(m, "catalog.md に凍結の表の行が無い")
        self.assertEqual(int(m.group(1)), FROZEN_TOTAL)
        for name in FROZEN_NOW:
            self.assertIn(f"`{name}`", m.group(2), name)
        self.assertEqual(sum(1 for d in db.values() if d["class"] == "frozen"), FROZEN_TOTAL)

    def test_K883_DB_008_counts_agree(self) -> None:
        """数が合う：目録の frozen の数＝62＝catalog.json の frozen の数。区分は 3 つの外に出ない"""
        t = tables()
        self.assertEqual(sum(1 for v in t.values() if v["class"] == "frozen"), FROZEN_TOTAL)
        self.assertTrue(all(v["class"] in G.CLASSES and v.get("why") for v in t.values()))


if __name__ == "__main__":
    unittest.main()
