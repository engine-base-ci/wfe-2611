// v1.0.5 K-1515「Claude を Kaname につなぐ許可の画面」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/oauth-consent/caps.ts（12 のまとまり・3 行のまとめ・役割とプランの押せない訳・ワークスペースの字・既定の選び・戻り先の確かめ・答えの形の確かめ）。
//   12 のまとまりの鍵と名前は K-1517 の packages/billing/src/mcp-plan.ts（MCP_GROUPS・MCP_GROUP_INFO）が正本。web は @kaname/billing に依存しないので、
//   そのファイルの字を読んで照らす（K1515-UN-001）。
//   行 ID（K1515-UN-…）は 11_tickets/K-1515.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CAP_GROUPS,
  CAPS,
  PLAN_OFF_TEXT,
  ROLE_OFF_TEXT,
  groupRows,
  offOf,
  pickDefault,
  readConsent,
  safeRedirect,
  wsText,
} from "../features/oauth-consent/caps";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../..");

const ROLE_CLOSED = ["create", "update", "talk", "handover", "run", "knowledge", "settings_write"];
const ALL12 = [
  "view",
  "create",
  "update",
  "talk",
  "record",
  "handover",
  "run",
  "knowledge",
  "conversation",
  "self",
  "settings_read",
  "settings_write",
];

describe("12 のまとまり（K-1517 の正本と同じ）", () => {
  it("K1515-UN-001 CAPS の鍵の並びと名前が K-1517 の MCP_GROUPS・MCP_GROUP_INFO.label と同じ。CAP_GROUPS の鍵を合わせると 12 をちょうど 1 回ずつ", () => {
    const src = readFileSync(join(ROOT, "packages/billing/src/mcp-plan.ts"), "utf8");
    const groups = /export const MCP_GROUPS\s*=\s*\[([^\]]*)\]/.exec(src);
    expect(groups, "MCP_GROUPS の並びが mcp-plan.ts に無い").not.toBeNull();
    const keys = [...groups![1]!.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual(ALL12);
    expect(CAPS.map((c) => c.key)).toEqual(keys);
    // 欄の並びに依らない：「key: {」から次の「}」までを取り出し、その中の label を読む（K-1517 が description を先に書いても当たる）
    for (const c of CAPS) {
      const body = new RegExp(`(?:^|[\\s{,])"?${c.key}"?\\s*:\\s*\\{([^}]*)\\}`, "m").exec(src)?.[1] ?? "";
      const label = /(?:^|[\s{,])"?label"?\s*:\s*"([^"]+)"/.exec(body);
      expect(label?.[1], `${c.key} の label が mcp-plan.ts の MCP_GROUP_INFO に無い`).toBe(c.label);
    }
    expect(CAPS.map((c) => c.label)).toEqual([
      "見る",
      "作る",
      "更新",
      "話す",
      "記録",
      "渡す",
      "実行",
      "知識",
      "会話",
      "自分",
      "設定の読み",
      "設定の変更",
    ]);
    const grouped = CAP_GROUPS.flatMap((g) => [...g.keys]);
    expect([...grouped].sort()).toEqual([...ALL12].sort());
    expect(new Set(grouped).size).toBe(12);
    expect(CAP_GROUPS.map((g) => [g.label, g.detail, [...g.keys]])).toEqual([
      ["見る", "チケット・ナレッジ・記録・設定を読む", ["view", "record", "settings_read", "conversation", "self"]],
      [
        "作る・直す・話す・渡す",
        "あなたの役割でできる範囲で、チケット・ナレッジ・設定を変える",
        ["create", "update", "talk", "handover", "knowledge", "settings_write"],
      ],
      ["仕事をする", "Claude がチケットの仕事をして、結果と記録を書く", ["run"]],
    ]);
  });
});

describe("押せない訳（offOf）と 3 行（groupRows）", () => {
  it("K1515-UN-002 viewer は 7 つに役割の訳・プランで閉じた鍵はプランの訳（役割の訳が先）・知らない鍵・大文字・数は落とす", () => {
    expect(ROLE_OFF_TEXT).toBe("閲覧のみの役割ではできません");
    expect(PLAN_OFF_TEXT).toBe("今のプランでは使えません。ワークスペースの管理者に聞いてください");
    expect(offOf("viewer", [])).toEqual(Object.fromEntries(ROLE_CLOSED.map((k) => [k, ROLE_OFF_TEXT])));
    expect(offOf("admin", ["run"])).toEqual({ run: PLAN_OFF_TEXT });
    expect(offOf("viewer", ["run", "view"])).toEqual({
      ...Object.fromEntries(ROLE_CLOSED.map((k) => [k, ROLE_OFF_TEXT])),
      view: PLAN_OFF_TEXT,
    });
    expect(offOf("member", ["RUN", "nope", 3])).toEqual({});
    expect(offOf("manager", [])).toEqual({});
  });

  it("K1515-UN-003 3 行：空は全部 on／run 閉じは 仕事をする off／talk 閉じは 作る… part で（一部は …）／6 つ全部閉じは off で最初の閉じた鍵の訳", () => {
    expect(groupRows({}).map((r) => [r.label, r.state, r.detail])).toEqual(
      CAP_GROUPS.map((g) => [g.label, "on", g.detail]),
    );
    const run = groupRows({ run: PLAN_OFF_TEXT });
    expect(run[2]).toMatchObject({ label: "仕事をする", state: "off", detail: PLAN_OFF_TEXT });
    expect(run[0]!.state).toBe("on");
    const talk = groupRows({ talk: PLAN_OFF_TEXT });
    expect(talk[1]).toMatchObject({
      label: "作る・直す・話す・渡す",
      state: "part",
      detail: `あなたの役割でできる範囲で、チケット・ナレッジ・設定を変える（一部は ${PLAN_OFF_TEXT}）`,
    });
    const six = groupRows({
      create: ROLE_OFF_TEXT,
      update: ROLE_OFF_TEXT,
      talk: PLAN_OFF_TEXT,
      handover: ROLE_OFF_TEXT,
      knowledge: ROLE_OFF_TEXT,
      settings_write: ROLE_OFF_TEXT,
    });
    expect(six[1]).toMatchObject({ state: "off", detail: ROLE_OFF_TEXT });
  });
});

describe("字と選び（wsText・pickDefault）", () => {
  it("K1515-UN-004 役割の字 ・ プラン（プランが null なら役割だけ）", () => {
    expect(wsText("admin", "チームプラン")).toBe("管理者 ・ チームプラン");
    expect(wsText("manager", null)).toBe("マネージャー");
    expect(wsText("viewer", "フリー")).toBe("閲覧のみ ・ フリー");
    expect(wsText("member", "チームプラン")).toBe("メンバー ・ チームプラン");
  });

  it("K1515-UN-007 既定の選び：current の id・無ければ先頭・空なら null", () => {
    const w = (id: string, current: boolean) => ({ id, current });
    expect(pickDefault([w("a", false), w("b", true)])).toBe("b");
    expect(pickDefault([w("a", false), w("b", false)])).toBe("a");
    expect(pickDefault([])).toBeNull();
  });
});

describe("守り（safeRedirect・readConsent）", () => {
  it("K1515-UN-005 戻り先は https: か localhost・127.0.0.1 の http: だけ", () => {
    for (const ok of [
      "https://claude.ai/api/mcp/auth_callback?code=x",
      "http://localhost:33418/callback?code=x",
      "http://127.0.0.1:1/x",
    ])
      expect(safeRedirect(ok), ok).toBe(ok);
    for (const bad of [
      "http://claude.ai/x",
      "javascript:alert(1)",
      "/oauth/consent",
      "//evil.example/x",
      "http://localhost.evil.com/x",
      "",
      42,
    ])
      expect(safeRedirect(bad), String(bad)).toBeNull();
  });

  it("K1515-UN-006 答えの形：正しい形はそのまま・client 無し／name 空・101 字／workspaces が並びでない は null・requester の 1 つは外す・知らない鍵は落とす", () => {
    const ws = (over: Record<string, unknown> = {}) => ({
      id: "e0000000-0000-4000-8000-00000000eb15",
      name: "ENGINE BASE",
      current: true,
      role: "admin",
      plan_name: "チームプラン",
      closed_groups: ["run"],
      connected: false,
      ...over,
    });
    const good = {
      request_id: "15150000-0000-4000-8000-000000001515",
      client: {
        id: "https://claude.ai/oauth/claude.json",
        name: "Claude",
        uri: null,
        kind: "cimd",
        redirect_host: "claude.ai",
      },
      scope: "kaname",
      expires_at: "2026-12-06T10:10:00Z",
      workspaces: [ws()],
    };
    const r = readConsent(good);
    expect(r).not.toBeNull();
    expect(r!.client).toEqual({ name: "Claude", kind: "cimd", redirectHost: "claude.ai" });
    expect(r!.workspaces).toEqual([
      {
        id: "e0000000-0000-4000-8000-00000000eb15",
        name: "ENGINE BASE",
        current: true,
        role: "admin",
        planName: "チームプラン",
        closedGroups: ["run"],
        connected: false,
      },
    ]);
    expect(readConsent({ ...good, client: undefined })).toBeNull();
    expect(readConsent({ ...good, client: { ...good.client, name: "" } })).toBeNull();
    expect(readConsent({ ...good, client: { ...good.client, name: "あ".repeat(101) } })).toBeNull();
    expect(readConsent({ ...good, workspaces: "x" })).toBeNull();
    const mixed = readConsent({
      ...good,
      workspaces: [ws(), ws({ id: "c0000000-0000-4000-8000-00000000c515", role: "requester" })],
    });
    expect(mixed!.workspaces.map((w) => w.id)).toEqual(["e0000000-0000-4000-8000-00000000eb15"]);
    const unknown = readConsent({ ...good, workspaces: [ws({ closed_groups: ["run", "nope", "RUN", 1] })] });
    expect(unknown!.workspaces[0]!.closedGroups).toEqual(["run"]);
  });
});
