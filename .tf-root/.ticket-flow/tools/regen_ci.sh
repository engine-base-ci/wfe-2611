#!/usr/bin/env bash
# PM11 12-05：生成物の作り直しは GitHub の台の上だけで流す（R-250・代表「この Mac で流さない」）。
# 手元（GITHUB_ACTIONS が無い）では何もしない：葉は生成物を作り直さずコミットから外し、段の列（台）が作り直す。
set -euo pipefail
if [ -z "${GITHUB_ACTIONS:-}" ]; then echo "生成物の作り直しは台で（手元では流さない・R-250）"; exit 0; fi
export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:/opt/homebrew/bin:$PATH"
[ -d node_modules ] || pnpm install --prefer-offline --frozen-lockfile --silent   # PM14 12-06：台の置き場は queue.yml が温める・無い部品だけ取りに行く
python3 scripts/ci/build_registries.py && python3 scripts/tickets/regen_all.py
