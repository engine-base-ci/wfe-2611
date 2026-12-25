# K-1916・K-1917・K-1918 契約に無かった 4 つの口（決める人 2026-12-26 answer=b543761ee967・D-192.11〜D-192.13）
#   acceptMyInvitation：自分に届いた招待を、一覧から合言葉なしで受ける（確認済みのメールと宛先が同じ時だけ・app.join_invitation と同じ確かめ）
#   createMyWorkspace：ログイン中の人が、名前だけで新しいワークスペースを作る（作った人が管理者・無料から・作ったら切り替わる・上限なし）
#   setScopeFavorite／unsetScopeFavorite：グループを自分のお気に入りに入れる・外す（自分だけの印・何度押しても同じ）
SCREEN_API = {
    "tickets": [
        ("POST", "/me/invitations/:id/accept", "A03", "invitations", "acceptMyInvitation", ["members", "tenant_memberships", "sessions"]),
        ("POST", "/me/workspaces", "A01", "tenants", "createMyWorkspace", ["scopes", "members", "permissions", "tenant_memberships", "clones", "sessions", "security_events"]),
        ("PUT", "/scopes/:id/favorite", "A58", "scopes", "setScopeFavorite", []),
        ("DELETE", "/scopes/:id/favorite", "A58", "scopes", "unsetScopeFavorite", []),
    ],
}

PERMS = {
    "acceptMyInvitation": ("self", "本人（確かめ済みのログインのメールに届いた、待っている・期限内の招待だけ。合言葉は要らない・D-192.11）", False),
    "createMyWorkspace": ("self", "ログイン中の本人（名前だけで作る・作った人が管理者・数の上限なし・D-192.12）", False),
    "setScopeFavorite": ("read", "そのグループを見られる人（自分の印だけ・D-192.13）", False),
    "unsetScopeFavorite": ("read", "そのグループを見られる人（自分の印だけ・D-192.13）", False),
}

# 体なし（strict・ほかの欄は 422）／新しいワークスペースは名前だけ
INPUTS = {
    "acceptMyInvitation": ("MyInvitationAcceptInput", {}),
    "createMyWorkspace": ("MyWorkspaceCreateInput", {"name": "string"}),
    "setScopeFavorite": ("ScopeFavoriteInput", {}),
}

REQUIRED_INPUTS = {"createMyWorkspace": ["name"]}

# 名前は空白だけでない・120 字まで（口が前後の空白を落としてから数える）
VALUE_RANGES = {"createMyWorkspace": {"name": {"pattern": "\\S", "maxLength": 120}}}

RESPONSES = {
    "acceptMyInvitation": ("MyInvitationAccepted", {"tenant_id": "uuid", "joined": "boolean"}),
    "createMyWorkspace": ("MyWorkspaceCreated", {"tenant_id": "uuid"}),
    "setScopeFavorite": ("ScopeFavorite", {"favorite": "boolean"}),
    "unsetScopeFavorite": ("ScopeFavorite", {"favorite": "boolean"}),
}

_NF = {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}

ERRORS_4XX = {
    "acceptMyInvitation": [
        {**_NF, "trigger": "招待が無い・自分のメール宛てでない・メールが確かめ済みでない・取り消された・もう使われた（在るかを漏らさないので同じ 404）",
         "ears_form": "UNWANTED: IF 招待が無い・自分宛てでない・取り消された・もう使われたなら、Kaname は 404 と NOT_FOUND を返し、所属も今の端末の会社も変えない"},
        {"status": 409, "code": "E-INV-007", "body": {"error": "conflict", "code": "E-INV-007"}, "errors": ["E-INV-007"],
         "trigger": "もう入っているワークスペースの招待",
         "ears_form": "UNWANTED: IF もうそのワークスペースに入っているなら、Kaname は 409 と E-INV-007 を返し、役割を変えず招待も使わない"},
        {"status": 410, "code": "E-INV-003", "body": {"error": "not_found", "code": "E-INV-003"}, "errors": ["E-INV-003"],
         "trigger": "自分宛ての招待の期限が切れた",
         "ears_form": "UNWANTED: IF 自分宛ての招待の期限が切れていたなら、Kaname は 410 と E-INV-003 を返し、所属を作らない"},
        {**_DOWN, "trigger": "DB が落ちた・関数が知らない言葉を返した（1 つの処理なので何も変わらない）",
         "ears_form": "UNWANTED: IF 受ける処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、何も変えない"},
    ],
    "createMyWorkspace": [
        {**_DOWN, "trigger": "DB が落ちた・関数が知らない言葉を返した（1 つの処理なので何も作られない）",
         "ears_form": "UNWANTED: IF 作る処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、何も作らず今の端末の会社も変えない"},
    ],
    "setScopeFavorite": [
        {**_NF, "trigger": "グループが無い・見えない・ほかの会社のグループ",
         "ears_form": "UNWANTED: IF グループが無い・見えないなら、Kaname は 404 と NOT_FOUND を返し、何も変えない"},
    ],
    "unsetScopeFavorite": [
        {**_NF, "trigger": "グループが無い・見えない・ほかの会社のグループ",
         "ears_form": "UNWANTED: IF グループが無い・見えないなら、Kaname は 404 と NOT_FOUND を返し、何も変えない"},
    ],
}

# 口が返す成功の状態コード（作るのは 201・ほかは状態を変えるだけで 200）
SUCCESS_STATUS = {
    "acceptMyInvitation": 200,
    "createMyWorkspace": 201,
    "setScopeFavorite": 200,
    "unsetScopeFavorite": 200,
}
