# わざと分けている写しと、まとめるまでの猶予の台帳（ci/dup_check.py・K-1325）

1 行 1 組「- <ファイル>, <ファイル> — <訳>」。組の全部のファイルが 1 行に入っている写しだけ通す。訳の無い行・もう当たらない行（その組の写しが無い）は赤。

「わざと分ける」の行は、理由が続く限り残す。
「猶予」の行は、部品にまとめる葉（案の名前）が消す。まとめたらその行を消す（消さないと、もう当たらない行として赤になる）。
猶予の行を足してよいのは、この台帳を作った K-1325 だけ。新しい写しは部品にまとめるか、わざと分ける訳を書く（k1325_dup_check_test.py の K1325-DUP-006 が数を見る）。

## わざと分ける

- apps/web/features/F4/doc/editor/bar/use-block-button.ts, apps/web/features/F4/doc/editor/bar/use-color-highlight.ts, apps/web/features/F4/doc/editor/bar/use-heading.ts, apps/web/features/F4/doc/editor/bar/use-link-popover.ts, apps/web/features/F4/doc/editor/bar/use-list.ts, apps/web/features/F4/doc/editor/bar/use-mark-button.ts, apps/web/features/F4/doc/editor/bar/use-text-align.ts, apps/web/features/F4/doc/editor/bar/use-undo-redo.ts — わざと分ける：第三者のコード（Tiptap・MIT）の使用許諾の頭書き。使用許諾がファイルごとに置くよう求めている
- apps/web/features/F8/handover/band-offer.tsx, apps/web/features/F8/handover/band-recipient.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/api/src/features/F9/knowledge/draft-shape.ts, apps/api/src/features/F9/knowledge/page-parts/types.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F10/members/group-dialogs.tsx, apps/web/features/F9/settings/settings-dialogs.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F12/ops/views-team.tsx, apps/web/features/F12/ops2/views-skills.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/api/src/features/F10/admin/members/groups.ts, apps/api/src/features/F10/admin/members/role.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/api/src/features/F4/ticket-estimate/errors.ts, apps/api/src/features/F4/ticket-fields/errors.ts, apps/api/src/features/F4/ticket-sort/errors.ts, apps/api/src/features/F7/due/errors.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F11/requests/views.tsx, apps/web/features/F6/progress/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F12/ops2/templates-shape.ts, apps/web/features/F12/ops2/views-skills.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F12/ops2/views-bills.tsx, apps/web/features/F12/ops2/views-notices.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F4/duplicate/views.tsx, apps/web/features/F4/parent/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F7/notice/notice-panel.tsx, apps/web/features/F7/notice/notice-sheet.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F7/search/search-panel.tsx, apps/web/features/F7/search/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F8/handover/decline-dialog.tsx, apps/web/features/F8/handover/offer-dialog.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F8/handover/queue-row-group.tsx, apps/web/features/F8/handover/queue-row-offer.tsx, apps/web/features/F8/handover/queue-row-pass.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/api/src/features/F12/ops/inbox-reply.ts, apps/api/src/features/F12/ops/resend-verification.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/api/src/features/F9/knowledge/folder-create.ts, apps/api/src/features/F9/knowledge/folder-update.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/components/ai/composer.tsx, apps/web/features/F5/queue-tools/queue-tools.tsx, apps/web/features/F7/search/search-slot.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/components/shell/sidebar.tsx, apps/web/components/shell/tabbar.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F1/security/views.tsx, apps/web/features/F3/credentials/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F10/account/login.tsx, apps/web/features/F10/account/sessions-shape.ts — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F12/billing/plan-shape.ts, apps/web/features/F12/billing/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F7/calendar/no-date-tray.tsx, apps/web/features/F7/gantt/nodate-panel.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F7/due/mine-chips-slot.tsx, apps/web/features/F7/due/number-cards-slot.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない
- apps/web/features/F7/stopped/stop-copy.ts, apps/web/features/F7/stopped/views.tsx — わざと分ける：字の並びがたまたま同じ（import の名前の並び・型の欄の名前・閉じタグ・小窓の props の並び）。動きを持たず、まとめても読みやすくならない

## 猶予（部品にまとめる葉が消す）

### 案 A1：口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth）

- apps/api/src/features/F4/ticket-fields/errors.ts, apps/api/src/features/F4/ticket-sort/errors.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F3/credentials/create.ts, apps/api/src/features/F3/credentials/update.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/delegate/browser-state.ts, apps/api/src/features/F5/delegate/job-file.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/versions/item-changes.ts, apps/api/src/features/F4/versions/list.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F1/change-password/index.ts, apps/api/src/features/F1/two-factor/index.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F2/invitations/preview.ts, apps/api/src/features/F2/invitations/resend.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/talk/draft.ts, apps/api/src/features/F5/talk/say.ts, apps/api/src/features/F5/talk/ticket.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/talk/say.ts, apps/api/src/features/F5/talk/ticket.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/test-spec/create.ts, apps/api/src/features/F4/test-spec/update.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/ticket-estimate/errors.ts, apps/api/src/features/F4/ticket-fields/errors.ts, apps/api/src/features/F4/ticket-sort/errors.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/approve-complete/queue.ts, apps/api/src/features/F5/more/history.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/talk/adopt.ts, apps/api/src/features/F5/talk/read.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/hooks/invitation-confirm.ts, apps/api/src/hooks/invitations.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/auth/agent.ts, apps/api/src/auth/ext.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/versions/item-changes.ts, apps/api/src/features/F4/versions/item-restore.ts, apps/api/src/features/F4/versions/list.ts, apps/api/src/features/F4/versions/restore.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/versions/item-restore.ts, apps/api/src/features/F4/versions/restore.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/clone-room/activity.ts, apps/api/src/features/F5/talk/read.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F1/admin-recovery/index.ts, apps/api/src/features/F4/setup-tasks/hooks.ts, apps/api/src/features/ticket-update/update.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F1/login/sign-out.ts, apps/api/src/features/F1/my-security/index.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F2/invitations/accept.ts, apps/api/src/features/F2/invitations/confirm.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F3/ai-browser/bridge-browser.ts, apps/api/src/features/F3/ai-browser/pick.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F4/body/update.ts, apps/api/src/features/F4/versions/item-changes.ts, apps/api/src/features/F4/versions/item-restore.ts, apps/api/src/features/F4/versions/list.ts, apps/api/src/features/F4/versions/restore.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/clone-room/activity.ts, apps/api/src/features/F5/more/history.ts, apps/api/src/features/F5/talk/read.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す
- apps/api/src/features/F5/talk/draft.ts, apps/api/src/features/F5/talk/say.ts — 猶予：案 A1（口の共通の答え（422・503・例外の種類・正本のエラーの形）を apps/api/src/contract の部品 1 つに（F1〜F5・hooks・auth））でまとめて消す

### 案 A2：口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12）

- apps/api/src/features/F7/saved-views/input.ts, apps/api/src/features/F7/saved-views/update.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/me/sessions.ts, apps/api/src/features/F10/me/switch.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/admin/scopes/create.ts, apps/api/src/features/F10/admin/scopes/update.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/invite/create.ts, apps/api/src/features/F10/invite/link.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/admin/members/get.ts, apps/api/src/features/F10/admin/members/remove-preview.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F11/guest-groups/remove.ts, apps/api/src/features/F11/guest-shares/errors.ts, apps/api/src/features/F11/portal-chat/post.ts, apps/api/src/features/F11/requests/draft-result.ts, apps/api/src/features/F11/requests/read.ts, apps/api/src/features/F12/inquiries/read.ts, apps/api/src/features/F4/ticket-links/errors.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F12/ops/inbox-read.ts, apps/api/src/features/F12/ops/notices/read.ts, apps/api/src/features/F12/ops/workspaces.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F12/ops/inbox-reply.ts, apps/api/src/features/F12/ops/inbox-update.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/admin/invitations/resend.ts, apps/api/src/features/F10/admin/members/role.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/admin/members/resume.ts, apps/api/src/features/F10/admin/members/suspend.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F10/admin/scopes/create.ts, apps/api/src/features/F10/admin/scopes/update.ts, apps/api/src/features/F10/workspace/permissions.ts, apps/api/src/features/F11/portal/home.ts, apps/api/src/features/F11/portal/request-message.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F11/requests/decline.ts, apps/api/src/features/F11/requests/reply.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F12/ops/inbox-reply.ts, apps/api/src/features/F12/ops/notices/incident.ts, apps/api/src/features/F12/ops/notices/read.ts, apps/api/src/features/F12/ops/plans/read.ts, apps/api/src/features/F12/ops/team-edit.ts, apps/api/src/features/F12/ops/team.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F4/ticket-list/hooks.ts, apps/api/src/features/F7/search/index.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F11/portal/request-create.ts, apps/api/src/features/F11/portal/request-message.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F5/approve-complete/errors.ts, apps/api/src/features/F6/progress/errors.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F11/guest-groups/remove.ts, apps/api/src/features/F11/guest-shares/errors.ts, apps/api/src/features/F11/portal-chat/post.ts, apps/api/src/features/F11/requests/read.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F11/guest-groups/remove.ts, apps/api/src/features/F11/guest-shares/errors.ts, apps/api/src/features/F11/portal-chat/post.ts, apps/api/src/features/F11/requests/read.ts, apps/api/src/features/F12/inquiries/read.ts, apps/api/src/features/F4/ticket-links/errors.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F12/billing/contact.ts, apps/api/src/features/F12/ops/invoice-template.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F3/credentials/input.ts, apps/api/src/features/F7/saved-views/input.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F7/ticket-delete/delete.ts, apps/api/src/features/F7/ticket-delete/restore.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F9/knowledge/folder-create.ts, apps/api/src/features/F9/knowledge/page-create.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す
- apps/api/src/features/F9/knowledge/folder-delete.ts, apps/api/src/features/F9/knowledge/folder-update.ts — 猶予：案 A2（口の共通の答えと読み書きの部品を apps/api/src/contract の部品 1 つに（F6〜F12））でまとめて消す

### 案 B：口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に

- apps/api/src/features/F3/credentials/host.ts, apps/bridge/src/host.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/auth/conventions.ts, apps/bridge/src/conventions.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F10/me/member-shape.ts, apps/web/features/F10/account/me-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/web/features/F12/ops/team-shape.ts, packages/auth/src/ops-first.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/bridge/src/stream.ts, apps/web/components/ai/work.tsx — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F11/requests/draft-result.ts, apps/bridge/src/request-draft.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/ops/invoice-template.ts, apps/web/features/F12/ops2/invoice-template-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/ops/templates/release.ts, apps/api/src/features/F4/ticket-fields/shape.ts, apps/web/features/F9/settings/fields-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F3/credentials/update.ts, apps/web/features/F3/credentials/add-form.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F4/ticket-list/query.ts, apps/web/features/F4/ticket-list/list-page.tsx, apps/web/features/F7/saved/filter-params.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/auth/artifacts.ts, apps/web/lib/auth/ext.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F1/consent-terms/index.ts, apps/web/features/F1/consent-terms/current-terms.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/billing/issuer.ts, apps/api/src/features/F12/ops/invoice-template.ts, apps/web/features/F12/ops2/invoice-template-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/inquiries/sniff.ts, apps/web/features/F12/help/ask-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/ops/notices/mail.ts, apps/web/features/F10/member/member-shape.ts, apps/web/features/F3/credentials/to-item.ts, apps/web/features/F7/notice/notice-time.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F12/ops/notices/mail.ts, apps/web/features/F10/member/member-shape.ts, apps/web/features/F6/thread/to-items.ts, apps/web/features/F7/notice/notice-time.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F4/test-spec/shape.ts, apps/web/features/F4/specs/use-test-specs.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す
- apps/api/src/features/F4/ticket-fields/shape.ts, apps/web/features/F9/settings/fields-shape.ts — 猶予：案 B（口・PC・画面で共にする型と表（宛先の名前・書き方の決まり・時刻の形・欄の種類・運営のできること）を packages に）でまとめて消す

### 案 C1：画面の区画の中の部品（F4・F5）

- apps/web/features/F4/doc/editor/bar-menu.tsx, apps/web/features/F4/doc/editor/table-menu.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/doc/detail-extra.tsx, apps/web/features/F4/doc/views.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/home/views.tsx, apps/web/features/F4/ticket-list/list-empty.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/room/room-talk.tsx, apps/web/features/F5/room/ticket-talk-panel.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/doc/detail-extra.tsx, apps/web/features/F4/doc/detail-views.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/approve-complete/queue-table.tsx, apps/web/features/F5/more/queue.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/history/history-sheet.tsx, apps/web/features/F5/more/queue.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/body-edit/edit-views.tsx, apps/web/features/F4/doc/detail-extra.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/doc/editor-views.tsx, apps/web/features/F4/doc/editor/color-popover.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/approve-complete/use-complete.ts, apps/web/features/F5/delegate/use-delegate.ts — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/checks/checks-section.tsx, apps/web/features/F5/more/checks.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/stop/stop-approval.tsx, apps/web/features/F5/stop/stop-run.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/create-ticket/detail-head.tsx, apps/web/features/F4/doc/detail-views.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F4/doc/create-views.tsx, apps/web/features/F4/doc/views.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/approve-complete/queue.tsx, apps/web/features/F5/history/history-sheet.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す
- apps/web/features/F5/approve-complete/return-dialog.tsx, apps/web/features/F5/more/dialogs.tsx — 猶予：案 C1（画面の区画の中の部品（F4・F5））でまとめて消す

### 案 C2：画面の区画の中の部品（F10・F11・F12）

- apps/web/features/F12/ops2/notice-screen.tsx, apps/web/features/F12/ops2/notices-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops2/views-bills.tsx, apps/web/features/F12/ops2/views-skills.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/member/use-member-remove.ts, apps/web/features/F10/members/use-group-add.ts, apps/web/features/F10/members/use-group-edit.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/invite/use-members.ts, apps/web/features/F10/members/members-shape.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/invite/views.tsx, apps/web/features/F10/members/person-row.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops/team-screen.tsx, apps/web/features/F12/ops2/bills-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops2/operations-screen.tsx, apps/web/features/F12/ops2/templates-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/invite/use-members.ts, apps/web/features/F10/member/member-shape.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/member/use-member-remove.ts, apps/web/features/F10/members/use-group-add.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops/ops-setup.tsx, apps/web/features/F12/ops/views-team.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops/use-ops-workspace.ts, apps/web/features/F12/ops/use-ops-workspaces.ts, apps/web/features/F12/ops2/use-ops-inbox.ts, apps/web/features/F12/ops2/use-ops-notices.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops2/inbox-shape.ts, apps/web/features/F12/ops2/ops2-sample.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F10/account/notify-screen.tsx, apps/web/features/F10/account/profile-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F11/portal/new-request-page.tsx, apps/web/features/F11/portal/request-page.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops/ops-sample.ts, apps/web/features/F12/ops/ws-dialogs-shape.ts — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops/team-screen.tsx, apps/web/features/F12/ops2/bills-screen.tsx, apps/web/features/F12/ops2/template-edit-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す
- apps/web/features/F12/ops2/bills-screen.tsx, apps/web/features/F12/ops2/template-edit-screen.tsx — 猶予：案 C2（画面の区画の中の部品（F10・F11・F12））でまとめて消す

### 案 C3：画面の区画の中の部品（F6・F8・F9）

- apps/web/features/F9/settings/kinds-container.tsx, apps/web/features/F9/settings/stages-container.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F9/knowledge/use-raise.ts, apps/web/features/F9/knowledge/use-share.ts — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F9/settings/use-kinds.ts, apps/web/features/F9/settings/use-stages.ts — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F6/decisions/use-decisions.ts, apps/web/features/F6/decisions/use-revise.ts — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F8/handover/distribute-dialog.tsx, apps/web/features/F8/handover/offer-dialog.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F6/decisions/section.tsx, apps/web/features/F6/thread/from-message.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F8/handover/decline-dialog.tsx, apps/web/features/F8/handover/distribute-dialog.tsx, apps/web/features/F8/handover/offer-dialog.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F9/settings/fields-container.tsx, apps/web/features/F9/settings/use-field-edit.ts — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F6/thread/composer.tsx, apps/web/features/F6/thread/message-menu.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F8/handover/assignee-action.tsx, apps/web/features/F8/handover/offer-action.tsx — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す
- apps/web/features/F9/knowledge/use-page-writing.ts, apps/web/features/F9/knowledge/use-raise.ts, apps/web/features/F9/knowledge/use-share.ts — 猶予：案 C3（画面の区画の中の部品（F6・F8・F9））でまとめて消す

### 案 D：画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に

- apps/web/app/(wizard)/onboard/draft/page.tsx, apps/web/app/(wizard)/onboard/testrun/page.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/components/ai/artifact.tsx, apps/web/components/ai/markdown.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F4/ticket-list/list-page.tsx, apps/web/features/F7/saved/filter-params.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F1/sign-up/signup-form.tsx, apps/web/features/F2/invite/views.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F1/security/next.ts, apps/web/features/F3/connect-pc/safe-from.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/components/k/ops-shell.tsx, apps/web/components/k/shell.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F10/invite/views.tsx, apps/web/features/F9/members/views.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F6/decisions/use-decisions.ts, apps/web/features/F7/stopped/use-stopped-hand.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/components/k/states.tsx, apps/web/features/F9/knowledge/states.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F4/doc/create-views.tsx, apps/web/features/F5/room/create-talk.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/components/ai/artifact.tsx, apps/web/components/ai/conversation.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/components/ai/browser-fix.tsx, apps/web/features/F3/connect-pc/pc-row-parts.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F10/invite/views.tsx, apps/web/features/F10/members/views.tsx, apps/web/features/F9/members/views.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F4/doc/views.tsx, apps/web/features/F5/room/create-talk.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F5/room/ticket-talk.tsx, apps/web/features/F6/thread/views.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/lib/routes.legacy.ts, apps/web/lib/routes.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F1/security/change-password.tsx, apps/web/features/F3/credentials/add-credential.tsx, apps/web/features/F3/credentials/edit-credential.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F1/security/change-password.tsx, apps/web/features/F3/credentials/add-credential.tsx, apps/web/features/F3/credentials/edit-credential.tsx, apps/web/features/F9/settings/use-field-edit.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F10/members/use-invite-rows.ts, apps/web/features/F12/ops2/template-edit-shape.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F10/ws/use-deletion.ts, apps/web/features/F12/ops2/plans-shape.ts, apps/web/features/F4/versions/versions-view.tsx, apps/web/features/F5/delegate/run-log.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F10/ws/use-deletion.ts, apps/web/features/F12/ops2/template-edit-shape.ts — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
- apps/web/features/F4/body-edit/edit-views.tsx, apps/web/features/F4/doc/detail-extra.tsx, apps/web/features/F9/knowledge/write-dialogs.tsx — 猶予：案 D（画面をまたぐ共通の部品（送る間の守り・時刻の形・表・小窓の頭・知らせ）を components/k・lib に）でまとめて消す
