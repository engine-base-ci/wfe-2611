# K-1945 確認項目を並べ替える口（reorderTestSpecs・グレー表示の直し「確認項目のつまみ」）
#   今の消していない行の全部の id を新しい順に渡す（マイルストーンなどの並べ替えの口と同じ渡し方）。答えは並べ直した後の全部の行（並びの順）。
#   並びは行の列 test_specs.sort_no に持つ（無い行＝後から足した行は最後に、作った順）。文もチェックも版も変えない。やり取りに行を足さない。
#   権限・完了・見えないの扱いは直す・外す口（K-435）と同じ。集まりが今と合わない（先にほかの人が足した・外した）は 409・E-SPEC-020（読み直す）
SCREEN_API = {
    "tickets": [
        ("POST", "/tickets/:id/test-specs/order", "A102", "test_specs", "reorderTestSpecs", ["audit_events"]),
    ],
}

PERMS = {
    "reorderTestSpecs": ("write", "そのグループの人（チケットを書ける人）。今の全部の確認項目の並びを渡す", False),
}

INPUTS = {
    "reorderTestSpecs": ("TestSpecOrderInput", {"spec_ids": "uuid[]"}),
}

REQUIRED_INPUTS = {
    "reorderTestSpecs": ["spec_ids"],
}

VALUE_RANGES = {
    "reorderTestSpecs": {"spec_ids": {"minItems": 1, "maxItems": 500}},
}

_ITEM = {"id": "uuid", "title": "string", "checked": "boolean", "position": "integer", "source": "string", "version": "integer"}
RESPONSES = {
    "reorderTestSpecs": ("TestSpecItem", {**_ITEM, "source_page": "object?"}),
}

SUCCESS_STATUS = {"reorderTestSpecs": 200}
LIST_RESULT_OPS = {"reorderTestSpecs": "並べ直した後の全部の確認項目を並びの順に返す"}

RATES = {
    "reorderTestSpecs": "30/min/user",
}

ERRORS_4XX = {
    "reorderTestSpecs": [
        {"status": 403, "code": "FORBIDDEN", "body": {"error": "forbidden", "code": "FORBIDDEN"}, "errors": [],
         "trigger": "チケットは見えるが書けない人（読むだけの人）",
         "ears_form": "UNWANTED: IF チケットを書けない人なら、Kaname は 403 を返し、並びも証跡も変えない"},
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "チケットが無い・見えない・ほかの会社の物・消された（欄も details も付けない＝在るかを漏らさない）",
         "ears_form": "UNWANTED: IF チケットが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず並びも証跡も変えない"},
        {"status": 409, "code": "E-SPEC-001", "body": {"error": "conflict", "code": "E-SPEC-001"}, "errors": ["E-SPEC-001"],
         "trigger": "チケットが完了した",
         "ears_form": "UNWANTED: IF チケットが完了しているなら、Kaname は 409 と E-SPEC-001 を返し、並びも証跡も変えない"},
        {"status": 409, "code": "E-SPEC-020", "body": {"error": "conflict", "code": "E-SPEC-020"}, "errors": ["E-SPEC-020"],
         "trigger": "渡した並びが今の消していない確認項目の全部と合わない（足りない・余る・重なる・外した行・ほかのチケットの行＝先にほかの人が足した・外した）",
         "ears_form": "UNWANTED: IF 渡した並びが今の確認項目の全部と合わないなら、Kaname は 409 と E-SPEC-020 を返し、並びも証跡も変えない"},
        {"status": 422, "code": "VALIDATION_ERROR", "body": {"error": "validation_failed", "details": []}, "errors": [],
         "trigger": "spec_ids が無い・空・500 を超える・uuid でない要素・知らない欄（strict）・:id が uuid でない",
         "ears_form": "UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、並びも証跡も変えない"},
        {"status": 503, "code": "E-PAGE-003", "body": {"error": "dependency", "code": "E-PAGE-003"}, "errors": ["E-PAGE-003"],
         "trigger": "並びと証跡を書く DB の関数（app.test_spec_reorder）が使えない・書けない（1 つの取引なので何も残らない）",
         "ears_form": "UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、並びも証跡も前のまま残す"},
    ],
}
