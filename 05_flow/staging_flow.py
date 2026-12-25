#!/usr/bin/env python3
"""staging の回の一覧と workflow（05_flow/build_testplan.py が呼ぶ・手で流さない）。
組分けと判定は ticket-flow の台本（スキルの写し .github/ci/tf/ticket-flow-staging）がする。ここは、試験のファイルから一覧を機械で作ることと、workflow の文だけ。"""
from __future__ import annotations

import glob
import os
import re

# staging の試験の一覧（ticket-flow の設定 staging_plan.manifest・R-366）。試験のファイルから機械で作る（手で書かない）：
#   id＝試験の名前の頭の行 ID・minutes＝その試験の上限（test.setTimeout。無ければ設定の timeout）・chain＝同じファイル（前の試験の結果を使う物があるので、ファイルごとに同じ組に順のまま）
#   needs＝要る鍵の名前（運営のパスキーは、その名前を読むファイルの試験だけ）・run＝流す物（ファイル。ファイルを分けた続き物は ファイル:行）
STAGING_DIR, STAGING_CONF = "apps/e2e/staging", "apps/e2e/playwright.staging.config.ts"
STAGING_SPECS = f"{STAGING_DIR}/**/*.spec.ts"
STAGING_JOB_MIN = 30   # 組の上限（分）。ticket-flow.yaml の staging_plan.job_minutes と同じ値（違えば setup.py check が赤）
STAGING_PARALLEL = 3   # 同時に流す組の数。ticket-flow.yaml の staging_plan.parallel と同じ値（2026-12-23：9 組同時で STG の DB が詰まった・承認 1 回のまま）
# 1 つのファイルで詰める上限を超える物だけ、続き物を分ける所を書く（その行 ID から次の続き物）。分けてよい訳を必ず書く
STAGING_SPLIT = {"k65-walking-skeleton.spec.ts": ["K65-STG-05"]}   # 2026-12-15 決める人：29 分で 24 分を超える。04 は 01 の測った秒を読む（同じ続き物）・05〜07 は 01〜04 の物を読まない


def items(names: tuple, ops_names: tuple) -> list[dict]:
    default = re.search(r"(?m)^  timeout: ([\d_]+),", open(STAGING_CONF, encoding="utf-8").read())
    assert default, f"{STAGING_CONF} に試験の上限（timeout）が無い"
    items = []
    for f in sorted(glob.glob(f"{STAGING_DIR}/*.spec.ts")):
        text, name = open(f, encoding="utf-8").read(), os.path.basename(f)
        heads = list(re.finditer(r'(?m)^test\(\s*"(K\d+-STG-\d+)[ "]', text))
        assert heads and len(heads) == len(re.findall(r"(?m)^test\(", text)), f"{f}：行 ID（K<番号>-STG-<番号>）で始まらない試験がある"
        assert not re.search(r"(?m)^\s*test\.(skip|fixme|only|describe)\(", text), f"{f}：飛ばす試験・囲みは一覧にできない"
        cuts, part = STAGING_SPLIT.get(name, []), 1
        needs = sorted(set(names) | (set(ops_names) if any(n in text for n in ops_names) or "ops-steps" in text else set()))
        for i, h in enumerate(heads):
            body = text[h.end(): heads[i + 1].start() if i + 1 < len(heads) else len(text)]
            own = re.search(r"test\.setTimeout\(([\d_]+)\)", body)
            part += h.group(1) in cuts
            line = text.count("\n", 0, h.start()) + 1
            items.append({"id": h.group(1), "minutes": int((own or default).group(1).replace("_", "")) / 60000,
                          "chain": name if not cuts else f"{name}#{part}", "needs": needs, "run": f if not cuts else f"{f}:{line}"})
        assert all(c in [h.group(1) for h in heads] for c in cuts), f"{f}：STAGING_SPLIT の行 ID が試験に無い"
    return items


STAGING_TF = "python3 .github/ci/tf/ticket-flow-staging/scripts"   # 組分けと判定は ticket-flow の台本（スキルの写し）。ここに組の中身を書かない


def workflow(*, runs_on: str, node: str, env: str, e2e_env: str, ca: str, applied: str, gate: dict, manifest: str) -> str:
    return f"""# .github/workflows/staging-e2e.yml — staging を指す統合テストの回（05_flow/build_testplan.py が生成。手で直さない・K-204）
# 起こすのは ticket-flow（release.staging）。push・PR・時刻では起きない。起こせる枝は Environment「staging」の決まりが止める（枝の条件はここに書かない）
# 形は ticket-flow-staging の雛形：組分け（機械・{manifest}）→ 組ごとに流す（1 組 {STAGING_JOB_MIN} 分・最初の赤で止めない）→ 必ず流す判定（全部の行に結果）
# 住所と鍵は Environment「staging」に在る。ここに書くのは名前だけで、渡すのは健康診断・統合テスト・速さの段だけ。上げるのは JUnit の記録と判定の紙だけ
name: staging-e2e
on:
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: staging-e2e
  cancel-in-progress: false
env:
  NODE_VERSION: '22'
  PNPM_VERSION: '10'
jobs:
  plan:
    runs-on: {runs_on}
    timeout-minutes: 5
    outputs:
      groups: ${{{{ steps.plan.outputs.groups }}}}
    steps:
      - uses: actions/checkout@v4
        with: {{ persist-credentials: false }}
      - id: plan
        run: {STAGING_TF}/stageplan.py plan --root . --github-output
  e2e:
    needs: plan
    environment: staging
    runs-on: {runs_on}
    timeout-minutes: {STAGING_JOB_MIN}
    strategy:
      fail-fast: false
      max-parallel: {STAGING_PARALLEL}
      matrix:
        group: ${{{{ fromJSON(needs.plan.outputs.groups) }}}}
    steps:
{node}      - name: "この組の試験（機械の組分け）"
        env:
          GROUP: ${{{{ matrix.group }}}}
        run: |
          {STAGING_TF}/stageplan.py mine --root . --group "$GROUP" > "$RUNNER_TEMP/mine.txt"
          test -s "$RUNNER_TEMP/mine.txt"
      - name: "Bridge を組み立てる（配布と同じ build・K-97）"
        run: pnpm --filter @kaname/bridge build
      - name: "組み立てた輪を確かめる"
        run: |
          test -f apps/bridge/dist/loop.js
          test -f apps/bridge/dist/runner.js
          test -f apps/bridge/dist/pairing.js
          node -e "if (typeof require('./apps/bridge/dist/loop.js').startLoop !== 'function') process.exit(1)"
      - name: "staging の健康診断"
        env:
{env}          NODE_EXTRA_CA_CERTS: {ca}
        run: |
          node scripts/ci/staging_db_migrations.mjs > {applied}
          python3 scripts/ci/staging_health.py --need STAGING_DATABASE_READ_URL --need STAGING_RESEND_READ_KEY --applied {applied}
      - run: pnpm --filter @kaname/e2e exec playwright install --with-deps chromium
      - name: "統合テストがまだ無い"
        if: ${{{{ hashFiles('{STAGING_SPECS}') == '' }}}}
        run: echo "::warning::統合テストがまだ無い（apps/e2e/staging に試験が 0 本）。この回は健康診断だけ"
      - name: "G{gate['id']} {gate['name']}"
        if: ${{{{ hashFiles('{STAGING_SPECS}') != '' }}}}
        env:
{e2e_env}          NODE_EXTRA_CA_CERTS: {ca}
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: ${{{{ github.workspace }}}}/junit/e2e-staging.xml
        run: {gate['script']} $(sed 's#^apps/e2e/##' "$RUNNER_TEMP/mine.txt")   # この組の物だけ（一覧の run：ファイルか ファイル:行）。最初の赤で止めない
      - uses: actions/upload-artifact@v4
        if: always()
        with: {{ name: "junit-${{{{ matrix.group }}}}", path: junit/, retention-days: 3, if-no-files-found: ignore }}
  judge:
    needs: [plan, e2e]
    if: always()
    runs-on: {runs_on}
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with: {{ persist-credentials: false }}
      - uses: actions/download-artifact@v4
        with: {{ pattern: "junit-*", path: junit }}
      - run: {STAGING_TF}/stagejudge.py judge --root . --junit junit --out tf-staging-result
      - uses: actions/upload-artifact@v4
        if: always()
        with: {{ name: tf-staging-result, path: tf-staging-result/, retention-days: 3 }}
  perf:
    environment: staging
    runs-on: {runs_on}
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
        with: {{ persist-credentials: false }}
      - uses: actions/setup-python@v5
        with: {{ python-version: '3.14' }}
      - name: "staging の速さ（K-237）"
        env:
          STAGING_BASE_URL: ${{{{ secrets.STAGING_BASE_URL }}}}
          STAGING_API_BASE: ${{{{ secrets.STAGING_API_BASE }}}}
        if: ${{{{ !cancelled() }}}}
        run: python3 scripts/ci/staging_perf.py
"""
