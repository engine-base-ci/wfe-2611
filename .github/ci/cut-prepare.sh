#!/usr/bin/env bash
# 切る段の検査（.github/workflows/cutcheck.yml）の台の準備。部品を入れ、切る段の煙の試験（scripts/ci/cut_check.py smoke）が使う DB を立てる。
# DB の名前と番号は cut_check.py の PG_CONTAINER（kaname-pg）・PG_PORT（55433）に合わせる。煙の試験はこの中に使い捨ての DB を作って消す。
# 合わせる先（base）の .github/ci から動かす（PR の head の台本は動かさない・cutcheck.yml の頭の書き）。
set -euo pipefail
python3 -m pip install -q pyyaml   # 検査の台本（flow.py）が読む。setup-python の 3.14 には入っていない
pnpm install --frozen-lockfile
bash scripts/ci/ci_venv.sh
docker run -d --rm --name kaname-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55433:5432 pgvector/pgvector:pg16 >/dev/null
for _ in $(seq 1 60); do docker exec kaname-pg pg_isready -h 127.0.0.1 -U postgres -q && break; sleep 1; done
docker exec kaname-pg pg_isready -h 127.0.0.1 -U postgres -q || { echo "★ DB が 60 秒で立ち上がらない" >&2; exit 1; }
