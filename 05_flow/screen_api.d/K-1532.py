# K-1532（v1.0.5）Claude 自身がチケットの仕事をする口（MCP の道具 M7 の run_get・run_start・run_progress・run_result が中で呼ぶ・D-191.9）。
#   決める人の答え answer=ce184b1a0f0d（Q6：進みの読みは「実施事項＋今の実行」を 1 つで返す）・f2c71ff2f154（Claude 自身が動く・Bridge に投げない）・b92bf6ebcbad（下絵 v105-claude-cards）。
#   実行の行は action_runs の 1 行（agent = 'claude'・phase make・bridge_job_id なし）。書くのは DB の関数 app.claude_run_*（20261206100200_mcp_run.sql・関門 C2）だけ。
#   止める（run_stop）は前からの口 stopActionRun（K-731）を広げる（Claude の実行は頼んだ人とワークスペースの管理者・PC の実行は担当者のまま）。この断片は止める口を足さない
SCREEN_API = {
    "tickets": [
        ("GET", "/tickets/:id/claude-run", "A104", "action_runs", "getTicketClaudeRun", ["tickets", "ticket_sections", "test_specs"]),
        ("POST", "/tickets/:id/claude-run", "A104", "action_runs", "startTicketClaudeRun", ["tickets", "ticket_messages", "audit_events"]),
        ("POST", "/action_runs/:id/progress", "A104", "action_runs", "reportClaudeRunProgress", ["tickets"]),
        ("POST", "/action_runs/:id/result", "A104", "action_runs", "finishClaudeRun", ["tickets", "ticket_sections", "ticket_section_versions", "approvals", "ticket_messages", "audit_events"]),
    ],
}

PERMS = {
    "getTicketClaudeRun": ("read", "そのチケットを見られる人。できること（can）は見る人ごとに変わる（頼める・止められる）", False),
    "startTicketClaudeRun": ("write", "そのチケットに書ける人（AI に任せると同じ・D-128.138）。1 チケット 1 実行（PC の実行も数える）", False),
    "reportClaudeRunProgress": ("assignee", "その Claude の実行を始めた人（頼んだ人）だけ。入口は始めた人・マネージャーまで通し、DB の関数 app.claude_run_progress が始めた人で、今もチケットに書ける人だけに絞る（2 層）", False),
    "finishClaudeRun": ("assignee", "その Claude の実行を始めた人（頼んだ人）だけ。入口は始めた人・マネージャーまで通し、DB の関数 app.claude_run_finish が始めた人で、今もチケットに書ける人だけに絞る（2 層）", False),
}

INPUTS = {
    "startTicketClaudeRun": ("ClaudeRunStartInput", {}),
    "reportClaudeRunProgress": ("ClaudeRunProgressInput", {"kind": "string", "text": "string"}),
    "finishClaudeRun": ("ClaudeRunResultInput", {"outcome": "string", "artifact": "string?", "checks": "array?", "reason": "string?"}),
}

REQUIRED_INPUTS = {
    "reportClaudeRunProgress": ["kind", "text"],
    "finishClaudeRun": ["outcome"],
}

VALUE_RANGES = {
    "reportClaudeRunProgress": {"kind": {"enum": ["note", "read", "wrote", "ask"]}, "text": {"pattern": "\\S", "maxLength": 500}},
    "finishClaudeRun": {"outcome": {"enum": ["done", "failed"]}, "artifact": {"maxLength": 20000}, "checks": {"maxItems": 100},
                        "reason": {"maxLength": 500}},
}

# 契約に書けない値の決まり（outcome の値で必須が変わる・口の振る舞いのまま 422）。422 の説明と x-unexpressible-422 に書く（K-144 SHAPE-024）。
#   字は scripts/ci/contract_shape.d/K-1532.py の UNEXPRESSIBLE_422 と同じ
UNEXPRESSIBLE_422 = {
    "finishClaudeRun": [
        "outcome が done で artifact が無いか空白だけ（欄 artifact）",
        "outcome が failed で reason が無いか空白だけ（欄 reason）",
        "checks の要素の id がそのチケットの確認項目でない・同じ id が 2 回・ok が真偽でない・note が 501 字以上（欄 checks）",
    ],
}

_RUN_VIEW = {
    "ticket": "object",
    "todo": "object",
    "checks": "object",
    "run": "object?",
    "busy": "object?",
    "can": "object",
}
RESPONSES = {
    "getTicketClaudeRun": ("ClaudeRunView", dict(_RUN_VIEW)),
    "startTicketClaudeRun": ("ClaudeRunView", dict(_RUN_VIEW)),
    "reportClaudeRunProgress": ("ClaudeRunView", dict(_RUN_VIEW)),
    "finishClaudeRun": ("ClaudeRunView", dict(_RUN_VIEW)),
}

RATES = {
    "getTicketClaudeRun": "120/min/user",
    "startTicketClaudeRun": "10/min/user",
    "reportClaudeRunProgress": "120/min/user",
    "finishClaudeRun": "10/min/user",
}

_E404 = {"status": 404, "code": "E-PAGE-001", "body": {"error": "not_found", "code": "E-PAGE-001"}, "errors": ["E-PAGE-001"],
         "trigger": "チケットか実行が無い・消した・見えないグループ・別の会社の物（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF チケットか実行が無いか見えないなら、Kaname は 404 と E-PAGE-001 を返し、在るかを漏らさず何も変えない"}
_E403 = {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
         "trigger": "チケットに書けない人（見るだけ・止められた人）が始める／その Claude の実行を始めた人でない人（担当者・マネージャー・管理者）か、始めた後に書けなくなった人が進み・結果を残す",
         "ears_form": "UNWANTED: IF 書けない人か実行を始めた人でない人が呼んだなら、Kaname は 403 を返し、実行もチケットも変えない"}
_E503 = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "実行の行・進みの記録・成果物の版・承認の行・やり取りの 1 行・証跡を書く DB の関数（app.claude_run_*）が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、実行もチケットも前のまま残す"}
_E422 = lambda what: {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
                      "trigger": what,
                      "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない"}
_E409 = lambda code, what, ears: {"status": 409, "code": code, "body": {"error": "conflict", "code": code}, "errors": [code],
                                  "trigger": what, "ears_form": ears}
_ENDED = _E409("E-RUN-008", "止めた・止まった（10 分記録が届かない・Claude が失敗を残した）・結果を残した Claude の実行に、進みか結果を残そうとした（二度押しも）",
               "UNWANTED: IF 終わった Claude の実行に書こうとしたなら、Kaname は 409 と E-RUN-008 を返し、実行もチケットも変えない")
_NOT_CLAUDE = _E409("E-RUN-007", "PC の AI の実行（agent が pc）の id に、Claude の進み・結果を残そうとした",
                    "UNWANTED: IF Claude の実行でない実行に進みか結果を残そうとしたなら、Kaname は 409 と E-RUN-007 を返し、何も変えない")

ERRORS_4XX = {
    "getTicketClaudeRun": [
        _E404,
        _E503,
    ],
    "startTicketClaudeRun": [
        _E403,
        _E404,
        {"status": 409, "code": "E-CONF-013", "body": {"error": "conflict", "code": "E-CONF-013", "run_id": "uuid"}, "errors": ["E-CONF-013"],
         "trigger": "同じチケットにいま走っている実行（PC の AI の待っている・動いている・確認待ち、か Claude の動いている・聞いている）がある（二度押し・別の会話・同時に 2 つの負けた方）",
         "ears_form": "UNWANTED: IF 同じチケットに走っている実行があるなら、Kaname は 409 と E-CONF-013 と走っている実行の id を返し、新しい実行を作らない"},
        _E409("E-CONF-014", "いまの段のチケットは頼めない（承認待ち・確認中・実行中・完了）",
              "UNWANTED: IF チケットの段が承認待ち・確認中・実行中・完了なら、Kaname は 409 と E-CONF-014 を返し、実行を作らない"),
        _E409("E-RUN-006", "実施事項が無い（区画が無い・本文に「- 」で始まる行が無い）",
              "UNWANTED: IF 実施事項が無いなら、Kaname は 409 と E-RUN-006 を返し、実行を作らない"),
        _E422("体に知らない欄（strict・体は空の形）・:id が uuid でない"),
        _E503,
    ],
    "reportClaudeRunProgress": [
        _E403,
        _E404,
        _NOT_CLAUDE,
        _ENDED,
        _E409("E-RUN-009", "1 つの Claude の実行の進みの記録がもう 300 件ある",
              "UNWANTED: IF 進みの記録がもう 300 件あるなら、Kaname は 409 と E-RUN-009 を返し、記録を足さない"),
        _E422("kind が無い・note／read／wrote／ask でない・text が無い・字でない・前後の空白を落とすと空・501 字以上・知らない欄（strict）・:id が uuid でない"),
        _E503,
    ],
    "finishClaudeRun": [
        _E403,
        _E404,
        _NOT_CLAUDE,
        _ENDED,
        _E422("outcome が無い・done／failed でない・done で artifact が無いか空白だけか 20001 字以上・checks が並びでない・101 件以上・要素の id がそのチケットの確認項目でない・同じ id が 2 回・ok が真偽でない・note が 501 字以上・failed で reason が無いか空白だけか 501 字以上・知らない欄（strict）・:id が uuid でない"),
        _E503,
    ],
}

# 答えの欄は 4 つの口とも同じ形（ClaudeRunView）。run と busy は「まだ無い」で null になる（? で書いた）
NOT_NULL_ANSWERS = {}
