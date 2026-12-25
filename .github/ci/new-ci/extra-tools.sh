#!/bin/bash
# K-1591：CI の道具そのものの試験（scripts/ci と .github/ci の python の unittest・node の *.test.mjs）を全部流す。
# 赤があっても最後まで流し、最後に赤のファイルを並べて 1 で終わる（最初の赤で止めない）。SHARDS 組のうち SHARD 番目の分だけ流す。
set -uo pipefail
: "${SHARD:?SHARD が要る}"
: "${SHARDS:?SHARDS が要る}"
cd "$(dirname "$0")/../../.." || exit 1
FILES=$(git ls-files | grep -E '(^|/)([a-z0-9_]+_test|test_[a-z0-9_]+)\.py$|\.test\.mjs$' | LC_ALL=C sort)
[ -n "$FILES" ] || { echo "★ 道具の試験が 1 つも見つからない"; exit 1; }
echo "道具の試験の全部：$(echo "$FILES" | wc -l | tr -d ' ') 本（$SHARDS 組に割る）"
bad=""; n=0; ran=0
while IFS= read -r f; do
  n=$((n + 1))
  [ $(((n - 1) % SHARDS + 1)) -eq "$SHARD" ] || continue
  ran=$((ran + 1))
  echo "::group::$f"
  case "$f" in
    # test_owner_gate.py は名前が test_ で始まるが試験ではなく検査の台本（引数なしは本物の木の検査で、消した古い CI の定義を読む）。
    # ここでは台本の自己試験（--selftest）を流す。
    scripts/ci/test_owner_gate.py) python3 "$f" --selftest ;;
    *.py) python3 "$f" ;;
    *) node "$f" ;;
  esac || bad="$bad $f"
  echo "::endgroup::"
done <<< "$FILES"
echo "この組で流した：$ran 本"
if [ -n "$bad" ]; then
  for f in $bad; do echo "::error::赤：$f"; done
  exit 1
fi
echo "この組は全部緑"
