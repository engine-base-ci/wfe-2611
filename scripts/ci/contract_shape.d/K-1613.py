# K-1613 本人の PC（Bridge）で埋め込みを作る口の契約の形の表に足す分（K-325 の断片）。screen_api.d/K-1613.py と同じ
_KEY = "^[a-z0-9][a-z0-9._-]{0,62}$"
REQUIRED_INPUTS = {
    "takeEmbeddingTargets": {"model_key"},   # 無いと口が 422（K1613-API-009）
    "putTicketEmbedding": {"ticket_id", "model_key", "content_hash", "vectors"},   # どれが無くても口が 422（K1613-API-009）
    "takeEmbeddingQueries": {"model_key"},   # 無いと口が 422（K1613-API-014）
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "takeEmbeddingTargets": {"model_key": {"pattern": _KEY}},
    "putTicketEmbedding": {"model_key": {"pattern": _KEY}, "content_hash": {"pattern": "^[0-9a-f]{64}$"}},   # 指紋が 16 進 64 字でないと 422（K1613-API-009）
    "takeEmbeddingQueries": {"model_key": {"pattern": _KEY}},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
