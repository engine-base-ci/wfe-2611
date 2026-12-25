# K-1491（v1.0.4）マイルストーンを足す・直す・並べる・消す口（createTicketMilestone・updateTicketMilestone・deleteTicketMilestone・reorderTicketMilestones）。
#   決める人の答え answer=64c4dc682019・D-128.210。権限は ticket_milestones の edit（管理者の束）。DB の関数 app.ticket_milestone_* も同じ確かめを持つ（2 層）。
#   答えのマイルストーンの形 TicketMilestoneSetting は K-1490（screen_api.d/K-1490.py）
SCREEN_API = {
    "masters": [
        ("POST", "/ticket_milestones", "A118", "ticket_milestones", "createTicketMilestone", ["audit_events"]),
        ("PATCH", "/ticket_milestones/:id", "A118", "ticket_milestones", "updateTicketMilestone", ["audit_events"]),
        ("DELETE", "/ticket_milestones/:id", "A118", "ticket_milestones", "deleteTicketMilestone", ["tickets", "ticket_messages", "audit_events"]),
        ("POST", "/ticket_milestones/order", "A118", "ticket_milestones", "reorderTicketMilestones", ["audit_events"]),
    ],
}

PERMS = {
    "createTicketMilestone": ("admin", "チケットのマイルストーンを直せる人（ticket_milestones の edit・既定は管理者）。1 社 200 まで・最後に足す・色は無ければ indigo", False),
    "updateTicketMilestone": ("admin", "同上。名前・期日・説明・色を直す", False),
    "deleteTicketMilestone": ("admin", "同上。使っているチケットが在れば move_to のマイルストーンへ移すか clear=true で外してから消す", False),
    "reorderTicketMilestones": ("admin", "同上。全部のマイルストーンの並びを渡す", False),
}

INPUTS = {
    "createTicketMilestone": ("TicketMilestoneCreateInput", {"name": "string", "due_on": "string", "description": "string?", "color_key": "string"}),
    "updateTicketMilestone": ("TicketMilestoneUpdateInput", {"name": "string", "due_on": "string", "description": "string?", "color_key": "string"}),
    "reorderTicketMilestones": ("TicketMilestoneOrderInput", {"milestone_ids": "uuid[]"}),
}

REQUIRED_INPUTS = {
    "createTicketMilestone": ["name", "due_on"],   # apps/api/src/features/F9/settings/milestones.ts（無いと 422・欄つき）
    "reorderTicketMilestones": ["milestone_ids"],
}

# K-1626：選べる色 16 の鍵（packages/contracts の COLOR_KEYS の写し）
_COLORS = ["gray", "brown", "red", "coral", "orange", "amber", "sage", "green", "teal", "teal-light", "blue", "indigo", "violet", "lavender", "plum", "pink"]
VALUE_RANGES = {
    "createTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}, "color_key": {"enum": list(_COLORS)}},
    "updateTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}, "color_key": {"enum": list(_COLORS)}},
    "reorderTicketMilestones": {"milestone_ids": {"minItems": 1}},
}

# 直すは 4 つの欄のどれか 1 つは要る（空の体は 422）
INPUT_RULES = {
    "updateTicketMilestone": {"anyOf": [{"required": ["name"]}, {"required": ["due_on"]}, {"required": ["description"]}, {"required": ["color_key"]}]},
}

# 消すの問い合わせ：移す先のマイルストーン（uuid）か、マイルストーンを外す（clear=true）。どちらも無くてよい（使っていれば片方が要る＝409 E-MIL-004）。両方は 422
#   値の決まりは問い合わせの値域の表（QUERY_RANGES）で契約に書く。値域の表を持つ口は契約に書けない決まりの表（UNEXPRESSIBLE_422・x-unexpressible-422）を持たない（K-468・K144-SHAPE-028）。
#   両方を送ったときの 422 は口の振る舞いのまま（ERRORS_4XX の 422 の trigger に書く）
QUERIES = {
    "deleteTicketMilestone": ["move_to", "clear"],
}
QUERY_RANGES = {
    "deleteTicketMilestone": {"move_to": {"format": "uuid"}, "clear": {"enum": ["true"]}},
}

_MILESTONE = {
    "id": "uuid",
    "name": "string",
    "due_on": "string",
    "description": "string?",
    "position": "integer",
    "color_key": "string",   # K-1621：選べる色 16 の鍵（既定 indigo）
    "ticket_count": "integer?",
}
RESPONSES = {
    "createTicketMilestone": ("TicketMilestoneSetting", dict(_MILESTONE)),
    "updateTicketMilestone": ("TicketMilestoneSetting", dict(_MILESTONE)),
    "deleteTicketMilestone": ("TicketMilestoneDeleted", {"id": "uuid", "moved": "integer"}),
    "reorderTicketMilestones": ("TicketMilestoneSetting", dict(_MILESTONE)),
}

SUCCESS_STATUS = {
    "reorderTicketMilestones": 200,
}
LIST_RESULT_OPS = {"reorderTicketMilestones": "並べ直した後の全部のマイルストーンを並びの順に返す"}

RATES = {
    "createTicketMilestone": "30/min/user",
    "updateTicketMilestone": "30/min/user",
    "deleteTicketMilestone": "30/min/user",
    "reorderTicketMilestones": "30/min/user",
}

_E404 = {"status": 404, "code": "E-PAGE-001", "body": {"error": "not_found", "code": "E-PAGE-001"}, "errors": ["E-PAGE-001"],
         "trigger": "マイルストーンが無い・消した・別の会社の物（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF マイルストーンが無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない"}
_E503 = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "マイルストーンの行・チケットの移し・取引の終わりの更新の行・証跡を書く DB の関数（app.ticket_milestone_*）が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、マイルストーンもチケットも証跡も前のまま残す"}
_E422 = lambda what: {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
                      "trigger": what,
                      "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}
_E409 = lambda code, what, ears: {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code],
                                  "trigger": what, "ears_form": ears}

ERRORS_4XX = {
    "createTicketMilestone": [
        _E409("E-MIL-001", "同じ名前のマイルストーンがある（消したマイルストーンは数えない）",
              "UNWANTED: IF 同じ名前のマイルストーンがあるなら、Kaname は 409 と E-MIL-001 を返し、マイルストーンを足さない"),
        _E409("E-MIL-002", "マイルストーンがもう 200 ある",
              "UNWANTED: IF マイルストーンがもう 200 あるなら、Kaname は 409 と E-MIL-002 を返し、マイルストーンを足さない"),
        _E422("名前が空白だけか 40 字を超える・NUL・期日が無いか日付でない・説明が 500 字を超えるか字でない・色が 16 の鍵の外・知らない欄（strict）"),
        _E503,
    ],
    "updateTicketMilestone": [
        _E404,
        _E409("E-MIL-001", "ほかのマイルストーンと同じ名前",
              "UNWANTED: IF ほかのマイルストーンと同じ名前なら、Kaname は 409 と E-MIL-001 を返し、マイルストーンを変えない"),
        _E422("名前が空白だけか 40 字を超える・期日が日付でない・説明が 500 字を超える・色が 16 の鍵の外・空の体・知らない欄（strict）・:id が uuid でない"),
        _E503,
    ],
    "deleteTicketMilestone": [
        _E404,
        {"status": 409, "code": "E-MIL-004", "body": {"error": "conflict", "code": "E-MIL-004", "detail": {"ticket_count": 1}}, "errors": ["E-MIL-004"],
         "trigger": "そのマイルストーンのチケットが在る（消したチケットも）のに、移す先（move_to）も外す（clear=true）も無い。数は消していないチケットの数（detail.ticket_count）",
         "ears_form": "UNWANTED: IF そのマイルストーンのチケットが在り移す先も外すも無いなら、Kaname は 409 と E-MIL-004 と数を返し、マイルストーンを消さない"},
        _E409("E-MIL-005", "移す先が使えない（自分・消したマイルストーン・別の会社のマイルストーン・無いマイルストーン）",
              "UNWANTED: IF 移す先が使えないなら、Kaname は 409 と E-MIL-005 を返し、何も変えない"),
        _E422(":id か move_to が uuid でない・clear が true でない・move_to と clear を両方送った"),
        _E503,
    ],
    "reorderTicketMilestones": [
        _E409("E-MIL-003", "並びが今の生きているマイルストーンの全部と合わない（足りない・余る・重なる・消したマイルストーン・別の会社のマイルストーン）",
              "UNWANTED: IF 並びが今のマイルストーンと合わないなら、Kaname は 409 と E-MIL-003 を返し、並びを変えない"),
        _E422("milestone_ids が無い・空・uuid でない要素・知らない欄（strict）"),
        _E503,
    ],
}
