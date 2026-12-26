# K-1941 メールの変更をやめる口（グレー表示の直し 9 番・決める人 2026-12-26「プロフィール＝3 つとも作る」・D-154.12）
#   cancelEmailChange：確かめ待ちの変更（app.member_email_changes の待っている行）を本人が取り消す。体なし（DELETE）。
#   もう待っていない（確かめた・期限切れ・前にやめた）でも同じ 200（何度押しても同じ）。答えの cancelled は、この 1 回で取り消した物が在ったか
#   取り消すだけでログインには効かないので、本人確認の取り直しは要らない
SCREEN_API = {
    "tickets": [
        ("DELETE", "/me/email-change", "A74", "security_events", "cancelEmailChange", []),
    ],
}

PERMS = {
    "cancelEmailChange": ("self", "本人（自分のログインの、確かめ待ちの変更だけ。届いたリンクは使えなくなる）", False),
}

RESPONSES = {
    "cancelEmailChange": ("EmailChangeCancelled", {"cancelled": "boolean"}),
}

ERRORS_4XX = {
    "cancelEmailChange": [
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "DB が落ちた（待っている変更はそのまま）",
         "ears_form": "UNWANTED: IF やめる処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、待っている変更をそのままにする"},
    ],
}

SUCCESS_STATUS = {"cancelEmailChange": 200}
