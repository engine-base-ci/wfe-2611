#!/bin/bash
# 新しい CI（K-1574）の統合の試験：SHARDS 組のうち SHARD 番目の組の試験のファイルを、1 ファイルずつ別々の playwright で流す。
# 組の割り方（K-1577）：試験のファイルの全部を、実測の秒数の表（integration-times.tsv）で均して割る（scripts/ci/int_split.mjs）。
#   前は playwright の --shard（本数で割る）で、重いファイルが固まった組だけ 22 分かかっていた（回 51494038995 の 3 組目）。
# 1 ファイルずつにする訳：playwright は流し始めに前の跡（apps/web/test-results）を消す。まとめて流すと、前の試験の跡の CSS を
#   木の CSS を読む試験（K801-DS-003）が拾って赤になる（回 51374303763 の 29 組目）。跡（trace）は設定のまま取る：
#   跡を切ると、押す間合いが変わって赤になる試験がある（k752-focus の 4 本・手元で 3 回とも）。
# 赤のファイルがあっても残りを全部流し、最後に赤のファイルを並べて 1 で終わる。
set -uo pipefail
: "${SHARD:?SHARD（1〜SHARDS）が要る}"
: "${SHARDS:?SHARDS（組の数）が要る}"
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$(dirname "$0")/../../../apps/web"
LIST="${RUNNER_TEMP:-/tmp}/new-ci-list-$SHARD.json"
# TARGETS（K-1591）：流す置き場を替える（空白区切り・apps/web からの道）。無ければ下の決まった並び（止める側の統合の組）
if [ -n "${TARGETS:-}" ]; then
  # shellcheck disable=SC2086
  PLAYWRIGHT_JSON_OUTPUT_NAME="$LIST" pnpm exec playwright test $TARGETS --list --reporter=json >/dev/null || { echo "★ 試験の並びを作れない"; exit 1; }
else
PLAYWRIGHT_JSON_OUTPUT_NAME="$LIST" pnpm exec playwright test \
  tests/components.spec.ts tests/k-shell.spec.ts tests/states.spec.ts tests/k tests/features tests/skeleton \
  tests/bridge/k379-bridge-chrome.spec.ts tests/screens/qa-b-login-check.spec.ts tests/screens/qa-b-two-factor.spec.ts \
  --list --reporter=json >/dev/null || { echo "★ 試験の並びを作れない"; exit 1; }
fi
ALL=$(node -e 'const r=require(process.argv[1]);const s=new Set();for(const x of r.suites||[])s.add(x.file);console.log([...s].sort().join("\n"))' "$LIST")
[ -n "$ALL" ] || { echo "★ 試験のファイルが 1 つも見つからない"; exit 1; }
# ONLY（K-1590・1 段目）：このファイルに並んだ spec（tests/ からの道・1 行 1 つ）だけに絞る。並びに在って今の木に無い物は落とす
if [ -n "${ONLY:-}" ]; then
  [ -f "$ONLY" ] || { echo "★ ONLY のファイルが無い：$ONLY"; exit 1; }
  ALL=$(comm -12 <(echo "$ALL" | LC_ALL=C sort) <(LC_ALL=C sort -u "$ONLY"))
  [ -n "$ALL" ] || { echo "★ ONLY に並んだ spec が 1 つも今の木に無い"; exit 1; }
fi
FILES=$(echo "$ALL" | node "$HERE/../../../scripts/ci/int_split.mjs" --times "$HERE/integration-times.tsv" --total "$SHARDS" --shard "$SHARD") \
  || { echo "★ 組に割れない"; exit 1; }
echo "試験のファイルの全部：$(echo "$ALL" | wc -l | tr -d ' ') 本（$SHARDS 組に割る）"
[ -n "$FILES" ] || { echo "★ この組に試験のファイルが 1 つも無い"; exit 1; }
echo "この組のファイル：$(echo "$FILES" | wc -l | tr -d ' ') 本"
bad=""
while IFS= read -r f; do
  echo "::group::$f"
  if ! pnpm exec playwright test "tests/$f" --reporter=list; then
    bad="$bad $f"
    # 赤の時の画面の記録（error-context.md・画面の写し）を残す。次のファイルを流すと playwright が test-results を消すので、先に写す（K-1591）
    keep="${RUNNER_TEMP:-/tmp}/pw-fail/$(echo "$f" | tr '/' '_')"
    mkdir -p "$keep"
    (cd test-results 2>/dev/null && find . -type f \( -name '*.md' -o -name '*.png' \) -exec cp --parents {} "$keep" \;) || true
  fi
  echo "::endgroup::"
done <<< "$FILES"
if [ -n "$bad" ]; then
  for f in $bad; do echo "::error::赤：tests/$f"; done
  exit 1
fi
echo "この組は全部緑"
