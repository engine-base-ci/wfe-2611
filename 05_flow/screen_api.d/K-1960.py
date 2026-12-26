# K-1960 自分の AI の使った量を読む（グレー表示の直し 10 番・決める人 2026-12-26「推奨でやってほしい」・D-104.16・D-128.55）
#   口 getMyUsage は契約に名前だけあり、API の中身が無かった（呼ぶと 501）。答えの形は screen_api.py の RESPONSES（week を足した）：
#   five_hour・week・month：{ percent: 整数か null, resets_at: 時刻か null, observed_at: 時刻か null }
#     five_hour・week は Bridge が届けた窓のいちばん新しい値（アカウント全体）。month は元の値がまだ無いので 3 つとも null
#   by_workspace：元の値がまだ無いので空の並び／notify_at_percent：80／on_exhausted："wait"（今の決まった動き。変える口はまだ無い）

_DOWN = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"]}

ERRORS_4XX = {
    "getMyUsage": [
        {**_DOWN, "trigger": "DB が落ちた（読むだけの口・何も変わらない）",
         "ears_form": "UNWANTED: IF 使った量を読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った数を返さない"},
    ],
}
