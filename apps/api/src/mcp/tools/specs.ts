// M5 確認項目と成果物の道具（K-1530・D-191.5）。今の口を中で呼ぶだけで、判定・DB・外の口を別に持たない。
// 口が今 501 の 5 つ（点検・成果物 4）は定義だけ置く。出す・出さないは K-1516 の implementedBy が主の口で決める（ここで印を書かない）。
// 識別子の欄は description に「uuid」を書き、空白を外して小文字にそろえる扱いは K-1516 の checkInput に任せる（PM14 の決め P5・P13）。
import { toResult } from "../gate.js";
import type { McpTool } from "../types.js";

/** 体に在る欄だけを写す（無い欄は送らない・口が欠けと両方を 422 で断る） */
const present = (input: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

export const tools: readonly McpTool[] = [
  {
    name: "list_test_specs",
    title: "確認項目を読む",
    description:
      "チケットの確認項目を読む。並びの順（並べ替えていなければ作った順）に並び、version は update_test_spec に送る。",
    operationIds: ["listTestSpecs"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("listTestSpecs", { params: { id: String(input["ticket_id"]) } }), ctx.openLink("/")),
  },
  {
    name: "create_test_spec",
    title: "確認項目を足す",
    description: "チケットに確認項目を足す。題名は 200 字まで。",
    operationIds: ["createTestSpec"],
    readOnly: false,
    destructive: false,
    group: "create",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        title: { type: "string", description: "確認項目の題名（200 字まで）" },
      },
      required: ["ticket_id", "title"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("createTestSpec", { params: { id: String(input["ticket_id"]) }, body: { title: input["title"] } }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_test_spec",
    title: "確認項目を直す・チェックする",
    description:
      "確認項目を直す・チェックを付ける・外す。checked か title のどちらか 1 つを送る。version は list_test_specs の答えの version を送る（古いと E-SPEC-020）。",
    operationIds: ["updateTestSpec"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        test_spec_id: { type: "string", description: "確認項目の id（uuid）" },
        version: { type: "integer", description: "list_test_specs の答えの version" },
        checked: { type: "boolean", description: "チェックを付けるなら true・外すなら false" },
        title: { type: "string", description: "直した題名（200 字まで）" },
      },
      required: ["test_spec_id", "version"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("updateTestSpec", {
          params: { id: String(input["test_spec_id"]) },
          body: present(input, ["version", "checked", "title"]),
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "delete_test_spec",
    title: "確認項目を消す",
    description: "確認項目を消す。消すと戻せない。",
    operationIds: ["deleteTestSpec"],
    readOnly: false,
    destructive: true,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        test_spec_id: { type: "string", description: "確認項目の id（uuid）" },
      },
      required: ["test_spec_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("deleteTestSpec", { params: { id: String(input["test_spec_id"]) } }), ctx.openLink("/")),
  },
  {
    name: "reorder_test_specs",
    title: "確認項目を並べ替える",
    description:
      "チケットの確認項目の並びを変える。今の全部の確認項目の id を新しい順に渡す（list_test_specs で読む）。",
    operationIds: ["reorderTestSpecs"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
        spec_ids: {
          type: "array",
          description: "今の全部の確認項目の id（uuid）を新しい順に",
          items: { type: "string" },
        },
      },
      required: ["ticket_id", "spec_ids"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("reorderTestSpecs", {
          params: { id: String(input["ticket_id"]) },
          body: { spec_ids: input["spec_ids"] },
        }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "lint_test_specs",
    title: "確認項目を点検する",
    description: "チケットの確認項目の抜け・形を点検する（書かない）。",
    operationIds: ["lintTestSpecs"],
    readOnly: false,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("lintTestSpecs", { params: { id: String(input["ticket_id"]) }, body: {} }), ctx.openLink("/")),
  },
  {
    name: "list_ticket_artifacts",
    title: "成果物を読む",
    description: "チケットの成果物を読む。",
    operationIds: ["listTicketArtifacts"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        ticket_id: { type: "string", description: "チケットの id（uuid）" },
      },
      required: ["ticket_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(await api("listTicketArtifacts", { params: { id: String(input["ticket_id"]) } }), ctx.openLink("/")),
  },
  {
    name: "get_artifact_version",
    title: "成果物の版を読む",
    description: "成果物の 1 つの版を読む。",
    operationIds: ["getArtifactVersion"],
    readOnly: true,
    destructive: false,
    group: "view",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        artifact_version_id: { type: "string", description: "成果物の版の id（uuid）" },
      },
      required: ["artifact_version_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("getArtifactVersion", { params: { id: String(input["artifact_version_id"]) } }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "update_artifact",
    title: "成果物を直す",
    description: "成果物の中身を直す。",
    operationIds: ["updateArtifact"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        artifact_id: { type: "string", description: "成果物の id（uuid）" },
        fields: { type: "object", description: "直す欄と値" },
      },
      required: ["artifact_id", "fields"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("updateArtifact", { params: { id: String(input["artifact_id"]) }, body: input["fields"] }),
        ctx.openLink("/"),
      ),
  },
  {
    name: "restore_artifact_version",
    title: "成果物を前の版に戻す",
    description: "成果物を前の版に戻す。",
    operationIds: ["restoreArtifactVersion"],
    readOnly: false,
    destructive: false,
    group: "update",
    card: null,
    inputSchema: {
      type: "object",
      properties: {
        artifact_version_id: { type: "string", description: "戻す先の成果物の版の id（uuid）" },
      },
      required: ["artifact_version_id"],
      additionalProperties: false,
    },
    run: async (input, api, ctx) =>
      toResult(
        await api("restoreArtifactVersion", { params: { id: String(input["artifact_version_id"]) }, body: {} }),
        ctx.openLink("/"),
      ),
  },
];
