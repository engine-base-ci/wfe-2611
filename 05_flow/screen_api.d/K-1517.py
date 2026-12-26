# K-1517（v1.0.5）プランごとの MCP の道具の可否（D-191.7・answer=f2c71ff2f154・b92bf6ebcbad・ce184b1a0f0d）。運営の口 3 本：
#   getOpsMcpPlanCaps（読む・運営の人なら誰でも・直せるかは can_edit）／previewOpsMcpPlanCaps（閉じると困る会社を見る・何も書かない）／
#   updateOpsMcpPlanCaps（保存・1 人で・理由・本人確認の取り直し・版で取り合いを止める・閉じたら使っていた会社の管理者に鈴・運営の記録）。
#   持ち方：運営の会社に 1 行の表 ops_mcp_plan_caps（closed＝プランの鍵 → 閉じたまとまりの鍵の並び）。行が無い・鍵が無い＝全部開いている（既定は全プランで全部可）。
#   判定の 1 か所は DB の関数 app.mcp_plan_gate と TS の mcpPlanGate（packages/billing/src/mcp-plan.ts）。MCP の口（K-1516）が道具を呼ぶたびに呼ぶ。
#   振る舞いの本体は apps/api/src/features/F12/ops/mcp-plan-caps.ts と 20261206131700_mcp_plan_caps.sql

_PLAN_KEY = "^[a-z][a-z0-9_]{0,39}$"   # プランの鍵の形（K-987 の _PLAN_KEY と同じ・足したプランも受ける＝K-1936）。知らない鍵は DB が断り 422
# 12 のまとまり（D-191.7 の並び：見る・作る・更新・話す・記録・渡す・実行・知識・会話・自分・設定の読み・設定の変更）
_GROUPS = ["view", "create", "update", "talk", "record", "handover", "run", "knowledge", "conversation", "self",
           "settings_read", "settings_write"]
_GROUP_LIST = {"type": "array", "maxItems": 12, "uniqueItems": True, "items": {"type": "string", "enum": list(_GROUPS)}}
_CLOSED = {"type": "object", "additionalProperties": False,
           "patternProperties": {_PLAN_KEY: dict(_GROUP_LIST)}}

SCREEN_API = {
    "ops-skills": [
        ("GET", "/ops/mcp_plan_caps", "A133", "ops_mcp_plan_caps", "getOpsMcpPlanCaps", ["plans", "subscriptions", "mcp_group_uses", "ops_audit_events"]),
        ("POST", "/ops/mcp_plan_caps/impact", "A133", "ops_mcp_plan_caps", "previewOpsMcpPlanCaps", ["mcp_group_uses", "tenants", "subscriptions"]),
        ("PUT", "/ops/mcp_plan_caps", "A133", "ops_mcp_plan_caps", "updateOpsMcpPlanCaps", ["mcp_group_uses", "notifications", "ops_audit_events"]),
    ],
}

PERMS = {
    "getOpsMcpPlanCaps": ("ops:any", "運営の人なら誰でも読む（見るだけの人の頁も出す）。直せるか（can_edit）は配るものを持つか（K-1517）", False),
    "previewOpsMcpPlanCaps": ("ops:distribute", "配るものを持つ運営の人。閉じると困る会社と数を見るだけで何も書かない（保存の確かめの前・本人確認は要らない）", False),
    "updateOpsMcpPlanCaps": ("ops:distribute", "配るものを持つ運営の人が 1 人で保存する。全部の会社の Claude から使える物が変わるので本人確認を取り直す（D-191.7）", True),
}

# 体は strict（知らない欄は 422）。closed は「閉じるまとまり」だけを書く（書かないプラン・空の並びは全部開く）。version は読んだときの版（行が無い間は 0）
INPUTS = {
    "previewOpsMcpPlanCaps": ("OpsMcpPlanCapsPreviewInput", {"closed": "object"}),
    "updateOpsMcpPlanCaps": ("OpsMcpPlanCapsInput", {"closed": "object", "version": "integer", "reason": "string"}),
}

REQUIRED_INPUTS = {
    "previewOpsMcpPlanCaps": ["closed"],
    "updateOpsMcpPlanCaps": ["closed", "version", "reason"],
}

VALUE_RANGES = {
    "previewOpsMcpPlanCaps": {"closed": dict(_CLOSED)},
    "updateOpsMcpPlanCaps": {
        "closed": dict(_CLOSED),
        "version": {"minimum": 0},
        # 空白だけの理由は断る（前後の空白は DB の関数が落として残す）
        "reason": {"minLength": 1, "maxLength": 500, "pattern": "\\S"},
    },
}

# 影響を見るは作らず読むだけなので、POST でも 200（チケットの行と試験も 200）
SUCCESS_STATUS = {"previewOpsMcpPlanCaps": 200, "updateOpsMcpPlanCaps": 200}

# 読む・保存の答えは同じ 7 欄。groups は 12 のまとまり { key, label, description }（並びは D-191.7）。
#   plans は値段の安い順 { plan_key, name, places（使っている会社の数）, active_places（この 30 日に Claude から使った会社の数）, closed（閉じたまとまりの鍵・12 の並びの順） }。
#   history は保存の記録の新しい 20 件 { id, at, actor_name, reason, changes: [{ plan_key, plan_name, group, from, to }] }（from・to は open・closed）
_CAPS = {"groups": "array", "plans": "array", "version": "integer", "can_edit": "boolean",
         "updated_at": "string?", "updated_by_name": "string?", "history": "array"}
RESPONSES = {
    "getOpsMcpPlanCaps": ("OpsMcpPlanCaps", dict(_CAPS)),
    "updateOpsMcpPlanCaps": ("OpsMcpPlanCaps", dict(_CAPS)),
    # changes は今との違い（閉じる・開ける）。places・people・uses は閉じるまとまりをこの 30 日に使った会社の数・人の数・回数（開けるだけなら 0）。
    #   by_plan は 在るプランの鍵ごとの会社の数（free・team・business と、足したプラン）。rows は回数の多い順の 100 件 { tenant_id, name, plan_key, plan_name, groups, uses }
    "previewOpsMcpPlanCaps": ("OpsMcpPlanCapsImpact", {"changes": "array", "places": "integer", "people": "integer", "uses": "integer",
                                                       "by_plan": "object", "rows": "array"}),
}

# 保存したときに鈴を出した会社の数と人の数（閉じるまとまりをこの 30 日に使った会社の管理者）
META = {
    "updateOpsMcpPlanCaps": {"notified_places": "integer", "notified_people": "integer"},
}

# 読む口は 60/min/user（運営の一覧の口と同じ・K-985・K-987）。影響と保存は POST・PUT の既定のまま
RATES = {
    "getOpsMcpPlanCaps": "60/min/user",
}

_NOT_FOUND = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
              "trigger": "運営の DB の関数が、読む・書く行が無いこと（P0002）を知らせた（共通の読み替え ops/db.ts の opsErrorReply）",
              "ears_form": "UNWANTED: IF 運営の DB の関数が行が無いと知らせたなら、Kaname は 404 を返し、何も変えない"}

ERRORS_4XX = {
    "getOpsMcpPlanCaps": [dict(_NOT_FOUND)],
    "previewOpsMcpPlanCaps": [dict(_NOT_FOUND)],
    "updateOpsMcpPlanCaps": [
        {"status": 409, "code": "E-OPS-027", "body": {"error": "conflict", "code": "E-OPS-027"}, "errors": ["E-OPS-027"],
         "trigger": "読んだときの版（version）が今の版と違い、送った closed も今と違う＝ほかの運営の人が先に変えた（同時に 2 人が保存した後の 1 つも同じ）。"
                    "detail は { by_name, at }（先に変えた人の名前と時刻）。欄・details は付けない",
         "ears_form": "UNWANTED: IF 送られた版が今の版と違い中身も違うなら、Kaname は 409 と E-OPS-027 と先に変えた人の名前と時刻を返し、可否も記録も鈴も書かない"},
        dict(_NOT_FOUND),
    ],
}
