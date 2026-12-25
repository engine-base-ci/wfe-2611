# K-1491（v1.0.4）マイルストーンを足す・直す・並べる・消す口の契約の形の表に足す分（K-325 の断片）
#   必須の欄（足す：名前・期日・並べる：並び）と値域（名前 1〜40 字・期日は日付・説明 500 字まで・並び 1 つ以上）。直すは必須の欄が無い（どれか 1 つは要る＝INPUT_RULES）
REQUIRED_INPUTS = {
    "createTicketMilestone": {"name", "due_on"},
    "reorderTicketMilestones": {"milestone_ids"},
}
NO_REQUIRED_INPUTS = {
    "updateTicketMilestone": "送った欄だけ直す（K-1491）。name・due_on・description・color_key のどれか 1 つは要る（空の体は形の決まり INPUT_RULES で 422）",
}
PATH_PATTERNS = {}
# K-1626：選べる色 16 の鍵（packages/contracts の COLOR_KEYS の写し）
_COLORS = ["gray", "brown", "red", "coral", "orange", "amber", "sage", "green", "teal", "teal-light", "blue", "indigo", "violet", "lavender", "plum", "pink"]
VALUE_RANGES = {
    "createTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}, "color_key": {"enum": list(_COLORS)}},
    "updateTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}, "color_key": {"enum": list(_COLORS)}},
    "reorderTicketMilestones": {"milestone_ids": {"minItems": 1}},
}
# 消す口の問い合わせの値は screen_api.d/K-1491.py の QUERY_RANGES で契約に書く（値域の表を持つ口は UNEXPRESSIBLE_422 を持たない・K-468・K144-SHAPE-028）
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
