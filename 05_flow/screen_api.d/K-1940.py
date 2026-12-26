# K-1940 2 段階認証を外す・バックアップコードを作り直す（グレー表示の直し 8 番・決める人 2026-12-26「全部作る」・D-128.61・D-042）
#   2 つの口は契約に名前だけあり、API の中身が無かった（呼ぶと 501）。体と答えの形をこの操作に合わせて直す：
#   disableTwoFactor：体なし（DELETE）・200 { two_factor: false }。パスキーを持たない人（パスワードだけで入る人）は外せない（409・E-AUTH-026）
#   regenerateBackupCodes：体なし（strict）・201 { codes: string[10] }（この 1 回だけ渡す・前のコードは使えなくなる。答えの形は screen_api.py の RESPONSES）
#   どちらも本人確認の取り直しがいつも要る（契約の x-step-up は前のまま）

INPUTS = {
    "regenerateBackupCodes": ("BackupCodesRegenerateInput", {}),
}

RESPONSES = {
    "disableTwoFactor": ("TwoFactorDisabled", {"two_factor": "boolean"}),
}

_NOT_ON = {"status": 409, "code": "CONFLICT", "body": {"error": "conflict", "code": "CONFLICT"}}
_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}

ERRORS_4XX = {
    "disableTwoFactor": [
        {"status": 409, "code": "E-AUTH-026", "body": {"error": "conflict", "code": "E-AUTH-026"}, "errors": ["E-AUTH-026"],
         "trigger": "パスキーを 1 つも持たない人（パスワードだけで入る人）が外そうとした",
         "ears_form": "UNWANTED: IF パスキーを持たない人が 2 段階認証を外そうとしたなら、Kaname は 409 と E-AUTH-026 を返し、2 段階認証を付けたままにする"},
        {**_NOT_ON, "trigger": "2 段階認証が付いていない・同じ人の 2 段階の操作がほかで進んでいる",
         "ears_form": "UNWANTED: IF 2 段階認証が付いていないなら、Kaname は 409 と CONFLICT を返し、何も変えない"},
        {**_DOWN, "trigger": "DB が落ちた（1 つの取引なので何も変わらない）",
         "ears_form": "UNWANTED: IF 外す処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、2 段階認証を付けたままにする"},
    ],
    "regenerateBackupCodes": [
        {**_NOT_ON, "trigger": "2 段階認証が付いていない・同じ人の 2 段階の操作がほかで進んでいる",
         "ears_form": "UNWANTED: IF 2 段階認証が付いていないなら、Kaname は 409 と CONFLICT を返し、コードを作らない"},
        {**_DOWN, "trigger": "DB が落ちた（前のコードはそのまま）",
         "ears_form": "UNWANTED: IF 作り直す処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、前のコードをそのままにする"},
    ],
}
