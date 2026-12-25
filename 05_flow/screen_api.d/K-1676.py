# K-1676 件数で切っているために数字や操作が間違う 3 か所の直し（欄を足すだけ・前からの呼び手の答えは変えない）
#   listMembers の usable・listApprovalHistory の ticket_id は本体 05_flow/screen_api.py の QUERIES の行に足した（今ある鍵の値）
# usable は true だけ（担当に選べる人だけ：止めた人・抜けた人・ゲスト・人以外を、limit で切る前に外す）。ほかの値は 422
QUERY_RANGES = {
    "listMembers": {"usable": {"enum": ["true"]}},
}
# 運営の請求の答えの meta：data と同じ絞りの、limit で切る前の全部の行から数えた件数と合計（税込の円）
#   counts { total, unpaid, paid, overdue, month }・amounts { month, overdue }。month はその月の請求書だけ・overdue は前の月の分も入る
#   外枠の請求の数（getOpsShell・D-156.4）とは別の物（あちらは画面の外枠の数・こちらは選んだ月の一覧の数）
META = {
    "listOpsInvoices": {"counts": "object", "amounts": "object"},
}
