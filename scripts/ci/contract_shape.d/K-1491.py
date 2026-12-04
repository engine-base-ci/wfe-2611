# K-1491（v1.0.4）節目を足す・直す・並べる・消す口の契約の形の表に足す分（K-325 の断片）
#   必須の欄（足す：名前・期日・並べる：並び）と値域（名前 1〜40 字・期日は日付・説明 500 字まで・並び 1 つ以上）。直すは必須の欄が無い（どれか 1 つは要る＝INPUT_RULES）
REQUIRED_INPUTS = {
    "createTicketMilestone": {"name", "due_on"},
    "reorderTicketMilestones": {"milestone_ids"},
}
NO_REQUIRED_INPUTS = {
    "updateTicketMilestone": "送った欄だけ直す（K-1491）。name・due_on・description のどれか 1 つは要る（空の体は形の決まり INPUT_RULES で 422）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "createTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}},
    "updateTicketMilestone": {"name": {"pattern": "\\S", "maxLength": 40}, "due_on": {"format": "date"}, "description": {"maxLength": 500}},
    "reorderTicketMilestones": {"milestone_ids": {"minItems": 1}},
}
UNEXPRESSIBLE_422 = {
    "deleteTicketMilestone": ["move_to と clear を両方送った（問い合わせの組み合わせは契約の値域で書けない）"],
}
AGENT_ANSWERS = {}
