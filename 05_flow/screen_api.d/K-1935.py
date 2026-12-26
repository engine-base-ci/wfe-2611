# K-1935 配るもの › プラン の［プランを足す］：新しいプランの案を出す口（決める人 2026-12-26 answer=940c382a8f24・D-192.18）
#   proposeOpsPlanAdd：名前・月の値段・人数の上限・お試しの日数・元にするプラン・理由で、新しいプランの案を「決める人を待っている」で 1 つ作る。
#   決める・差し戻す・一覧・記録は今ある値段の案の口（decidePlanProposal・returnPlanProposal・listPlanProposals・listPlanHistory）をそのまま使う。
#   答えは K-987 の案の 1 行（PlanProposal）。新しいプランの案は from_version が null・to_version が 1 で、changes に name・base_plan_key・base_plan_name を持つ。
#   決めるまで、運営のプランの一覧にも顧客の「プランを変える」にも出ない。使えるもの（facts・summary）は元にするプランの今の値を写す。
#   振る舞いの本体は apps/api/src/features/F12/ops/plans/add.ts と DB の関数 app.ops_plan_add_propose（20261226002000_ops_plan_add.sql）
SCREEN_API = {
    "ops-skills": [
        ("POST", "/ops/plans", "A133", "ops_plan_proposals", "proposeOpsPlanAdd", ["plans", "ops_audit_events"]),
    ],
}

PERMS = {
    "proposeOpsPlanAdd": ("ops:plan_propose", "値段の案を持つ運営の人。理由が必須。足すのは案で、値段を決めるを持つ別の人が決めると増える（D-192.18・D-128.72）", False),
}

# 体は strict（知らない欄は 422）
INPUTS = {
    "proposeOpsPlanAdd": ("OpsPlanAddInput", {"name": "string", "price_monthly": "integer", "member_limit": "integer",
                                             "trial_days": "integer", "base_plan_key": "string", "reason": "string"}),
}
REQUIRED_INPUTS = {
    "proposeOpsPlanAdd": ["name", "price_monthly", "member_limit", "trial_days", "base_plan_key", "reason"],
}
# 値段・人数・お試しの日数・理由の範囲は K-988（値段を変える案）と同じ。名前は前後の空白を落として 1〜40 字
VALUE_RANGES = {
    "proposeOpsPlanAdd": {
        "name": {"minLength": 1, "maxLength": 40, "pattern": "\\S"},
        "price_monthly": {"minimum": 0, "maximum": 10000000},
        "member_limit": {"minimum": 1, "maximum": 10000},
        "trial_days": {"minimum": 0, "maximum": 365},
        "base_plan_key": {"pattern": "^[a-z][a-z0-9_]{0,39}$"},
        "reason": {"minLength": 1, "maxLength": 1000, "pattern": "\\S"},
    },
}

RESPONSES = {
    "proposeOpsPlanAdd": "PlanProposal",
}

ERRORS_4XX = {
    "proposeOpsPlanAdd": [
        {"status": 404, "code": "NOT_FOUND", "body": {"error": "not_found", "code": "NOT_FOUND"}, "errors": [],
         "trigger": "元にするプラン（base_plan_key）が無い・消してある。欄も details も付けない",
         "ears_form": "UNWANTED: IF 元にするプランが無いなら、Kaname は 404 を返し、プランも案も記録も作らない"},
        {"status": 409, "code": "E-OPS-019", "body": {"error": "conflict", "code": "E-OPS-019"}, "errors": ["E-OPS-019"],
         "trigger": "同じ名前のプランが在る・同じ名前の新しいプランの案が決める人を待っている。欄も details も付けない",
         "ears_form": "UNWANTED: IF 同じ名前のプランか待っている案が在るなら、Kaname は 409 と E-OPS-019 を返し、プランも案も記録も作らない"},
    ],
}
