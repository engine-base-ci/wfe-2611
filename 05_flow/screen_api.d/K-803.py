# K-803 層の一覧の口（listLayers・GET /api/v1/layers）。契約に無かったので足す（K-70 の葉・束 G）
#   切る段（c/段11）で、生成の試験 get_layers を先に作るためにこの口の分だけを置いた（carry: で運ぶ）。
#   createLayer・updateLayer の INPUTS・RESPONSES・REQUIRED_INPUTS・VALUE_RANGES・INPUT_RULES・ERRORS_4XX は作る段でこの断片に足す
SCREEN_API = {
    "layers": [
        ("GET", "/layers", "A117", "layers", "listLayers", ["scopes"]),
    ],
}

# 会社の人なら誰でも読める（役を見ない・D-125.116）
PERMS = {
    "listLayers": ("read", "ワークスペースのメンバー（層の名前と並びと、層に入っているグループの数だけ）", False),
}

# 絞り込みを受けない（会社はセッションから決める・層は 8 段まで）
QUERIES = {
    "listLayers": [],
}

# 並びは order_no の順で固定（sort を受けない）。ページを持たない
LIST_DETAILS = {
    "listLayers": {"sort": False, "desc": "取得（layers）— 層の名前と並びを見る（order_no の順・消した層を含まない・層に入っているグループの数）"},
}
