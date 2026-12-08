#!/bin/bash
# CI の定義を版の中の生成器で作り直し、版に入っている物と違えば赤（手で直した定義・生成器を直して作り直していない定義を通さない）
# 試験の前に流す（v3-gate.yml の regen の組・static はこれを待つ）
set -euo pipefail
python3 05_flow/build_testplan.py > /dev/null
if ! git diff --quiet -- .github/workflows; then
  echo "::error::CI の定義が生成器の出力と違う。05_flow/build_testplan.py を流して出た .github/workflows を版に入れる"
  git diff --stat -- .github/workflows
  exit 1
fi
echo "CI の定義は生成器の出力と同じ"
