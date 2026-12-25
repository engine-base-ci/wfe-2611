# Kaname を作るためのチケット（11_tickets）

Kaname のチケットと同じ形（属性と区画）で、Kaname 自体を作る仕事を切ったもの。親子は 3 段まで（節目 → まとまり → 1 作業）。
1 枚 = 1 ファイル（`K-番号.md`）。番号は D-128.139 で振り直した。古い KN- との対応は renumber-map.json。

## 一覧を見る

一覧は版に入れない（入れると、チケットを足す PR が 1 つ入るたびに残りの PR が全部ぶつかる・K-1650）。手元で作る。

```sh
python3 scripts/tickets/build_index.py          # 一覧.md（親子の木）・tickets.json・tickets.csv を作り、形を検査する
python3 scripts/tickets/build_index.py --check  # 形の検査だけ
```

道具から一覧を読むときは、ファイルを開かず `scripts/tickets/ticket_rows.py` を使う。
