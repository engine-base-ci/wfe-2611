#!/usr/bin/env python3
"""K-1325「写しの検出（ci/dup_check.py）を Kaname の CI に入れる」の自己試験。

行 ID（K1325-DUP-…）は 11_tickets/K-1325.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

試験が決める形：
  ci/dup_check.py（スキル ticket-flow の assets/ci/dup_check.py の写し・CI の台にスキルは無い）を、設定 ci/dup-check.json と
  台帳 ci/dup-ledger.md で、CI の spec の段（G75）が流す。台帳の「猶予」の行は、K-1325 の切る段が作った行（GRACE_SETS）のどれかの
  部分集合でなければならない（減らす・消すは通る。行を足す・行にファイルを足して広げるは赤）。台帳の行はファイルの組で効くので、
  行を広げると、足したファイルとの新しい写しが通ってしまう（道具の見落とし・K-1325.md のリスク）。足し直すときは切る段が GRACE_SETS と一緒に直す
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOOL = ROOT / "ci" / "dup_check.py"
CFG = ROOT / "ci" / "dup-check.json"
LEDGER = ROOT / "ci" / "dup-ledger.md"
CMD = "python3 ci/dup_check.py --config ci/dup-check.json --junit junit/dup-check.xml"
# 束の形（setup.py gate）は CI の定義の道具の道を .github/ci/ の写しに置き換える（k323 の MOVED と同じ置き換え）
WF_CMD = CMD.replace("python3 ci/dup_check.py", "python3 .github/ci/dup_check.py")
GRACE_MAX = 147   # K-1325 の切る段が台帳を作ったときの猶予の行の数（減らすだけ・GRACE_SETS の数と同じ）
PLANS = ("A1", "A2", "B", "C1", "C2", "C3", "D", "E")
# 切る段が作った猶予の行のファイルの集合（2026-11-29・本線 b05d95102c の木の 138 行と、段の枝 i/v1.0.1 の木 fbbc50e241 で残った 9 行・147 行）。足すのは切る段だけ
GRACE_SETS: list[frozenset[str]] = [
    frozenset(["apps/api/src/features/F4/ticket-fields/errors.ts", "apps/api/src/features/F4/ticket-sort/errors.ts"]),
    frozenset(["apps/api/src/features/F3/credentials/create.ts", "apps/api/src/features/F3/credentials/update.ts"]),
    frozenset(["apps/api/src/features/F5/delegate/browser-state.ts", "apps/api/src/features/F5/delegate/job-file.ts"]),
    frozenset(["apps/api/src/features/F4/versions/item-changes.ts", "apps/api/src/features/F4/versions/list.ts"]),
    frozenset(["apps/api/src/features/F1/change-password/index.ts", "apps/api/src/features/F1/two-factor/index.ts"]),
    frozenset(["apps/api/src/features/F2/invitations/preview.ts", "apps/api/src/features/F2/invitations/resend.ts"]),
    frozenset(["apps/api/src/features/F5/talk/draft.ts", "apps/api/src/features/F5/talk/say.ts", "apps/api/src/features/F5/talk/ticket.ts"]),
    frozenset(["apps/api/src/features/F5/talk/say.ts", "apps/api/src/features/F5/talk/ticket.ts"]),
    frozenset(["apps/api/src/features/F4/test-spec/create.ts", "apps/api/src/features/F4/test-spec/update.ts"]),
    frozenset(["apps/api/src/features/F4/ticket-estimate/errors.ts", "apps/api/src/features/F4/ticket-fields/errors.ts", "apps/api/src/features/F4/ticket-sort/errors.ts"]),
    frozenset(["apps/api/src/features/F5/approve-complete/queue.ts", "apps/api/src/features/F5/more/history.ts"]),
    frozenset(["apps/api/src/features/F5/talk/adopt.ts", "apps/api/src/features/F5/talk/read.ts"]),
    frozenset(["apps/api/src/hooks/invitation-confirm.ts", "apps/api/src/hooks/invitations.ts"]),
    frozenset(["apps/api/src/auth/agent.ts", "apps/api/src/auth/ext.ts"]),
    frozenset(["apps/api/src/features/F4/versions/item-changes.ts", "apps/api/src/features/F4/versions/item-restore.ts", "apps/api/src/features/F4/versions/list.ts", "apps/api/src/features/F4/versions/restore.ts"]),
    frozenset(["apps/api/src/features/F4/versions/item-restore.ts", "apps/api/src/features/F4/versions/restore.ts"]),
    frozenset(["apps/api/src/features/F5/clone-room/activity.ts", "apps/api/src/features/F5/talk/read.ts"]),
    frozenset(["apps/api/src/features/F1/admin-recovery/index.ts", "apps/api/src/features/F4/setup-tasks/hooks.ts", "apps/api/src/features/ticket-update/update.ts"]),
    frozenset(["apps/api/src/features/F1/login/sign-out.ts", "apps/api/src/features/F1/my-security/index.ts"]),
    frozenset(["apps/api/src/features/F2/invitations/accept.ts", "apps/api/src/features/F2/invitations/confirm.ts"]),
    frozenset(["apps/api/src/features/F3/ai-browser/bridge-browser.ts", "apps/api/src/features/F3/ai-browser/pick.ts"]),
    frozenset(["apps/api/src/features/F4/body/update.ts", "apps/api/src/features/F4/versions/item-changes.ts", "apps/api/src/features/F4/versions/item-restore.ts", "apps/api/src/features/F4/versions/list.ts", "apps/api/src/features/F4/versions/restore.ts"]),
    frozenset(["apps/api/src/features/F5/clone-room/activity.ts", "apps/api/src/features/F5/more/history.ts", "apps/api/src/features/F5/talk/read.ts"]),
    frozenset(["apps/api/src/features/F5/talk/draft.ts", "apps/api/src/features/F5/talk/say.ts"]),
    frozenset(["apps/api/src/features/F7/saved-views/input.ts", "apps/api/src/features/F7/saved-views/update.ts"]),
    frozenset(["apps/api/src/features/F10/me/sessions.ts", "apps/api/src/features/F10/me/switch.ts"]),
    frozenset(["apps/api/src/features/F10/admin/scopes/create.ts", "apps/api/src/features/F10/admin/scopes/update.ts"]),
    frozenset(["apps/api/src/features/F10/invite/create.ts", "apps/api/src/features/F10/invite/link.ts"]),
    frozenset(["apps/api/src/features/F10/admin/members/get.ts", "apps/api/src/features/F10/admin/members/remove-preview.ts"]),
    frozenset(["apps/api/src/features/F11/guest-groups/remove.ts", "apps/api/src/features/F11/guest-shares/errors.ts", "apps/api/src/features/F11/portal-chat/post.ts", "apps/api/src/features/F11/requests/draft-result.ts", "apps/api/src/features/F11/requests/read.ts", "apps/api/src/features/F12/inquiries/read.ts", "apps/api/src/features/F4/ticket-links/errors.ts"]),
    frozenset(["apps/api/src/features/F12/ops/inbox-read.ts", "apps/api/src/features/F12/ops/notices/read.ts", "apps/api/src/features/F12/ops/workspaces.ts"]),
    frozenset(["apps/api/src/features/F12/ops/inbox-reply.ts", "apps/api/src/features/F12/ops/inbox-update.ts"]),
    frozenset(["apps/api/src/features/F10/admin/invitations/resend.ts", "apps/api/src/features/F10/admin/members/role.ts"]),
    frozenset(["apps/api/src/features/F10/admin/members/resume.ts", "apps/api/src/features/F10/admin/members/suspend.ts"]),
    frozenset(["apps/api/src/features/F10/admin/scopes/create.ts", "apps/api/src/features/F10/admin/scopes/update.ts", "apps/api/src/features/F10/workspace/permissions.ts", "apps/api/src/features/F11/portal/home.ts", "apps/api/src/features/F11/portal/request-message.ts"]),
    frozenset(["apps/api/src/features/F11/requests/decline.ts", "apps/api/src/features/F11/requests/reply.ts"]),
    frozenset(["apps/api/src/features/F12/ops/inbox-reply.ts", "apps/api/src/features/F12/ops/notices/incident.ts", "apps/api/src/features/F12/ops/notices/read.ts", "apps/api/src/features/F12/ops/plans/read.ts", "apps/api/src/features/F12/ops/team-edit.ts", "apps/api/src/features/F12/ops/team.ts"]),
    frozenset(["apps/api/src/features/F4/ticket-list/hooks.ts", "apps/api/src/features/F7/search/index.ts"]),
    frozenset(["apps/api/src/features/F11/portal/request-create.ts", "apps/api/src/features/F11/portal/request-message.ts"]),
    frozenset(["apps/api/src/features/F4/ticket-estimate/errors.ts", "apps/api/src/features/F4/ticket-fields/errors.ts", "apps/api/src/features/F4/ticket-sort/errors.ts", "apps/api/src/features/F7/due/errors.ts"]),
    frozenset(["apps/api/src/features/F5/approve-complete/errors.ts", "apps/api/src/features/F6/progress/errors.ts"]),
    frozenset(["apps/api/src/features/F11/guest-groups/remove.ts", "apps/api/src/features/F11/guest-shares/errors.ts", "apps/api/src/features/F11/portal-chat/post.ts", "apps/api/src/features/F11/requests/read.ts"]),
    frozenset(["apps/api/src/features/F11/guest-groups/remove.ts", "apps/api/src/features/F11/guest-shares/errors.ts", "apps/api/src/features/F11/portal-chat/post.ts", "apps/api/src/features/F11/requests/read.ts", "apps/api/src/features/F12/inquiries/read.ts", "apps/api/src/features/F4/ticket-links/errors.ts"]),
    frozenset(["apps/api/src/features/F12/billing/contact.ts", "apps/api/src/features/F12/ops/invoice-template.ts"]),
    frozenset(["apps/api/src/features/F3/credentials/input.ts", "apps/api/src/features/F7/saved-views/input.ts"]),
    frozenset(["apps/api/src/features/F7/ticket-delete/delete.ts", "apps/api/src/features/F7/ticket-delete/restore.ts"]),
    frozenset(["apps/api/src/features/F9/knowledge/folder-create.ts", "apps/api/src/features/F9/knowledge/page-create.ts"]),
    frozenset(["apps/api/src/features/F9/knowledge/folder-delete.ts", "apps/api/src/features/F9/knowledge/folder-update.ts"]),
    frozenset(["apps/api/src/features/F3/credentials/host.ts", "apps/bridge/src/host.ts"]),
    frozenset(["apps/api/src/auth/conventions.ts", "apps/bridge/src/conventions.ts"]),
    frozenset(["apps/api/src/features/F10/me/member-shape.ts", "apps/web/features/F10/account/me-shape.ts"]),
    frozenset(["apps/web/features/F12/ops/team-shape.ts", "packages/auth/src/ops-first.ts"]),
    frozenset(["apps/bridge/src/stream.ts", "apps/web/components/ai/work.tsx"]),
    frozenset(["apps/api/src/features/F11/requests/draft-result.ts", "apps/bridge/src/request-draft.ts"]),
    frozenset(["apps/api/src/features/F12/ops/invoice-template.ts", "apps/web/features/F12/ops2/invoice-template-shape.ts"]),
    frozenset(["apps/api/src/features/F12/ops/templates/release.ts", "apps/api/src/features/F4/ticket-fields/shape.ts", "apps/web/features/F9/settings/fields-shape.ts"]),
    frozenset(["apps/api/src/features/F3/credentials/update.ts", "apps/web/features/F3/credentials/add-form.ts"]),
    frozenset(["apps/api/src/features/F4/ticket-list/query.ts", "apps/web/features/F4/ticket-list/list-page.tsx", "apps/web/features/F7/saved/filter-params.ts"]),
    frozenset(["apps/api/src/auth/artifacts.ts", "apps/web/lib/auth/ext.ts"]),
    frozenset(["apps/api/src/features/F1/consent-terms/index.ts", "apps/web/features/F1/consent-terms/current-terms.ts"]),
    frozenset(["apps/api/src/features/F12/billing/issuer.ts", "apps/api/src/features/F12/ops/invoice-template.ts", "apps/web/features/F12/ops2/invoice-template-shape.ts"]),
    frozenset(["apps/api/src/features/F12/inquiries/sniff.ts", "apps/web/features/F12/help/ask-shape.ts"]),
    frozenset(["apps/api/src/features/F12/ops/notices/mail.ts", "apps/web/features/F10/member/member-shape.ts", "apps/web/features/F3/credentials/to-item.ts", "apps/web/features/F7/notice/notice-time.ts"]),
    frozenset(["apps/api/src/features/F12/ops/notices/mail.ts", "apps/web/features/F10/member/member-shape.ts", "apps/web/features/F6/thread/to-items.ts", "apps/web/features/F7/notice/notice-time.ts"]),
    frozenset(["apps/api/src/features/F4/test-spec/shape.ts", "apps/web/features/F4/specs/use-test-specs.ts"]),
    frozenset(["apps/api/src/features/F4/ticket-fields/shape.ts", "apps/web/features/F9/settings/fields-shape.ts"]),
    frozenset(["apps/web/features/F4/doc/editor/bar-menu.tsx", "apps/web/features/F4/doc/editor/table-menu.tsx"]),
    frozenset(["apps/web/features/F4/doc/detail-extra.tsx", "apps/web/features/F4/doc/views.tsx"]),
    frozenset(["apps/web/features/F4/home/views.tsx", "apps/web/features/F4/ticket-list/list-empty.tsx"]),
    frozenset(["apps/web/features/F5/room/room-talk.tsx", "apps/web/features/F5/room/ticket-talk-panel.tsx"]),
    frozenset(["apps/web/features/F4/doc/detail-extra.tsx", "apps/web/features/F4/doc/detail-views.tsx"]),
    frozenset(["apps/web/features/F5/approve-complete/queue-table.tsx", "apps/web/features/F5/more/queue.tsx"]),
    frozenset(["apps/web/features/F5/history/history-sheet.tsx", "apps/web/features/F5/more/queue.tsx"]),
    frozenset(["apps/web/features/F4/body-edit/edit-views.tsx", "apps/web/features/F4/doc/detail-extra.tsx"]),
    frozenset(["apps/web/features/F4/doc/editor-views.tsx", "apps/web/features/F4/doc/editor/color-popover.tsx"]),
    frozenset(["apps/web/features/F5/approve-complete/use-complete.ts", "apps/web/features/F5/delegate/use-delegate.ts"]),
    frozenset(["apps/web/features/F5/checks/checks-section.tsx", "apps/web/features/F5/more/checks.tsx"]),
    frozenset(["apps/web/features/F5/stop/stop-approval.tsx", "apps/web/features/F5/stop/stop-run.tsx"]),
    frozenset(["apps/web/features/F4/create-ticket/detail-head.tsx", "apps/web/features/F4/doc/detail-views.tsx"]),
    frozenset(["apps/web/features/F4/doc/create-views.tsx", "apps/web/features/F4/doc/views.tsx"]),
    frozenset(["apps/web/features/F5/approve-complete/queue.tsx", "apps/web/features/F5/history/history-sheet.tsx"]),
    frozenset(["apps/web/features/F5/approve-complete/return-dialog.tsx", "apps/web/features/F5/more/dialogs.tsx"]),
    frozenset(["apps/web/features/F12/ops2/notice-screen.tsx", "apps/web/features/F12/ops2/notices-screen.tsx"]),
    frozenset(["apps/web/features/F12/ops2/views-bills.tsx", "apps/web/features/F12/ops2/views-skills.tsx"]),
    frozenset(["apps/web/features/F10/member/use-member-remove.ts", "apps/web/features/F10/members/use-group-add.ts", "apps/web/features/F10/members/use-group-edit.ts"]),
    frozenset(["apps/web/features/F10/invite/use-members.ts", "apps/web/features/F10/members/members-shape.ts"]),
    frozenset(["apps/web/features/F12/ops/views-team.tsx", "apps/web/features/F12/ops2/views-skills.tsx"]),
    frozenset(["apps/web/features/F10/invite/views.tsx", "apps/web/features/F10/members/person-row.tsx"]),
    frozenset(["apps/web/features/F12/ops2/operations-screen.tsx", "apps/web/features/F12/ops2/templates-screen.tsx"]),
    frozenset(["apps/web/features/F10/invite/use-members.ts", "apps/web/features/F10/member/member-shape.ts"]),
    frozenset(["apps/web/features/F10/member/use-member-remove.ts", "apps/web/features/F10/members/use-group-add.ts"]),
    frozenset(["apps/web/features/F12/ops/ops-setup.tsx", "apps/web/features/F12/ops/views-team.tsx"]),
    frozenset(["apps/web/features/F12/ops/use-ops-workspace.ts", "apps/web/features/F12/ops/use-ops-workspaces.ts", "apps/web/features/F12/ops2/use-ops-inbox.ts", "apps/web/features/F12/ops2/use-ops-notices.ts"]),
    frozenset(["apps/web/features/F12/ops2/inbox-shape.ts", "apps/web/features/F12/ops2/ops2-sample.ts"]),
    frozenset(["apps/web/features/F12/ops2/templates-shape.ts", "apps/web/features/F12/ops2/views-skills.tsx"]),
    frozenset(["apps/web/features/F10/account/login.tsx", "apps/web/features/F10/account/sessions-shape.ts"]),
    frozenset(["apps/web/features/F10/account/notify-screen.tsx", "apps/web/features/F10/account/profile-screen.tsx"]),
    frozenset(["apps/web/features/F11/portal/new-request-page.tsx", "apps/web/features/F11/portal/request-page.tsx"]),
    frozenset(["apps/web/features/F12/billing/plan-shape.ts", "apps/web/features/F12/billing/views.tsx"]),
    frozenset(["apps/web/features/F12/ops/ops-sample.ts", "apps/web/features/F12/ops/ws-dialogs-shape.ts"]),
    frozenset(["apps/web/features/F9/settings/kinds-container.tsx", "apps/web/features/F9/settings/stages-container.tsx"]),
    frozenset(["apps/web/features/F9/knowledge/use-raise.ts", "apps/web/features/F9/knowledge/use-share.ts"]),
    frozenset(["apps/web/features/F9/settings/use-kinds.ts", "apps/web/features/F9/settings/use-stages.ts"]),
    frozenset(["apps/web/features/F6/decisions/use-decisions.ts", "apps/web/features/F6/decisions/use-revise.ts"]),
    frozenset(["apps/web/features/F8/handover/distribute-dialog.tsx", "apps/web/features/F8/handover/offer-dialog.tsx"]),
    frozenset(["apps/api/src/features/F9/knowledge/draft-shape.ts", "apps/api/src/features/F9/knowledge/page-parts/types.ts"]),
    frozenset(["apps/web/features/F6/decisions/section.tsx", "apps/web/features/F6/thread/from-message.tsx"]),
    frozenset(["apps/web/features/F8/handover/decline-dialog.tsx", "apps/web/features/F8/handover/distribute-dialog.tsx", "apps/web/features/F8/handover/offer-dialog.tsx"]),
    frozenset(["apps/web/features/F8/handover/decline-dialog.tsx", "apps/web/features/F8/handover/offer-dialog.tsx"]),
    frozenset(["apps/web/features/F8/handover/queue-row-group.tsx", "apps/web/features/F8/handover/queue-row-offer.tsx", "apps/web/features/F8/handover/queue-row-pass.tsx"]),
    frozenset(["apps/web/features/F9/settings/fields-container.tsx", "apps/web/features/F9/settings/use-field-edit.ts"]),
    frozenset(["apps/web/features/F6/thread/composer.tsx", "apps/web/features/F6/thread/message-menu.tsx"]),
    frozenset(["apps/web/features/F7/calendar/no-date-tray.tsx", "apps/web/features/F7/gantt/nodate-panel.tsx"]),
    frozenset(["apps/web/features/F7/due/mine-chips-slot.tsx", "apps/web/features/F7/due/number-cards-slot.tsx"]),
    frozenset(["apps/web/features/F7/stopped/stop-copy.ts", "apps/web/features/F7/stopped/views.tsx"]),
    frozenset(["apps/web/features/F8/handover/assignee-action.tsx", "apps/web/features/F8/handover/offer-action.tsx"]),
    frozenset(["apps/web/features/F9/knowledge/use-page-writing.ts", "apps/web/features/F9/knowledge/use-raise.ts", "apps/web/features/F9/knowledge/use-share.ts"]),
    frozenset(["apps/web/app/(wizard)/onboard/draft/page.tsx", "apps/web/app/(wizard)/onboard/testrun/page.tsx"]),
    frozenset(["apps/web/components/ai/artifact.tsx", "apps/web/components/ai/markdown.tsx"]),
    frozenset(["apps/web/features/F4/ticket-list/list-page.tsx", "apps/web/features/F7/saved/filter-params.ts"]),
    frozenset(["apps/web/features/F1/sign-up/signup-form.tsx", "apps/web/features/F2/invite/views.tsx"]),
    frozenset(["apps/web/features/F1/security/next.ts", "apps/web/features/F3/connect-pc/safe-from.ts"]),
    frozenset(["apps/web/components/k/ops-shell.tsx", "apps/web/components/k/shell.tsx"]),
    frozenset(["apps/web/features/F10/invite/views.tsx", "apps/web/features/F9/members/views.tsx"]),
    frozenset(["apps/web/features/F6/decisions/use-decisions.ts", "apps/web/features/F7/stopped/use-stopped-hand.ts"]),
    frozenset(["apps/web/components/k/states.tsx", "apps/web/features/F9/knowledge/states.tsx"]),
    frozenset(["apps/web/features/F4/doc/create-views.tsx", "apps/web/features/F5/room/create-talk.tsx"]),
    frozenset(["apps/web/components/ai/artifact.tsx", "apps/web/components/ai/conversation.tsx"]),
    frozenset(["apps/web/components/ai/browser-fix.tsx", "apps/web/features/F3/connect-pc/pc-row-parts.tsx"]),
    frozenset(["apps/web/features/F10/invite/views.tsx", "apps/web/features/F10/members/views.tsx", "apps/web/features/F9/members/views.tsx"]),
    frozenset(["apps/web/features/F4/doc/views.tsx", "apps/web/features/F5/room/create-talk.tsx"]),
    frozenset(["apps/web/features/F5/room/ticket-talk.tsx", "apps/web/features/F6/thread/views.tsx"]),
    frozenset(["apps/web/lib/routes.legacy.ts", "apps/web/lib/routes.ts"]),
    frozenset(["apps/web/components/shell/sidebar.tsx", "apps/web/components/shell/tabbar.tsx"]),
    frozenset(["apps/web/features/F10/members/use-invite-rows.ts", "apps/web/features/F12/ops2/template-edit-shape.ts"]),
    frozenset(["apps/web/features/F10/ws/use-deletion.ts", "apps/web/features/F12/ops2/plans-shape.ts", "apps/web/features/F4/versions/versions-view.tsx", "apps/web/features/F5/delegate/run-log.tsx"]),
    frozenset(["apps/web/features/F10/ws/use-deletion.ts", "apps/web/features/F12/ops2/template-edit-shape.ts"]),
    frozenset(["apps/web/features/F4/body-edit/edit-views.tsx", "apps/web/features/F4/doc/detail-extra.tsx", "apps/web/features/F9/knowledge/write-dialogs.tsx"]),
    frozenset(["apps/web/features/F3/credentials/add-credential.tsx", "apps/web/features/F3/credentials/edit-credential.tsx"]),
    frozenset(["apps/web/features/F12/ops2/plan-proposal-screen.tsx", "apps/web/features/F12/ops2/template-edit-screen.tsx"]),
    frozenset(["apps/web/features/F12/ops/team-screen.tsx", "apps/web/features/F12/ops2/bills-screen.tsx"]),
    frozenset(["apps/web/features/F12/ops/team-screen.tsx", "apps/web/features/F12/ops2/plan-proposal-screen.tsx", "apps/web/features/F12/ops2/template-edit-screen.tsx"]),
    frozenset(["apps/web/features/F1/security/change-password.tsx", "apps/web/features/F3/credentials/add-credential.tsx", "apps/web/features/F3/credentials/edit-credential.tsx"]),
    frozenset(["apps/web/features/F1/security/change-password.tsx", "apps/web/features/F3/credentials/add-credential.tsx", "apps/web/features/F3/credentials/edit-credential.tsx", "apps/web/features/F9/settings/use-field-edit.ts"]),
    frozenset(["apps/web/features/F12/ops/team-screen.tsx", "apps/web/features/F12/ops2/bills-screen.tsx", "apps/web/features/F12/ops2/template-edit-screen.tsx"]),
    frozenset(["apps/web/features/F12/ops/team-screen.tsx", "apps/web/features/F12/ops2/template-edit-screen.tsx"]),
    frozenset(["apps/web/features/F12/ops2/bills-screen.tsx", "apps/web/features/F12/ops2/template-edit-screen.tsx"]),
]


def tool():
    spec = importlib.util.spec_from_file_location("dup_check_k1325", TOOL)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def ledger_rows() -> list[str]:
    return [ln for ln in LEDGER.read_text(encoding="utf-8").splitlines() if re.match(r"^\s*[-*]\s+", ln)]


class DupCheckTest(unittest.TestCase):
    def test_K1325_DUP_001_tool_is_the_skill_copy(self) -> None:
        """道具は ci/dup_check.py に在り、設定の既定の置き場・判定の関数を持つ（スキルの写しを直さずに置く）"""
        m = tool()
        self.assertEqual(m.DEFAULT_CONFIG, "ci/dup-check.json")
        for name in ("find_copies", "judge", "read_ledger", "config_problems", "main"):
            self.assertTrue(callable(getattr(m, name, None)), name)

    def test_K1325_DUP_002_config_reads_app_code_only(self) -> None:
        """設定：6 行から・画面と口と PC と packages の中身を読み、試験・生成物・下絵の頁・契約の生成物は読まない。形の誤り 0"""
        cfg = json.loads(CFG.read_text(encoding="utf-8"))
        self.assertEqual(tool().config_problems(cfg), [])
        self.assertEqual(cfg["min_lines"], 6)
        self.assertEqual(cfg["ledger"], "ci/dup-ledger.md")
        for g in ("apps/web/features/**/*.tsx", "apps/api/src/**/*.ts", "apps/bridge/src/**/*.ts", "packages/*/src/**/*.ts"):
            self.assertIn(g, cfg["include"])
        for g in ("**/*.test.ts", "**/*.spec.ts", "**/*.generated.ts", "apps/web/app/(dev)/**", "packages/contracts/src/**"):
            self.assertIn(g, cfg["exclude"])

    def test_K1325_DUP_003_real_tree_is_green(self) -> None:
        """本物の木で流すと終わりの値 0・JUnit は 1 件で失敗 0・読んだファイルは 1000 以上（何も読まずに緑にしない）"""
        with tempfile.TemporaryDirectory() as d:
            out = pathlib.Path(d) / "dup-check.xml"
            r = subprocess.run([sys.executable, str(TOOL), "--config", "ci/dup-check.json", "--root", str(ROOT), "--junit",
                                str(out)], cwd=ROOT, capture_output=True, text=True, timeout=300)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            xml = out.read_text(encoding="utf-8")
        self.assertIn('failures="0"', xml)
        n = int(re.search(r"写しの検出（(\d+) ファイル）", xml).group(1))
        self.assertGreaterEqual(n, 1000)

    def test_K1325_DUP_004_new_copy_with_this_config_is_red(self) -> None:
        """同じ設定の形で、台帳に無い 6 行の写しを 2 つの画面のファイルに置くと終わりの値 1・赤の文に 2 つのファイル"""
        body = "".join(f"const line{i} = compute({i}, 'x');\n" for i in range(6))
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            for rel in ("apps/web/features/F1/a.ts", "apps/web/features/F2/b.ts"):
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(f"// {rel}\n{body}", encoding="utf-8")
            (root / "ci").mkdir()
            cfg = json.loads(CFG.read_text(encoding="utf-8"))
            (root / "ci" / "dup-check.json").write_text(json.dumps(cfg), encoding="utf-8")
            (root / "ci" / "dup-ledger.md").write_text("# 台帳\n", encoding="utf-8")
            r = subprocess.run([sys.executable, str(TOOL), "--root", str(root)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("apps/web/features/F1/a.ts", r.stdout)
        self.assertIn("apps/web/features/F2/b.ts", r.stdout)

    def test_K1325_DUP_005_every_ledger_row_has_a_kind_and_a_reason(self) -> None:
        """台帳の行はどれも「わざと分ける：<訳>」か「猶予：案 <名前>（…）でまとめて消す」。訳は 15 字以上・案の名前は決めた 8 つのどれか"""
        rows = ledger_rows()
        self.assertTrue(rows)
        for ln in rows:
            m = re.search(r"\s(?:—|--)\s+(.*)$", ln)
            self.assertIsNotNone(m, ln)
            why = m.group(1)
            if why.startswith("わざと分ける："):
                self.assertGreaterEqual(len(why) - len("わざと分ける："), 15, ln)
            else:
                pm = re.match(r"猶予：案 (\w+)（", why)
                self.assertIsNotNone(pm, ln)
                self.assertIn(pm.group(1), PLANS, ln)

    def test_K1325_DUP_006_grace_rows_only_shrink(self) -> None:
        """猶予の行は、どれも切る段が作った行（GRACE_SETS）のどれかの部分集合（減らす・消すは通る。行を足す・ファイルを足して広げるは赤）。
        行の数も 147 以下"""
        self.assertEqual(len(GRACE_SETS), GRACE_MAX)
        grace = [ln for ln in ledger_rows() if "— 猶予：" in ln]
        self.assertLessEqual(len(grace), GRACE_MAX)
        wide = []
        for ln in grace:
            body = re.sub(r"^\s*[-*]\s+", "", ln).split(" — ", 1)[0]
            files = frozenset(f.strip().strip("`") for f in body.split(",") if f.strip())
            if not any(files <= g for g in GRACE_SETS):
                wide.append(ln)
        self.assertEqual(wide, [], "切る段が作った猶予の行を広げた・足した")

    def test_K1325_DUP_007_wired_into_ci_once(self) -> None:
        """CI の spec の段に命令がちょうど 1 回・作り手の G75・自己試験の置き場・設定 copy_check・地図の行"""
        wf = (ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8")
        self.assertEqual(wf.count(WF_CMD), 1)
        self.assertNotIn(CMD, wf.replace(WF_CMD, ""), "置き換える前の道の命令が残っていない（2 回流さない）")
        self.assertTrue((ROOT / ".github/ci/dup_check.py").is_file(), "CI の定義が流す写しが在る")
        jobs = list(re.finditer(r"^  ([a-z0-9-]+):\s*$", wf, re.M))
        at = wf.index(WF_CMD)
        job = [m.group(1) for m in jobs if m.start() < at][-1]
        self.assertEqual(job, "spec")   # 組み立てを待たない段（spec の組は static を待たずに流れ、JUnit は junit-spec に入る）
        self.assertIn('"id": 75', (ROOT / "05_flow/build_testplan.py").read_text(encoding="utf-8"))
        g65 = (ROOT / "scripts/ci/g65.d/K-1325.txt").read_text(encoding="utf-8").split()
        self.assertEqual(" ".join(g65), "python3 scripts/ci/k1325_dup_check_test.py")
        self.assertRegex((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"), r"(?m)^copy_check:\s*ci/dup-check\.json\b")
        deps = (ROOT / "spec-dependencies.yaml").read_text(encoding="utf-8")
        self.assertIn("- file: ci/dup-check.json", deps)
        self.assertIn("- file: ci/dup-ledger.md", deps)


if __name__ == "__main__":
    unittest.main()
