# K-1945 確認項目を並べ替える口（reorderTestSpecs）の契約の形の表に足す分。必須の欄（spec_ids）と値域（1〜500 個）。残りの表は空
REQUIRED_INPUTS = {
    "reorderTestSpecs": {"spec_ids"},
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "reorderTestSpecs": {"spec_ids": {"minItems": 1, "maxItems": 500}},
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
