#!/usr/bin/env bash
# CI の DB（pgvector/pgvector:pg16）を起こす。
# job の services: は Docker Hub だけから取り込み、Docker Hub が取り込みを拒むと試験の前に組が落ちる
# （回 51541031792 の integration (3)：Head …/manifests/pg16: denied）。
# ここでは写しの配り元（mirror.gcr.io）と Docker Hub を順に試し、どちらかで取れるまで繰り返す。
set -euo pipefail

IMAGES=("mirror.gcr.io/pgvector/pgvector:pg16" "docker.io/pgvector/pgvector:pg16")
NAME="${PG_NAME:-ci-postgres}"
TRIES="${PG_PULL_TRIES:-6}"
PORT="${PG_PORT:-5432}"

picked=""
for attempt in $(seq 1 "$TRIES"); do
  for image in "${IMAGES[@]}"; do
    if docker pull --quiet "$image"; then
      picked="$image"
      break 2
    fi
    echo "::warning::取り込めなかった（${attempt} 回目）：$image"
  done
  sleep $((attempt * 5))
done
if [ -z "$picked" ]; then
  echo "::error::DB の像を ${TRIES} 回試しても取り込めなかった：${IMAGES[*]}"
  exit 1
fi
echo "DB の像：$picked"

docker run -d --name "$NAME" \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=kaname_test \
  -p "${PORT}:5432" "$picked" >/dev/null

# 初めの起動は中で 1 回立ち上げ直す。TCP で 2 回続けて答えるまで待つ。
ok=0
for _ in $(seq 1 60); do
  if docker exec "$NAME" psql -h 127.0.0.1 -U postgres -d kaname_test -tAc 'select 1' >/dev/null 2>&1; then
    ok=$((ok + 1))
    [ "$ok" -ge 2 ] && { echo "DB が答えた"; exit 0; }
  else
    ok=0
  fi
  sleep 2
done
echo "::error::DB が 120 秒たっても答えない"
docker logs "$NAME" | tail -40
exit 1
