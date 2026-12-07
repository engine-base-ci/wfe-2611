# 組 1：web (pull-4) の赤の結果（直す人 fx-ci-1）

回：https://github.com/engine-base-ci/wfe-2611/actions/runs/47857021313（job 146764086233）
ログ：`--log-failed` は通信の誤りで取れず、`gh api repos/engine-base-ci/wfe-2611/actions/jobs/146764086233/logs` で取った。

## 赤
- 組 web (pull-4) › G48 › `apps/web/tests/k/k1442-create-selects.spec.ts:560`（試験は 549 行から）K1442-UI-011
- 文：`expect(locator).toHaveText(/課題/)` が 15 秒で失敗。光っている行は 34 回とも「タスク」のまま。558 行の「タスク」は通り、↓ の後だけ動かない。同じファイルのほかの 47 本は緑。

## 落ちた理由
- 種別の一覧は「タスク・課題・QA・会議」の順で、タスクが先頭（tests/k/v104-create-kit.ts の KINDS4）。
- `apps/web/components/k/kselect.tsx` の選ぶ欄（探す欄の無い形・Base UI Select）は、Enter で開くと選んだ行の光り（data-highlighted）が先に付き、焦点が行へ移るのは少し後。
- その間に ↓ を押すと焦点は引き金か一覧の箱にあり、Base UI 1.9.0 は「焦点が行に無い ↓ は先頭の行へ」と動く（node_modules/@base-ui/react/floating-ui-react/hooks/useListNavigation.mjs の 380 行あたり）。先頭はタスクなので光りが動かない。
- 人が開いてすぐ ↓ を押しても同じく取りこぼすので部品の不具合。試験の誤りではない。
- 同じ形：K1435-UI-004・K1441-UI-003 は ↓ を押し直す形で吸っている。`k1435-kselect.spec.ts:139`（開き直して ↑ 1 回）も取りこぼしは起きる（↑ の後の行は見ていないので赤にはなりにくい）。

## 原因の葉
- 試験のファイルを触った葉は K-1442 だけ（aa0e82b200〜959eb76dae）。部品 kselect.tsx は K-1435 の物で、K-1442 が changes-add で直した（f77b088e8e）。
- K-1442・K-1435 とも段 done で本線 claude/modest-lamport-77ue02 に入り済み → 作る段に戻さず、PM に直しのチケットとして頼む（flow.py は動かしていない・コミット無し）。
- 段の 8 本（K-1500・K-1541〜1546・K-1548）は原因ではない。近くを触ったのは K-1542（features/F4/create-ticket/ticket-detail.tsx・詳細の面）と K-1546（07_qa/test-specs/k/create-ticket.md・文書）だけ。

## 赤ごと
| 赤 | 原因の葉 | 直したか | 段の枝の先頭 |
|---|---|---|---|
| K1442-UI-011（k1442-create-selects.spec.ts:560・↓ が先頭に戻り課題にならない） | K-1442（部品は K-1435 の kselect.tsx）・本線に入り済み | 直さず PM に依頼 | 474851f5f9 |

## PM に頼む直しのチケット
- 原因：KSelect の選ぶ欄（S.Root の形）は開いた直後、光りだけ選んだ行に付き焦点がまだ行に無い。その間の ↑↓ を Base UI が先頭・末尾へとして扱い、すぐ押した ↓ を取りこぼす。
- 直し方の案：`apps/web/components/k/kselect.tsx` の選ぶ欄の形で `S.Trigger` と `S.Popup` に `onKeyDownCapture` を付ける。一覧が開いていて（popup の ref に `data-open`）、↑ か ↓ で、焦点がどの `[role="option"]` にも無ければ、光っている行 `[role="option"][data-highlighted]` に先に `focus()` を移してから Base UI に渡す。探す欄つき（Combobox）は仮の焦点の作りなのでこの形は起きず、触らない。
- 触るファイル：`apps/web/components/k/kselect.tsx` だけ（試験は変えない）。
- 確かめる試験：K1442-UI-011。同じ部品の K1435-UI-004・K1441-UI-003・k1435-kselect.spec.ts:139 が緑のままか。
