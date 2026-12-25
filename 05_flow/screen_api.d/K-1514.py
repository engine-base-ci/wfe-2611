# K-1514 Claude を Kaname につなぐ許可の画面（K-1515）が呼ぶ口：getOAuthConsent・decideOAuthConsent（D-191.6・answer=02be21704085・b92bf6ebcbad）。
#   切る段で、生成の試験 2 つを先に作るためにチケットの「前提と制約・許可の画面が呼ぶ口」の形のとおり置いた（carry: で運ぶ・K-851 と同じ）。
#   OAuth の口そのもの（/.well-known・/oauth/*）は RFC が形を決めるので契約の外（packages/auth の handler・Better Auth の /api/auth/* と同じ）。
#   許可の画面の道は K-1515 が作るので、口は今の画面 login（A13 ログインする）に置く
SCREEN_API = {
    "login": [
        ("GET", "/auth/oauth/consent", "A13", "tenant_memberships", "getOAuthConsent", ["tenants"]),
        ("POST", "/auth/oauth/consent", "A13", "tenant_memberships", "decideOAuthConsent", ["tenants"]),
    ],
}

PERMS = {
    "getOAuthConsent": ("self", "本人（ログインした人）。頼みの中身と、同じログインでつなげるワークスペースだけを返す", False),
    "decideOAuthConsent": ("self", "本人。許すは選んだワークスペースが同じログインのつなげる会社のときだけ・取り直しかログインから 15 分の内（hooks が allow のときだけ確かめる）。断るは取り直し不要", False),
}

QUERIES = {"getOAuthConsent": ["request"]}
QUERY_RANGES = {"getOAuthConsent": {"request": {"format": "uuid"}}}
NO_EMPTY_QUERIES = {"getOAuthConsent": ["request"]}

# 体は strict（知らない欄は 422）。confirm_mode（K-1601）はつなぎの確かめのしかた：ask 毎回確かめる（省くとこれ）／all 全部許可。allow のときだけ使う
INPUTS = {
    "decideOAuthConsent": ("OAuthConsentDecision", {"request": "uuid", "decision": "string", "workspace_id": "uuid", "confirm_mode": "string"}),
}
REQUIRED_INPUTS = {
    "decideOAuthConsent": ["request", "decision"],   # workspace_id は allow のときだけ要る（hooks が 422 欄 workspace_id）
}
VALUE_RANGES = {
    "decideOAuthConsent": {"decision": {"enum": ["allow", "deny"]}, "confirm_mode": {"enum": ["ask", "all"]}},
}

# 契約に書けない値の決まり（decision の値で必須が変わる・hooks が 422 欄 workspace_id）。422 の説明と x-unexpressible-422 に書く（K-144 SHAPE-024）
UNEXPRESSIBLE_422 = {
    "decideOAuthConsent": ["allow のときだけ workspace_id が要る（decision の値で必須が変わる。hooks が 422 欄 workspace_id）"],
}

RESPONSES = {
    "getOAuthConsent": ("OAuthConsentRequest", {"request_id": "uuid", "client": "object", "scope": "string", "expires_at": "string", "workspaces": "array"}),
    "decideOAuthConsent": ("OAuthConsentDecided", {"redirect_to": "string"}),
}

SUCCESS_STATUS = {
    "decideOAuthConsent": 200,   # 作るのは 1 回きりのコードで、答えは戻り先の URL（201 にしない）
}

RATES = {
    "getOAuthConsent": "60/min/user",
    "decideOAuthConsent": "30/min/user",
}

_GONE = {"status": 404, "code": "E-AUTH-024", "body": {"error": "not_found", "code": "E-AUTH-024"}, "errors": ["E-AUTH-024"],
         "trigger": "許可の頼みが無い・期限（10 分）が切れた・もう許したか断った（欄も details も付けない）",
         "ears_form": "UNWANTED: IF 許可の頼みが無いか期限切れかもう決めたなら、Kaname は 404 と E-AUTH-024 を返し、コードを作らない"}
_E503 = {"status": 503, "code": "E-PAGE-003", "body": {"error": "unavailable", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "頼みを読む・決める DB の関数（app.oauth_consent_*）が使えない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、コードも決めも残さない"}
_E422 = lambda what: {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
                      "trigger": what,
                      "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、頼みを決めない"}

ERRORS_4XX = {
    "getOAuthConsent": [
        _GONE,
        _E422("問い合わせ request が無い・uuid でない"),
        _E503,
    ],
    "decideOAuthConsent": [
        _GONE,
        {"status": 403, "code": "E-AUTH-025", "body": {"error": "forbidden", "code": "E-AUTH-025"}, "errors": ["E-AUTH-025"],
         "trigger": "選んだワークスペースに同じログインのつなげる人がいない（入っていない・止められた・抜けた・取引先〔requester〕・会社が止まった・消えた）",
         "ears_form": "UNWANTED: IF つなげないワークスペースを選んだなら、Kaname は 403 と E-AUTH-025 を返し、頼みを決めない"},
        {"status": 403, "code": "STEP_UP_REQUIRED", "body": {"error": "step_up_required", "code": "STEP_UP_REQUIRED"}, "errors": [],
         "trigger": "許す（allow）とき、本人確認の取り直しから 15 分を過ぎ、ログインからも 15 分を過ぎた",
         "ears_form": "UNWANTED: IF 許すときに取り直しもログインも 15 分より前なら、Kaname は 403 と STEP_UP_REQUIRED を返し、頼みを決めない"},
        _E422("request・decision が無い・形が違う・decision が allow／deny でない・allow で workspace_id が無い・allow で confirm_mode が ask／all でない・知らない欄（strict）"),
        _E503,
    ],
}
