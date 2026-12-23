#!/bin/bash
# 新しい CI（K-1574）の統合の試験：36 組のうち SHARD 番目の組の試験のファイルを、1 ファイルずつ別々の playwright で流す。
# 1 ファイルずつにする訳：playwright は流し始めに前の跡（apps/web/test-results）を消す。まとめて流すと、前の試験の跡の CSS を
#   木の CSS を読む試験（K801-DS-003）が拾って赤になる（回 51374303763 の 29 組目）。跡（trace）は設定のまま取る：
#   跡を切ると、押す間合いが変わって赤になる試験がある（k752-focus の 4 本・手元で 3 回とも）。
# 赤のファイルがあっても残りを全部流し、最後に赤のファイルを並べて 1 で終わる。
set -uo pipefail
: "${SHARD:?SHARD（1〜36）が要る}"
cd "$(dirname "$0")/../../../apps/web"
LIST="${RUNNER_TEMP:-/tmp}/new-ci-list-$SHARD.json"
PLAYWRIGHT_JSON_OUTPUT_NAME="$LIST" pnpm exec playwright test \
  tests/components.spec.ts tests/k-shell.spec.ts tests/states.spec.ts tests/k tests/features tests/skeleton \
  tests/bridge/k379-bridge-chrome.spec.ts tests/screens/qa-b-login-check.spec.ts tests/screens/qa-b-two-factor.spec.ts \
  --shard="$SHARD/36" --list --reporter=json >/dev/null || { echo "★ 試験の並びを作れない"; exit 1; }
FILES=$(node -e 'const r=require(process.argv[1]);const s=new Set();for(const x of r.suites||[])s.add(x.file);console.log([...s].sort().join("\n"))' "$LIST")
[ -n "$FILES" ] || { echo "★ この組に試験のファイルが 1 つも無い"; exit 1; }
echo "この組のファイル：$(echo "$FILES" | wc -l | tr -d ' ') 本"
bad=""
while IFS= read -r f; do
  echo "::group::$f"
  pnpm exec playwright test "tests/$f" --reporter=list || bad="$bad $f"
  echo "::endgroup::"
done <<< "$FILES"
if [ -n "$bad" ]; then
  for f in $bad; do echo "::error::赤：tests/$f"; done
  exit 1
fi
echo "この組は全部緑"
