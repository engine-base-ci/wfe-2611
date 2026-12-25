# K-1514 許可の画面が呼ぶ口（getOAuthConsent・decideOAuthConsent）の契約の形の表に足す分（K-325 の断片）。
#   決めるは request・decision が必須・decision は allow／deny。workspace_id は allow のときだけ要る（hooks が 422）
REQUIRED_INPUTS = {
    "decideOAuthConsent": {"request", "decision"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "decideOAuthConsent": {"decision": {"enum": ["allow", "deny"]}, "confirm_mode": {"enum": ["ask", "all"]}},
}
UNEXPRESSIBLE_422 = {
    "decideOAuthConsent": ["allow のときだけ workspace_id が要る（decision の値で必須が変わる。hooks が 422 欄 workspace_id）"],
}
AGENT_ANSWERS = {}
