# K-1532（v1.0.5）Claude 自身がチケットの仕事をする口（getTicketClaudeRun・startTicketClaudeRun・reportClaudeRunProgress・finishClaudeRun）の契約の形の表に足す分（K-325 の断片）
#   値域は screen_api.d/K-1532.py と同じ字。結果の口の「done なら artifact・failed なら reason」は形の決まりで書けないので UNEXPRESSIBLE_422
REQUIRED_INPUTS = {
    "reportClaudeRunProgress": {"kind", "text"},
    "finishClaudeRun": {"outcome"},
}
NO_REQUIRED_INPUTS = {
    "startTicketClaudeRun": "体は空（どの欄も無い・K-1532）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "reportClaudeRunProgress": {"kind": {"enum": ["note", "read", "wrote", "ask"]}, "text": {"pattern": "\\S", "maxLength": 500}},
    "finishClaudeRun": {"outcome": {"enum": ["done", "failed"]}, "artifact": {"maxLength": 20000}, "checks": {"maxItems": 100},
                        "reason": {"maxLength": 500}},
}
UNEXPRESSIBLE_422 = {
    "finishClaudeRun": [
        "outcome が done で artifact が無いか空白だけ（欄 artifact）",
        "outcome が failed で reason が無いか空白だけ（欄 reason）",
        "checks の要素の id がそのチケットの確認項目でない・同じ id が 2 回・ok が真偽でない・note が 501 字以上（欄 checks）",
    ],
}
AGENT_ANSWERS = {}
