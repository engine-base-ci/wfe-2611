#!/usr/bin/env python3
"""K-1516 の試験：MCP の道具の集め（apps/api/src/mcp/tools/all.generated.ts を作る作り手）と、契約の口と道具を照らす検査。

  python3 scripts/ci/k1516_mcp_tools_cover_test.py      行 ID は K1516-CI-NNN（チケット 11_tickets/K-1516.md の表の行と 1 対 1）

作り手と検査は 1 つの台本 scripts/ci/mcp_tools_cover.py（gen と check）。一時の根に偽の契約（registry.ts）と道具のファイルを置いて流す（DB なし）。
CI-010〜012 は本物のリポジトリを読む。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

試験が決める台本の形：
  python3 scripts/ci/mcp_tools_cover.py gen [--check] [--root DIR]
      apps/api/src/mcp/tools/*.ts（*.generated.ts・*.test.ts を除く）の `export const tools` を、ファイル名の順に
      apps/api/src/mcp/tools/all.generated.ts の MCP_TOOL_MODULES に並べる。tools の無いファイル・TS の名前にならない名前は止めて何も書かない
  python3 scripts/ci/mcp_tools_cover.py check [--require-all] [--root DIR]
      packages/contracts/src/registry.ts の ENDPOINTS と、道具のファイルの name・operationIds を照らす。赤の行は「[mcp-tools-cover] NG …」
  モジュールの名前：IN_SCOPE（frozenset・159）・EXCLUDED（dict 口 → 訳・189）・AUTO_EXCLUDED_PATHS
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

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "scripts" / "ci" / "mcp_tools_cover.py"
OUT = "apps/api/src/mcp/tools/all.generated.ts"
HEAD = "// 生成物・手で直さない（scripts/ci/mcp_tools_cover.py gen）"


def load():
    """台本をモジュールとして読む（試験の本体の中で呼ぶ：まだ無い台本で準備ごと落とさない）"""
    spec = importlib.util.spec_from_file_location("mcp_tools_cover", SCRIPT)
    assert spec and spec.loader, f"{SCRIPT} が無い"
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def endpoint(op: str, method: str = "GET", path: str | None = None, auth: str = "member", step_up: str | None = None) -> str:
    su = "null" if step_up is None else f'"{step_up}"'
    return (
        "  {\n"
        f'    "method": "{method}",\n'
        f'    "path": "{path or "/api/v1/" + op}",\n'
        f'    "operationId": "{op}",\n'
        '    "table": "t",\n'
        '    "generic": false,\n'
        f'    "auth": "{auth}",\n'
        '    "perm": {\n'
        '      "word": "read",\n'
        f'      "stepUp": {su},\n'
        '      "row": null\n'
        "    },\n"
        '    "termsOpen": false\n'
        "  }"
    )


def registry(*eps: str) -> str:
    return "// 生成物\nexport const ENDPOINTS: readonly EndpointDef[] = [\n" + ",\n".join(eps) + "\n];\n"


def tool(name: str, *ops: str) -> str:
    quoted = ", ".join(f'"{o}"' for o in ops)
    return (
        "  {\n"
        f'    name: "{name}",\n'
        f'    title: "{name} の題",\n'
        f"    operationIds: [{quoted}],\n"
        '    readOnly: true,\n    destructive: false,\n    group: "view",\n    card: null,\n'
        '    inputSchema: { type: "object", properties: {} },\n'
        "    run: async () => ({ content: [] }),\n"
        "  }"
    )


def tools_file(*tools: str) -> str:
    return 'import type { McpTool } from "../types.js";\nexport const tools: readonly McpTool[] = [\n' + ",\n".join(tools) + "\n];\n"


EXPECTED_IN_SCOPE = frozenset({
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

# 外す口：訳 → 口（mcp-tools.md の「外した口と訳」の表・22 の訳・189 口）
EXPECTED_EXCLUDED: dict[str, tuple[str, ...]] = {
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
        # v1.0.5 で契約に増える：Claude をつなぐ許可の画面の 2 口（K-1514）
        "getOAuthConsent", "decideOAuthConsent",
    ),
    "Bridge・PC のつなぎ（範囲の外）": (
        "setBridgeBrowser", "claimPairingCode", "reportCredentialCheck", "resolveCredential", "listMyDevices",
        "updateMyDevice", "revokeMyDevice", "checkMyDeviceBrowser", "getFileForBridge", "sendHeartbeat",
        "putArtifactFromBridge", "reportBrowserState", "reportClientRequestDraft", "getJobControl",
        "mirrorConversationEntries", "finishBridgeJob", "reportJobProgress", "askFromBridge",
        "getBridgeQuestionAnswer", "callKanameTool", "takeBridgeJob", "listMirrorTargets", "createPairingCode",
        "downloadBridgeRelease", "getLatestBridgeRelease", "reportUsage",
        # v1.0.5 で契約に増える：PC の 1 往復の確かめ（K-1510）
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


class Tree(unittest.TestCase):
    def setUp(self) -> None:
        self._t = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._t.name)
        self.tools = self.root / "apps/api/src/mcp/tools"
        self.tools.mkdir(parents=True)
        (self.root / "packages/contracts/src").mkdir(parents=True)
        self.contract(endpoint("listTickets"))

    def tearDown(self) -> None:
        self._t.cleanup()

    def contract(self, *eps: str) -> None:
        (self.root / "packages/contracts/src/registry.ts").write_text(registry(*eps), encoding="utf-8")

    def put(self, name: str, body: str) -> None:
        (self.tools / name).write_text(body, encoding="utf-8")

    def run_script(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run([sys.executable, str(SCRIPT), *args, "--root", str(self.root)], capture_output=True, text=True)

    def out(self) -> str:
        return (self.root / OUT).read_text(encoding="utf-8")

    def text(self, r: subprocess.CompletedProcess[str]) -> str:
        return r.stdout + r.stderr

    def test_K1516_CI_001_gen_lists_tool_files_in_name_order(self) -> None:
        self.put("b.ts", tools_file(tool("tool_b", "listTickets")))
        self.put("a.ts", tools_file(tool("tool_a", "listTickets")))
        self.put("ticket_settings_kinds.ts", tools_file())
        self.put("a.test.ts", "// 試験は集めない\n")
        r = self.run_script("gen")
        self.assertEqual(r.returncode, 0, self.text(r))
        self.assertEqual(
            self.out().splitlines(),
            [
                HEAD,
                'import type { McpTool } from "../types.js";',
                'import { tools as a } from "./a.js";',
                'import { tools as b } from "./b.js";',
                'import { tools as ticketSettingsKinds } from "./ticket_settings_kinds.js";',
                "export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [a, b, ticketSettingsKinds];",
            ],
        )
        # 2 回目：生成物そのもの（all.generated.ts）を道具のファイルとして読まない
        r2 = self.run_script("gen")
        self.assertEqual(r2.returncode, 0, self.text(r2))
        self.assertNotIn("allGenerated", self.out())

    def test_K1516_CI_002_gen_empty_and_check_stale(self) -> None:
        r = self.run_script("gen")
        self.assertEqual(r.returncode, 0, self.text(r))
        self.assertEqual(
            self.out().splitlines(),
            [HEAD, 'import type { McpTool } from "../types.js";', "export const MCP_TOOL_MODULES: readonly (readonly McpTool[])[] = [];"],
        )
        self.assertEqual(self.run_script("gen", "--check").returncode, 0)
        self.put("tickets.ts", tools_file(tool("list_tickets", "listTickets")))
        stale = self.run_script("gen", "--check")
        self.assertEqual(stale.returncode, 1, self.text(stale))
        self.assertIn(OUT, self.text(stale))
        self.assertNotIn("tickets", self.out(), "--check は書かない")

    def test_K1516_CI_003_gen_stops_on_bad_file(self) -> None:
        self.put("a.ts", tools_file(tool("tool_a", "listTickets")))
        self.assertEqual(self.run_script("gen").returncode, 0)
        before = self.out()
        self.put("broken.ts", "export const notTools = [];\n")
        r = self.run_script("gen")
        self.assertEqual(r.returncode, 1, self.text(r))
        self.assertRegex(self.text(r), r"NG .*apps/api/src/mcp/tools/broken\.ts.*export const tools")
        self.assertEqual(self.out(), before, "止めたら何も書かない")
        (self.tools / "broken.ts").unlink()
        self.put("Two-Step.ts", tools_file())
        r2 = self.run_script("gen")
        self.assertEqual(r2.returncode, 1, self.text(r2))
        self.assertIn("Two-Step.ts", self.text(r2))
        self.assertEqual(self.out(), before)

    def test_K1516_CI_004_check_red_on_op_without_decision(self) -> None:
        self.contract(endpoint("listTickets"), endpoint("approveApproval", "POST"), endpoint("brandNewOp", "POST"))
        r = self.run_script("check")
        self.assertEqual(r.returncode, 1, self.text(r))
        ng = [x for x in self.text(r).splitlines() if "NG" in x]
        self.assertEqual(len(ng), 1, self.text(r))
        self.assertIn("brandNewOp", ng[0])
        self.assertIn("範囲を決めていない口", ng[0])
        self.put("extra.ts", tools_file(tool("brand_new", "brandNewOp")))
        ok = self.run_script("check")
        self.assertEqual(ok.returncode, 0, self.text(ok))
        self.assertIn("[mcp-tools-cover] PASS", self.text(ok).strip().splitlines()[-1])

    def test_K1516_CI_005_auto_excluded_by_auth_and_path(self) -> None:
        self.contract(
            endpoint("listTickets"),
            endpoint("newOpsOp", "POST", auth="ops"),
            endpoint("newBridgeOp", "POST", auth="device"),
            endpoint("newPortalOp", "POST", auth="client"),
            endpoint("newPublicOp", "GET", auth="public"),
            endpoint("listMyAiConnections", "GET", path="/api/v1/me/ai-connections"),
            endpoint("revokeAiConnection", "DELETE", path="/api/v1/ai-connections/:id"),
        )
        r = self.run_script("check")
        self.assertEqual(r.returncode, 0, self.text(r))
        # 自動で外した口は道具にできない（外した口を呼ぶ道具は赤）
        self.put("x.ts", tools_file(tool("ops_tool", "newOpsOp")))
        r2 = self.run_script("check")
        self.assertEqual(r2.returncode, 1, self.text(r2))
        self.assertIn("newOpsOp", self.text(r2))

    def test_K1516_CI_006_tool_op_red_cases(self) -> None:
        self.contract(
            endpoint("listTickets"),
            endpoint("approveApproval", "POST"),
            endpoint("updateMemberRole", "PATCH", step_up="always"),
        )
        cases = [
            ("ghostOp", "契約に無い口"),
            ("approveApproval", "外した口"),
        ]
        for op, word in cases:
            with self.subTest(op=op):
                self.put("x.ts", tools_file(tool("some_tool", op)))
                r = self.run_script("check")
                self.assertEqual(r.returncode, 1, self.text(r))
                self.assertRegex(self.text(r), rf"NG .*some_tool.*{op}.*{word}|NG .*{word}.*some_tool.*{op}")
        # 本人確認 always の口：外す表に無くても（契約の stepUp で）赤
        self.contract(endpoint("listTickets"), endpoint("brandNewAlways", "POST", step_up="always"))
        self.put("x.ts", tools_file(tool("some_tool", "brandNewAlways")))
        r = self.run_script("check")
        self.assertEqual(r.returncode, 1, self.text(r))
        self.assertIn("本人確認 always", self.text(r))

    def test_K1516_CI_007_tool_names(self) -> None:
        self.put("a.ts", tools_file(tool("same_name", "listTickets")))
        self.put("b.ts", tools_file(tool("same_name", "listTickets")))
        r = self.run_script("check")
        self.assertEqual(r.returncode, 1, self.text(r))
        self.assertRegex(self.text(r), r"NG .*道具の名前が重なる.*same_name")
        self.assertIn("a.ts", self.text(r))
        self.assertIn("b.ts", self.text(r))
        (self.tools / "b.ts").unlink()
        for bad in ["Bad_Name", "ab", "has-dash", "x" * 65]:
            with self.subTest(bad=bad):
                self.put("a.ts", tools_file(tool(bad, "listTickets")))
                r2 = self.run_script("check")
                self.assertEqual(r2.returncode, 1, self.text(r2))
                self.assertIn("道具の名前の形", self.text(r2))

    def test_K1516_CI_008_unreadable_operation_ids(self) -> None:
        self.put("a.ts", tools_file(tool("ok_tool", "listTickets")).replace('operationIds: ["listTickets"]', "operationIds: OPS"))
        r = self.run_script("check")
        self.assertEqual(r.returncode, 1, self.text(r))
        self.assertRegex(self.text(r), r"NG .*apps/api/src/mcp/tools/a\.ts.*読めない")
        self.put("a.ts", tools_file(tool("ok_tool")))
        r2 = self.run_script("check")
        self.assertEqual(r2.returncode, 1, self.text(r2))
        self.assertIn("ok_tool", self.text(r2))
        self.assertIn("口が無い", self.text(r2))

    def test_K1516_CI_009_require_all(self) -> None:
        self.contract(endpoint("listTickets"), endpoint("getTicket"))
        self.put("a.ts", tools_file(tool("get_ticket", "getTicket")))
        r = self.run_script("check")
        self.assertEqual(r.returncode, 0, self.text(r))
        last = self.text(r).strip().splitlines()[-1]
        self.assertIn("PASS", last)
        self.assertIn("まだ道具が無い口 1", last)
        strict = self.run_script("check", "--require-all")
        self.assertEqual(strict.returncode, 1, self.text(strict))
        self.assertRegex(self.text(strict), r"NG .*listTickets.*道具が無い")
        self.assertNotRegex(self.text(strict), r"NG .*getTicket")
        self.put("b.ts", tools_file(tool("list_tickets", "listTickets")))
        self.assertEqual(self.run_script("check", "--require-all").returncode, 0)


class Constants(unittest.TestCase):
    def test_K1516_CI_010_scope_and_excluded_lists(self) -> None:
        m = load()
        self.assertEqual(set(m.IN_SCOPE), set(EXPECTED_IN_SCOPE))
        self.assertEqual(len(m.IN_SCOPE), 159)
        want_ex = {op: reason for reason, ops in EXPECTED_EXCLUDED.items() for op in ops}
        self.assertEqual(len(want_ex), 196)
        self.assertEqual(dict(m.EXCLUDED), want_ex)
        self.assertEqual(set(m.IN_SCOPE) & set(m.EXCLUDED), set())
        self.assertEqual(tuple(m.AUTO_EXCLUDED_PATHS), ("/api/v1/me/ai-connections", "/api/v1/ai-connections"))


class RealRepo(unittest.TestCase):
    def test_K1516_CI_011_real_tree_is_green(self) -> None:
        m = load()
        src = (ROOT / "packages/contracts/src/registry.ts").read_text(encoding="utf-8")
        ops = re.findall(r'"operationId": "(\w+)"', src)
        self.assertGreaterEqual(len(ops), 344)
        # 範囲の中か外す表に在る口は、今の契約に在る（表の写し違いを拾う）。契約の新しい口（K-1532 の実行の口など）は道具が覆えば緑（CI-004）
        self.assertEqual(sorted(set(m.IN_SCOPE) - set(ops)), [])
        self.assertEqual(sorted(set(m.EXCLUDED) - set(ops)), [])
        r =subprocess.run([sys.executable, str(SCRIPT), "check"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        g = subprocess.run([sys.executable, str(SCRIPT), "gen", "--check"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(g.returncode, 0, g.stdout + g.stderr)

    def test_K1516_CI_012_registered_in_ci(self) -> None:
        gen = json.loads((ROOT / "scripts/ci/generated.json").read_text(encoding="utf-8"))
        mine = [g for g in gen["generators"] if "mcp_tools_cover.py" in g["run"]]
        self.assertEqual(len(mine), 1)
        self.assertEqual(mine[0]["run"], "python3 scripts/ci/mcp_tools_cover.py gen")
        self.assertEqual(mine[0]["outputs"], [OUT])
        flow = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
        self.assertIn(OUT, flow["changes_ignore"])
        lines = (ROOT / "scripts/ci/g65.d/K-1516.txt").read_text(encoding="utf-8").splitlines()
        got = [x for x in lines if x.strip()]
        self.assertEqual(got[0], "python3 scripts/ci/k1516_mcp_tools_cover_test.py")
        # 段の締めの前に段リーダーが --require-all に替える（K-1516 の申し送り）。どちらかちょうど
        self.assertIn(got[1:], [["python3 scripts/ci/mcp_tools_cover.py check"], ["python3 scripts/ci/mcp_tools_cover.py check --require-all"]])
        head = (ROOT / OUT).read_text(encoding="utf-8").splitlines()[0]
        self.assertEqual(head, HEAD)


if __name__ == "__main__":
    unittest.main(verbosity=2)
