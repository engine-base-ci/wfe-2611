# K-1510 Bridge の 1 往復の確かめ（D-191.1）。押して確かめ直す口（askDeviceProbe・本人）と、PC が確かめの答えを返す口（reportProbeResult・PC の印）
#   確かめは PC ごとに 1 つ（sessions.probe_*）。つないだ時・つなぎ直した時は生きている知らせ（sendHeartbeat）の答えの probe で PC に渡す
#   前からの口（listMyDevices・sendHeartbeat・getLatestBridgeRelease・downloadBridgeRelease・takeBridgeJob の probe＝渡す前の 1 往復・A7）の形の足しは、作る段で screen_api.py の鍵をこの断片へ移して書く（K-1510.md の「分ける手順」）
SCREEN_API = {
    "bridge-setup": [
        ("POST", "/bridge/devices/:id/probe", "A09", "sessions", "askDeviceProbe", []),
        ("POST", "/bridge/probes/:id/result", "A09", "sessions", "reportProbeResult", []),
    ],
}

PERMS = {
    "askDeviceProbe": ("self", "自分のアカウントの PC だけ。その PC に 1 往復の確かめを 1 つ頼む（返る前に押し重ねても同じ確かめ・1 分 10 回）", False),
    "reportProbeResult": ("device", "その人の PC。自分に渡された今の確かめにだけ答えられる", False),
}

# 体は空の形（strict・知らない欄は 422）。確かめの文は Bridge が決まった 1 つを使い、画面から入れさせない
INPUTS = {
    "askDeviceProbe": ("DeviceProbeInput", {}),
    "reportProbeResult": ("ProbeResultInput", {"ok": "boolean", "answer": "string?", "code": "string?", "detail": "string?"}),
}

REQUIRED_INPUTS = {
    "reportProbeResult": ["ok"],
}

VALUE_RANGES = {
    "reportProbeResult": {"answer": {"maxLength": 40}, "code": {"maxLength": 20}},
}

RESPONSES = {
    "askDeviceProbe": ("DeviceProbe", {"probe_id": "uuid", "state": "string", "asked_at": "string"}),
    "reportProbeResult": ("ProbeResult", {"state": "string"}),
    # 前からの口（screen_api.py から移した・K-1510）。足したのは usable・verified_at・protocol・probe／probe／compare／取る口の probe
    "getLatestBridgeRelease": ("BridgeRelease", {"released": "boolean", "version": "string", "released_at": "string", "update": "object?", "compare": "string?"}),   # その OS・CPU の更新が無いと update: null。?version= を付けた時だけ compare（same／old／newer／broken・配っていなければ unknown）
    "sendHeartbeat": ("BridgeHeartbeat", {"ok": "boolean", "browser": "string?", "outdated": "boolean", "device_id": "string", "probe": "object?"}),   # probe は 1 往復の確かめ { id, challenge }（答えを待っている時だけ・ほかは null）
    "listMyDevices": ("BridgeDevice", {"id": "string", "device_label": "string?", "state": "string", "last_seen_at": "string?", "connected_at": "string", "version": "string?", "health": "array", "health_at": "string?", "browser": "string", "revoke_reason": "string?", "usable": "string", "verified_at": "string?", "protocol": "integer?", "probe": "object?"}),   # usable は waiting／checking／ready／failed／lost／old
    "takeBridgeJob": ("BridgeJob", {"job": "object?", "forbidden_domains": "array", "next_ms": "integer", "outdated": "boolean", "probe": "object?"}),   # probe は渡す前の 1 往復の確かめ（要る時だけ・付かない時は鍵ごと無い・A7）
}

# 作らず状態を決めるだけ（返る前の押し重ねは同じ確かめを返す）・PC の答えも状態を変えるだけ
SUCCESS_STATUS = {
    "askDeviceProbe": 200,
    "reportProbeResult": 200,
}

RATES = {
    "askDeviceProbe": "10/min/user",
}

# 確かめを頼む口は確かめを作ってから答える（K-144 SHAPE-013 の外し）
NOT_NULL_ANSWERS = {
    "askDeviceProbe.probe_id": "確かめを頼む口は app の関数で確かめを作った後の id を返し、null にはしない（sessions.probe_id は確かめの無い PC のために null 可）",
}

# ?arch= は Mac の CPU（arm64・x64）。空は付けないのと同じ（allowEmptyValue）。ほかの値は 422（K-144 SHAPE-022）
QUERY_RANGES = {
    "downloadBridgeRelease": {"arch": {"pattern": "^(arm64|x64)?$"}},
}

QUERIES = {
    "getLatestBridgeRelease": ["os", "arch", "version"],   # 一覧でない口の問い合わせ（K-144）。値が違えば update: null。version は入れた版との比べ（K-1510）
    "downloadBridgeRelease": ["arch"],   # Mac の CPU（arm64・x64）。Universal があればどちらでも Universal（K-1510）
}

ERRORS_4XX = {
    "askDeviceProbe": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
         "trigger": "自分のアカウントの PC でない（他の人の PC・外した PC・消した PC・無い PC）",
         "ears_form": "UNWANTED: IF 自分のアカウントの PC でないなら、Kaname は 404 と NOT_FOUND を返し、確かめを作らない"},
        {"status": 409, "code": "E-CONN-018", "body": {"error": "conflict", "code": "E-CONN-018"}, "errors": ["E-CONN-018"],
         "trigger": "PC の Bridge が動いていない（知らせがまだ・最後の知らせが 75 秒より前）",
         "ears_form": "UNWANTED: IF PC の Bridge が動いていないなら、Kaname は 409 と E-CONN-018 を返し、確かめを作らない"},
        {"status": 409, "code": "E-CONN-019", "body": {"error": "conflict", "code": "E-CONN-019"}, "errors": ["E-CONN-019"],
         "trigger": "PC の Bridge が古い（知らせの protocol が 6 より小さい・数でない）",
         "ears_form": "UNWANTED: IF PC の Bridge が確かめに答えられない古い版なら、Kaname は 409 と E-CONN-019 を返し、確かめを作らない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "体に知らない欄がある（strict）・:id が uuid でない",
         "ears_form": "UNWANTED: IF 体に知らない欄があるか :id が uuid でないなら、Kaname は 422 を返し、確かめを作らない"},
    ],
    "reportProbeResult": [
        {"status": 401, "code": "UNAUTHENTICATED", "body": {"error": "unauthenticated", "code": "UNAUTHENTICATED"},
         "trigger": "PC の印が無い・知らない・外した PC の印",
         "ears_form": "UNWANTED: IF PC の印が無いか外した PC の印なら、Kaname は 401 を返し、確かめを変えない"},
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"},
         "trigger": "画面のログインの人（PC の印でない）",
         "ears_form": "UNWANTED: IF PC の印でない人が答えを返そうとしたなら、Kaname は 403 を返し、確かめを変えない"},
        {"status": 404, "code": "E-CONN-020", "body": {"error": "not_found", "code": "E-CONN-020"}, "errors": ["E-CONN-020"],
         "trigger": "その PC の今の確かめでない（無い id・別の PC の確かめ・もう答えた・180 秒を過ぎた・新しい確かめに替わった）。欄と details は付けない",
         "ears_form": "UNWANTED: IF その PC の答えを待っている今の確かめでないなら、Kaname は 404 と E-CONN-020 を返し、何も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "ok が無い・真偽でない・answer が 41 字以上・code が 21 字以上・知らない欄・:id が uuid でない",
         "ears_form": "UNWANTED: IF 答えの形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、確かめを変えない"},
    ],
    # 配布物を受け取る（K-57・K-144・screen_api.py から移した）。目録に無い名前・その OS の配布物が無い・知らない名前・?arch= が違う・置き場に届かない
    "downloadBridgeRelease": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"},
         "trigger": "目録に無い名前・置き場の外を指す名前",
         "ears_form": "UNWANTED: IF 名前が目録に無いか置き場の外を指すなら、Kaname は 404 と NOT_FOUND を返し、ファイルを渡さない"},
        {"status": 404, "code": "E-CONN-014", "body": {"error": "not_found", "code": "E-CONN-014"}, "errors": ["E-CONN-014"],
         "trigger": "その OS（mac・win）の配布物が無い・Intel の Mac（?arch=x64）に渡せる物が無い",
         "ears_form": "UNWANTED: IF その OS とその CPU の配布物が無いなら、Kaname は 404 と E-CONN-014 を返す"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []},
         "trigger": "小文字だけの知らない名前（mac・win のどちらでもない）・?arch= が arm64・x64 のどちらでもない",
         "ears_form": "UNWANTED: IF 名前が小文字だけで mac・win のどちらでもないか ?arch= が arm64・x64 のどちらでもないなら、Kaname は 422 と欄 name か arch を返す"},
        {"status": 503, "code": "E-PAGE-007", "body": {"error": "unavailable", "code": "E-PAGE-007"}, "errors": ["E-PAGE-007"],
         "trigger": "配布物の置き場に届かない",
         "ears_form": "UNWANTED: IF 配布物の置き場に届かないなら、Kaname は 503 と E-PAGE-007 を返し、空を成功にしない"},
    ],
}
