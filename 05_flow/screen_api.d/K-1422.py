# K-1422（v1.0.4・R14）優先度のマスタを読む口 listTicketPriorities（代表の答え answer=08ef99a9aba9・D-150.62）。
#   会社のメンバー全員が読む（設定の画面 masters のほか、作る面・詳細〔tickets・K-1427〕も読む。.d の断片は同じ口を 2 つの画面に置けないので masters だけに書く）。ticket_count は ticket_priorities の edit を持つ人にだけ数（持たない人は null）。書く 4 本は K-1423
SCREEN_API = {
    "masters": [
        ("GET", "/ticket_priorities", "A118", "ticket_priorities", "listTicketPriorities", ["tickets"]),
    ],
}

PERMS = {
    "listTicketPriorities": ("member", "会社のメンバー全員が読む（作る面・詳細の選ぶ欄と顔）。使っている数は ticket_priorities の edit を持つ人にだけ返す", False),
}

# 優先度の 1 段（鍵ちょうど 9）。is_default は key が mid の段だけ true（既定の段は中で固定・D-150.62）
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
    "listTicketPriorities": ("TicketPrioritySetting", dict(_PRIORITY)),
}
