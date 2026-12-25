# K-1490（v1.0.4）マイルストーンのマスタを読む口 listTicketMilestones（決める人の答え answer=64c4dc682019・D-128.210）。
#   会社のメンバー全員が読む（設定の画面 masters のほか、作る面・詳細・検索条件の帯・ガント〔tickets〕も読む。.d の断片は同じ口を 2 つの画面に置けないので masters だけに書く）。
#   ticket_count は ticket_milestones の edit を持つ人にだけ数（持たない人は null）。書く 4 本は K-1491
SCREEN_API = {
    "masters": [
        ("GET", "/ticket_milestones", "A118", "ticket_milestones", "listTicketMilestones", ["tickets"]),
    ],
}

PERMS = {
    "listTicketMilestones": ("read", "会社のメンバー全員が読む（作る面・詳細・検索条件の帯・ガントの選ぶ欄と旗）。使っている数は ticket_milestones の edit を持つ人にだけ返す", False),
}

# マイルストーンの 1 つ（鍵ちょうど 7）。due_on は YYYY-MM-DD の字・description は字か null・color_key は選べる色 16 の鍵（K-1621・既定 indigo）
_MILESTONE = {
    "id": "uuid",
    "name": "string",
    "due_on": "string",
    "description": "string?",
    "position": "integer",
    "color_key": "string",
    "ticket_count": "integer?",
}
RESPONSES = {
    "listTicketMilestones": ("TicketMilestoneSetting", dict(_MILESTONE)),
}
