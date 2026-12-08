# 組 2：web-report の結果（直す人 fx-ci-2）

回：https://github.com/engine-base-ci/wfe-2611/actions/runs/47857021313 ・job 146774661285（gh run view --log-failed は stream error で取れず、gh api の job ログで取った）

## 赤ごと
| 赤 | 原因の葉 | 直したか | 段の枝の先頭 |
|---|---|---|---|
| web-report › `python3 scripts/ci/web_run.py g48-report`（scripts/ci/web_run.py:239）「★ FAIL g48 の試験が赤のファイル 1 本（例 ['k/k1442-create-selects.spec.ts']）」exit 1 | 無い（組 1 の G48 の赤 K1442-UI-011 の写し・fx-ci-1 の受け持ち） | 直していない（直す物が無い） | 474851f5f9 |

## G48 の写しだけと言える根拠（report_items 205–244 行の判定の順）
- 並びの番号の落ち・二重・印の違い（check_items）：★ 無し
- 数えない blob（set_aside）・台の赤（infra）：無し
- g48・g59 とも、まとめる結果があり、まとめられた
- 試験の集合が並びと同じか（same_tests）：★ 無し
- 集合の照らし：g48 ファイル 327・試験 6836・g59 ファイル 23・試験 153（並びの印 6badca131542）
- ★ FAIL は赤のファイルの 1 行だけ。記録と照らしを流していないのは K-1304（G48 が赤なら記録しない）どおり

## PM へ
web-report の独自の赤は無い。組 1 が直れば一緒に緑になる見込み。戻す葉は無い。決められなかった物は無い。
