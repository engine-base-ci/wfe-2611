# K-1524（v1.0.5）つないだ AI の一覧と取り消し（D-191.8・answer=f2c71ff2f154・b92bf6ebcbad）。口 4 本：
#   本人：listMyAiConnections（同じログインの全部のワークスペースの生きているつなぎ）・revokeMyAiConnection（自分のつなぎを取り消す）
#   管理者：listAiConnections（今の会社の全員の生きているつなぎ・500 件で切る）・revokeAiConnection（会社の人のつなぎを取り消す・その人に鈴と記録）
#   つなぎは K-1514 の kaname_auth.oauth_grants（revoked_at が空）。読む・取り消すは DB の関数（app.ai_connections_mine・app.ai_connection_revoke_mine・
#   app.ai_connections_workspace・app.ai_connection_revoke_admin）。道は MCP の照らしの検査が自動で外す道（K-1516 の AUTO_EXCLUDED_PATHS）
SCREEN_API = {
    "account": [
        ("GET", "/me/ai-connections", "A74", "tenant_memberships", "listMyAiConnections", ["tenants", "members", "action_runs"]),
        ("DELETE", "/me/ai-connections/:id", "A74", "tenant_memberships", "revokeMyAiConnection", ["security_events"]),
    ],
    "members": [
        ("GET", "/ai-connections", "A36", "members", "listAiConnections", ["tenants", "action_runs"]),
        ("DELETE", "/ai-connections/:id", "A36", "members", "revokeAiConnection", ["security_events", "notifications", "audit_events"]),
    ],
}

PERMS = {
    "listMyAiConnections": ("self", "自分のつなぎだけ（同じログインの全部のワークスペースの分）", False),
    "revokeMyAiConnection": ("self", "自分のつなぎだけ。本人確認の取り直しは要らない（つなぎ直しは Claude から毎回許可の画面を通る・D-191.6）", False),
    "listAiConnections": ("admin", "ワークスペースの管理者だけ（会社の全員の分・D-191.8）", False),
    "revokeAiConnection": ("admin", "ワークスペースの管理者だけ。ほかの人の分を取り消すとその人に鈴で知らせ、記録に残る（D-191.8）", False),
}

QUERIES = {"listMyAiConnections": [], "listAiConnections": []}

# 1 つのつなぎ：{ id, client { name, host, kind〔cimd／dcr〕 }, workspace { id, name }, created_at, last_used_at（null＝まだ使っていない）, working }。
#   管理者の一覧は member { id, name, mine } を足す。並びは最後に使った新しい順（null は後ろ）→ つないだ新しい順。
#   working は「その人のその会社で Claude の実行（agent claude・running／asking・最後の記録が 10 分の内）があり、その会社で一番新しく使ったつなぎ」だけ真
RESPONSES = {
    "listMyAiConnections": ("MyAiConnections", {"connections": "array"}),
    "revokeMyAiConnection": ("AiConnectionRevoked", {"revoked": "boolean"}),
    "listAiConnections": ("AiConnections", {"connections": "array", "capped": "boolean"}),
    "revokeAiConnection": ("AiConnectionRevoked", {"revoked": "boolean"}),
}

# 取り消しは消す口だが答えは体つき 200（K-836 の端末を切ると同じ）
SUCCESS_STATUS = {"revokeMyAiConnection": 200, "revokeAiConnection": 200}

_NOT_FOUND = lambda who: {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
                          "trigger": who,
                          "ears_form": "UNWANTED: IF 取り消せる生きているつなぎでないなら、Kaname は 404 を返し、どのつなぎも取り消さない"}
_E503 = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "つなぎの表か、取り消しの取引の中の書き込み（安全の記録・鈴・記録）が使えない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF つなぎを読めないか書けないなら、Kaname は 503 と E-PAGE-003 を返し、つなぎも鈴も記録も変えない"}

ERRORS_4XX = {
    "listMyAiConnections": [_E503],
    "revokeMyAiConnection": [
        _NOT_FOUND("自分のログインの生きているつなぎでない（無い・取り消し済み・ほかの人のつなぎ）"),
        _E503,
    ],
    "listAiConnections": [_E503],
    "revokeAiConnection": [
        _NOT_FOUND("今の会社の生きているつなぎでない（無い・取り消し済み・ほかの会社のつなぎ・自分の別の会社のつなぎ）"),
        _E503,
    ],
}

# 答えの data は並びでなく 1 つの物（本人 { connections }・管理者 { connections, capped }・K-1524.md の口の表・K-876 と同じ形）
PAGE_RESULT_OPS = {
    "listMyAiConnections": "答えの data は並びでなく { connections }（生きているつなぎを 1 度に全部返す）",
    "listAiConnections": "答えの data は並びでなく { connections, capped }（500 件で切り、切ったら capped）",
}
