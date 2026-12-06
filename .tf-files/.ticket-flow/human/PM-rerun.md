# 人が通す確認：PM-rerun

段 PM-rerun の葉：K-1156

結果は OK／NG／空。NG の行はメモに「→ <直しのチケット>」を書く。「（書く」が残る行は OK にできない。

| ID | 流れ | 手順（画面で押す物・入れる物を順に） | 期待（画面に出る文・届くメール・DB の変化など起きる結果） | 結果 | メモ |
|---|---|---|---|---|---|
| F-01 | 段の CI を流し直す道を開く | GitHub の engine-base-ci/wfe-2611 の Actions を開く → 左の v3-gate を選ぶ → 右上の「Run workflow」を押す | 開いた入力の欄に rerun と since の 2 つが、空の既定で出る（ほかの欄は前と同じ） | OK | チケット K-1156・試験 K1156-RR-010・012 でも機械が見ている。CI の道具の段で代表が見る物ではない（answer=3bc51bdddcdd）ので、PM が段の枝の v3-gate.yml の workflow_dispatch の inputs（rerun・since が既定 空）を読んで確かめた |
