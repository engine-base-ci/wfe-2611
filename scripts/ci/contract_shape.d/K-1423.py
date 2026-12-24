# K-1423 優先度の段を足す・直す・並べる・消す口（createTicketPriority・updateTicketPriority・deleteTicketPriority・reorderTicketPriorities）の契約の形の表に足す分（K-325 の断片）
#   必須の欄（足す：名前・色・印・並べる：並び）と値域（名前 20 字まで・色 16 と前の 2 つ・印 4・並び 1 つ以上）。直すは必須の欄が無い（どれか 1 つは要る＝INPUT_RULES）
_COLORS = ["gray", "brown", "red", "coral", "orange", "amber", "sage", "green", "teal", "teal-light", "blue", "indigo", "violet", "lavender", "plum", "pink", "danger", "neutral"]
_DIRS = ["up2", "up", "flat", "down"]
REQUIRED_INPUTS = {
    "createTicketPriority": {"name", "color_key", "dir"},
    "reorderTicketPriorities": {"priority_ids"},
}
NO_REQUIRED_INPUTS = {
    "updateTicketPriority": "送った欄だけ直す（K-1423）。name・color_key・dir・reason_required のどれか 1 つは要る（空の体は形の決まり INPUT_RULES で 422）",
}
PATH_PATTERNS = {}
# 名前は NUL を 1 字も含まず、見える字を 1 つは持つ（05_flow/screen_api.d/K-1423.py と同じ・K-387 と同じ形）
_NAME = "^[^\\u0000]*[^\\s\\u0000-\\u001f\\u007f][^\\u0000]*$"
VALUE_RANGES = {
    "createTicketPriority": {"name": {"pattern": _NAME, "maxLength": 20}, "color_key": {"enum": list(_COLORS)}, "dir": {"enum": list(_DIRS)}},
    "updateTicketPriority": {"name": {"pattern": _NAME, "maxLength": 20}, "color_key": {"enum": list(_COLORS)}, "dir": {"enum": list(_DIRS)}},
    "reorderTicketPriorities": {"priority_ids": {"minItems": 1}},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
