#!/usr/bin/env python3
"""K-144 の試験：契約（08_api/openapi.yaml と、その元 05_flow/screen_api.py）が口の実際の振る舞いを書いているか。

  python3 scripts/ci/contract_shape_test.py        001〜009・015〜017・020 の行（行 ID は K144-SHAPE-NNN。チケット 11_tickets/K-144.md の表の行と 1 対 1）
  python3 scripts/ci/contract_shape_rules_test.py  010〜014・018・019・021〜028 の行（ファイルの上限 800 行で分けた・K-1491。行 ID と中身は分ける前のまま）

  契約・生成物の読み込み・表（REQUIRED_INPUTS ほか 6 つ・contract_shape.d の断片を足す）・口の拾い方（hook_regions ほか）は、このファイルだけに置く。
  contract_shape_rules_test.py はここを import して使う（写しを持たない）。

  作り手を回した後の生成物（08_api/openapi.yaml・packages/contracts/src/schemas.ts・08_api/types.ts）を読んで確かめる。
  口の振る舞いそのもの（本物の DB で叩いた答えが契約の形に合うか）は apps/api/test/features/contract/k144-contract.test.ts が見る。
  決まり（D-129.42・2026-11-08 決める人）：
    ・入力の形は、契約で知らない項目を許さない（additionalProperties: false）。入口は前から strict（z.strictObject）
    ・uuid の欄は、契約に正式な uuid の形（format: uuid）を書き、入口で厳しく確かめる（422）。中で 500 になる道を残さない
    ・口が返す状態コード・答えの中身の形（null を含む）は、全部契約に書く（K-62 の契約の fuzz が赤にしないため）
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import re
import sys
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "05_flow"))
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import doc_shape as _DS  # noqa: E402  本文 1 枚の文書の木の形（K-432・K-437）
import email_patterns as _EP  # noqa: E402  登録・ログインのメールの形（K-1117）
from portable_regex import walk as _portable  # noqa: E402  作り手が契約に書くときの直し（\s \S \d \w を JS と同じ字に・K-1117）。表の字はそのまま、比べる前に当てる


def _load_screen_api():
    spec = importlib.util.spec_from_file_location("screen_api_k144", ROOT / "05_flow" / "screen_api.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # type: ignore[union-attr]
    return mod


SA = _load_screen_api()
OA = yaml.safe_load((ROOT / "08_api" / "openapi.yaml").read_text(encoding="utf-8"))
SCHEMAS = OA["components"]["schemas"]
DBC = json.loads((ROOT / "08_api" / "db-columns.json").read_text(encoding="utf-8"))["tables"]
EPS = json.loads((ROOT / "08_api" / "endpoints.json").read_text(encoding="utf-8"))["endpoints"]
ZOD = (ROOT / "packages" / "contracts" / "src" / "schemas.ts").read_text(encoding="utf-8")
REGISTRY = (ROOT / "packages" / "contracts" / "src" / "registry.ts").read_text(encoding="utf-8")
TYPES = (ROOT / "08_api" / "types.ts").read_text(encoding="utf-8")


def _pending_ops() -> frozenset[str]:
    """束の回：同じ版のまだ入っていない束のチケットの apis:（その束の回と版の回で見る口）。束の回でなければ空。
    外す元が読めない回は黙って外さず SystemExit（scripts/ci/ci_scope_pending.py と同じ）"""
    import os
    import ci_scope_pending
    pending, err = ci_scope_pending.read_file(os.environ)
    if err:
        raise SystemExit(f"外す元が読めない（{err}）")
    if not pending["tickets"]:
        return frozenset()
    rows = ci_scope_pending.ticket_rows.read_json(str(ROOT / "11_tickets" / "tickets.json"))["tickets"]
    want = set(pending["tickets"])
    return frozenset(str(o) for t in rows if t.get("id") in want for o in (t.get("apis") or []))


PENDING_OPS = _pending_ops()

# INPUTS・RESPONSES の欄の型の名前として作り手（05_flow/build_api.py の _ftype）が表せるもの。後ろの ? は null を許す（any には付けない）
VOCAB = {"string", "integer", "number", "boolean", "object", "array", "uuid", "uuid[]", "string[]"}

# 類 E（回 9・Q5 回 8 追加-1）：口が「無い」ことで 422 にする入力の欄（必須の欄）。読んで洗い出した根拠つき。
#   入口の zod は前から全部 .optional()（契約に required が 1 つも無かった）なので、必須の確かめと文言は口の振る舞いが持っている。
#   ここに無い口の入力の形は required を持たない（条件つきで要る欄＝stepUp の code・種別ごとの必須の区画は required にしない）
REQUIRED_INPUTS: dict[str, set[str]] = {
    "completeTicket": {"conditions_confirmed"},   # apps/api/src/features/F5/approve-complete/complete.ts（入力は conditions_confirmed だけ・必須・K-578）
    "returnApproval": {"note"},                       # apps/api/src/features/F5/approve-complete/decide.ts（無い・空は 422 E-VAL-020・K-163）
    "createSignup": {"email", "name", "password"},     # apps/api/src/features/F1/sign-up/input.ts:40〜47（E-VAL-004・010・005。無いと空と同じ）。company_name は空でよい（D-125.135）
    "verifySignup": {"token"},                         # apps/api/src/features/F1/verify-email/index.ts:227（無い・空は 422 E-PAGE-006・K52-API-015）
    "requestPasswordReset": {"email"},                 # apps/api/src/features/F1/password-reset/index.ts（無い・空・形違いは 422 E-VAL-004・K-313）
    "signInWithPassword": {"email", "password"},       # apps/api/src/features/F1/login/sign-in.ts の input（無い・空は 422 E-VAL-008・K301-API-009）
    "verifySignInCode": {"pending"},                   # apps/api/src/features/F1/login/sign-in-code.ts の input（待ちの印が無いと 422。code と backup_code はどちらか 1 つ・条件つき）
    "requestAdminRecovery": {"pending"},               # apps/api/src/features/F1/admin-recovery/index.ts の input（待ちの印が無いと 422・K-302 と同じ・K305-API-011）
    "confirmTwoFactor": {"code"},                      # apps/api/src/features/F1/two-factor/index.ts（無い・空・6 けたでないは 422 欄 code・K311-API-007）
    "resetPassword": {"token", "new_password"},       # apps/api/src/features/F1/password-reset/index.ts（無い・文字でないは 422・K-314）
    "changePassword": {"current_password", "new_password"},   # apps/api/src/features/F1/change-password/index.ts（無い・文字でないは 422・欄ごと・K312-API-005・007）
    "setMyPassword": {"new_password"},                 # apps/api/src/features/F1/change-password/index.ts（無い・文字でないは 422・K312-API-017）
    "renamePasskey": {"name"},                         # apps/api/src/features/F1/passkeys/index.ts（無い・空・41 文字以上・制御文字は 422・欄 name・K-309）
    "consentToTerms": {"agree", "terms_version_id", "privacy_version_id"},   # apps/api/src/features/F1/consent-terms/index.ts:72・88〜90（E-VAL-019・同意する版の ID が要る）
    "claimPairingCode": {"code"},                      # apps/api/src/features/F3/connect-pc/code.ts:28。device_label・machine_id は送らなくてよい
    "saveMyTicketDraft": {"draft_id"},                 # apps/api/src/features/F4/create-ticket/hooks.ts:170
    "createTicket": {"title", "scope_id", "kind_id", "assignee_member_id", "due_on"},   # apps/api/src/features/F4/create-ticket/input.ts:28〜38
    "reportJobProgress": {"kind"},                     # apps/api/src/features/F5/delegate/bridge.ts（kind が無い・決まった値でないは 422・K62-API-032）
    "finishBridgeJob": {"state"},                      # apps/api/src/features/F5/delegate/bridge.ts（state が無い・3 つ以外は 422・K62-API-032）
}
# 体を受ける作った口のうち、無いことで 422 にする欄を持たないもの（理由つき。新しく作った口はどちらかに載せる）
NO_REQUIRED_INPUTS: dict[str, str] = {
    "startTwoFactor": "password は口が見る：パスワードの無い人は 409・E-AUTH-020 を先に返し、ある人で空なら 422 欄 password（入口の 422 で 409 に届かなくしない・K311-API-022）",
    "createPairingCode": "体は空の形（K-57）。{} で 201",
    "sendHeartbeat": "health・protocol・version はどれも無くてよい（無ければ空の並び・古い印として扱う・connect-pc/hooks.ts:136〜145）",
    "resendSignupEmail": "体は空の形。申し込みの印は頭 x-signup-token で受ける（D-128.142）",
    "createConversation": "incognito だけを読み、無ければ普通の会話（hooks/agent.ts:35）。{} で 201",
    "updateConversation": "title・starred_at・incognito は無ければ変えない（hooks/agent.ts:42〜47）。{} で 200",
    "delegateTicket": "使わない理由 no_spec_reason は無くてよい（K-565）。{} で 201。知らない欄は 422（K62-API-030）",
    "takeBridgeJob": "wait_sec・protocol・idle はどれも無くてよい（無ければ 0・古い印・いま動いている）。bridge.ts の takeBridgeJob（K-62）",
    "callKanameTool": "input が無ければ {} として道具に渡す（tools.ts・K-62）",
    "approveApproval": "体は空の形（K-162）。{} で 201。知らない欄は 422（契約の strict）",
    "dismissSetupTasks": "key は無くてよい（無ければ箱を閉じる・K-250）。{} で 201",
    "stepUp": "password か passkey のどちらか 1 つ（条件つき・K-309）。どちらも無ければ口が 422（apps/api/src/hooks/auth.ts）",
}
# 類 F（回 9・Q5 回 8 追加-2）：道の値を口が値域つきで断る（422）口。契約の道の値の形に値域（pattern）を書く
PATH_PATTERNS: dict[tuple[str, str], str] = {
    # apps/api/src/features/F3/connect-pc/hooks.ts:191（mac・win）・200（それ以外の英小文字だけの名前は 422）・202〜204（ほかは目録の名前か 404）
    ("downloadBridgeRelease", "name"): r"^(?:mac|win|[\s\S]*[^a-z][\s\S]*)$",
    # apps/api/src/features/F5/delegate/tools.ts:40（ticket_read と会話の道具 8 つ以外は 422・K-62）
    ("callKanameTool", "name"): r"^(?:ticket_read|guard_report|spec_check|draft_propose|draft_read|goal_set|goal_remove|ledger_set|ledger_remove|duty_set|duty_remove|remember|knowledge_open)$",
}

# 類 G（回 9 の続き・PM の判断 2026-11-09）：契約の形に合う値を口が 422 で断る体の値。書ける値域は契約の欄に足す（type・format・nullable は変えない＝入口の zod は変わらない）。
#   値域は口が受ける値の集合より狭く書かない（狭いと契約の外の値を口が受けて fuzz の ST201）。書けない分だけ広く、その分は UNEXPRESSIBLE_422 に理由を書く
CODE_SEP = "\\s\\-‐‑‒–—―ー−－"
CODE_CHAR = "2-9A-HJKMNP-Za-hjkmnp-z２-９Ａ-ＨＪＫＭＮＰ-Ｚａ-ｈｊｋｍｎｐ-ｚ"
VALUE_RANGES: dict[str, dict[str, dict]] = {
    "createTicket": {   # apps/api/src/features/F4/create-ticket/input.ts の checkCreate
        "title": {"pattern": "\\S", "maxLength": 200},                                  # TITLE_MAX（前後の空白を落として空は 422・生の字で 200 字まで・NFKC で整えない・K-437）
        "due_on": {"pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", "format": "date"},         # 日付の形・暦に在る日（K-437）。今日より前は 409 E-VAL-012（時刻で決まる）
        "start_on": {"anyOf": [{"maxLength": 0}, {"format": "date"}]},                    # 空は「無し」・暦に在る日（K-437・0000-00-00 を口が断るので format: date）
        "priority": {"type": "string", "maxLength": 40, "pattern": "^[a-z0-9-]*$"},      # 空は既定（中）。値は会社の優先度のマスタの key（在るかは口が見る 422・v1.0.4 K-1424）
        "estimate_minutes": {"anyOf": [{"type": "integer", "minimum": 0, "maximum": 100000},
                                       {"type": "string", "pattern": "^(?:0*(?:[0-9]{1,5}|100000))?$"}], "nullable": True},   # :52〜61
        "notify_member_ids": {"maxItems": 20},                                           # :75〜81
        # K-437：payload.ts の checkFields・checkSpecs・checkBody（本文の木は doc_shape・K-432 と同じ定義）
        "fields": {"propertyNames": {"format": "uuid"},
                   "additionalProperties": {"anyOf": [{"type": "string"}, {"type": "number"}, {"type": "boolean"},
                                                      {"type": "array", "items": {"type": "string"}}], "nullable": True}},
        "specs": {"maxItems": 50},
        "links": {"maxItems": 20, "uniqueItems": True, "items": {"type": "object", "required": ["kind", "other_ticket_id"], "additionalProperties": False,
                                                                 "properties": {"kind": {"enum": ["related", "derived_from"]}, "other_ticket_id": {"type": "string", "format": "uuid"}}}},   # K-581：payload.ts の checkLinks
        "copy": {"maxItems": 6, "uniqueItems": True, "items": {"enum": ["body", "assignee", "fields", "specs", "links", "children"]}},   # K-438：duplicate.ts の COPY_NAMES
        "body": {"required": ["doc"], "propertyNames": {"pattern": "^doc$"}, "properties": {"doc": _DS.doc_schema()}},
    },
    "claimPairingCode": {   # apps/api/src/features/F3/connect-pc/code.ts:27〜36（NFKC・大文字・区切りを落として、見分けやすい英数字 6 けた。32 字まで）
        "code": {"maxLength": 32, "pattern": f"^[{CODE_SEP}]*(?:[{CODE_CHAR}][{CODE_SEP}]*){{6}}$"},
    },
    "updateConversation": {"title": {"pattern": "\\S"}},   # apps/api/src/hooks/agent.ts:42〜43（改行を空白にして前後を落とし、空は 422）
    "createSignup": {   # apps/api/src/features/F1/sign-up/input.ts:37〜47
        "email": {"pattern": _EP.LOGIN_EMAIL},   # 部品の z.email() の形を前後の空白で挟んだ物（K-1117）
        "name": {"pattern": "\\S", "maxLength": 100},
        "company_name": {"maxLength": 100},
        "password": {"minLength": 12},
    },
    "verifySignup": {"token": {"pattern": "\\S"}},      # apps/api/src/features/F1/verify-email/index.ts:226〜227（空は 422・形が違えば 410）
    "signInWithPassword": {"email": {"pattern": "\\S"}, "password": {"pattern": "\\S"}, "invitation": {"pattern": "\\S", "maxLength": 512}},   # apps/api/src/features/F1/login/sign-in.ts（空は 422 E-VAL-008・K301-API-009。invitation は任意・空白だけ・512 文字を超えると 422・K852-API-024）
    "verifySignInCode": {"code": {"pattern": "\\S", "maxLength": 64}, "backup_code": {"pattern": "\\S", "maxLength": 64}, "invitation": {"pattern": "\\S", "maxLength": 512}},   # apps/api/src/features/F1/login/sign-in-code.ts（空・64 文字を超えると 422 E-VAL-009・K302-API-012。invitation は任意・512 文字まで・K852-API-024）
    "renamePasskey": {"name": {"pattern": "\\S"}},     # apps/api/src/features/F1/passkeys/index.ts（空・空白だけは 422・K-309）
    "confirmTwoFactor": {"code": {"pattern": "\\S", "maxLength": 64}},   # apps/api/src/features/F1/two-factor/index.ts（空・64 文字を超えると入口で 422 欄 code・6 けたでないは口が 422 欄 code・K311-API-007）
    "delegateTicket": {"no_spec_reason": {"pattern": "\\S", "maxLength": 500}},   # apps/api/src/features/F5/delegate/people.ts・app.ticket_delegate（使わない理由・1〜500 字・K-565）
    "finishBridgeJob": {"result": {"maxLength": 200000}},   # apps/api/src/features/F5/delegate/bridge.ts（REPLY_MAX・K62-API-032）。その欄だけの上限（K-62）
    "consentToTerms": {"agree": {"enum": [True]}},      # apps/api/src/features/F1/consent-terms/index.ts:72（true でなければ 422 E-VAL-019）
}
# 契約に書けない値の決まり（口の振る舞いのまま 422）。422 の説明と x-unexpressible-422 に書く。fuzz での扱いは K-62 の受け持ち
UNEXPRESSIBLE_422: dict[str, list[str]] = {
    "claimPairingCode": ["NFKC で英数字になる字（① など）"],
    "updateConversation": ["名前が null（空と同じ）"],
    "changePassword": ["漏れたことのあるパスワード（E-VAL-011）", "12 文字より短い・128 文字を超える新しいパスワード（E-VAL-005・E-VAL-026・文字の数で数える）", "今のパスワードが違う（欄 current_password）"],   # K-312
    "setMyPassword": ["漏れたことのあるパスワード（E-VAL-011）", "12 文字より短い・128 文字を超える新しいパスワード（E-VAL-005・E-VAL-026・文字の数で数える）"],   # K-312
    "createSignup": ["漏れたことのあるパスワード（E-VAL-011）", "制御文字・NFKC で形や長さが変わるメール・名前・会社名"],
    "stepUp": ["2 段階を使う人のコードが空（条件つき）", "password も passkey も無い・password が空（どちらか 1 つ・K-309）", "passkey が object でない"],
    "renamePasskey": ["NFKC と前後の空白を除いて 41 文字以上の名前", "制御文字（改行・タブ・NUL など）を含む名前"],
    "consentToTerms": ["無い版の ID（版の ID の在りか）"],
    "dismissSetupTasks": ["任意でない項目・知らない key"],   # K-250：key は形（string）だけ契約に書け、任意の項目（credentials）かは口が決める
}
# 会話と記憶の口（hooks/agent.ts）の成功の答えの形（類 C/D の続き）：表の行ではなく、口が返すとおりの形
AGENT_ANSWERS: dict[str, tuple[str, dict[str, str]]] = {
    "createConversation": ("ConversationCreated", {"id": "uuid", "conversation_id": "uuid"}),   # hooks/agent.ts:37
    "updateConversation": ("ConversationUpdated", {"id": "uuid", "ok": "boolean"}),             # hooks/agent.ts:50
}

# チケットごとのファイル（contract_shape.d/K-xxx.py）の分を足す（K-325）。足せるのはこの 6 つの表だけ（OA・SCHEMAS などの読んだ値は足させない）
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
from registry_d import merge_py  # noqa: E402
import credential_patterns as _CP  # noqa: E402

FRAGMENT_NAMES = ("REQUIRED_INPUTS", "NO_REQUIRED_INPUTS", "PATH_PATTERNS", "VALUE_RANGES", "UNEXPRESSIBLE_422", "AGENT_ANSWERS")
merge_py(globals(), ROOT / "scripts" / "ci" / "contract_shape.d", names=FRAGMENT_NAMES,
         helpers={"CODE_SEP": CODE_SEP, "CODE_CHAR": CODE_CHAR, "_CP": _CP})

# 口の振る舞い（hooks）の入口。ここに並ぶ口が全部、拾う対象（K-57・K-60 だけでなく今ある口の全部・PM の続きの指示 2026-11-08）
HOOKS_DIR = ROOT / "apps/api/src/hooks"
# 共通の処理（apps/api/src/contract/op.ts）のうち、hooks から呼ばれて状態コードを返すもの
SHARED_HELPERS = {"unwritable": {403, 404}}


def operation(op_id: str) -> tuple[str, str, dict]:
    for path, methods in OA["paths"].items():
        for method, op in methods.items():
            if isinstance(op, dict) and op.get("operationId") == op_id:
                return path, method, op
    raise AssertionError(f"契約に {op_id} が無い")


def ref_name(s: dict) -> str:
    return s["$ref"].rsplit("/", 1)[-1]


def prop(schema_name: str, field: str) -> dict:
    sc = SCHEMAS[schema_name]
    assert field in sc["properties"], f"{schema_name} に {field} が無い"
    return sc["properties"][field]


def table_of(op_id: str) -> str | None:
    """口の表（08_api/endpoints.json）。契約に無い口（RESPONSES にだけある名前）は None"""
    for e in EPS:
        oid = e.get("operation_id") or e["implementation_path"].split("::")[1]
        if oid == op_id:
            return e.get("table") or e["path"].split("/")[3]
    return None


def is_uuid(p: dict) -> bool:
    return p.get("type") == "string" and p.get("format") == "uuid"


def _uuid_text(s: str) -> bool:
    """正式な uuid の字か（版の桁 1〜8・変種の桁 8〜b・36 字。入口の isUuid と同じ決まりを python の uuid で見る）"""
    import uuid as _uuid
    try:
        u = _uuid.UUID(s)
    except ValueError:
        return False
    return len(s) == 36 and str(u) == s.lower() and 1 <= u.version <= 8 if u.variant == _uuid.RFC_4122 else False


def catalog_status() -> dict[str, int]:
    """エラーの正本（packages/errors）の ID → 状態コード（cls → STATUS_OF）"""
    idx = (ROOT / "packages/errors/src/index.ts").read_text(encoding="utf-8")
    block = re.search(r"STATUS_OF[^{]*\{([^}]*)\}", idx)
    assert block, "packages/errors/src/index.ts に STATUS_OF が無い"
    status_of = {k: int(v) for k, v in re.findall(r"(\w+):\s*(\d{3})", block.group(1))}
    cat = (ROOT / "packages/errors/src/catalog.ts").read_text(encoding="utf-8")
    out: dict[str, int] = {}
    for code, cls in re.findall(r'"(E-[A-Z]+-\d{3})":\s*\{\s*"id":\s*"E-[A-Z]+-\d{3}",\s*"cls":\s*"(\w+)"', cat):
        out[code] = status_of[cls]
    assert out, "エラーの正本が読めない"
    return out


def hook_blocks(src: str) -> dict[str, str]:
    """hooks のファイルを口（operationId）ごとの中身に分ける（`    opName: {` の行から次の同じ深さの行まで）"""
    heads = list(re.finditer(r"^    (\w+): \{\s*$", src, re.M))
    out = {}
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(src)
        out[m.group(1)] = src[m.start():end]
    return out


_DEF = re.compile(r"^(\s*)(?:export\s+)?(?:const\s+(\w+)\s*(?::[^=]*)?=|(?:async\s+)?function\s+(\w+))", re.M)


def definitions(src: str) -> dict[str, str]:
    """ファイルの中の名前つきの定義（const・function。入れ子も）→ その中身（次の同じ深さかより浅い定義・return { の行まで）"""
    lines = src.split("\n")
    out: dict[str, str] = {}
    for i, line in enumerate(lines):
        m = _DEF.match(line)
        if not m:
            continue
        ind = len(m.group(1))
        if line.rstrip().endswith(";"):
            out[m.group(2) or m.group(3)] = line  # 1 行で終わる定義（const OS = new Set([…]);）
            continue
        j = i + 1
        while j < len(lines):
            n = lines[j]
            k = len(n) - len(n.lstrip())
            if n.strip() and k <= ind and re.match(r"\s*(?:export\s+|const\s|let\s|(?:async\s+)?function\s|return\s|\}\s*$|\};?\s*$)", n):
                break
            j += 1
        body = "\n".join(lines[i:j + 1])
        if not hook_blocks(body):  # 口を並べる工場（connectPcHooks など）は定義として辿らない（口ごとに分けて見る）
            out[m.group(2) or m.group(3)] = body
    return out


def _imported_files(path: pathlib.Path, src: str) -> list[pathlib.Path]:
    """そのファイルが相対で import するファイル（.js → .ts）と、同じフォルダの .ts（入力の確かめが別のファイルにある口）"""
    out = []
    for rel in re.findall(r'from\s+"(\.{1,2}/[^"]+)"', src):
        f = (path.parent / rel).resolve()
        f = f.with_suffix(".ts") if f.suffix == ".js" else f
        if f.exists() and "contract" not in f.parts[-2:]:
            out.append(f)
            out += [g for g in sorted(f.parent.glob("*.ts")) if g != f and not g.name.endswith(".test.ts")]
    return list(dict.fromkeys(out))


def op_block(src: str, op: str) -> str | None:
    """機能のファイルの中の口 op の中身（`op: {` から対になる `}` まで）。1 行の形（`op: { before: … },`）も、どの深さの複数行の形も読む（K-185）"""
    m = re.search(rf"^\s+{re.escape(op)}:\s*\{{", src, re.M)
    if not m:
        return None
    depth, i = 0, m.end() - 1
    while i < len(src):
        ch = src[i]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return src[m.start():i + 1]
        i += 1
    return None


def _ops_by_id() -> dict[str, tuple[str, str, dict]]:
    return {op["operationId"]: (path, method, op) for path, methods in OA["paths"].items() for method, op in methods.items()
            if isinstance(op, dict) and "operationId" in op}


def _namespace_run(files: list[pathlib.Path], texts: dict, name: str, defs: dict[str, str]) -> str | None:
    """`import * as <name> from "./x.js"` のファイルの run の中身。そのファイルの定義と、そのファイルが読むファイルの定義を defs に足す"""
    for f in files[1:]:
        m = re.search(rf'import \* as {re.escape(name)} from "(\.{{1,2}}/[^"]+)"', texts[f])
        if not m:
            continue
        g = (f.parent / m.group(1)).resolve()
        g = g.with_suffix(".ts") if g.suffix == ".js" else g
        if not g.exists():
            continue
        src = g.read_text(encoding="utf-8")
        own = definitions(src)
        for h in [g] + _imported_files(g, src):
            if h.parent == HOOKS_DIR:
                continue
            for k, v in definitions(h.read_text(encoding="utf-8")).items():
                defs.setdefault(k, v)
        return own.get("run")
    return None


def hook_regions() -> dict[str, tuple[str, dict[str, str]]]:
    """今ある口の全部（apps/api/src/hooks/*.ts に並ぶ口）→（振る舞いの中身・そこから呼べる定義）。
    中身の書き方は 3 つ：その場の { before: async … }／機能のフォルダの hooks に預ける { ...h["op"] }／機能の関数に預ける { before: f.name, input: fn }"""
    out: dict[str, tuple[str, dict[str, str]]] = {}
    listed: set[str] = set()   # hooks のファイルが { ...h["op"] } で並べた口（拾えなければ黙って外さずに赤・K-185）
    for hf in sorted(HOOKS_DIR.glob("*.ts")):
        src = hf.read_text(encoding="utf-8")
        files = [hf] + _imported_files(hf, src)
        defs: dict[str, str] = {}
        texts = {}
        for f in files:
            t = f.read_text(encoding="utf-8")
            texts[f] = t
            for k, v in definitions(t).items():
                defs.setdefault(k, v)
        for op_id, block in hook_blocks(src).items():
            out[op_id] = (block, defs)
        for m in re.finditer(r"(\w+):\s*\{([^{}]*)\}", src):
            op_id, body = m.group(1), m.group(2)
            if op_id in out and "before:" not in body and "...h[" not in body:
                continue
            parts = []
            for ref in re.findall(r'\.\.\.h\["(\w+)"\]', body):
                listed.add(ref)
                for f in files[1:]:
                    b = hook_blocks(texts[f]).get(ref) or op_block(texts[f], ref)   # 1 行の形も読む（K-185）
                    if b:
                        parts.append(b)
                        break
            for name in re.findall(r"(?:before|input|after):\s*(?:\w+\.)?(\w+)", body):
                if name in defs:
                    parts.append(defs[name])
                else:   # 機能の束（K-800 の adminFeature）の bind：名前空間の import（import * as name）のファイルの run を辿る（統合の直し・PM 2026-11-28）
                    run = _namespace_run(files, texts, name, defs)
                    if run:
                        parts.append(run)
            # その場の矢印（before: (a) => readX(appPool, a)）：呼んだ名前の定義を辿る（統合の直し・PM 2026-11-28）
            for name in re.findall(r"(?:before|input|after):\s*\([^)]*\)\s*=>\s*(\w+)\(", body):
                if name in defs:
                    parts.append(defs[name])
            if parts:
                out[op_id] = ("\n".join(parts), defs)
        # 機能のファイルが口の一覧ごと返す（return createXHooks(d.appPool)）：機能のファイルの口の中身を読む（統合の直し・PM 2026-11-28）
        for made in re.findall(r"return\s+(\w+Hooks)\(", src):
            for f in files[1:]:
                if f.parent == HOOKS_DIR or not re.search(rf"\b(?:function|const)\s+{made}\b", texts[f]):
                    continue
                for op_id, (_m, _p, _o) in _ops_by_id().items():
                    if op_id in out:
                        continue
                    b = op_block(texts[f], op_id)
                    if b:
                        out[op_id] = (b, defs)
    assert out, "hooks の口が 1 本も拾えない（apps/api/src/hooks の書き方が変わった）"
    lost = sorted(listed - set(out))
    assert not lost, f"hooks のファイルに並ぶのに中身を読めない口：{', '.join(lost)}（書き方が変わった・拾い方を直す）"
    return out


def statuses_in(block: str, cat: dict[str, int], defs: dict[str, str] | None = None, depth: int = 3) -> set[int]:
    """口の中身が返しうる状態コード（機械で拾う）：
    数の literal（status: 404）・状態を最初の引数に取る関数の呼び出し（fail(404, …)・reply(410, …)・fromCatalog(500, …)・ok(201, …)）・
    正本の ID だけを渡す呼び出し（fromCatalog("E-…")・fail("E-…")。kanameError は体を作るだけなので数えない）・
    同じファイル群の定義の呼び出し（invalid(…)・serverDown()・parseSignup(…)・大文字の定数 NO_TOKEN など。depth 段まで辿る）・
    共通の処理（unwritable）"""
    defs = defs or {}
    s = {int(x) for x in re.findall(r"\bstatus:\s*(\d{3})\b", block)}
    s |= {int(x) for x in re.findall(r"\b\w+\(\s*([1-5]\d\d)\s*,", block)}
    for code in re.findall(r'\b(\w+)\(\s*"(E-[A-Z]+-\d{3})"(\s*,\s*[1-5]\d\d\b)?', block):
        if code[0] in ("kanameError", "KanameError"):
            continue
        assert code[1] in cat, f"エラーの正本に {code[1]} が無い"
        # 状態を 2 つ目の引数で直に渡す呼び出し（fromCatalog("E-PAGE-003", 503)・bare("E-…", 404)）はその数（統合の直し 2026-11-28：
        #   状態を直に書いた所はその数を正とする）。渡さない呼び出しは正本の分類の数
        s.add(int(code[2].split(",")[1]) if code[2] else cat[code[1]])
    for name, extra in SHARED_HELPERS.items():
        if re.search(rf"\b{name}\(", block):
            s |= extra
    if depth > 0:
        for name, body in defs.items():
            used = re.search(rf"\b{name}\(", block) or (name.isupper() and re.search(rf"\b{name}\b", block))
            if used and body not in block:
                s |= statuses_in(body, cat, defs, depth - 1)
    return s



def returns_raw(text: str) -> bool:
    """返す答え（status の鍵を持つ物の書き方）に鍵 raw があるか。`raw: <値>` と省略形 `raw`（, か } が続く）の両方を拾う。
    引数・変数の名前の raw、型の `raw?:`（; で区切る型の書き方）は拾わない（K144-SHAPE-011・回 6）"""
    for obj in re.findall(r"\{[^{}]*\}", text):
        if not re.search(r"(?:^\{|,)\s*status\s*:", obj):
            continue
        if re.search(r"(?:^\{|,)\s*raw\s*(?::|,|\})", obj):
            return True
    return False


K144 = "apps/api/test/features/contract/k144-contract.test.ts"
K144_LEAVES = "apps/api/test/features/contract/k144.d"   # 葉ごとのファイル（K-<番号>.ts）の置き場（K-378）
UUID_ROW = re.compile(r'\["K144-API-\d{3,5}",\s*"(\w+)",\s*"(path|query)",\s*"(\w+)"\]')


def k144_uuid_rows(root: pathlib.Path = ROOT) -> list[tuple[str, str, str, str]]:
    """入口の uuid の行の全部：(口, path か query, 値の名前, 書いてあるファイル)。
    本体 k144-contract.test.ts の UUID_PARAM_CASES の中と、置き場 k144.d の葉ごとのファイル（K-<番号>.ts）の字から拾う（K-378）。
    葉のファイルは字のどこに在っても拾う（読む所 k144-leaves.ts が「字から拾った行＝動く行」を確かめる）"""
    src = (root / K144).read_text(encoding="utf-8")
    block = re.search(r"UUID_PARAM_CASES = \[(.*?)\] as const;", src, re.S)
    if block is None:
        raise AssertionError("UUID_PARAM_CASES が無い")
    rows = [(*r, K144) for r in UUID_ROW.findall(block.group(1))]
    place = root / K144_LEAVES
    leaves = sorted((f for f in place.glob("K-*.ts") if re.fullmatch(r"K-[1-9]\d*\.ts", f.name)), key=lambda f: int(f.stem[2:])) if place.is_dir() else []
    for f in leaves:
        rows += [(*r, f"{K144_LEAVES}/{f.name}") for r in UUID_ROW.findall(f.read_text(encoding="utf-8"))]
    return rows


class ContractShapeTest(unittest.TestCase):
    # ---- 作り手が書ける形（R1 #3）
    def test_K144_SHAPE_001_input_and_answer_types_are_in_the_generator_vocabulary(self) -> None:
        """INPUTS・RESPONSES の欄の型の名前は、作り手が契約に書ける名前だけ（uuid・uuid[] を足した）。知らない名前を黙って string にしない"""
        bad = []
        for table in ("INPUTS", "RESPONSES"):
            for op_id, (_name, props) in getattr(SA, table).items():
                for k, v in props.items():
                    if v == "any" and table == "INPUTS":
                        continue
                    base = v[:-1] if v.endswith("?") else v
                    if base not in VOCAB:
                        bad.append(f"{table}.{op_id}.{k}={v}")
        self.assertEqual(bad, [], "作り手が表せない型の名前")

    # ---- 入力の知らない項目（R1 #4）
    def test_K144_SHAPE_002_every_request_body_rejects_unknown_fields(self) -> None:
        """要求の体の形は、全部 additionalProperties: false（入口の z.strictObject と同じ）。表の行の入力（*Input）と INPUTS の形の両方"""
        names = {ref_name(op["requestBody"]["content"]["application/json"]["schema"])
                 for methods in OA["paths"].values() for op in methods.values()
                 if isinstance(op, dict) and "requestBody" in op}
        names |= {n for n, _ in SA.INPUTS.values()}
        self.assertIn("PairingCodeInput", names)
        missing = sorted(n for n in names if SCHEMAS[n].get("additionalProperties") is not False)
        self.assertEqual(missing, [], "知らない項目を許している入力の形")

    def test_K144_SHAPE_003_pairing_code_input_is_empty_and_closed(self) -> None:
        """fuzz の赤 ③：createPairingCode の体は空の形で、知らない項目を許さない"""
        sc = SCHEMAS[ref_name(operation("createPairingCode")[2]["requestBody"]["content"]["application/json"]["schema"])]
        self.assertEqual(sc["properties"], {})
        self.assertIs(sc.get("additionalProperties"), False)

    # ---- uuid の欄（R1 #5・D-129.42）
    def test_K144_SHAPE_004_every_id_field_of_hand_written_inputs_is_uuid(self) -> None:
        """INPUTS の欄で名前が *_id のものは uuid、*_ids のものは uuid の並び（機械の決まり。口の中の正規表現に頼らない）"""
        bad = []
        for _op, (name, props) in SA.INPUTS.items():
            for k in props:
                p = SCHEMAS[name]["properties"][k]
                if k.endswith("_id") and not is_uuid(p):
                    bad.append(f"{name}.{k}")
                if k.endswith("_ids") and not (p.get("type") == "array" and is_uuid(p.get("items") or {})):
                    bad.append(f"{name}.{k}")
        self.assertEqual(bad, [], "uuid の形を契約に書いていない id の欄")

    @staticmethod
    def _id_params() -> list[tuple[str, str, str, dict]]:
        """契約の全部の口（まだ作っていない口も）の、id の道の値と問い合わせ：道は名前が id か id で終わるもの（:id・:qid・:pid・:mid）、
        問い合わせは名前が *_id・*_ids のもの（口ごとの QUERIES と一覧の scope_id）"""
        out = []
        for path, methods in OA["paths"].items():
            for _m, op in methods.items():
                if not isinstance(op, dict):
                    continue
                for x in op.get("parameters", []):
                    n = x["name"]
                    if (x["in"] == "path" and n.endswith("id")) or (x["in"] == "query" and re.search(r"_ids?$", n)):
                        out.append((op["operationId"], x["in"], n, x["schema"]))
        return out

    def test_K144_SHAPE_015_every_id_path_value_and_query_is_uuid(self) -> None:
        """回 2 の差し戻し（R1 #5）：道の値（:id だけでなく :qid・:pid・:mid）と問い合わせの *_id（listClientRequests の client_id、listScopes の layer_id、
        listAuditEvents の member_id・ticket_id、listCredentials の tenant_id など）も、契約に format: uuid（*_ids は uuid の並び）。作り手の決まりで全部の口に"""
        params = self._id_params()
        names = {(i, n) for _o, i, n, _s in params}
        # K-92：listTickets の kind_id・assignee_id は契約から外した（まだ使えない絞り込み・422・E-VAL-018）。拾い方の見本は契約に残る欄に替えた
        # 段の統合：後の葉が問い合わせを替えた 3 つ。client_id は段11 の K-892（listClientRequests の問い合わせを state だけに・D-155）、
        #   plan_id は段12 の K-987（listPlanHistory の問い合わせを plan_key に）が外し、tenant_id は段11 の K-837（getNotificationSettings）が
        #   workspace_id に替えた。拾い方の見本は今の契約に残る workspace_id にする
        for must in [("path", "qid"), ("path", "pid"), ("path", "mid"), ("query", "layer_id"),
                     ("query", "actor_member_id"), ("query", "workspace_id"), ("query", "parent_id")]:
            self.assertIn(must, names, f"{must} を拾えていない（拾い方が壊れたか、口が消えた）")
        bad = [f"{o} {i}:{n}" for o, i, n, sc in params
               if not (is_uuid(sc) if not n.endswith("_ids") else sc.get("type") == "array" and is_uuid(sc.get("items") or {}))]
        self.assertEqual(bad, [], "uuid の形を契約に書いていない道の値・問い合わせ")

    def test_K144_SHAPE_016_registry_carries_uuid_params_for_the_entrance(self) -> None:
        """入口（apps/api/src/contract/op.ts）が道の値と問い合わせの uuid を確かめられるよう、作り手（scripts/ci/contract.mjs）が
        registry の口ごとに uuidParams（契約で format: uuid の道の値と問い合わせの名前）を出している。契約と 1 対 1"""
        # K-1491：want は名前（*_id・*_ids）で絞る _id_params でなく、契約の全部の道の値と問い合わせのうち uuid（か uuid の並び）の物から作る。
        #   作り手（contract.mjs）は名前を見ずに format: uuid で拾う。*_id でない uuid の問い合わせ（deleteTicketMilestone の move_to）が初めて出た
        want: dict[str, set[str]] = {}
        for _path, methods in OA["paths"].items():
            for _m, op in methods.items():
                if not isinstance(op, dict):
                    continue
                for x in op.get("parameters", []):
                    sc = x.get("schema") or {}
                    if x["in"] in ("path", "query") and (is_uuid(sc) or is_uuid(sc.get("items") or {})):
                        want.setdefault(op["operationId"], set()).add(x["name"])
        blocks = re.split(r'\n  \{\n', REGISTRY)
        got: dict[str, set[str]] = {}
        for b in blocks:
            m = re.search(r'"operationId":\s*"(\w+)"', b)
            if not m:
                continue
            u = re.search(r'"uuidParams":\s*\[([^\]]*)\]', b)
            self.assertIsNotNone(u, f"registry の {m.group(1)} に uuidParams が無い")
            got[m.group(1)] = set(re.findall(r'"(\w+)"', u.group(1)))  # type: ignore[union-attr]
        self.assertTrue(got, "registry を読めない")
        diff = sorted(f"{o}: 契約 {sorted(want.get(o, set()))} ／ registry {sorted(got.get(o, set()))}"
                      for o in set(want) | set(got) if want.get(o, set()) != got.get(o, set()))
        self.assertEqual(diff, [], "registry の uuidParams が契約と合わない")

    def test_K144_SHAPE_005_known_uuid_fields_and_nullability(self) -> None:
        """口が uuid として確かめている欄（全文検索で洗い出したもの）は全部 format: uuid。送らなくてよい印の machine_id だけ null を許す"""
        want = {
            ("BridgeClaimInput", "machine_id"): True,
            ("TicketCreateInput", "scope_id"): False,
            ("TicketCreateInput", "kind_id"): False,
            ("TicketCreateInput", "assignee_member_id"): False,
            ("TicketCreateInput", "parent_ticket_id"): False,
            ("TicketCreateInput", "draft_id"): False,
            ("TicketCreateInput", "source_draft_id"): False,
            ("TicketDraftInput", "draft_id"): False,
            ("TermsConsentInput", "terms_version_id"): False,
            ("TermsConsentInput", "privacy_version_id"): False,
        }
        for (name, field), nullable in want.items():
            p = prop(name, field)
            self.assertTrue(is_uuid(p), f"{name}.{field} が format: uuid でない: {p}")
            self.assertEqual(bool(p.get("nullable")), nullable, f"{name}.{field} の null")
        items = prop("TicketCreateInput", "notify_member_ids").get("items") or {}
        self.assertTrue(is_uuid(items), f"TicketCreateInput.notify_member_ids の中身が uuid でない: {items}")

    def test_K144_SHAPE_006_generated_zod_checks_uuid_at_the_entrance(self) -> None:
        """作り手（scripts/ci/contract.mjs）が、入口の形（packages/contracts/src/schemas.ts）を z.uuid() にしている。並びの中身も"""
        def body(name: str) -> str:
            m = re.search(rf"export const {name} = z\.strictObject\(\{{(.*?)\n\}}\);", ZOD, re.S)
            self.assertIsNotNone(m, f"schemas.ts に {name} が無い")
            return m.group(1)  # type: ignore[union-attr]
        self.assertRegex(body("TicketDraftInput"), r"\n  draft_id: z\.uuid\(\)\.optional\(\),")
        self.assertRegex(body("BridgeClaimInput"), r"\n  machine_id: z\.uuid\(\)\.nullable\(\)\.optional\(\),")
        self.assertRegex(body("TicketCreateInput"), r"\n  notify_member_ids: z\.array\(z\.uuid\(\)\)\.optional\(\),")
        self.assertRegex(body("TermsConsentInput"), r"\n  terms_version_id: z\.uuid\(\)\.optional\(\),")

    # ---- 契約に無い応答（R1 #6）
    def test_K144_SHAPE_007_release_file_answers_are_all_in_the_contract(self) -> None:
        """fuzz の赤 ①：配布物の受け取りは 200（JSON の期限つき URL か、ファイルそのもの）・404（NOT_FOUND と E-CONN-014）・422・503（E-PAGE-007）"""
        _p, _m, op = operation("downloadBridgeRelease")
        r = op["responses"]
        ok = r["200"]["content"]
        self.assertEqual(ref_name(ok["application/json"]["schema"]["properties"]["data"]), "BridgeReleaseLink")
        self.assertEqual(ok.get("application/octet-stream", {}).get("schema"), {"type": "string", "format": "binary"})
        for code in ("404", "422", "503"):
            self.assertIn(code, r, f"downloadBridgeRelease に {code} が無い")
        self.assertIn("NOT_FOUND", r["404"]["description"])
        self.assertIn("E-CONN-014", r["404"]["description"])
        self.assertIn("E-PAGE-007", r["503"]["description"])

    def test_K144_SHAPE_008_latest_release_answers_and_query(self) -> None:
        """新しい版を見る口は 503（E-PAGE-007）を返し、問い合わせ os・arch を受ける（口は値が違えば更新を返さないだけ。必須ではない）"""
        _p, _m, op = operation("getLatestBridgeRelease")
        self.assertIn("503", op["responses"])
        self.assertIn("E-PAGE-007", op["responses"]["503"]["description"])
        q = {x["name"]: x for x in op.get("parameters", []) if x["in"] == "query"}
        for n in ("os", "arch"):
            self.assertIn(n, q, f"getLatestBridgeRelease に問い合わせ {n} が無い")
            self.assertFalse(q[n].get("required", False))
            self.assertEqual(q[n]["schema"].get("type"), "string")

    def test_K144_SHAPE_009_create_ticket_declares_parent_not_found(self) -> None:
        """チケットを作る口は、親が無い・見えないとき 404（E-PAGE-001）を返す。契約にも 404 がある"""
        r = operation("createTicket")[2]["responses"]
        self.assertIn("404", r)
        self.assertIn("E-PAGE-001", r["404"]["description"])

    def test_K144_SHAPE_017_every_built_op_has_an_entrance_uuid_row(self) -> None:
        """回 3（R1 #9）：作った口（hooks がある口か、表の素の読み書きで表がある口＝op.ts の 501 の外）の uuid の道の値と問い合わせは、
        全部 apps/api/test/features/contract/k144-contract.test.ts の UUID_PARAM_CASES か、置き場 k144.d の葉ごとのファイル（K-378）に 422 の行がある（数えて 1 対 1）。
        まだ作っていない口の代表 UNBUILT_UUID_CASE（422 が 501 より先）は、本当にまだ作っていない口の uuid の値を指す"""
        built = set(hook_regions())
        generic: dict[str, tuple[bool, str]] = {}
        for b in re.split(r"\n  \{\n", REGISTRY):
            m = re.search(r'"operationId":\s*"(\w+)"', b)
            if m:
                g = re.search(r'"generic":\s*(true|false)', b)
                t = re.search(r'"table":\s*"(\w+)"', b)
                generic[m.group(1)] = (bool(g and g.group(1) == "true"), t.group(1) if t else "")
        built |= {o for o, (g, t) in generic.items() if g and "id" in DBC.get(t, {})}
        want = {(o, i, n) for o, i, n, _sc in self._id_params() if o in built}
        src = (ROOT / K144).read_text(encoding="utf-8")
        rows = k144_uuid_rows()   # 本体の行と、置き場 k144.d の葉ごとのファイルの行（K-378）
        got = {(o, i, n) for o, i, n, _f in rows}
        twice = sorted(f"{o} {i} {n}：" + "・".join(f for a, b, c, f in rows if (a, b, c) == (o, i, n)) for o, i, n in got if sum((a, b, c) == (o, i, n) for a, b, c, _f in rows) > 1)
        self.assertEqual(twice, [], "同じ口の同じ値の行が 2 つある（本体か葉のファイルのどちらか 1 つにする）")
        self.assertEqual(sorted(want - got), [], "作った口の uuid の値なのに、入口の 422 の行が無い")
        self.assertEqual(sorted(got - want), [], "作った口の uuid の値でないものが行にある（口が消えたか、まだ作っていない）")
        u = re.search(r'UNBUILT_UUID_CASE = \["(\w+)",\s*"(path|query)",\s*"(\w+)"\]', src)
        self.assertIsNotNone(u, "UNBUILT_UUID_CASE が無い")
        o, i, n = u.groups()  # type: ignore[union-attr]
        self.assertNotIn(o, built, f"{o} はもう作った口（まだ作っていない口の代表を選び直す）")
        self.assertIn((o, i, n), {(a, b, c) for a, b, c, _ in self._id_params()}, f"{o} の {n} は uuid の値でない")

    # ---- 必須の欄（類 E・回 9・Q5 回 8 追加-1）
    @staticmethod
    def _bodies() -> dict[str, str]:
        """体を受ける口の全部（まだ作っていない口も）→ その入力の形の名前"""
        return {op["operationId"]: ref_name(op["requestBody"]["content"]["application/json"]["schema"])
                for methods in OA["paths"].values() for op in methods.values()
                if isinstance(op, dict) and "requestBody" in op}

    def test_K144_SHAPE_020_required_fields_match_what_the_behaviour_rejects(self) -> None:
        """口が「無い」ことで 422 にする欄（REQUIRED_INPUTS）は、その口の入力の形の required とちょうど同じ。ほかの口（まだ作っていない口も）の入力の形は required を持たない。
        体を受ける作った口（hooks の口と表の素の書き込み）は、REQUIRED_INPUTS か NO_REQUIRED_INPUTS のどちらかに載っている（新しく作った口を見落とさない）。
        本物の DB の答え（{} と 1 欄ずつ抜いた体）は k144-contract.test.ts の REQUIRED_CASES（K144-API-033・034）で、この表と 1 対 1"""
        bodies = self._bodies()
        bad = []
        for op_id, name in sorted(bodies.items()):
            sc = SCHEMAS[name]
            got = set(sc.get("required", []))
            want = REQUIRED_INPUTS.get(op_id, set())
            if got != want:
                bad.append(f"{op_id}（{name}）: 契約 {sorted(got)} ／ 口 {sorted(want)}")
            missing = sorted(got - set(sc["properties"]))
            if missing:
                bad.append(f"{name} の required に無い欄 {missing}")
        self.assertEqual(bad, [], "必須の欄が口の振る舞いと合わない")
        built = set(hook_regions())
        for b in re.split(r"\n  \{\n", REGISTRY):
            m = re.search(r'"operationId":\s*"(\w+)"', b)
            g = re.search(r'"generic":\s*true', b)
            t = re.search(r'"table":\s*"(\w+)"', b)
            if m and g and t and "id" in DBC.get(t.group(1), {}):
                built.add(m.group(1))
        unlisted = sorted(o for o in built & set(bodies) if o not in REQUIRED_INPUTS and o not in NO_REQUIRED_INPUTS)
        self.assertEqual(unlisted, [], "体を受ける作った口が REQUIRED_INPUTS にも NO_REQUIRED_INPUTS にも無い（無いと 422 にする欄を読んで載せる）")
        self.assertEqual(sorted(set(REQUIRED_INPUTS) & set(NO_REQUIRED_INPUTS)), [])
        self.assertEqual(sorted(o for o in list(REQUIRED_INPUTS) + list(NO_REQUIRED_INPUTS) if o not in bodies), [], "表に体を受けない口がある")
        # 本物の DB の試験の表（REQUIRED_CASES）と 1 対 1
        src = (ROOT / "apps/api/test/features/contract/k144-contract.test.ts").read_text(encoding="utf-8")
        block = re.search(r"REQUIRED_CASES = \[(.*?)\] as const;", src, re.S)
        self.assertIsNotNone(block, "k144-contract.test.ts に REQUIRED_CASES が無い")
        cases = {op: set(re.findall(r'"(\w+)"', fs)) for op, fs in re.findall(r'\["(\w+)",\s*\[([^\]]*)\]', block.group(1))}  # type: ignore[union-attr]
        self.assertTrue(cases, "REQUIRED_CASES を読めない")
        diff = sorted(f"{o}: 試験 {sorted(fs)} ／ 表 {sorted(REQUIRED_INPUTS.get(o, set()))}" for o, fs in cases.items() if fs != REQUIRED_INPUTS.get(o, set()))
        self.assertEqual(diff, [], "本物の DB の試験の必須の欄が、この表と合わない")
        for o in ("claimPairingCode", "saveMyTicketDraft", "createTicket", "createPairingCode", "createConversation", "updateConversation"):
            self.assertIn(o, cases, f"REQUIRED_CASES に {o} が無い（試験の土台で動かせる口は全部本物で確かめる）")


if __name__ == "__main__":
    unittest.main(verbosity=2)
