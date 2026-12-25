# K-1423 優先度の段を足す・直す・並べる・消す口（createTicketPriority・updateTicketPriority・deleteTicketPriority・reorderTicketPriorities）。
#   答えの段の形は K-1422 の TicketPrioritySetting（鍵 9）。決めは D-150.62・answer=08ef99a9aba9・answer=202d095f085f。
#   権限は ticket_priorities の edit（管理者の束）。DB の関数 app.ticket_priority_* も同じ確かめを持つ（2 層）
SCREEN_API = {
    "masters": [
        ("POST", "/ticket_priorities", "A118", "ticket_priorities", "createTicketPriority", ["audit_events"]),
        ("PATCH", "/ticket_priorities/:id", "A118", "ticket_priorities", "updateTicketPriority", ["audit_events"]),
        ("DELETE", "/ticket_priorities/:id", "A118", "ticket_priorities", "deleteTicketPriority", ["tickets", "ticket_messages", "audit_events"]),
        ("POST", "/ticket_priorities/order", "A118", "ticket_priorities", "reorderTicketPriorities", ["audit_events"]),
    ],
}

PERMS = {
    "createTicketPriority": ("admin", "優先度を直せる人（ticket_priorities の edit・既定は管理者・D-150.62）。段は 8 つまで・最後に足す・key はサーバーが決める", False),
    "updateTicketPriority": ("admin", "同上。名前・色・印・理由の必須を直す（既定の段〔中〕は理由の必須にできない）", False),
    "deleteTicketPriority": ("admin", "同上。既定の段は消せない。使っているチケットが在れば移す先（move_to）へ移してから消す", False),
    "reorderTicketPriorities": ("admin", "同上。全部の段の並びを渡す（既定の段はどこでもよい）", False),
}

# 体は strict（知らない欄は 422）。並べるは POST（答えは 200）
INPUTS = {
    "createTicketPriority": ("TicketPriorityCreateInput", {"name": "string", "color_key": "string", "dir": "string", "reason_required": "boolean"}),
    "updateTicketPriority": ("TicketPriorityUpdateInput", {"name": "string", "color_key": "string", "dir": "string", "reason_required": "boolean"}),
    "reorderTicketPriorities": ("TicketPriorityOrderInput", {"priority_ids": "uuid[]"}),
}

REQUIRED_INPUTS = {
    "createTicketPriority": ["name", "color_key", "dir"],   # apps/api/src/features/F9/settings/priorities.ts（無いと 422・欄つき）
    "reorderTicketPriorities": ["priority_ids"],
}

_COLORS = ["gray", "brown", "red", "coral", "orange", "amber", "sage", "green", "teal", "teal-light", "blue", "indigo", "violet", "lavender", "plum", "pink", "danger", "neutral"]
_DIRS = ["up2", "up", "flat", "down"]
# 名前は送った字のまま 20 字まで（前後の空白も数える）・入口が前後の空白を落として空なら 422・色は 16（1 版だけ前の danger・neutral も受けて red・gray にする・K-1620）・印は 4・並びは 1 つ以上
# 名前は NUL を 1 字も含まず、見える字を 1 つは持つ（実装 priorities.ts の badName：NUL は 422・K-387 と同じ形・全部の CI の回 48689081962 で schemathesis が NUL 入りの名前を「契約では正しいのに 422」と見た）
_NAME = "^[^\\u0000]*[^\\s\\u0000-\\u001f\\u007f][^\\u0000]*$"
VALUE_RANGES = {
    "createTicketPriority": {"name": {"pattern": _NAME, "maxLength": 20}, "color_key": {"enum": list(_COLORS)}, "dir": {"enum": list(_DIRS)}},
    "updateTicketPriority": {"name": {"pattern": _NAME, "maxLength": 20}, "color_key": {"enum": list(_COLORS)}, "dir": {"enum": list(_DIRS)}},
    "reorderTicketPriorities": {"priority_ids": {"minItems": 1}},
}

# 直すは name・color_key・dir・reason_required のどれか 1 つは要る（空の体は 422）
INPUT_RULES = {
    "updateTicketPriority": {"anyOf": [{"required": ["name"]}, {"required": ["color_key"]}, {"required": ["dir"]}, {"required": ["reason_required"]}]},
}

UNEXPRESSIBLE_422: dict = {}   # 決まりは全部 VALUE_RANGES・INPUT_RULES・QUERY_RANGES で契約に書いた

# 消すの移す先（uuid・無くてもよい・空の値は 422）
QUERIES = {"deleteTicketPriority": ["move_to"]}
QUERY_RANGES = {"deleteTicketPriority": {"move_to": {"format": "uuid"}}}
NO_EMPTY_QUERIES = {"deleteTicketPriority": ["move_to"]}

# 段の 1 行（鍵ちょうど 9・K-1422 と同じ形）。ticket_count は edit を持つ人にだけ数・持たない人は null
_PRIO = {"id": "uuid", "key": "string", "name": "string", "color_key": "string", "dir": "string", "reason_required": "boolean",
         "is_default": "boolean", "position": "integer", "ticket_count": "integer?"}
RESPONSES = {
    "createTicketPriority": ("TicketPrioritySetting", dict(_PRIO)),
    "updateTicketPriority": ("TicketPrioritySetting", dict(_PRIO)),
    "deleteTicketPriority": ("TicketPriorityDeleted", {"id": "uuid", "moved": "integer"}),
    "reorderTicketPriorities": ("TicketPrioritySetting", dict(_PRIO)),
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
         "trigger": "優先度の段が無い・消した・別の会社の物（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF 優先度の段が無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない"}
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
        _E409("E-PRI-001", "同じ名前の段がある（既定の段も・消した段は比べない）",
              "UNWANTED: IF 同じ名前の段があるなら、Kaname は 409 と E-PRI-001 を返し、段を足さない"),
        _E409("E-PRI-002", "段がもう 8 つある（消した段は数えない）",
              "UNWANTED: IF 段がもう 8 つあるなら、Kaname は 409 と E-PRI-002 を返し、段を足さない"),
        _E422("名前が空白だけか 20 字を超える・NUL・色が 10 の鍵のどれでもない・印が 4 つのどれでもない・必須が真偽でない・名前か色か印が無い・知らない欄（strict）"),
        _E503,
    ],
    "updateTicketPriority": [
        _E404,
        _E409("E-PRI-001", "ほかの段と同じ名前にしようとした",
              "UNWANTED: IF ほかの段と同じ名前なら、Kaname は 409 と E-PRI-001 を返し、段を変えない"),
        _E409("E-PRI-007", "既定の段（中）を理由の必須にしようとした",
              "UNWANTED: IF 既定の段を理由の必須にしようとしたなら、Kaname は 409 と E-PRI-007 を返し、段を変えない"),
        _E422("名前が空白だけか 20 字を超える・色や印が決まりの外・必須が真偽でない・空の体・知らない欄（strict）・:id が uuid でない"),
        _E503,
    ],
    "deleteTicketPriority": [
        _E404,
        _E409("E-PRI-003", "既定の段（中）を消そうとした",
              "UNWANTED: IF 既定の段を消そうとしたなら、Kaname は 409 と E-PRI-003 を返し、段を消さない"),
        {"status": 409, "code": "E-PRI-005", "body": {"error": "conflict", "code": "E-PRI-005", "detail": {"ticket_count": 1}}, "errors": ["E-PRI-005"],
         "trigger": "その段を使っているチケットが在る（消したチケットだけでも）のに移す先（move_to）が無い。枚数は detail.ticket_count（消していないチケットの数）",
         "ears_form": "UNWANTED: IF 使っているチケットが在るのに移す先が無いなら、Kaname は 409 と E-PRI-005 と枚数を返し、段を消さない"},
        _E409("E-PRI-006", "移す先が使えない（自分・消した段・別の会社の段・無い段）",
              "UNWANTED: IF 移す先が使えないなら、Kaname は 409 と E-PRI-006 を返し、段もチケットも変えない"),
        _E422(":id が uuid でない・move_to が uuid でないか空"),
        _E503,
    ],
    "reorderTicketPriorities": [
        _E409("E-PRI-004", "並びが今の生きている段の全部と合わない（足りない・余る・重なる・消した段・別の会社の段）",
              "UNWANTED: IF 並びが今の段と合わないなら、Kaname は 409 と E-PRI-004 を返し、並びを変えない"),
        _E422("priority_ids が無い・空・uuid でない要素・知らない欄（strict）"),
        _E503,
    ],
}
