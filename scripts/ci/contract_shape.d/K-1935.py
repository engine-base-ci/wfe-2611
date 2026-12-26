# K-1935 新しいプランの案を出す口（proposeOpsPlanAdd）の契約の形の表に足す分（K-325 の断片）。
#   形（必須の欄・値域）の正本は 05_flow/screen_api.d/K-1935.py。口は欄が無い・値域の外を 422 で断る（apps/api/src/features/F12/ops/plans/add.ts）
REQUIRED_INPUTS = {
    "proposeOpsPlanAdd": {"name", "price_monthly", "member_limit", "trial_days", "base_plan_key", "reason"},   # screen_api.d/K-1935.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "proposeOpsPlanAdd": {"name": {"minLength": 1, "maxLength": 40, "pattern": "\\S"},
                          "price_monthly": {"minimum": 0, "maximum": 10000000},
                          "member_limit": {"minimum": 1, "maximum": 10000},
                          "trial_days": {"minimum": 0, "maximum": 365},
                          "base_plan_key": {"pattern": "^[a-z][a-z0-9_]{0,39}$"},
                          "reason": {"minLength": 1, "maxLength": 1000, "pattern": "\\S"}},   # screen_api.d/K-1935.py の VALUE_RANGES と同じ
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
