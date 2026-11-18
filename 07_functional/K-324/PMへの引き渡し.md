# K-324「同時に作ってもぶつからない形にする」の切る段の引き渡し（2026-11-18）

枝：`c/K-324`（本線 310daa13 から）。コミット d77f8cb0（切った）→ 233eb199（精査の指摘を直した）→ 9f3ef1b5・bae4baef・48956394（切る段の検査の止まりを直した）。

## 葉と順

| 葉 | 中身 | 依存 | 見込み | 切る段の記録 |
|---|---|---|---|---|
| K-325 | 表をチケットごとのファイルに：screen_api.py・契約の形の表は `.d/K-xxx.py` を読んで足す／errors.json・ears-elsewhere.json・ci_scope.json は `.d/` から作る生成物（作り手 build_registries.py・部品 registry_d.py） | 無い | 1 時間 | 差し戻し→直して記録（steps・scope・smoke 緑） |
| K-326 | 口の登録：hooks の各ファイルの `register` → 作り手の一覧 `all.generated.ts` → server.ts と fuzz の的は `buildHooks` で差す。getTicket は delegate が `replaces` で差し替え（今と同じ）。閉じる道は `disabled-paths.d/K-xxx.ts` | K-325 | 1 時間 | 差し戻し→直して記録（同） |
| K-327 | migration の名前を時刻（`YYYYMMDDHHMMSS_名前.sql`）に・飛びを許す・一覧は作り手 `migrations.generated.ts`。今の 0001〜0115 と schema_migrations はそのまま | K-326 | 1 時間 | 差し戻し→直して記録（同） |
| K-328 | `.gitleaks.toml` の path で `apps/{api,web}/test/_fake/` だけを外し `.gitleaksignore` を消す。親と子が同じ口・試験を持てば子を持ち主に（KC7・TO2・TO4） | K-327 | 1 時間 | 合格で記録（同） |

鎖にした訳：どの 2 本も、このチケット群そのものの共通のファイル（generated.json・ticket-flow.yaml の changes_ignore・`05_flow/build_testplan.py` の gate 65 の 1 行・ci_scope.d/_base.json・contract_shape_test.py・.prettierignore）を触る。鎖の全体は 4 本×（1 時間＋CI 1 回＋取り込み）でおよそ 5 時間。`flow.py plan --ref c/K-324` は K-1（古いチケット）に見込みが無くて止まるので、見込みは手で数えた。

## 切る段の検査 5 つ

1. 頭の欄（型 pattern_gate・網羅 coverage_gate KC1〜8・整形 prettier）：緑。試験の持ち主 test_owner_gate は、新しい Python の自己試験 4 本が TO3（workflow にまだ無い）で赤。組み込みは各葉の実装（build_testplan.py の gate 65）で足すので、作る段で緑になる
2. 試験どうしの食い違い：精査が見つけた 2 つ（K325-REG-018 の地図に無い組・K326 の工場の呼び出しを見る正規表現が buildHooks にも当たる）を直した
3. 精査：4 本を 1 回。K-325・K-326・K-327 は差し戻し（指摘 10・9・6 件を全部直した・`K-324-cut/fixed.md`）、K-328 は合格
4. 範囲（scope）・前からの試験（prior）：頭の欄の affects・ci_wide は道具の答えに合わせた。prior が出した試験は 1 件ずつ「替える／替えない — 訳」を書いた。替えた前からの試験 3 本は各葉の carry:（k191_regen_all_test・fuzz_targets_test・ci_scope_test）
5. 試験の準備（smoke）：4 本とも緑。途中で 2 回止まった：K-326 の試験がまだ無い部品を頭で読んでいた（本体の中で読む形に）・行 ID の `HOOK` の文字が準備の赤の正規表現（cutcheck の HOOK_RX・大文字小文字を見ない）に当たった（行 ID を `K326-BIND-` に替えた）

## 今日直したスキルの観点

- **失敗の道**：外に影響する手順を持つのは K-327 だけ（手順 1：DB を書く）。失敗の行 K327-DB-007（取引が戻り名前も残らない）。ほかの 3 本は「無い」と書いた
- **前からの試験**：生成物にする JSON を文字で読む試験は全部読んだ（精査も確かめた）。errors.json・ears-elsewhere.json は作り手の書き方で 1 字も変わらない。ci_scope.json は字下げの形が変わるが、文字で読むのは k210 の GH-012（reads_ok の 2 字）だけで、作り直しても 2 字
- **登録先**：新しい試験が読むファイルを範囲の地図に載せる（K-326 は data_links・K-327 は reads_ok）・新しい TS の生成物を .prettierignore・生成物を generated.json と changes_ignore に。どれも各葉の実施事項と changes: に書いた

## PM にしてほしいこと（入った後・PM の控え .ticket-flow/local.yaml）

- K-325 の後：touch_rules の住所を `.d/` に（`05_flow/screen_api.d/`・`scripts/ci/contract_shape.d/`・`07_qa/test-plan/ears-elsewhere.d/`・`scripts/ci/ci_scope.d/`）
- K-326 の後：touch_rules と test_registries の `apps/api/test/fuzz/server.ts` を `apps/api/src/hooks/` に
- K-327 の後：touch_rules の `packages/db/migrations/**` → `packages/db/src/index.ts` を生成物 `packages/db/src/migrations.generated.ts` に。pm-decisions の「migration は入った順に番号を取り、後から入る方が付け替える」を「時刻の名前・付け替えは同じ表を触るときだけ」に
- K-328 の後：catch_up.union から `.gitleaksignore` を外す。K-328 より前に始めたチケットが自分の .gitleaksignore の行を持っていたら、値を `_fake/secrets.ts` に移してから取り込む
- 4 本が入ったら：段 3 の残り（K-332〜K-337）のチケットの changes: を `.d/` と生成物の住所に書き直す（切る段の仕事）

## まだ残るぶつかりの元（範囲の外・別のチケットにするなら）

- `05_flow/build_testplan.py` の gate 65 の 1 行：新しい Python の自己試験を足すたびに同じ行に足す
- `scripts/ci/contract_shape_test.py` のクラスの中の表 SLICE_ALLOWED
- エラーの番号（E-<類>-NNN）は分けても「同じ類の次の番号」を取り合う（番号の決め方は画面にも出るので変えない。重なれば作り手が止める）
