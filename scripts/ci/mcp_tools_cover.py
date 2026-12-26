#!/usr/bin/env python3
"""MCP の道具の集め（作り手）と、契約の口と道具を照らす検査（K-1516）。

  python3 scripts/ci/mcp_tools_cover.py gen [--check] [--root DIR]
      apps/api/src/mcp/tools/*.ts（*.generated.ts・*.test.ts を除く）の `export const tools` を、ファイル名の順に
      apps/api/src/mcp/tools/all.generated.ts の MCP_TOOL_MODULES に並べる。
      tools の無いファイル・名前の決まり（^[a-z][a-z0-9_]*$）の外のファイルは止めて何も書かない（1）。
      --check は書かずに、今の生成物と違えば生成物の道を出して 1。
  python3 scripts/ci/mcp_tools_cover.py check [--require-all] [--root DIR]
      packages/contracts/src/registry.ts の ENDPOINTS と、道具のファイルの name・operationIds を照らす。
      赤の行は「[mcp-tools-cover] NG …」・緑の最後の行は「[mcp-tools-cover] PASS — …」。
      範囲の中で道具がまだ無い口は既定では数だけ出し、--require-all のときだけ赤。

範囲の表（IN_SCOPE・EXCLUDED）の正本は .ticket-flow/out/v1.0.5/mcp-tools.md の表（試験 k1516_mcp_tools_cover_test.py の写しと同じ値）。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ci_scope_pending  # noqa: E402
import ticket_rows  # noqa: E402  チケットの一覧は md から読む（道は ci_scope_pending が足す・K-1650）

TOOLS_DIR = "apps/api/src/mcp/tools"
OUT = "apps/api/src/mcp/tools/all.generated.ts"
REGISTRY = "packages/contracts/src/registry.ts"
HEAD = "// 生成物・手で直さない（scripts/ci/mcp_tools_cover.py gen）"
TAG = "[mcp-tools-cover]"

TOOL_NAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,63}$")
FILE_STEM_RE = re.compile(r"^[a-z][a-z0-9_]*$")
_TOOLS_EXPORT = re.compile(r"export\s+const\s+tools\b")
_NAME = re.compile(r"\bname\s*:\s*\"([^\"]*)\"")
_OPS_KEY = re.compile(r"\boperationIds\s*:\s*")
_OPS_LIST = re.compile(r"\[\s*((?:\"[^\"]*\"\s*(?:,\s*)?)*)\]")   # 字の後の空白と「,」の後の空白を分ける（\s*,?\s* は空白の分け方が何通りもあり、閉じない並びで遅くなる・CodeQL py/redos）
_STR = re.compile(r"\"([^\"]*)\"")

# つないだ AI の一覧と取り消し（Kaname でする・K-1524）。この道の下の口は自動で外す
AUTO_EXCLUDED_PATHS = ("/api/v1/me/ai-connections", "/api/v1/ai-connections")

IN_SCOPE = frozenset({
    "listTickets", "getTicket", "createTicket", "createTicketImport", "getTicketImport", "commitTicketImport",
    "updateTicket", "bulkUpdateTickets", "previewTicketKindChange", "updateTicketBody", "completeTicket",
    "deleteTicket", "previewTicketDelete", "restoreTicket", "listTicketVersions", "restoreTicketVersion",
    "listTicketItemChanges", "restoreTicketItems", "listTicketLinks", "createTicketLink", "deleteTicketLink",
    "listTicketReferences", "createTicketAttachment", "listMyTicketDrafts", "saveMyTicketDraft",
    "listTicketTimeline", "createTicketMessage", "updateTicketMessage", "deleteTicketMessage", "starTicketMessage",
    "listTicketDecisions", "createTicketDecision", "updateTicketDecision", "listTestSpecs", "createTestSpec",
    "updateTestSpec", "deleteTestSpec", "reorderTestSpecs", "lintTestSpecs", "listTicketHandovers", "createTicketHandover",
    "previewTicketHandover", "answerTicketHandover", "claimTicketHandover", "remindTicketHandover",
    "withdrawTicketHandover", "listHandoverRules", "listTicketGuestShares", "updateTicketGuestShares",
    "getActionRun", "stopActionRun", "listTicketRuns", "listTicketArtifacts", "getArtifactVersion", "updateArtifact",
    "restoreArtifactVersion", "listAuditEvents", "search", "getScopeOverview", "listMembers", "getMember",
    "getWorkspaceMembers", "listClientRequests", "getClientRequest", "updateClientRequest", "acceptClientRequest",
    "declineClientRequest", "replyToClientRequest", "getKnowledgeTree", "getKnowledgePage", "listKnowledgeVersions",
    "getKnowledgePageVersion", "findSimilarKnowledge", "getKnowledgeReview", "createKnowledgePage",
    "saveKnowledgeDraft", "discardKnowledgeDraft", "publishKnowledgePage", "updateKnowledgePage",
    "copyKnowledgePage", "deleteKnowledgePage", "setKnowledgeMust", "createKnowledgeFolder", "updateKnowledgeFolder",
    "deleteKnowledgeFolder", "getKnowledgeShares", "setKnowledgeShares", "requestKnowledgeRaise",
    "withdrawKnowledgeRequest", "listConversations", "getConversation", "listConversationMessages",
    "updateConversation", "deleteConversation", "listNotifications", "readNotification", "readAllNotifications",
    "listNotices", "markNoticeRead", "getServiceStatusForMember", "listSavedViews", "createSavedView",
    "updateSavedView", "deleteSavedView", "getMe", "updateMe", "getNotificationSettings",
    "updateNotificationSettings", "copyNotificationSettings", "listMyInquiries", "getMyInquiry", "createInquiry",
    "uploadInquiryAttachment", "postInquiryMessage", "resolveMyInquiry", "listScopes", "createScope", "updateScope",
    "listLayers", "createLayer", "updateLayer", "listGuestGroups", "createGuestGroup", "updateGuestGroup",
    "deleteGuestGroup", "createInvitations", "createInvitationLink", "resendInvitation", "revokeInvitation",
    "listTicketKinds", "createTicketKind", "updateTicketKind", "deleteTicketKind", "reorderTicketKinds",
    "listKindTemplateUpdates", "applyKindTemplateUpdate", "listTicketStages", "createTicketStage",
    "updateTicketStage", "deleteTicketStage", "reorderTicketStages", "listTicketPriorities", "createTicketPriority",
    "updateTicketPriority", "deleteTicketPriority", "reorderTicketPriorities", "listTicketMilestones",
    "createTicketMilestone", "updateTicketMilestone", "deleteTicketMilestone", "reorderTicketMilestones",
    "listTicketFields", "listTicketFieldMaster", "createTicketField", "updateTicketField", "deleteTicketField",
    "reorderTicketFields", "getWorkspaceSettings", "updateWorkspace",
})

_EXCLUDED_BY_REASON: dict[str, tuple[str, ...]] = {
    "運営（ops）の口（範囲の外）": (
        "listOpsInquiries", "getOpsInquiry", "updateOpsInquiry", "addOpsInquiryNote", "replyOpsInquiry",
        "getOpsInvoiceTemplate", "updateOpsInvoiceTemplate", "listOpsInvoices", "recordPayment", "issueOpsInvoices",
        "listOpsMembers", "addOpsMember", "updateOpsMemberCaps", "removeOpsMember", "listOpsNotices",
        "createOpsNotice", "getOpsNotice", "updateOpsNotice", "publishOpsNotice", "addIncidentUpdate",
        "listOperations", "closePeek", "listPlanHistory", "listPlanProposals", "createPlanProposal",
        "updatePlanProposal", "decidePlanProposal", "getPlanProposalImpact", "returnPlanProposal",
        "submitPlanProposal", "listOpsPlans", "listOpsPwned", "ackOpsPwnedPending", "getOpsShell",
        "listOpsTemplates", "getOpsTemplate", "releaseOpsTemplate", "listOpsWorkspaces", "getOpsWorkspace",
        "listOpsWorkspaceAudit", "getOpsWorkspaceBilling", "listOpsWorkspaceInquiries", "listOpsWorkspaceMembers",
        "resendOpsVerification", "sendWorkspaceNotice", "openPeek", "changeOpsWorkspacePlan", "ackOpsPwned",
        "resumeWorkspace", "stopWorkspace", "listOpsPeekItems", "getOpsPeekItem",
    ),
    "ログイン・認証（範囲の外。MCP は OAuth で入る）": (
        "getInvitation", "acceptInvitation", "requestInvitationResend", "confirmInvitationJoin", "startOpsSetup",
        "requestPasswordReset", "resetPassword", "requestAdminRecovery", "getServiceStatus", "signInWithPassword",
        "signOut", "createSignup", "resendSignupEmail", "getSignupStatus", "verifySignup", "stepUp",
        "consentToTerms", "getCurrentTerms", "verifySignInCode",
        "getOAuthConsent", "decideOAuthConsent",
    ),
    "Bridge・PC のつなぎ（範囲の外）": (
        "setBridgeBrowser", "claimPairingCode", "reportCredentialCheck", "resolveCredential", "listMyDevices",
        "updateMyDevice", "revokeMyDevice", "checkMyDeviceBrowser", "getFileForBridge", "sendHeartbeat",
        "putArtifactFromBridge", "reportBrowserState", "reportClientRequestDraft", "getJobControl",
        "mirrorConversationEntries", "finishBridgeJob", "reportJobProgress", "askFromBridge",
        "getBridgeQuestionAnswer", "callKanameTool", "takeBridgeJob", "listMirrorTargets", "createPairingCode",
        "downloadBridgeRelease", "getLatestBridgeRelease", "reportUsage",
        "askDeviceProbe",
    ),
    "取引先の口（/portal・取引先の人だけ。MCP は社内の人のアカウント）": (
        "getPortalHome", "uploadPortalAttachment", "listPortalNotices", "createPortalRequest", "getPortalRequest",
        "postPortalRequestMessage", "askPortalRequestQuestions", "getPortalTicket", "postPortalTicketMessage",
    ),
    "承認の画面（範囲の外・承認は Kaname で）": (
        "getApproval", "approveApproval", "editApproval", "returnApproval", "stopApproval", "withdrawApproval",
        "bulkApprove", "previewBulkApproval", "listApprovalHistory", "listApprovalQueue",
    ),
    "預けたログイン情報（範囲の外）": (
        "listCredentials", "createCredential", "updateCredential", "deleteCredential", "checkCredentialLogin",
        "answerCredentialLoginCheck",
    ),
    "請求・支払い（範囲の外）": (
        "downloadInvoicePdf", "getBilling", "updateBillingContact", "changePlan", "listWorkspacePlans",
    ),
    "PC の分身（Bridge の AI）の設定・様子・使用量（PC のつなぎの側）": (
        "getMyClone", "updateMyClone", "listCloneActivity", "getCloneGrowth", "getCloneNow", "getMyUsage",
    ),
    "自分の AI（Bridge）に仕事を投げる会話の口。Claude 自身が働く決め（answer=f2c71ff2f154）で外す。読む・整理だけ残す": (
        "createConversation", "sendConversationMessage", "stopConversation", "answerAgentPermission",
        "createConversationAttachment", "streamConversation", "createArtifactFromMessage",
    ),
    "自分の AI（Bridge）との壁打ち。Claude 自身が案を作り create_ticket で作る": (
        "startDraftConversation", "sendDraftMessage", "adoptDraftConversation",
    ),
    "チケットの中の自分の AI（Bridge）の会話と案。Claude 自身が update_ticket_body で書く": (
        "getTicketAgentSession", "sendTicketAgentMessage", "applyTicketAgentProposal",
    ),
    "Bridge に仕事を積む口（任せる・引き取る・試し打ち・依頼の案）。実行は run_* で Claude 自身が": (
        "delegateTicket", "takeoverActionRun", "dryRunTicket", "requestClientRequestDraft",
    ),
    "AI の案の口（今 501）。Claude 自身が案を出して create_test_spec で書く": (
        "suggestTestSpecs",
    ),
    "ログイン・認証・本人確認（範囲の外）": (
        "regenerateBackupCodes", "requestEmailChange", "verifyEmailChange", "cancelEmailChange", "renamePasskey", "deletePasskey",
        "setMyPassword", "changePassword", "getMySecurity", "listMySessions", "revokeMySession",
        "revokeOtherSessions", "disableTwoFactor", "confirmTwoFactor", "startTwoFactor",
    ),
    "ワークスペースの出入り・切り替え（つなぎはワークスペースごと・入る抜けるは認証の側）": (
        "leaveWorkspace", "switchWorkspace", "listMyInvitations", "acceptMyInvitation", "createMyWorkspace",
    ),
    "外枠の自分だけの印（左のメニューのお気に入り）。Claude から変える用が無い（K-1918）": (
        "setScopeFavorite", "unsetScopeFavorite",
    ),
    "画像の見た目（顔・会社の印）。Claude から変える用が薄い・画像を Claude の中で確かめられない": (
        "uploadAvatar", "uploadWorkspaceLogo",
    ),
    "画面のための口（始めの案内・枠の数・既読の印）。Claude が読んでも人が見たことにならない": (
        "listSetupTasks", "dismissSetupTasks", "getShell", "markTicketTimelineSeen",
    ),
    "メンバーの所属・役割・止める・外す（本人確認 always・パスキーの取り直しが要る。MCP の中では取り直せない→Kaname で開く）": (
        "updateMemberGroups", "removeMember", "resumeMember", "updateMemberRole", "suspendMember",
        "resetMemberTwoFactor", "previewMemberRemoval",
    ),
    "会社の権限の束・会社を消す（本人確認 always・戻せない）": (
        "updateWorkspacePermissions", "requestWorkspaceDeletion", "cancelWorkspaceDeletion",
    ),
    "ナレッジを上げる頼みの承認（承認は範囲の外とおすすめ・聞くこと Q1）": (
        "listKnowledgeApprovals", "approveKnowledgeRequest", "declineKnowledgeRequest",
    ),
    "決まった頼みの帯を消す（画面の帯のための口）": (
        "dismissKnowledgeRequest",
    ),
}

# 口 → 外した訳（189）
EXCLUDED: dict[str, str] = {op: reason for reason, ops in _EXCLUDED_BY_REASON.items() for op in ops}


class Endpoint(NamedTuple):
    op: str
    path: str
    auth: str
    step_up: str | None


class ToolRef(NamedTuple):
    file: str
    name: str
    ops: tuple[str, ...] | None  # None は「読めない」


def _camel(stem: str) -> str:
    head, *rest = stem.split("_")
    return head + "".join(w[:1].upper() + w[1:] for w in rest)


def tool_files(root: Path) -> list[Path]:
    d = root / TOOLS_DIR
    if not d.is_dir():
        return []
    return sorted(
        (f for f in d.glob("*.ts") if not f.name.endswith(".generated.ts") and not f.name.endswith(".test.ts")),
        key=lambda f: f.name,
    )


def build_index(root: Path) -> tuple[str, list[str]]:
    """生成物の字と、止めた訳（あれば書かない）"""
    problems: list[str] = []
    stems: list[str] = []
    for f in tool_files(root):
        rel = f"{TOOLS_DIR}/{f.name}"
        stem = f.name[: -len(".ts")]
        if not FILE_STEM_RE.fullmatch(stem):
            problems.append(f"{TAG} NG {rel}: ファイルの名前が決まり（^[a-z][a-z0-9_]*$）に合わない")
            continue
        if not _TOOLS_EXPORT.search(f.read_text(encoding="utf-8")):
            problems.append(f"{TAG} NG {rel}: export const tools が無い")
            continue
        stems.append(stem)
    lines = [HEAD, 'import type { McpTool } from "../types.js";']
    lines += [f'import {{ tools as {_camel(s)} }} from "./{s}.js";' for s in stems]
    lines.append(f"export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [{', '.join(_camel(s) for s in stems)}];")
    return "\n".join(lines) + "\n", problems


def cmd_gen(root: Path, check: bool) -> int:
    text, problems = build_index(root)
    if problems:
        for p in problems:
            print(p, file=sys.stderr)
        print(f"{TAG} 止めた：{len(problems)} 件。{OUT} は書いていない", file=sys.stderr)
        return 1
    out = root / OUT
    now = out.read_text(encoding="utf-8") if out.is_file() else None
    if check:
        if now != text:
            print(f"{TAG} NG {OUT}: 生成物が古い（python3 scripts/ci/mcp_tools_cover.py gen で作り直す）", file=sys.stderr)
            return 1
        print(f"{TAG} gen --check PASS — {OUT}")
        return 0
    if now != text:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(text, encoding="utf-8")
    print(f"{TAG} gen — {OUT}")
    return 0


def read_endpoints(root: Path) -> list[Endpoint]:
    src = (root / REGISTRY).read_text(encoding="utf-8")
    m = re.search(r"export\s+const\s+ENDPOINTS\b[^=]*=\s*", src)
    if not m:
        raise ValueError(f"{REGISTRY} に ENDPOINTS が無い")
    arr, _end = json.JSONDecoder().raw_decode(src, m.end())
    return [
        Endpoint(
            op=e["operationId"],
            path=e["path"],
            auth=e["auth"],
            step_up=(e.get("perm") or {}).get("stepUp"),
        )
        for e in arr
    ]


def read_tools(root: Path) -> list[ToolRef]:
    found: list[ToolRef] = []
    for f in tool_files(root):
        rel = f"{TOOLS_DIR}/{f.name}"
        src = f.read_text(encoding="utf-8")
        names = list(_NAME.finditer(src))
        for i, nm in enumerate(names):
            stop = names[i + 1].start() if i + 1 < len(names) else len(src)
            seg = src[nm.end():stop]
            key = _OPS_KEY.search(seg)
            if not key:
                continue  # 道具でない name（入れ子の物など）
            lst = _OPS_LIST.match(seg, key.end())
            ops = tuple(_STR.findall(lst.group(1))) if lst else None
            found.append(ToolRef(file=rel, name=nm.group(1), ops=ops))
    return found


def _auto_excluded(e: Endpoint) -> bool:
    if e.auth != "member":
        return True
    return any(e.path == p or e.path.startswith(p + "/") for p in AUTO_EXCLUDED_PATHS)


def check_tools(tools: list[ToolRef], eps: dict[str, Endpoint]) -> list[str]:
    ng: list[str] = []
    first_file: dict[str, str] = {}
    for t in tools:
        if not TOOL_NAME_RE.fullmatch(t.name):
            ng.append(f"{TAG} NG {t.file}: 道具 {t.name} は道具の名前の形（^[a-z][a-z0-9_]{{2,63}}$）に合わない")
        if t.name in first_file:
            ng.append(f"{TAG} NG {t.file}: 道具の名前が重なる：{t.name}（{first_file[t.name]}・{t.file}）")
        else:
            first_file[t.name] = t.file
        if t.ops is None:
            ng.append(f"{TAG} NG {t.file}: 道具 {t.name} の operationIds を読めない（字の並び [\"…\"] で書く）")
            continue
        if not t.ops:
            ng.append(f"{TAG} NG {t.file}: 道具 {t.name} は口が無い（operationIds が空）")
        for op in t.ops:
            e = eps.get(op)
            if e is None:
                ng.append(f"{TAG} NG {t.file}: 道具 {t.name} の口 {op} は契約に無い口（{REGISTRY}）")
                continue
            if op in EXCLUDED:
                ng.append(f"{TAG} NG {t.file}: 道具 {t.name} の口 {op} は外した口（{EXCLUDED[op]}）")
            elif _auto_excluded(e):
                ng.append(f"{TAG} NG {t.file}: 道具 {t.name} の口 {op} は外した口（社内の人の口でない・auth {e.auth}、か Kaname でする道）")
            if e.step_up == "always":
                ng.append(f"{TAG} NG {t.file}: 道具 {t.name} の口 {op} は本人確認 always（MCP の中では取り直せない）")
    return ng


def pending_ops(root: Path) -> tuple[set[str], str]:
    """束の回：同じ版のまだ入っていない束のチケットの apis:（その束が道具か外す訳を決める口）。束の回でなければ空"""
    pending, err = ci_scope_pending.read_file(os.environ)
    if err or not pending["tickets"]:
        return set(), err
    cat = root / "11_tickets/tickets.json"
    if not cat.is_file() and not ticket_rows.is_here(str(cat)):
        return set(), ""   # 目録の無い作りものの木は外さない（ci_scope_pending と同じ）
    try:
        rows = ticket_rows.read_json(str(cat))["tickets"]
    except (OSError, ValueError, KeyError) as e:
        return set(), f"11_tickets/tickets.json を読めない（{type(e).__name__}）"
    want = set(pending["tickets"])
    return {str(o) for t in rows if t.get("id") in want for o in (t.get("apis") or [])}, ""


def cmd_check(root: Path, require_all: bool) -> int:
    later, err = pending_ops(root)
    if err:
        print(f"{TAG} NG 外す元: {err}", file=sys.stderr)
        return 1
    try:
        endpoints = read_endpoints(root)
    except (OSError, ValueError, KeyError) as e:
        print(f"{TAG} NG {REGISTRY}: 契約を読めない（{type(e).__name__}）", file=sys.stderr)
        return 1
    eps = {e.op: e for e in endpoints}
    tools = read_tools(root)
    ng = check_tools(tools, eps)
    covered = {op for t in tools if t.ops for op in t.ops if op in eps}
    for e in endpoints:
        if _auto_excluded(e) or e.op in IN_SCOPE or e.op in EXCLUDED or e.op in covered or e.op in later:
            continue   # later：まだ入っていない束の口は、その束の回と版の回で見る
        ng.append(f"{TAG} NG {REGISTRY}: 口 {e.op} は範囲を決めていない口（道具を作るか、外す訳を EXCLUDED に書く）")
    missing = sorted(op for op in IN_SCOPE if op in eps and op not in covered)
    if require_all:
        ng += [f"{TAG} NG {REGISTRY}: 口 {op} は道具が無い（範囲の中・--require-all）" for op in missing]
    if ng:
        for line in ng:
            print(line)
        print(f"{TAG} 赤：{len(ng)} 件")
        return 1
    print(
        f"{TAG} PASS — 道具 {len(tools)}・覆う口 {len(covered)}・まだ道具が無い口 {len(missing)}（--require-all で赤）"
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gen")
    g.add_argument("--check", action="store_true", help="書かずに、今の生成物と違えば 1")
    c = sub.add_parser("check")
    c.add_argument("--require-all", action="store_true", help="範囲の中で道具の無い口を赤にする")
    default_root = str(Path(__file__).resolve().parent.parent.parent)
    for p in (g, c):
        p.add_argument("--root", default=default_root)
    a = ap.parse_args(argv)
    root = Path(a.root)
    if a.cmd == "gen":
        return cmd_gen(root, a.check)
    return cmd_check(root, a.require_all)


if __name__ == "__main__":
    sys.exit(main())
