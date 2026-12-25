# K-1613 本人の PC（Bridge）で埋め込みを作る（D-193.3・D-193.4・D-193.6）。どれも PC の印で呼ぶ口（画面のログインは 403）
#   getBridgeEmbeddingModel：使用中のモデルの key・次元と、配布物（目録）の受け取り先・指紋。?file=<名前> でその配布物の 1 ファイルの受け取り先
#   takeEmbeddingTargets：埋め込みを作る元（その PC の人が見えるチケットの文と指紋）
#   putTicketEmbedding：ベクトルを書く（行の守りは元の行に従う・見えないチケットは 404）
#   takeEmbeddingQueries：検索語の専用の取り口（前の答えを results で一緒に受け、待っている検索語を返す。今の仕事の列 takeBridgeJob とは別）
#   振る舞いの本体は apps/api/src/features/F3/embedding/（DB の関数 app.bridge_embedding_*・migration 20261224120000）
SCREEN_API = {
    "bridge-setup": [
        ("GET", "/bridge/embedding-model", "A09", "sessions", "getBridgeEmbeddingModel", ["embedding_models"]),
        ("POST", "/bridge/embeddings/take", "A09", "sessions", "takeEmbeddingTargets", ["tickets"]),
        ("POST", "/bridge/embeddings", "A09", "sessions", "putTicketEmbedding", ["search_embeddings"]),
        ("POST", "/bridge/embedding-queries/take", "A09", "sessions", "takeEmbeddingQueries", []),
    ],
}

PERMS = {
    "getBridgeEmbeddingModel": ("device", "その人の PC。使用中の検索のモデルと、配布物の受け取り先（期限つき）だけを受け取る", False),
    "takeEmbeddingTargets": ("device", "その人の PC。その人が見えるチケットの文だけを受け取る（見えない物は渡さない）", False),
    "putTicketEmbedding": ("device", "その人の PC。その人が見えるチケットにだけ埋め込みを書ける（行の守りは元のチケットに従う）", False),
    "takeEmbeddingQueries": ("device", "その人の PC。その人が今探している検索語だけを受け取り、自分が受け取った検索語にだけ答えられる", False),
}

# vectors は「数の並び」の並び（1〜64 個・同じ次元）、results は { id, vector（数の並びか null）} の並び（16 個まで）。中の形は口が確かめる（422）
INPUTS = {
    "takeEmbeddingTargets": ("EmbeddingTargetsTakeInput", {"model_key": "string", "limit": "integer"}),
    "putTicketEmbedding": ("TicketEmbeddingInput", {"ticket_id": "uuid", "model_key": "string", "content_hash": "string", "vectors": "array"}),
    "takeEmbeddingQueries": ("EmbeddingQueriesTakeInput", {"model_key": "string", "wait_sec": "integer", "results": "array"}),
}

REQUIRED_INPUTS = {
    "takeEmbeddingTargets": ["model_key"],
    "putTicketEmbedding": ["ticket_id", "model_key", "content_hash", "vectors"],
    "takeEmbeddingQueries": ["model_key"],
}

_KEY = "^[a-z0-9][a-z0-9._-]{0,62}$"
VALUE_RANGES = {
    "takeEmbeddingTargets": {"model_key": {"pattern": _KEY}},
    "putTicketEmbedding": {"model_key": {"pattern": _KEY}, "content_hash": {"pattern": "^[0-9a-f]{64}$"}},
    "takeEmbeddingQueries": {"model_key": {"pattern": _KEY}},
}

RESPONSES = {
    # まだ配っていない間は artifact: null（PC は何もしない）。?file= を付けた時だけ file。使用中のモデルが無ければ key・dim も null
    "getBridgeEmbeddingModel": ("BridgeEmbeddingModel", {"key": "string?", "dim": "integer?", "artifact": "object?", "file": "object?"}),
    # targets は { ticket_id, content_hash, text } の並び。model_ok が false なら PC はモデルを聞き直す
    "takeEmbeddingTargets": ("EmbeddingTargets", {"targets": "array", "model_ok": "boolean", "next_ms": "integer"}),
    # state は written（書いた）・stale（作っている間に中身が変わった）・model（使用中のモデルでない）
    "putTicketEmbedding": ("TicketEmbeddingWritten", {"state": "string"}),
    # queries は { id, text } の並び
    "takeEmbeddingQueries": ("EmbeddingQueries", {"queries": "array", "model_ok": "boolean", "next_ms": "integer"}),
}

# 一覧でない口の問い合わせ。file は配布物の中の 1 ファイルの名前（英数字と . _ - だけ・道の区切りと .. は 422）
QUERIES = {
    "getBridgeEmbeddingModel": ["file"],
}
QUERY_RANGES = {
    "getBridgeEmbeddingModel": {"file": {"pattern": "^(?!.*\\.\\.)[A-Za-z0-9][A-Za-z0-9._-]{0,199}$"}},
}

# PC が続けて呼ぶ口（切れ端ごと・待ち受けの繰り返し）。既定（POST 60／分）では足りない
RATES = {
    "takeEmbeddingTargets": "120/min/user",
    "putTicketEmbedding": "600/min/user",
    "takeEmbeddingQueries": "600/min/user",
}

# DB の関数が落ちた時の 503（E-PAGE-003）は、ほかの PC の口（K-1510）と同じく入口の共通の答えで、口ごとの行にはしない
_BAD = {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": []}
ERRORS_4XX = {
    "getBridgeEmbeddingModel": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "?file= を付けたが、配布物がまだ無い（モデルの行に名前と指紋が無い・置き場の頭が決まっていない）",
         "ears_form": "UNWANTED: IF 配布物がまだ無いのに ?file= で 1 ファイルを聞いたなら、Kaname は 404 を返し、受け取り先を出さない"},
        {**_BAD, "trigger": "?file= の名前が英数字と . _ - だけでない（道の区切り・..・空）",
         "ears_form": "UNWANTED: IF ?file= の名前が英数字と . _ - だけでないなら、Kaname は 422 を返し、受け取り先を出さない"},
        {"status": 503, "code": "E-PAGE-007", "body": {"error": "unavailable", "code": "E-PAGE-007"}, "errors": ["E-PAGE-007"],
         "trigger": "置き場が配布物の期限つきの URL を作れない",
         "ears_form": "UNWANTED: IF 置き場が配布物の期限つきの URL を作れないなら、Kaname は 503 と E-PAGE-007 を返し、まだ配っていない（null）とは答えない"},
    ],
    "takeEmbeddingTargets": [
        {**_BAD, "trigger": "model_key が無い・形が違う・知らない欄がある（strict）",
         "ears_form": "UNWANTED: IF model_key が無いか体に知らない欄があるなら、Kaname は 422 を返し、何も渡さない"},
    ],
    "putTicketEmbedding": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "その PC の人に見えないチケット・消したチケット・無いチケット",
         "ears_form": "UNWANTED: IF その PC の人に見えないか無いチケットに書こうとしたなら、Kaname は 404 を返し、1 行も書かない"},
        {**_BAD, "trigger": "ベクトルの次元がモデルと違う・数でない・1〜64 個でない・指紋が 16 進 64 字でない・必須の欄が無い・知らない欄がある",
         "ears_form": "UNWANTED: IF ベクトルか指紋の形が違うか必須の欄が無いなら、Kaname は 422 を返し、1 行も書かない"},
    ],
    "takeEmbeddingQueries": [
        {**_BAD, "trigger": "model_key が無い・results が 16 個までの { id, vector } の並びでない・知らない欄がある",
         "ears_form": "UNWANTED: IF model_key が無いか results の形が違うなら、Kaname は 422 を返し、答えを 1 つも受け取らない"},
    ],
}
