# K-1934 運営が 1 社の中を見ている間に、その会社の物を見るだけで読む 2 つの口（決める人 2026-12-26 answer=940c382a8f24・D-192.17）
#   listOpsPeekItems：チケット・承認待ち・分身の実行の記録のどれかを、新しい順に 50 件まで（kind で選ぶ）
#   getOpsPeekItem：その 1 件を本文まで（チケットは本文の区画・承認はひとこと・実行は止まった訳）
#   どちらも、呼んだ運営の人がその会社にいま効いている許可（openPeek）を持つ時だけ。読むたびに運営の記録と会社の記録に残す（peek.list・peek.read）。
#   振る舞いの本体は apps/api/src/features/F12/ops/peek-items.ts と DB の関数 app.ops_peek_items・app.ops_peek_item（20261226001000_ops_peek_items.sql）
SCREEN_API = {
    "ops-tenant": [
        ("GET", "/ops/workspaces/:id/peek_items", "A64", "support_access_grants", "listOpsPeekItems", ["tickets", "approvals", "action_runs", "ops_audit_events", "audit_events"]),
        ("GET", "/ops/peek_items/:id", "A64", "support_access_grants", "getOpsPeekItem", ["tickets", "ticket_sections", "approvals", "action_runs", "ops_audit_events", "audit_events"]),
    ],
}

PERMS = {
    "listOpsPeekItems": ("ops:peek", "中を見るを持つ運営の人で、その会社をいま開いている本人（見るだけ・読むたびに運営の記録と顧客の記録に残る・D-192.17）", False),
    "getOpsPeekItem": ("ops:peek", "同上（本文まで読める・変える操作は無い・D-192.17）", False),
}

QUERIES = {
    "listOpsPeekItems": ["kind"],
}

# 種類を省く（無い・空）とチケット。知らない値は 422。並びと続きは受けない（新しい順に 50 件まで）
#   省けるのは、入口の uuid の確かめ（K144-SHAPE-017 の行）が :id だけで叩いても 422 にしないため
QUERY_RANGES = {
    "listOpsPeekItems": {"kind": {"enum": ["tickets", "approvals", "runs"]}},
}

LIST_DETAILS = {
    "listOpsPeekItems": {"sort": False, "limit_max": 50, "desc": "取得（support_access_grants）— 中を見ている間の、その会社のチケット・承認待ち・分身の実行の記録（kind で選ぶ・新しい順・50 件まで）"},
}

# ref はチケットの番号（チケットに付かない承認・実行は null）・state はチケットなら状態の名前、承認は waiting、実行は状態の鍵（queued・running・asking・done・stopped・cancelled）
_ROW = {"id": "uuid", "kind": "string", "ref": "string?", "title": "string?", "state": "string?", "person": "string?", "at": "string"}
RESPONSES = {
    "listOpsPeekItems": ("OpsPeekItemRow", dict(_ROW)),
    # sections はチケットの本文の区画（{ key, body } の並び・ほかの種類は空）・note は承認のひとこと／実行の止まった訳（無ければ null）
    "getOpsPeekItem": ("OpsPeekItem", {**_ROW, "workspace_id": "uuid", "sections": "array", "note": "string?"}),
}

_NOT_OPEN = {"status": 409, "code": "E-OPS-002", "body": {"error": "conflict", "code": "E-OPS-002"}, "errors": ["E-OPS-002"],
             "trigger": "呼んだ運営の人が、その会社にいま効いている許可を持たない（開いていない・閉じた・期限が切れた・取り消された）",
             "ears_form": "UNWANTED: IF その会社をいま開いていないなら、Kaname は 409 と E-OPS-002 を返し、会社の物を何も返さず記録も増やさない"}
ERRORS_4XX = {
    "listOpsPeekItems": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "指した会社が無い・運営の会社・作りかけ・消した会社（app.ops_target が P0002）",
         "ears_form": "UNWANTED: IF 指した会社が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず欄も details も付けない"},
        _NOT_OPEN,
    ],
    "getOpsPeekItem": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "物が無い・消した・決めた／取り下げた承認（P0002）",
         "ears_form": "UNWANTED: IF 指した物が無いか消してあるなら、Kaname は 404 を返し、在るかを漏らさず欄も details も付けず記録も増やさない"},
        _NOT_OPEN,
    ],
}
