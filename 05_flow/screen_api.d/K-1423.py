# K-1423（v1.0.4・R14）優先度の段を足す・直す・並べる・消す口（createTicketPriority・updateTicketPriority・deleteTicketPriority・reorderTicketPriorities）。
#   代表の答え answer=08ef99a9aba9・D-150.62。権限は ticket_priorities の edit（管理者の束）。DB の関数 app.ticket_priority_* も同じ確かめを持つ（2 層）。
#   答えの段の形 TicketPrioritySetting は K-1422（screen_api.d/K-1422.py）
SCREEN_API = {
    "masters": [
        ("POST", "/ticket_priorities", "A118", "ticket_priorities", "createTicketPriority", ["audit_events"]),
        ("PATCH", "/ticket_priorities/:id", "A118", "ticket_priorities", "updateTicketPriority", ["audit_events"]),
        ("DELETE", "/ticket_priorities/:id", "A118", "ticket_priorities", "deleteTicketPriority", ["tickets", "ticket_messages", "audit_events"]),
        ("POST", "/ticket_priorities/order", "A118", "ticket_priorities", "reorderTicketPriorities", ["audit_events"]),
    ],
}

PERMS = {
    "createTicketPriority": ("admin", "チケットの優先度を直せる人（ticket_priorities の edit・既定は管理者）。段は 8 つまで・最後に足す", False),
    "updateTicketPriority": ("admin", "同上。名前・色・印・理由を必須にするを直す（既定の中は理由の必須にできない）", False),
    "deleteTicketPriority": ("admin", "同上。既定の中は消せない。使っているチケットが在れば move_to の段へ移してから消す", False),
    "reorderTicketPriorities": ("admin", "同上。全部の段の並びを渡す", False),
}

INPUTS = {
    "createTicketPriority": ("TicketPriorityCreateInput", {"name": "string", "color_key": "string", "dir": "string", "reason_required": "boolean"}),
    "updateTicketPriority": ("TicketPriorityUpdateInput", {"name": "string", "color_key": "string", "dir": "string", "reason_required": "boolean"}),
    "reorderTicketPriorities": ("TicketPriorityOrderInput", {"priority_ids": "uuid[]"}),
}

REQUIRED_INPUTS = {
    "createTicketPriority": ["name", "color_key", "dir"],   # apps/api/src/features/F9/settings/priorities.ts（無いと 422・欄つき）
    "reorderTicketPriorities": ["priority_ids"],
}

_TONES = ["danger", "indigo", "teal", "amber", "coral", "sage", "plum", "lavender", "teal-light", "neutral"]
_DIRS = ["up2", "up", "flat", "down"]
VALUE_RANGES = {
    "createTicketPriority": {"name": {"pattern": "\\S", "maxLength": 20}, "color_key": {"enum": list(_TONES)}, "dir": {"enum": list(_DIRS)}},
    "updateTicketPriority": {"name": {"pattern": "\\S", "maxLength": 20}, "color_key": {"enum": list(_TONES)}, "dir": {"enum": list(_DIRS)}},
    "reorderTicketPriorities": {"priority_ids": {"minItems": 1}},
}

# 直すは 4 つの欄のどれか 1 つは要る（空の体は 422）
INPUT_RULES = {
    "updateTicketPriority": {"anyOf": [{"required": ["name"]}, {"required": ["color_key"]}, {"required": ["dir"]}, {"required": ["reason_required"]}]},
}

# 消すの問い合わせ：移す先の段（uuid・無くてもよい。空の値は 422）
QUERIES = {
    "deleteTicketPriority": ["move_to"],
}
QUERY_RANGES = {
    "deleteTicketPriority": {"move_to": {"format": "uuid"}},
}

UNEXPRESSIBLE_422: dict = {}

_PRIORITY = {
    "id": "uuid",
    "key": "string",
    "name": "string",
    "color_key": "string",
    "dir": "string",
    "reason_required": "boolean",
    "is_default": "boolean",
    "position": "integer",
    "ticket_count": "integer?",
}
RESPONSES = {
    "createTicketPriority": ("TicketPrioritySetting", dict(_PRIORITY)),
    "updateTicketPriority": ("TicketPrioritySetting", dict(_PRIORITY)),
    "deleteTicketPriority": ("TicketPriorityDeleted", {"id": "uuid", "moved": "integer"}),
    "reorderTicketPriorities": ("TicketPrioritySetting", dict(_PRIORITY)),
}

SUCCESS_STATUS = {
    "reorderTicketPriorities": 200,
}
LIST_RESULT_OPS = {"reorderTicketPriorities": "並べ直した後の全部の段を並びの順に返す"}

RATES = {
    "createTicketPriority": "30/min/user",
    "updateTicketPriority": "30/min/user",
    "deleteTicketPriority": "30/min/user",
    "reorderTicketPriorities": "30/min/user",
}

_E404 = {"status": 404, "code": "E-PAGE-001", "body": {"error": "not_found", "code": "E-PAGE-001"}, "errors": ["E-PAGE-001"],
         "trigger": "段が無い・消した・別の会社の物（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 段が無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない"}
_E503 = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "段の行・チケットの移し・変更の行・証跡を書く DB の関数（app.ticket_priority_*）が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、段もチケットも証跡も前のまま残す"}
_E422 = lambda what: {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
                      "trigger": what,
                      "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}
_E409 = lambda code, what, ears: {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code],
                                  "trigger": what, "ears_form": ears}

ERRORS_4XX = {
    "createTicketPriority": [
        _E409("E-PRI-001", "同じ名前の段がある（消した段は数えない）",
              "UNWANTED: IF 同じ名前の段があるなら、Kaname は 409 と E-PRI-001 を返し、段を足さない"),
        _E409("E-PRI-002", "段がもう 8 つある",
              "UNWANTED: IF 段がもう 8 つあるなら、Kaname は 409 と E-PRI-002 を返し、段を足さない"),
        _E422("名前が空白だけか 20 字を超える・NUL・色が 10 色のどれでもない・印が 4 つのどれでもない・理由の必須が真偽でない・名前か色か印が無い・知らない欄（strict）"),
        _E503,
    ],
    "updateTicketPriority": [
        _E404,
        _E409("E-PRI-001", "ほかの段と同じ名前",
              "UNWANTED: IF ほかの段と同じ名前なら、Kaname は 409 と E-PRI-001 を返し、段を変えない"),
        _E409("E-PRI-007", "既定の段（中）を理由の必須にしようとした",
              "UNWANTED: IF 既定の段を理由の必須にしようとしたなら、Kaname は 409 と E-PRI-007 を返し、段を変えない"),
        _E422("名前が空白だけか 20 字を超える・色・印の外・空の体・知らない欄（strict）・:id が uuid でない"),
        _E503,
    ],
    "deleteTicketPriority": [
        _E404,
        _E409("E-PRI-003", "既定の段（中）を消そうとした",
              "UNWANTED: IF 既定の段なら、Kaname は 409 と E-PRI-003 を返し、段を消さない"),
        {"status": 409, "code": "E-PRI-005", "body": {"error": "conflict", "code": "E-PRI-005", "detail": {"ticket_count": 1}}, "errors": ["E-PRI-005"],
         "trigger": "その段のチケットが在る（消したチケットも）のに移す先（move_to）が無い。数は消していないチケットの数（detail.ticket_count）",
         "ears_form": "UNWANTED: IF その段のチケットが在り移す先が無いなら、Kaname は 409 と E-PRI-005 と数を返し、段を消さない"},
        _E409("E-PRI-006", "移す先が使えない（自分・消した段・別の会社の段・無い段）",
              "UNWANTED: IF 移す先が使えないなら、Kaname は 409 と E-PRI-006 を返し、何も変えない"),
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": ":id か move_to が uuid でない",
         "ears_form": "UNWANTED: IF :id か move_to が uuid でないなら、Kaname は 422 を返し、何も消さない"},
        _E503,
    ],
    "reorderTicketPriorities": [
        _E409("E-PRI-004", "並びが今の生きている段の全部と合わない（足りない・余る・重なる・消した段・別の会社の段）",
              "UNWANTED: IF 並びが今の段と合わないなら、Kaname は 409 と E-PRI-004 を返し、並びを変えない"),
        _E422("priority_ids が無い・空・uuid でない要素・知らない欄（strict）"),
        _E503,
    ],
}
