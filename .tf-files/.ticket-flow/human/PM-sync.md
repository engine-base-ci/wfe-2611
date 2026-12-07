# 人が通す確認：PM-sync

段 PM-sync の葉：K-1320, K-1321, K-1322, K-1323, K-1324, K-1326, K-1352, K-621, K-629

作った日 2026-11-29。段 PM-sync は本線に入った（ecbb8375・全部の CI https://github.com/engine-base-ci/wfe-2611/actions/runs/46249271284 が緑）。人の確認は本線に入れた後に通す（human_check.when: after_main）。
この段は「spec-sync の監査と契約の検査が、本当に比べて正しく赤・緑を出す」道具の直しと、段の CI で揺れた画面 2 か所（会話の書き込みを直す欄・承認の帯の［自分で直す］）の直し。
人が通すのは下の「流れ」（F-01〜F-05）だけです。F-01・F-02 は staging の画面で、F-03〜F-05 はターミナルで通します。
「結果」は流れの行にだけ OK／NG を書き、NG なら「メモ」に 1 行（手順の何番で、何と出たか。直しのチケットができたら「→ K-xxx」）。観点の行の結果は空のままでよい。
結果は OK／NG／空。NG の行はメモに「→ <直しのチケット>」を書く。「（書く」が残る行は OK にできない。

## その前に

- F-01・F-02 の場所：staging の画面 https://kaname-web-lac.vercel.app （本線 ecbb8375 以降の版が配られていること。PM が配る。古い版なら通さずに PM に知らせる）。人は自分のふだんの試しのワークスペースの管理者 1 人でよい
- F-03〜F-05 の場所：kaname の作業場所のターミナル（本線 claude/modest-lamport-77ue02 の先頭 ecbb8375 以降を取り出した所）。`export PATH="/opt/homebrew/bin:$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"` をしてから流す（python3 は 3.14・node は 22）
- 決定ログやファイルを試しに書き換えた手順は、最後に必ず `git checkout -- <ファイル>` で戻す（コミットしない）
- パスワード・6 けた・メールの印は、メモに書かない

## 流れ（人が通す）

| ID | 流れ | 手順（画面で押す物・入れる物を順に） | 期待（画面に出る文・届くメール・DB の変化など起きる結果） | 結果 | メモ |
|---|---|---|---|---|---|
| F-01 | 会話の自分の書き込みを、開いた直後に打って直す | ① staging でチケットを 1 つ開き、右の会話に「直す前の字です」と書いて送る ② その書き込みの「…」→「直す」 ③ 欄が開いたらすぐに（待たずに）全部選んで「直した字です」と打つ ④ 「直す」を押す ⑤ 読み込み直す ⑥ もう一度「…」→「直す」→ 欄が開いたら字の終わりに「。」を打ち足して「直す」 | ② 欄が開き、焦点が欄にあり、打つ所は字の終わり ④ 書き込みの本文は「直した字です」だけ（前の字の後ろに足されない）。頭に「直した <日時>」 ⑤ 本文は「直した字です」のまま ⑥ 本文は「直した字です。」 |  | チケット K-1326（前の揺れ K394-UI-004）。観点 V-01 |
| F-02 | 承認の帯の［自分で直す］を、成果物が届く前は押せず、届いてから押して直す | ① staging で、AI の成果物が承認待ちになっているチケットを開く（無ければ AI に任せて承認待ちにする） ② Chrome の開発者ツール → Network → 「Slow 3G」にして読み込み直し、帯が出たらすぐ［自分で直す］を見る・押す ③ 通信を「No throttling」に戻し、成果物のカードが出てから［自分で直す］を押す ④ 字を 1 文字直して「直して保存する」 ⑤ 「承認して送る」「差し戻す」が押せる形かを見る | ② 成果物が届くまでは［自分で直す］が押せない形（薄い・押しても何も開かない）。そのあいだも「承認して送る」「差し戻す」は押せる形 ③ 「成果物を直す（版 N をもとに）」の面が開く ④ 「成果物は <名前> が直しました（版 N+1）」の 1 行が出て、面が閉じる ⑤ 押せる形 |  | チケット K-1352（前の揺れ K743-UI-009）。観点 V-02 |
| F-03 | spec-sync の記録の古さを、正本の中身の印で見る | ① `python3 scripts/spec-sync/spec_sync_record.py check --project-root .` ② `01_hearing/決定ログ_進行中.md` の最後に空行を 1 つ足して保存（コミットしない） ③ ① をもう一度 ④ `git checkout -- 01_hearing/決定ログ_進行中.md` ⑤ ① をもう一度 ⑥ `.qa/spec-sync/2026-11-30-pm-sync/result.json` を開く | ① 印が合う旨の 1 行で終わりの番号 0（`echo $?` が 0） ③ 「FAIL — 正本 01_hearing/決定ログ_進行中.md が直近の spec-sync（…）の後に変わっている。spec-sync を回し直す」で終わりの番号 1 ⑤ ① と同じ（0） ⑥ `status` が PASS で、`sources_sha256` に `01_hearing/決定ログ_進行中.md` の印が在る |  | チケット K-621, K-629 |
| F-04 | spec-sync の監査が全段緑で、決定の登録と層の検査の穴が 0 | ① `python3 -c "import json;[print(c['tier'],c['status']) for c in json.load(open('.qa/spec-sync/2026-11-30-pm-sync/result.json'))['checks']]"` ② `grep -c "D-149\|D-150\|D-151\|D-152\|D-153\|D-154\|D-155\|D-156\|D-190" spec-dependencies.yaml` ③ 段の全部の CI https://github.com/engine-base-ci/wfe-2611/actions/runs/46249271284 を開き、spec の組の G27「層の棚卸し」の段を開く | ① A・B・C・D・F・G・H・T・P・L の 10 行がどれも pass ② 9 以上（D-149〜D-156・D-190 が alignment_decisions に在る） ③ 緑で、記録の確かめ（spec_sync_record.py check）が OK・P2「検査の穴」が出ていない（監査を手元で全部流し直すと 10 分以上かかるので、記録と CI で見る） |  | チケット K-1320, K-1321, K-629 |
| F-05 | 契約の破壊的変更の検査（G11）が本当に比べる | ① `node scripts/ci/contract.mjs check origin/main` ② `node scripts/ci/contract.mjs check b1c4498040^` ③ `node scripts/ci/contract.mjs check 4707d9342e^` ④ `python3 -c "import json;print(len(json.load(open('08_api/retired-endpoints.json'))['retired']))"` と、台帳の最後の 3 行を開いて見る | ① 「比較元 origin/main」で破壊的変更なしの緑（「比較元なし」と出ない） ② ③ どちらも緑（消えた口と答えの欄は退役の台帳の行で覆われ、「比較元なし」と出ない） ④ 最後の 3 行が `DELETE /api/v1/members/{id}`（根拠 D-154.28）・`GET /api/v1/audit_events` の items・`GET /api/v1/guest-groups` の items（根拠 D-128.77）で、どれも理由が書いてある |  | チケット K-1322, K-1323 |

## 観点（流れの中で見る。結果は空のままでよい）

| ID | 流れ | 手順（画面で押す物・入れる物を順に） | 期待（画面に出る文・届くメール・DB の変化など起きる結果） | 結果 | メモ |
|---|---|---|---|---|---|
| V-01 | 見た目：会話の直す欄 | F-01 の ② で開いた直す欄を、staging の下絵 https://kaname-web-lac.vercel.app/dev/mock/f6/talk-edit と、幅 375・768・1440 で見比べる | 欄・「やめる」「直す」のボタンの位置・大きさ・字が下絵と同じ。横のはみ出し 0（コンソールで `document.documentElement.scrollWidth - document.documentElement.clientWidth` が 0） |  | F-01 の中で見る。チケット K-1326 |
| V-02 | 見た目：承認の帯の［自分で直す］ | F-02 の ② ③ の帯を、staging の下絵 https://kaname-web-lac.vercel.app/dev/mock/f5/selfedit-band と、幅 375・768・1440 で見比べる | 押せない形（届く前）と押せる形（届いた後）の見た目が下絵と同じ。横のはみ出し 0 |  | F-02 の中で見る。チケット K-1352 |
