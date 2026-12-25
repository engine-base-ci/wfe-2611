#!/usr/bin/env python3
"""K-144 の試験の続き：契約（08_api/openapi.yaml と、その元 05_flow/screen_api.py）が口の実際の振る舞いを書いているか。

  python3 scripts/ci/contract_shape_rules_test.py  010〜014・018・019・021〜028 の行（行 ID は K144-SHAPE-NNN。チケット 11_tickets/K-144.md の表の行と 1 対 1）

  scripts/ci/contract_shape_test.py が 800 行（R-161）を超えたので、行 ID と中身を変えずにこのファイルへ分けた（K-1491）。
  契約・生成物の読み込み・表・口の拾い方は contract_shape_test.py の物を import して使う（写しを持たない）。
  決まりと残りの行は contract_shape_test.py の頭の説明のとおり。
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import contract_shape_test as cs  # noqa: E402  共有の道具（クラス ContractShapeTest は名前で取り込まない：同じ行を 2 度流さない）
from contract_shape_test import (  # noqa: E402
    AGENT_ANSWERS,
    DBC,
    EPS,
    HOOKS_DIR,
    OA,
    PATH_PATTERNS,
    REQUIRED_INPUTS,
    ROOT,
    SA,
    SCHEMAS,
    TYPES,
    UNEXPRESSIBLE_422,
    VALUE_RANGES,
    PENDING_OPS,
    ZOD,
    _portable,
    _uuid_text,
    catalog_status,
    hook_regions,
    is_uuid,
    operation,
    prop,
    ref_name,
    returns_raw,
    statuses_in,
    table_of,
)


class ContractShapeRulesTest(unittest.TestCase):
    _bodies = staticmethod(cs.ContractShapeTest._bodies)   # 体を受ける口 → 入力の形の名前（020 と同じ物を使う）

    def test_K144_SHAPE_010_every_status_a_hook_returns_is_in_the_contract(self) -> None:
        """今ある口の全部（apps/api/src/hooks に並ぶ口）の振る舞いが返しうる状態コードは、全部その口の契約の responses にある（機械で拾う）。
        K-57・K-60 の口に限らない（同意の口の 500 E-PAGE-003 など・PM の続きの指示 2026-11-08）"""
        cat = catalog_status()
        regions = hook_regions()
        for op_id in ("createPairingCode", "downloadBridgeRelease", "createTicket", "consentToTerms", "getCurrentTerms",
                      "createSignup", "verifySignup", "stepUp", "createConversation"):
            self.assertIn(op_id, regions, f"{op_id} の振る舞いを拾えていない（拾い方が壊れた）")
        self.assertIn(500, statuses_in(regions["consentToTerms"][0], cat, regions["consentToTerms"][1]), "同意の口の serverDown（500）を拾えていない")
        # 口の振る舞いを足す所（本物のサーバーと fuzz の的が束ねる一覧 apps/api/src/hooks/all.generated.ts・K-326）は、
        #   全部 apps/api/src/hooks のファイルの register から来る（拾う対象の外に口を置かない）
        listed = (HOOKS_DIR / "all.generated.ts").read_text(encoding="utf-8")
        used = re.findall(r'import \{ register as \w+ \} from "\./([\w-]+)\.js"', listed)
        self.assertTrue(used, "apps/api/src/hooks/all.generated.ts の一覧を読めない")
        outside = [n for n in used
                   if not (HOOKS_DIR / f"{n}.ts").is_file()
                   or not re.search(r"export const register\b", (HOOKS_DIR / f"{n}.ts").read_text(encoding="utf-8"))]
        self.assertEqual(outside, [], "apps/api/src/hooks のファイルの register でない物を一覧から差している")
        missing = []
        for op_id, (block, defs) in sorted(regions.items()):
            declared = {int(k) for k in operation(op_id)[2]["responses"]}
            for st in sorted(statuses_in(block, cat, defs) - declared):
                missing.append(f"{op_id} {st}")
        self.assertEqual(missing, [], "口が返すのに契約に無い状態コード")

    def test_K144_SHAPE_011_raw_answers_declare_a_non_json_content(self) -> None:
        """JSON でなくファイルそのものを返す口（返す答え HookReply に鍵 raw がある）は、200 に JSON 以外の中身の形を書いている。
        回 6：拾うのは「status の鍵を持つ物の中の raw の鍵」だけ（`raw: r` と省略形 `{ raw }`・`, raw }`）。引数や変数の名前 raw・型の `raw?:` は数えない"""
        # 拾い方そのものの確かめ（前の拾い方 \braw: は引数の名前を拾い、省略形を見落とした）
        for sample in ("return { status: 200, body: null, raw: r };", "return { status: 200, body: null, raw };",
                       "return { raw, status: 200, body: null };"):
            self.assertTrue(returns_raw(sample), f"返す答えの raw を拾えていない：{sample}")
        for sample in ("export function parse(raw: unknown) { return { status: 422, body: {} }; }",
                       "const raw = a.input.x; return { status: 200, body: raw };",
                       "type R = { status: number; body: unknown; raw?: Response };"):
            self.assertFalse(returns_raw(sample), f"答えでない raw を拾った：{sample}")
        bad: list[str] = []
        found: list[str] = []
        for op_id, (block, defs) in hook_regions().items():
            text = block + "".join(v for k, v in defs.items() if re.search(rf"\b{k}\(", block))
            if returns_raw(text):
                found.append(op_id)
                ok = operation(op_id)[2]["responses"].get("200", {}).get("content", {})
                if not any(k != "application/json" for k in ok):
                    bad.append(op_id)
        self.assertIn("downloadBridgeRelease", found, "ファイルを返す口を拾えていない（拾い方が壊れた）")
        self.assertEqual(bad, [], "ファイルを返すのに 200 が JSON だけ")

    # ---- 答えの null（R1 #7）
    def test_K144_SHAPE_012_answers_that_return_null_are_nullable(self) -> None:
        """口が null を返す欄（読んで洗い出したもの）は nullable。PC の引き取りは名前（device_label）も返す"""
        want = [
            ("TicketKindChoice", "color"),       # fuzz の赤 ②（ticket_kinds.color は null 可）
            ("BridgeRelease", "update"),         # その OS・CPU の更新が無いと null
            ("BridgeHeartbeat", "browser"),      # 口は ?? null で返す
            ("BridgeDevice", "device_label"),    # sessions.device_label は null 可
            ("BridgeDevice", "last_seen_at"),    # 最初の知らせの前（waiting）は null
            ("BridgeDevice", "version"),         # sessions.bridge_version は null 可
            ("BridgeDevice", "revoke_reason"),   # 生きている PC は null
            ("TicketDetail", "kind"),            # 種別の行が読めないと null
            ("TicketDetail", "stage"),           # 段の行が読めないと null
            ("TicketDetail", "assignee"),        # 担当者がいない（tickets.assignee_member_id は null 可）と null
            ("TicketDraft", "body"),             # 捨てた・使い終わった下書きは body: null（app.ticket_draft_save）
            ("TicketDraft", "saved_at"),         # 同上 saved_at: null
        ]
        for name, field in want:
            self.assertTrue(prop(name, field).get("nullable"), f"{name}.{field} が nullable でない")
        self.assertEqual(prop("BridgeClaim", "device_label").get("type"), "string")

    def test_K144_SHAPE_013_answer_fields_match_nullable_db_columns(self) -> None:
        """答えの形（RESPONSES）の欄が、その口の表の null を許す列と同じ名前なら、契約も null を許す。
        口が null を返さないと言い切れる欄だけ、screen_api.py の NOT_NULL_ANSWERS に理由（15 文字以上）を書いて外す（機械の洗い出し）"""
        exc = getattr(SA, "NOT_NULL_ANSWERS", {})
        bad = []
        for op_id, (_name, props) in SA.RESPONSES.items():
            t = table_of(op_id)
            cols = DBC.get(t, {}) if t else {}
            for k, v in props.items():
                if k in cols and cols[k].get("nullable") and not v.endswith("?") and f"{op_id}.{k}" not in exc:
                    bad.append(f"{op_id}.{k}（{t}.{k} は null 可）")
        self.assertEqual(bad, [], "DB は null を許すのに、答えの形が null を許さない")
        for key, reason in exc.items():
            op_id, _, field = key.partition(".")
            self.assertIn(op_id, SA.RESPONSES, f"NOT_NULL_ANSWERS の {key} の口が無い")
            self.assertIn(field, SA.RESPONSES[op_id][1], f"NOT_NULL_ANSWERS の {key} の欄が無い")
            self.assertGreaterEqual(len(reason), 15, f"NOT_NULL_ANSWERS の {key} の理由が短い")

    def test_K144_SHAPE_014_types_follow_the_contract(self) -> None:
        """画面とサーバーの型（08_api/types.ts）も契約に合う：色は null がある・下書きの id は文字"""
        self.assertRegex(TYPES, r"export type TicketKindChoice = \{[^}]*\bcolor\?: string \| null;")
        self.assertRegex(TYPES, r"export type TicketDraftInput = \{[^}]*\bdraft_id: string;")   # 回 9：必須の欄（類 E）なので ? が付かない

    def test_K144_SHAPE_018_every_op_declares_the_entrance_503(self) -> None:
        """回 6（類 C の続き）：/api/* の全部の口が通る入口（apps/api/src/middleware の tenantContext）が返す状態コード（セッションを解けないときの
        503・E-PAGE-003＝op.ts の sessionUnresolved）を、契約の全部の口の responses と endpoints.json の outputs_4xx（EARS の文つき）に書いている。
        生成の試験で本物の試験が別のファイルにある口（ears-elsewhere）は、その 503 の文の試験を covers に結んでいる（it.todo にしない）"""
        op_src = (ROOT / "apps/api/src/contract/op.ts").read_text(encoding="utf-8")
        mw = "".join(f.read_text(encoding="utf-8") for f in sorted((ROOT / "apps/api/src/middleware").glob("*.ts")) if ".test." not in f.name)
        helpers = set(re.findall(r"export const (\w+) = \(c: Context", op_src))
        statuses: dict[int, set[str]] = {}
        for h in helpers:
            if not re.search(rf"\b{h}\(", mw):
                continue
            body = re.search(rf"export const {h} = \(c: Context.*?\n\}};", op_src, re.S)
            self.assertIsNotNone(body, f"op.ts の {h} の中身を読めない")
            codes = set(re.findall(r'code: "([A-Z]-[A-Z]+-\d{3}|[A-Z_]+)"', body.group(0))) | set(re.findall(r'kanameError\("([A-Z]-[A-Z]+-\d{3})"\)', body.group(0)))  # type: ignore[union-attr]
            for st in re.findall(r"\},\s*(\d{3})\s*\)", body.group(0)):  # type: ignore[union-attr]
                statuses.setdefault(int(st), set()).update(codes)
        statuses |= {int(st): set() for st in re.findall(r"c\.json\([^;]*?,\s*(\d{3})\s*\)", mw)}
        self.assertIn(503, statuses, "入口（middleware）の 503 を拾えていない（拾い方が壊れた）")
        self.assertIn("E-PAGE-003", statuses[503])
        missing = []
        for path, methods in OA["paths"].items():
            if not path.startswith("/"):
                continue
            for method, op in methods.items():
                if not isinstance(op, dict) or "operationId" not in op or op["operationId"] in PENDING_OPS:   # まだ入っていない束の口はその束の回で見る
                    continue
                for st, codes in statuses.items():
                    r = op.get("responses", {}).get(str(st))
                    if r is None:
                        missing.append(f"{op['operationId']} {st}")
                    elif not all(c in r.get("description", "") for c in codes):
                        missing.append(f"{op['operationId']} {st} の説明に {'・'.join(sorted(codes))} が無い")
        self.assertEqual(missing, [], "入口が全部の口で返すのに契約に無い状態コード")
        no_ears = [e.get("operation_id") or e["implementation_path"].split("::")[1] for e in EPS
                   if (e.get("operation_id") or e["implementation_path"].split("::")[1]) not in PENDING_OPS and not any(x["status"] == 503 and x.get("code") == "E-PAGE-003" and "503" in x.get("ears_form", "") for x in e["outputs_4xx"])]
        self.assertEqual(no_ears, [], "endpoints.json の outputs_4xx に入口の 503・E-PAGE-003（EARS の文つき）が無い口")
        mapping = json.loads((ROOT / "07_qa/test-plan/ears-test-mapping.json").read_text(encoding="utf-8"))["mappings"]
        away = json.loads((ROOT / "07_qa/test-plan/ears-elsewhere.json").read_text(encoding="utf-8"))["ops"]
        op_of = {f"{e['method']} {e['path']}": e["implementation_path"].split("::")[1] for e in EPS}
        loose = [m["test_function"] for m in mapping
                 if m["http_code"] == "503" and "E-PAGE-003" in m["ears_text"] and op_of.get(m["endpoint"]) in away
                 and op_of.get(m["endpoint"]) not in PENDING_OPS
                 and m["test_function"] not in away[op_of[m["endpoint"]]].get("covers", {})]
        self.assertEqual(loose, [], "本物の試験が別のファイルにある口の、入口の 503 の生成の試験が covers に結ばれていない（it.todo のまま）")

    def test_K144_SHAPE_019_no_hand_rolled_loose_uuid_check(self) -> None:
        """回 6（類 B の続き・L-008）・K-145 で広げた：画面（apps/web）・口（apps/api/src・前の道すじ apps/api/src/auth を含む）・Bridge（apps/bridge/src）・
        部品（packages/*/src）は、id の形を自前の緩い正規表現で確かめない。拾う形は 2 つ：
          (1) 緩い 36 字 `[0-9a-f-]{36}`（36 個のハイフンが通る）  (2) 版の桁を見ない 8-4-4-4-12 `[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-`（版の桁 0 が通る）
        正式な形の手書きの正規表現（`-[1-8][0-9a-f]{3}-[89ab]…`）は、依存を持てない層の正本 2 ファイル（packages/db/src/id.ts・apps/bridge/src/pairing.ts）にしか無く、
        2 つの文字列は同じ（決まりが分かれない）。ほかは契約の isUuid（z.uuid()）か、その正本を import する。
        緩いと、入口が 422 で断る id を画面は「ある」とみなし、「見つからない」でなく「読み込めない」を出す（/tickets/<版の桁が 0 の 36 字>）。
        試験のファイル（.test・.spec・/test/・/tests/）と生成物は見ない"""
        loose = re.compile(r"\[0-9a-f(?:A-F)?-\]\{36\}")
        no_version = re.compile(r"\[0-9a-f(?:A-F)?\]\{8\}-\[0-9a-f(?:A-F)?\]\{4\}-\[0-9a-f(?:A-F)?\]\{4\}-")
        strict = re.compile(r"\[0-9a-f(?:A-F)?\]\{8\}-\[0-9a-f(?:A-F)?\]\{4\}-\[1-8\]\[0-9a-f(?:A-F)?\]\{3\}-")
        canon = {"packages/db/src/id.ts", "apps/bridge/src/pairing.ts"}
        # 拾い方そのものの見本（壊して確かめる）：緩い 2 形は拾い、正式な形は拾わない
        self.assertTrue(loose.search("const UUID = /^[0-9a-f-]{36}$/i;"))
        self.assertTrue(no_version.search("/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/"))
        self.assertFalse(no_version.search("/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i"))
        self.assertTrue(strict.search("/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i"))
        bad: list[str] = []
        strict_sources: dict[str, str] = {}
        bases = [ROOT / "apps/web", ROOT / "apps/api/src", ROOT / "apps/bridge/src"] + sorted((ROOT / "packages").glob("*/src"))
        for base in bases:
            for f in sorted(base.rglob("*.ts*")):
                rel = f.relative_to(ROOT).as_posix()
                if "node_modules" in rel or "/.next/" in rel or "/.next-prod/" in rel or "/dist/" in rel or re.search(r"(\.test\.|\.spec\.|/tests?/)", rel):
                    continue
                for i, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
                    if loose.search(line) or no_version.search(line):
                        bad.append(f"{rel}:{i}")
                    m = strict.search(line)
                    if m:
                        if rel not in canon:
                            bad.append(f"{rel}:{i}（正式な形でも手書きは正本の外：isUuid か UUID_RE を import する）")
                        else:
                            lit = re.search(r"/\^.*\$/[a-z]*", line)
                            strict_sources[rel] = lit.group(0) if lit else line.strip()
        self.assertEqual(bad, [], "id の形を手書きの正規表現で確かめている（入口と同じ isUuid か、正本の UUID_RE を使う）")
        self.assertEqual(set(strict_sources), canon, "正本の 2 ファイルに正式な形の UUID_RE が無い")
        self.assertEqual(len(set(strict_sources.values())), 1, f"正本 2 つの文字列が違う：{strict_sources}")

    def test_K144_SHAPE_021_required_inputs_keep_the_behaviours_error_and_own_shape(self) -> None:
        """必須の欄を書いた入力の形は x-required-by: hooks を持ち、入口の zod（packages/contracts/src/schemas.ts）ではその欄を .optional() のままにする
        （無いときの答えは口の振る舞いの正本のエラーのまま：登録 E-VAL-004・確認 E-PAGE-006・同意 E-VAL-019。入口が先に VALIDATION_ERROR にしない）。
        型（08_api/types.ts）は必須の欄に ? が付かない。2 つの口が分け合う形は、必須の違う口に自分の形を持たせる（K-712 で記憶の口を外したので、見本の組は残っていない）"""
        bodies = self._bodies()
        for op_id, fields in sorted(REQUIRED_INPUTS.items()):
            name = bodies[op_id]
            sc = SCHEMAS[name]
            self.assertEqual(sc.get("x-required-by"), "hooks", f"{name} に x-required-by: hooks が無い")
            m = re.search(rf"export const {name} = z\.strictObject\(\{{(.*?)\n\}}\);", ZOD, re.S)
            self.assertIsNotNone(m, f"schemas.ts に {name} が無い")
            t = re.search(rf"export type {name} = \{{([^}}]*)\}};", TYPES)
            self.assertIsNotNone(t, f"types.ts に {name} が無い")
            for k in sorted(fields):
                self.assertRegex(m.group(1), rf"\n  {k}: [^\n]*\.optional\(\),", f"schemas.ts の {name}.{k} が .optional() でない（無いときの答えを口に任せる）")  # type: ignore[union-attr]
                self.assertRegex(t.group(1), rf"(?:^\s*|;\s*){k}: ", f"types.ts の {name}.{k} に ? が付いている")  # type: ignore[union-attr]
            sharers = sorted(o for o, n in bodies.items() if n == name and o != op_id)
            self.assertEqual([o for o in sharers if REQUIRED_INPUTS.get(o, set()) != fields], [], f"{name} を必須の違う口と分け合っている")

    # ---- 道の値の値域（類 F・回 9・Q5 回 8 追加-2）
    def test_K144_SHAPE_022_path_values_the_behaviour_rejects_carry_a_range(self) -> None:
        """口が道の値を値域つきで断る（422）なら、契約の道の値の形に値域（pattern）がある。
        downloadBridgeRelease の name：mac・win・英小文字だけでない名前は契約に合い、それ以外の英小文字だけの名前（linux・seed）は合わない。
        見本の名前は本物の DB の試験の RELEASE_NAMES（K144-API-035）と同じ並びで、口の答え（422 か否か）と pattern の判定が 1 対 1。
        ほかの口で、口が道の値・問い合わせを読んでその名前の欄で 422 を返すものは、契約の形に値域（pattern・enum・format・minimum・maximum）がある（機械の洗い出し）"""
        for (op_id, pname), pat in PATH_PATTERNS.items():
            ps = {x["name"]: x for x in operation(op_id)[2].get("parameters", []) if x["in"] == "path"}
            self.assertIn(pname, ps, f"{op_id} に道の値 {pname} が無い")
            self.assertEqual(ps[pname]["schema"].get("pattern"), _portable({"pattern": pat})["pattern"], f"{op_id} の {pname} の値域が違う")
        pat = re.compile(PATH_PATTERNS[("downloadBridgeRelease", "name")])
        src = (ROOT / "apps/api/test/features/contract/k144-contract.test.ts").read_text(encoding="utf-8")
        block = re.search(r"RELEASE_NAMES = \[(.*?)\] as const;", src, re.S)
        self.assertIsNotNone(block, "k144-contract.test.ts に RELEASE_NAMES が無い")
        rows = re.findall(r'\[\s*"((?:[^"\\]|\\.)*)",\s*(true|false)\s*\]', block.group(1))  # type: ignore[union-attr]
        self.assertGreaterEqual(len(rows), 8, "RELEASE_NAMES を読めない")
        wrong = [f"{n!r} は契約に{'合う' if ok == 'true' else '合わない'}はず" for n, ok in rows
                 if bool(pat.fullmatch(json.loads(f'"{n}"'))) != (ok == "true")]
        self.assertEqual(wrong, [], "pattern の判定が口の答え（422 か否か）と合わない")
        for must in ("mac", "win", "linux", "seed"):
            self.assertIn(must, [json.loads(f'"{n}"') for n, _ in rows])
        # 機械の洗い出し：口が読む道の値・問い合わせのうち、その名前の欄で 422 を返すもの
        bad = []
        found = []
        for op_id, (block_src, defs) in hook_regions().items():
            text = block_src + "".join(v for k, v in defs.items() if re.search(rf"\b{k}\(", block_src))
            reads = set(re.findall(r'req\.(?:param|query)\("(\w+)"\)', text))
            for n in sorted(reads):
                if not re.search(rf'(?:invalid\(\s*"{n}"|field:\s*"{n}")', text):
                    continue
                found.append((op_id, n))
                sc = next((x["schema"] for x in operation(op_id)[2].get("parameters", []) if x["name"] == n), None)
                if sc is None or not any(k in sc for k in ("pattern", "enum", "format", "minimum", "maximum")):
                    bad.append(f"{op_id} {n}")
        self.assertIn(("downloadBridgeRelease", "name"), found, "道の値を値域つきで断る口を拾えていない（拾い方が壊れた）")
        self.assertEqual(bad, [], "口が値域つきで 422 にするのに、契約の形に値域が無い道の値・問い合わせ")

    # ---- 体の値の値域（類 G・回 9 の続き・PM の判断 2026-11-09）
    @staticmethod
    def _is_date(v: str) -> bool:
        """JSON Schema の format: date（RFC 3339 の full-date）。暦に在る日だけ"""
        import datetime
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", v):
            return False
        try:
            datetime.date.fromisoformat(v)
        except ValueError:
            return False
        return True

    @staticmethod
    def _fits(v: object, sc: dict) -> bool:
        """契約の欄の形（このチケットで使う言葉だけ）に値が合うか。pattern は JSON Schema と同じく「どこかに合う」（re.search）"""
        if v is None:
            return bool(sc.get("nullable"))
        if "anyOf" in sc:   # 枝は外側の言葉（type など）を引き継ぐ（K-437：start_on の枝 {maxLength: 0}・{format: date} は type を持たない）
            base = {k: x for k, x in sc.items() if k != "anyOf"}
            return any(ContractShapeRulesTest._fits(v, {**base, **x}) for x in sc["anyOf"])
        if "enum" in sc and v not in sc["enum"]:
            return False
        t = sc.get("type")
        if t == "string":
            if not isinstance(v, str):
                return False
            if "pattern" in sc and not re.search(sc["pattern"], v):
                return False
            if len(v) > sc.get("maxLength", 10**9) or len(v) < sc.get("minLength", 0):
                return False
            if sc.get("format") == "date" and not ContractShapeRulesTest._is_date(v):   # 暦に在る日（K-437）
                return False
        elif t == "integer":
            if isinstance(v, bool) or not (isinstance(v, int) or (isinstance(v, float) and v.is_integer())):
                return False
            if v < sc.get("minimum", -10**18) or v > sc.get("maximum", 10**18):
                return False
        elif t == "boolean":
            return isinstance(v, bool) and ("enum" not in sc or v in sc["enum"])
        elif t == "object":
            if not isinstance(v, dict):
                return False
            pn = (sc.get("propertyNames") or {}).get("pattern")
            pn_uuid = (sc.get("propertyNames") or {}).get("format") == "uuid"   # 欄の名前が uuid（K-144 の決め：手で正規表現を書かず format: uuid）
            ap = sc.get("additionalProperties")
            for k, x in v.items():
                if pn and not re.search(pn, k):
                    return False
                if pn_uuid and not _uuid_text(k):
                    return False
                if isinstance(ap, dict) and not ContractShapeRulesTest._fits(x, ap):
                    return False
        elif t == "array":
            if not isinstance(v, list) or len(v) > sc.get("maxItems", 10**9):
                return False
        return True

    @staticmethod
    def _range_cases() -> list[tuple[str, str, object, bool]]:
        """本物の DB の試験の RANGE_CASES（k144-contract.test.ts）。値は JSON。@today・@code:* は見本の値に置き換える"""
        src = (ROOT / "apps/api/test/features/contract/k144-contract.test.ts").read_text(encoding="utf-8")
        block = re.search(r"RANGE_CASES: RangeCase\[\] = \[(.*?)\n\];", src, re.S)
        assert block, "k144-contract.test.ts に RANGE_CASES が無い"
        out = []
        for op, field, raw, ok in re.findall(r'\[\s*"(\w+)",\s*"(\w+)",\s*(.+?),\s*(true|false)\s*\],?\s*(?://[^\n]*)?\n', block.group(1)):
            raw = raw.strip()
            m = re.fullmatch(r'"(.*)"\.repeat\((\d+)\)', raw)
            if m:
                v: object = json.loads(f'"{m.group(1)}"') * int(m.group(2))
            elif raw == "Array.from({ length: 21 }, () => randomUUID())":
                v = ["00000000-0000-4000-8000-000000000000"] * 21
            else:
                v = json.loads(raw)
            sample = {"@today": "2026-01-01", "@code:plain": "ABC234", "@code:lower": "abc234", "@code:fullwidth": "ＡＢＣ２３４",
                      "@code:spaced": " abc-234 "}
            if isinstance(v, str) and v in sample:
                v = sample[v]
            out.append((op, field, v, ok == "true"))
        assert len(out) >= 30, "RANGE_CASES を読めない"
        return out

    def test_K144_SHAPE_023_body_value_ranges_are_in_the_contract(self) -> None:
        """口が値で断る欄のうち書けるもの（VALUE_RANGES）は、その口の入力の形の欄に同じ値域がある。type・format・nullable は変えず、
        入口の zod（schemas.ts）はその欄に値域を足さない（今のエラー ID と文言のまま）。分け合う形は、値域の違う口に自分の形を持たせる（updateConversation）。
        本物の DB の試験の RANGE_CASES（K144-API-039）の値ごとに、契約の判定（合う／合わない）と口の答え（その欄で 422 にしない／する）が 1 対 1"""
        bodies = self._bodies()
        bad = []
        for op_id, fields in sorted(VALUE_RANGES.items()):
            name = bodies[op_id]
            props = SCHEMAS[name]["properties"]
            for k, want in fields.items():
                got = props.get(k, {})
                for key, val in _portable(want).items():
                    if got.get(key) != val:
                        bad.append(f"{op_id}（{name}）.{k}.{key}: 契約 {got.get(key)!r} ／ 口 {val!r}")
            m = re.search(rf"export const {name} = z\.strictObject\(\{{(.*?)\n\}}\);", ZOD, re.S)
            self.assertIsNotNone(m, f"schemas.ts に {name} が無い")
            for k in fields:
                line = re.search(rf"\n  {k}: ([^\n]*),", m.group(1))  # type: ignore[union-attr]
                self.assertIsNotNone(line, f"schemas.ts の {name} に {k} が無い")
                self.assertNotRegex(line.group(1), r"\.(?:regex|min|length|int\(\)\.min|enum|literal|gte|lte|max)\(|z\.enum|z\.literal|\bstr\(",  # type: ignore[union-attr]
                                    f"schemas.ts の {name}.{k} に値域が入った（入口が先に断ると今のエラー ID と文言が変わる）")
        self.assertEqual(bad, [], "口が値で断るのに、契約の欄に値域が無い（または違う）")
        self.assertNotEqual(bodies["updateConversation"], bodies["createConversation"], "updateConversation が createConversation と同じ入力の形のまま（値域が違う）")
        self.assertEqual(SCHEMAS[bodies["updateConversation"]]["properties"].keys(), SCHEMAS[bodies["createConversation"]]["properties"].keys())
        self.assertNotIn("pattern", SCHEMAS[bodies["createConversation"]]["properties"]["title"], "createConversation の title に値域（口は読まない）")
        self.assertNotIn("pattern", SCHEMAS["Conversations"]["properties"]["title"], "答えの形に値域が入った（入力の欄を写さずに書き換えた）")
        wrong = []
        for op_id, field, v, ok in self._range_cases():
            sc = SCHEMAS[bodies[op_id]]["properties"][field]
            if self._fits(v, sc) != ok:
                wrong.append(f"{op_id}.{field}={str(v)[:40]!r}: 契約は{'合う' if self._fits(v, sc) else '合わない'}・口は{'受ける' if ok else '断る'}")
        self.assertEqual(wrong, [], "契約の値域の判定が、口の答え（RANGE_CASES）と合わない")
        self.assertEqual(sorted({o for o, *_ in self._range_cases()}), ["claimPairingCode", "createTicket", "updateConversation"])

    def test_K144_SHAPE_024_unexpressible_rejections_are_explained_in_the_422(self) -> None:
        """契約に書けない値の決まり（今日より前の期限・外部キーの在りか・条件つき など）は、口の振る舞いのまま 422。
        その口の 422 の説明に理由を全部書き、x-unexpressible-422 に同じ並びを持つ（fuzz での扱いは K-62 の受け持ち）。ほかの口は x-unexpressible-422 を持たない"""
        bad = []
        for path, methods in OA["paths"].items():
            for _m, op in methods.items():
                if not isinstance(op, dict) or "operationId" not in op:
                    continue
                o = op["operationId"]
                if o in PENDING_OPS:   # まだ入っていない束の口はその束の回で見る
                    continue
                r = op.get("responses", {}).get("422", {})
                want = UNEXPRESSIBLE_422.get(o)
                if want is None:
                    if "x-unexpressible-422" in r:
                        bad.append(f"{o}: 表に無いのに x-unexpressible-422")
                    continue
                if not r:
                    bad.append(f"{o}: 422 が無い")
                    continue
                if r.get("x-unexpressible-422") != want:
                    bad.append(f"{o}: x-unexpressible-422 {r.get('x-unexpressible-422')} ／ 表 {want}")
                missing = [x for x in want if x not in r.get("description", "")]
                if missing:
                    bad.append(f"{o}: 422 の説明に無い理由 {missing}")
        self.assertEqual(bad, [], "契約に書けない値の決まりが 422 に書かれていない")

    def test_K144_SHAPE_028_query_value_ranges_are_in_the_contract(self) -> None:
        """口が値で断る問い合わせの欄のうち書けるもの（screen_api.py の QUERY_RANGES：operationId → 名前 → JSON Schema の言葉。チケットごとの分は screen_api.d）は、その口の問い合わせの欄に同じ言葉がある（enum・pattern・minLength・maxLength・format・anyOf）。
        表に無い欄は、一覧の共通の形（cursor の pattern・sort の既定の enum・*_id の uuid）のほか値の言葉を持たない（書いたのに表に無い言葉を残さない）。
        契約に書ける決まりは契約に書き、書けない決まりを x-unexpressible-422 で残さない：表の口は x-unexpressible-422 を持たない（K-468）"""
        QUERY_RANGES = SA.QUERY_RANGES
        words = ("enum", "pattern", "minLength", "maxLength", "anyOf", "oneOf")
        generic = {("cursor", "pattern"), ("sort", "pattern"), ("sort", "enum")}
        bad = []
        for _path, methods in OA["paths"].items():
            for _m, op in methods.items():
                if not isinstance(op, dict) or "operationId" not in op:
                    continue
                o = op["operationId"]
                want = QUERY_RANGES.get(o, {})
                params = {x["name"]: x["schema"] for x in op.get("parameters", []) if x["in"] == "query"}
                for name, ws in want.items():
                    if name not in params:
                        bad.append(f"{o}: 問い合わせに {name} が無い")
                        continue
                    for key, val in _portable(ws).items():
                        if params[name].get(key) != val:
                            bad.append(f"{o}.{name}.{key}: 契約 {params[name].get(key)!r} ／ 表 {val!r}")
                for name, sc in params.items():
                    for key in (*words, "format"):
                        if key not in sc or (name, key) in generic or (key == "format" and sc[key] == "uuid"):
                            continue
                        if key not in want.get(name, {}):
                            bad.append(f"{o}.{name}.{key}: 契約にあるのに QUERY_RANGES に無い")
                if want and "x-unexpressible-422" in op.get("responses", {}).get("422", {}):
                    bad.append(f"{o}: 問い合わせの値域を契約に書いたのに x-unexpressible-422 が残っている")
        known = {op["operationId"] for methods in OA["paths"].values() for op in methods.values() if isinstance(op, dict) and "operationId" in op}
        bad += [f"{o}: 契約に無い口" for o in QUERY_RANGES if o not in known]
        self.assertEqual(bad, [], "問い合わせの値域が契約と合わない")

    # ---- 会話と記憶の口の成功の答えの形（類 C/D の続き・回 9）
    def test_K144_SHAPE_025_agent_answers_are_the_shape_the_hooks_return(self) -> None:
        """会話と記憶の口（hooks/agent.ts）の成功の答えは、表の行（Conversations・Memories）ではなく、口が返すとおりの形（AGENT_ANSWERS）。
        本物の答えが形（strict）に合うかは K144-API-037"""
        for op_id, (name, fields) in AGENT_ANSWERS.items():
            r = operation(op_id)[2]["responses"]
            ok = next(v for k, v in r.items() if k.startswith("2"))
            self.assertEqual(ref_name(ok["content"]["application/json"]["schema"]["properties"]["data"]), name, f"{op_id} の成功の答えの形")
            self.assertEqual(SA.RESPONSES.get(op_id), (name, fields), f"screen_api.py の RESPONSES の {op_id}")
            for k, t in fields.items():
                p = prop(name, k)
                self.assertTrue(is_uuid(p) if t == "uuid" else p.get("type") == t, f"{name}.{k} の型が {t} でない")
                self.assertFalse(p.get("nullable"), f"{name}.{k} は null を返さない")

    # ---- 入口の文字の上限と送る量の守り（精査 R1 回 10・D-130.1・PM の判断 2026-11-09）
    def test_K144_SHAPE_026_free_text_has_no_limit_and_bodies_declare_413(self) -> None:
        """D-130.1：自由に書く欄（その欄だけの上限を持たない欄）には文字数の上限を置かない。入口の zod の文字の欄は `z.string()`（`.max(` も一律の上限も無い）。
        契約の入力の形の文字の欄（format の無い type: string）は、口の値域（VALUE_RANGES の maxLength：題名 200 など）がある欄だけ maxLength を持ち、ほかは持たない。
        サーバーを守るため、体を受ける口（POST・PATCH・PUT）は全部、1 回に送る内容が 1MB（1,048,576 バイト）を超えたら 413・PAYLOAD_TOO_LARGE を返す：
        契約の responses に 413（説明に PAYLOAD_TOO_LARGE）、endpoints.json の outputs_4xx に EARS の文つきの 413。本物の試験が別のファイルにある口の 413 の生成の試験は covers に結ばれている"""
        self.assertNotIn("z.string().max(", ZOD, "入口に一律の文字の上限 z.string().max( が残っている（D-130.1）")
        self.assertNotRegex(ZOD, r"\bstr\(", "入口に一律の文字の上限 str( が残っている（D-130.1）")
        bodies = self._bodies()
        ops_of: dict[str, list[str]] = {}
        for o, n in bodies.items():
            ops_of.setdefault(n, []).append(o)
        bad = []
        checked = 0
        for name, ops in sorted(ops_of.items()):
            m = re.search(rf"export const {name} = z\.strictObject\(\{{(.*?)\n\}}\);", ZOD, re.S)
            self.assertIsNotNone(m, f"schemas.ts に {name} が無い")
            for k, p in SCHEMAS[name]["properties"].items():
                if p.get("type") != "string" or p.get("format"):
                    continue
                checked += 1
                if not re.search(rf"\n  {k}: z\.string\(\)(?:\.nullable\(\))?\.optional\(\),", m.group(1)):  # type: ignore[union-attr]
                    bad.append(f"{name}.{k}: 入口の zod が z.string() でない")
                narrower = [x for x in (VALUE_RANGES.get(o, {}).get(k, {}).get("maxLength") for o in ops) if x is not None]
                want = min(narrower) if narrower else None
                if p.get("maxLength") != want:
                    bad.append(f"{name}.{k}: 契約 maxLength {p.get('maxLength')} ／ 口の値域 {want}")
        self.assertGreater(checked, 150, "入力の文字の欄を拾えていない")
        self.assertEqual(bad, [], "自由に書く欄に上限がある、または口の値域の上限が契約と合わない")
        leaked = sorted(f"{n}.{k}" for n, sc in SCHEMAS.items() if n not in ops_of
                        for k, p in sc.get("properties", {}).items() if isinstance(p, dict) and p.get("maxLength") == 10000)
        self.assertEqual(leaked, [], "答えの形に一律の上限 maxLength 10000 が入った")
        missing = []
        for path, methods in OA["paths"].items():
            for method, op in methods.items():
                if not isinstance(op, dict) or method not in ("post", "patch", "put") or "requestBody" not in op:
                    continue
                r = op.get("responses", {}).get("413")
                if not r or "PAYLOAD_TOO_LARGE" not in r.get("description", ""):
                    missing.append(op["operationId"])
        self.assertEqual(missing, [], "体を受けるのに契約の 413（PAYLOAD_TOO_LARGE）が無い口")
        no_ears = [e.get("operation_id") or e["implementation_path"].split("::")[1] for e in EPS
                   if e["method"] in ("POST", "PATCH", "PUT")
                   and not any(x["status"] == 413 and x.get("code") == "PAYLOAD_TOO_LARGE" and "413" in x.get("ears_form", "") for x in e["outputs_4xx"])]
        self.assertEqual(no_ears, [], "endpoints.json の outputs_4xx に 413（EARS の文つき）が無い口")
        mapping = json.loads((ROOT / "07_qa/test-plan/ears-test-mapping.json").read_text(encoding="utf-8"))["mappings"]
        away = json.loads((ROOT / "07_qa/test-plan/ears-elsewhere.json").read_text(encoding="utf-8"))["ops"]
        op_of = {f"{e['method']} {e['path']}": e["implementation_path"].split("::")[1] for e in EPS}
        loose = [m["test_function"] for m in mapping
                 if m["http_code"] == "413" and op_of.get(m["endpoint"]) in away
                 and m["test_function"] not in away[op_of[m["endpoint"]]].get("covers", {})]
        self.assertEqual(loose, [], "本物の試験が別のファイルにある口の 413 の生成の試験が covers に結ばれていない")
        self.assertTrue(all(m["test_function"].endswith("_too_large") or re.search(r"_too_large_\d+$", m["test_function"]) for m in mapping if m["http_code"] == "413"),
                        "413 の生成の試験の名前が too_large でない（05_flow/build_testplan.py の classify）")

    # ---- 黙った切り捨てと、決めていない上限（精査 R1 回 12 追加-3・D-130.3・D-130.4）
    # 契約の口の振る舞い（apps/api/src/hooks と apps/api/src/features）で、入力を `.slice(0, 数)` で黙って切る所は、ここに理由つきで載せたものだけ。
    #   人が自由に書く欄（区画・下書き・記憶の本文と題・会話の名前）は切らない（D-130.1・D-130.4）。載せた所は人が書く欄でない（日付の形・外の理由のログ・Bridge が送る値）
    SLICE_ALLOWED: dict[str, list[tuple[str, str]]] = {
        # K-1614：探した結果の並び（言葉で当たったチケット＋近いチケット）を、頼まれた件数にそろえる
        "apps/api/src/features/F7/search/tickets.ts": [("words.slice(0, input.limit - near.length)", "DB から取った検索の結果の並びを、頼まれた件数にそろえる（入力でない）")],
        # K-475：保存した条件の一覧（DB から上限 +1 件取った行を、超えたかを見た後に上限の 500 件に戻す・K-351 の credentials/list.ts と同じ形）
        "apps/api/src/features/F7/saved-views/list.ts": [("rows.slice(0, LIST_MAX)", "DB から上限 +1 件取った行を、超えたかを見た後に上限の 500 件に戻す（入力でない）")],
        "apps/api/src/features/F4/create-ticket/input.ts": [("toISOString().slice(0, 10)", "日本時間の今日を日付の形にする（入力でない）")],
        "apps/api/src/features/F1/sign-up/index.ts": [("reason.slice(0, 200)", "外の照合サービスの失敗の理由を記録と運営への知らせに残す（入力でない）")],
        "apps/api/src/features/F1/sign-up/pwned.ts": [("hash.slice(0, 5)", "漏れたパスワードの照合に送るハッシュの頭 5 字（k-匿名・入力でない）")],
        "apps/api/src/features/F3/connect-pc/code.ts": [("slice(0, LABEL_MAX)", "Bridge が送る PC の名前（人が書く欄でない・D-130.4 の外。報告で PM に申し送り）")],
        "apps/api/src/features/F3/connect-pc/hooks.ts": [("[...v].slice(0, max)", "Bridge が送る自己診断の 1 行の名前・詳しく・直し方・番号（人が書く欄でない）"),
                                                         ("slice(0, HEALTH_MAX)", "Bridge が送る点検の並び（人が書く欄でない）"),
                                                         ("slice(0, 40)", "Bridge が送る版の名前（人が書く欄でない）")],
        # K-1510：1 往復の確かめの失敗の理由は Bridge が送る値で、制御文字を除いて 500 字に切る（K1510-API-004・人が書く欄でない）
        "apps/api/src/features/F3/connect-pc/probe.ts": [("slice(0, DETAIL_MAX)", "Bridge が送る確かめの失敗の理由を 500 字に切る（K1510-API-004 の決まり・人が書く欄でない）")],
        # K-161：一覧は limit+1 件を DB から取り、続きがあるかを見てから limit 件に切る（入力でない・DB 側で絞った後の行）
        "apps/api/src/features/F5/approve-complete/queue.ts": [("rows.slice(0, limit)", "DB から limit+1 件取った行を、続きの有無を見た後に limit 件に戻す（入力でない）")],
        # K-351：預けたログイン情報の一覧（DB から上限 +1 件取った行を、上限を超えたかを見た後に上限の件数に戻す）
        "apps/api/src/features/F3/credentials/list.ts": [("rows.slice(0, LIST_MAX)", "DB から上限 +1 件取った行を、超えたかを見た後に上限の 500 件に戻す（入力でない）")],
        # K-677：ページの版の一覧（DB から VERSIONS_MAX+1 件取った行を、超えたかを見た後に VERSIONS_MAX 件に戻す・入力でない）
        "apps/api/src/features/F9/knowledge/versions.ts": [("rows.slice(0, VERSIONS_MAX)", "DB から VERSIONS_MAX+1 件取った版の行を、超えたかを見た後に 200 件に戻す（入力でない）")],
        # K-92：チケットの一覧も同じ形（DB から limit+1 件取った行を、次の分の有無を見た後に limit 件に戻す）
        "apps/api/src/features/F4/ticket-list/hooks.ts": [("const page = q.byDay ? rows : rows.slice(0, q.limit);", "DB から limit+1 件取った行を、次の分の有無を見た後に limit 件に戻す（入力でない）")],
        "apps/api/src/features/F4/ticket-list/tree.ts": [("rest.slice(0, limit)", "DB から取った行を、続きの有無を見た後に limit 件に戻す（入力でない）")],
        # K-686：似たページを探す口（読むだけ・書かない）。本文は比べるための頭 500 字だけを関数に渡す（保存しない）。答えは上位 3 件
        "apps/api/src/features/F9/knowledge/similar.ts": [("slice(0, BODY_HEAD)", "似ているかを比べるためだけに本文の頭 500 字を渡す（チケットの決め・どこにも書かない・入力を黙って切って残すのではない）"),
                                                         ("rows.slice(0, SIMILAR_LIMIT)", "DB の関数が返した似ている順の行を、上位 3 件に戻す（入力でない）")],
        # K-676：ナレッジの木（DB から TREE_MAX+1 件取ったフォルダとページを、超えたかを見た後に TREE_MAX 件に戻す・入力でない）
        "apps/api/src/features/F9/knowledge/tree.ts": [("allFolders.slice(0, TREE_MAX)", "DB から TREE_MAX+1 件取ったフォルダの行を、超えたかを見た後に TREE_MAX 件に戻す（入力でない）"),
                                                        ("allPages.slice(0, TREE_MAX - folders.length)", "DB から取ったページの行を、フォルダと合わせて TREE_MAX 件に戻す（入力でない）")],
        # K-62：Bridge（PC）が送る途中の様子の形。人が書く欄でない。返事（reply）は契約の上限（REPLY_MAX 200000）と同じ、1 行の文は 400 字（D-129.46 の要約と同じ大きさ）
        "apps/api/src/features/F5/delegate/records.ts": [("slice(0, 30)", "Bridge が送る todo の並びの数（人が書く欄でない）"),
                                                          ("slice(0, 4)", "Bridge が送る開いている窓の並びの数（人が書く欄でない）"),
                                                          ("[...wellFormed(s)].slice(0, max)", "Bridge が送る欄（道具の名前・対象・todo の文・止めた先・セッションの id・返事 200000 字・途中の 1 行 400 字。人が書く欄でない）を文字（コードポイント）の単位で切る 1 か所の clip。呼ぶ所は clip(…) の 10 か所（K62-API-033・K62-API-082）")],
        # K-461：知らせの一覧（DB から limit+1 件取った行を次の分の有無を見た後に limit 件に戻す）と、payload の写しを短くする clip（文字の単位）
        "apps/api/src/features/F7/notifications/list.ts": [("rows.slice(0, q.limit)", "DB から limit+1 件取った行を、次の分の有無を見た後に limit 件に戻す（入力でない）")],
        "apps/api/src/features/F7/notifications/shape.ts": [("Array.from(s).slice(0, CLIP_MAX)", "payload の写しを短くする（人が書く入力でない・文字（コードポイント）の単位で切る）")],
        # 統合の枝（段11〜13）の口：一覧の上限・日付の形・ログの断りの頭・宛ての伏せ字・PC の結果・前からの行の引用（人が書く入力を黙って切る所は無い）
        "apps/api/src/features/F10/audit/list.ts": [("rows.slice(0, q.limit)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F10/audit/patterns.ts": [("v.slice(0, 10)", "日時の字の頭の日付の部分を暦に在るかの確かめに使う（入力を切って残すのではない）")],
        "apps/api/src/features/F10/audit/search.ts": [("rows.slice(0, n)", "DB から読んだ 1 回分の行を、読む数 n に揃える（入力でない）"),
                                                       ("hits.slice(0, q.limit)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F10/me/email.ts": [("email.slice(0, Math.min(2, at))", "知らせに出すメールの宛てを頭 2 字だけ見せて伏せる（入力を切って残すのではない）")],
        "apps/api/src/features/F11/portal/questions.ts": [("slice(0, QUESTION_CHARS)", "PC（AI）が返した結果の字を質問の長さにそろえる（人が書く欄でない）")],
        "apps/api/src/features/F12/inquiries/read.ts": [("rows.slice(0, limit)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F12/notices/list.ts": [("rows.slice(0, LIST_MAX)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F12/ops/inbox-reply.ts": [("word.slice(0, 40)", "DB の断りの言葉をログに頭 40 字だけ残す（入力でない）")],
        "apps/api/src/features/F12/ops/inbox-update.ts": [("word.slice(0, 40)", "DB の断りの言葉をログに頭 40 字だけ残す（入力でない）")],
        "apps/api/src/features/F12/ops/invoices-mail.ts": [("month.slice(0, 4)", "確かめ済みの年月 YYYY-MM から年を取り出す（入力を切って残すのではない）")],
        "apps/api/src/features/F12/ops/invoices-pdf.ts": [("toISOString().slice(0, 10)", "月の終わりの日を日付の形にする（入力でない）")],
        "apps/api/src/features/F12/ops/notices/incident.ts": [("word.slice(0, 40)", "DB の断りの言葉をログに頭 40 字だけ残す（入力でない）")],
        "apps/api/src/features/F12/ops/notices/read.ts": [("rows.slice(0, LIST_MAX)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F12/ops/plans/read.ts": [("rows.slice(0, LIST_MAX)", "DB から上限 +1 件取った行を、続きの有無を見た後に上限の件数に戻す（入力でない）")],
        "apps/api/src/features/F12/ops/plans/write.ts": [("toISOString().slice(0, 10)", "日付の字が暦に在るかを比べる（入力を切って残すのではない）")],
        "apps/api/src/features/F12/ops/team-edit.ts": [("String(r.error).slice(0, 40)", "DB の断りの言葉をログに頭 40 字だけ残す（入力でない）")],
        "apps/api/src/features/F9/knowledge/review.ts": [("cps.slice(0, LINE_MAX)", "食い違いの点の文に、前から在るページの行を 60 字まで引く（書いた本文は切らない・見せる文の引用）")],
        "apps/api/src/features/F9/knowledge/tree-parts/shared-rows.ts": [("xs.slice(0, left)", "共有された物の行を、木の上限の残りの数に戻す（入力でない）")],
    }

    def _migration_texts(self) -> list[tuple[str, str]]:
        idx = (ROOT / "packages/db/src/migrations.generated.ts").read_text(encoding="utf-8")
        m = re.search(r"export const MIGRATIONS = \[(.*?)\]", idx, re.S)
        self.assertIsNotNone(m, "packages/db/src/migrations.generated.ts に MIGRATIONS が無い")
        names = re.findall(r'"(\d{4}_[^"]+\.sql|\d{14}_[^"]+\.sql)"', m.group(1))  # type: ignore[union-attr]
        return [(n, (ROOT / "packages/db/migrations" / n).read_text(encoding="utf-8")) for n in names]

    def _last_function(self, name: str) -> str:
        body = ""
        for _n, t in self._migration_texts():
            for mm in re.finditer(rf"create or replace function {re.escape(name)}\(.*?\nend \$\$;", t, re.S | re.I):
                body = mm.group(0)
        self.assertTrue(body, f"{name} の定義が migration に無い")
        return body

    def test_K144_SHAPE_027_free_text_is_not_silently_cut_and_has_no_undecided_limit(self) -> None:
        """D-130.3・D-130.4：区画の 20,000 字・下書きの 180,000 バイトの上限を外し、会話の名前を黙って切らない（上限も置かない）。守りは送る量 1MB だけ。
        (1) 契約の口の振る舞い（hooks と features）の `.slice(0, …)` は SLICE_ALLOWED（理由つき）にあるものだけ
        (2) 作る口に区画と下書きの上限（SECTION_MAX・DRAFT_MAX_BYTES・バイト数の比べ）が無い
        (3) 効いている（MIGRATIONS の順で最後の）app.agent_conversation_set が名前を left( で切らない
            （K-712 で記憶を直す口と app.agent_memory_edit を外したので、記憶の本文と題の分は見ない）
        (4) app.ticket_drafts の大きさの決まり（ticket_drafts_body_check：pg_column_size(body) <= 200000）を、0090 より後の migration が外す
        本物の DB で長い区画・下書き・記憶・会話の名前が一字も欠けずに残るかは K144-API-043"""
        bad = []
        files = sorted([*(ROOT / "apps/api/src/hooks").glob("*.ts"), *(ROOT / "apps/api/src/features").rglob("*.ts")])
        for f in files:
            if ".test." in f.name:
                continue
            rel = f.relative_to(ROOT).as_posix()
            allowed = self.SLICE_ALLOWED.get(rel, [])
            for i, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
                if not re.search(r"\.(?:slice|substring|substr)\(\s*0\s*,", line):
                    continue
                if not any(a in line for a, _why in allowed):
                    bad.append(f"{rel}:{i}: {line.strip()[:100]}")
        self.assertEqual(bad, [], "契約の口で入力を黙って切っている（D-130.4）。人が書く欄でないなら SLICE_ALLOWED に理由つきで載せる")
        ct = "".join((ROOT / "apps/api/src/features/F4/create-ticket" / n).read_text(encoding="utf-8") for n in ("input.ts", "hooks.ts"))
        for word in ("SECTION_MAX", "DRAFT_MAX_BYTES", "byteLength"):
            self.assertNotIn(word, ct, f"作る口に区画・下書きの上限 {word} が残っている（D-130.3）")
        conv = self._last_function("app.agent_conversation_set")
        title_line = re.search(r"\btitle = (case .*?end),", conv, re.S)
        self.assertIsNotNone(title_line, "app.agent_conversation_set の title が読めない")
        self.assertNotIn("left(", title_line.group(1), "app.agent_conversation_set が会話の名前を left( で切っている（D-130.4）")  # type: ignore[union-attr]
        later = [n for n, t in self._migration_texts() if n > "0090"
                 and re.search(r"alter table app\.ticket_drafts\s+drop constraint (?:if exists )?ticket_drafts_body_check", t, re.I)]
        self.assertTrue(later, "app.ticket_drafts の大きさの決まり（pg_column_size(body) <= 200000）を外す migration が無い（D-130.3）")


if __name__ == "__main__":
    unittest.main(verbosity=2)
