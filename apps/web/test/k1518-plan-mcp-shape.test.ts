// K-1518「配るもの › プラン › Claude から使う」の単体の試験（画面の外の、決まった形だけ）：
//   口の答え（K-1517 の OpsMcpPlanCaps・OpsMcpPlanCapsImpact・409 の detail）→ 部品の値（features/F12/ops-plan-mcp/plan-mcp-shape.ts）と、
//   鈴の行の文 mcp.plan_closed（features/F7/notice/notice-text.ts）。字は下絵（apps/web/app/(dev)/dev/mock/f12-ops2/plan-mcp-v105-data.ts）が正。
//   ブラウザ・口は使わない。行 ID は 11_tickets/K-1518.md の表。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import {
  changeRows,
  closedOf,
  conflictText,
  countChanged,
  gridOf,
  groupKind,
  happenings,
  impactView,
  isCaps,
  isImpact,
  mcpHistoryItem,
  planHead,
  planLogItems,
  revertGrid,
  savedText,
  toggleCell,
} from "../features/F12/ops-plan-mcp/plan-mcp-shape";
import { MCP_PLAN_CLOSED_TEXT, noticeItemOf } from "../features/F7/notice/notice-text";
import { HISTORY_A } from "../tests/k/ops-plans-mock";
import {
  CAPS_A,
  CAPS_SAVED,
  CHANGES_A,
  GROUPS_A,
  IMPACT_A,
  IMPACT_OPEN,
  MCP_HISTORY_A,
  REASON,
  capsOf,
  plansOf,
} from "../tests/k/ops-plan-mcp-mock";

const BELL = "いまのプランでは、Claude から使える Kaname の操作の一部が使えなくなりました。プランを変えると使えます";

describe("K-1518 表の値", () => {
  it("K1518-UN-001 表と送る値：gridOf は閉じた物だけ「できない」・closedOf は閉じた物のあるプランだけを 12 の並びで返す・押しても元の表を変えない", () => {
    const g = gridOf(CAPS_SAVED);
    expect(g["free"]?.["handover"]).toEqual({ on: false });
    expect(g["business"]?.["run"]).toEqual({ on: true });
    expect(closedOf(g, GROUPS_A)).toEqual({ free: ["handover", "run"], team: ["run"] });
    const before = JSON.stringify(g);
    const g2 = toggleCell(toggleCell(gridOf(CAPS_A), "team", "run"), "team", "view");
    expect(JSON.stringify(g)).toBe(before);
    expect(closedOf(g2, GROUPS_A)).toEqual({ team: ["view", "run"] });
    expect(closedOf(gridOf(CAPS_A), GROUPS_A)).toEqual({});
  });

  it("K1518-UN-002 変えた数と元に戻す：1 つ押すと 1・同じ所をもう一度で 0・3 つ押して元に戻すと 0 で値は前のまま", () => {
    const base = gridOf(CAPS_A);
    const one = toggleCell(base, "team", "run");
    expect(one["team"]?.["run"]).toEqual({ on: false, was: true });
    expect(countChanged(one)).toBe(1);
    expect(countChanged(toggleCell(one, "team", "run"))).toBe(0);
    const three = toggleCell(toggleCell(one, "free", "run"), "free", "handover");
    expect(countChanged(three)).toBe(3);
    const back = revertGrid(three);
    expect(countChanged(back)).toBe(0);
    expect(closedOf(back, GROUPS_A)).toEqual({});
  });

  it("K1518-UN-003 列の見出しと読む・書くの札：「21 か所 ・ Claude 4」・見る・記録・設定の読みは「読む」、ほかの 9 つは「書く」", () => {
    expect(plansOf().map((p) => planHead(p))).toEqual([
      "21 か所 ・ Claude 4",
      "19 か所 ・ Claude 7",
      "8 か所 ・ Claude 5",
    ]);
    expect(GROUPS_A.filter((g) => groupKind(g.key) === "読む").map((g) => g.key)).toEqual([
      "view",
      "record",
      "settings_read",
    ]);
    expect(GROUPS_A.filter((g) => groupKind(g.key) === "書く")).toHaveLength(9);
  });
});

describe("K-1518 確かめの小窓の字", () => {
  it("K1518-UN-004 影響：数 3 つ（8 か所・無料 3・チーム 5・0 のプランは書かない／23 人（閉じる道具をこの 30 日に使った人・P28）／158 回）・表は先の 4 行・ほか 4 か所（すべて見る）", () => {
    const v = impactView(IMPACT_A, GROUPS_A, CAPS_A.plans);
    expect(v.stats).toEqual([
      { label: "閉じる道具を使っている会社", value: "8 か所", sub: "この 30 日に使った（無料 3・チーム 5）" },
      { label: "その会社の人", value: "23 人", sub: "閉じる道具をこの 30 日に使った人" },
      { label: "この 30 日に使った回数", value: "158 回", sub: "閉じる道具だけ" },
    ]);
    expect(v.rows.map(({ ws, plan, tools, uses }) => [ws, plan, tools, uses])).toEqual([
      ["ミナト企画", "チーム", "実行", "61 回"],
      ["ENGINE BASE", "チーム", "実行", "44 回"],
      ["北村デザイン", "チーム", "実行", "19 回"],
      ["そら工房", "無料", "渡す・実行", "12 回"],
    ]);
    expect(v.rows[0]?.key).toBe(IMPACT_A.rows[0]?.tenant_id);
    expect(v.rest).toBe("ほか 4 か所（すべて見る）");
    const zero = impactView(IMPACT_OPEN, GROUPS_A, CAPS_A.plans);
    expect(zero.stats.map((s) => s.value)).toEqual(["0 か所", "0 人", "0 回"]);
    expect(zero.stats[0]?.sub).toBe("この 30 日に使った");
    expect(zero.rows).toEqual([]);
    expect(zero.rest).toBeNull();
    expect(
      impactView({ ...IMPACT_A, places: 4, rows: IMPACT_A.rows.slice(0, 4) }, GROUPS_A, CAPS_A.plans).rest,
    ).toBeNull();
  });

  it("K1518-UN-005 変わること：「無料 ・ 渡す」「できる」→「できない」の 3 行（口の並び）・開けるは「できない」→「できる」", () => {
    expect(changeRows(CHANGES_A, GROUPS_A).map(({ label, from, to }) => [label, from, to])).toEqual([
      ["無料 ・ 渡す", "できる", "できない"],
      ["無料 ・ 実行", "できる", "できない"],
      ["チーム ・ 実行", "できる", "できない"],
    ]);
    expect(changeRows(IMPACT_OPEN.changes, GROUPS_A).map(({ label, from, to }) => [label, from, to])).toEqual([
      ["チーム ・ 実行", "できない", "できる"],
    ]);
  });

  it("K1518-UN-006 起きること：5 行・4 行目は使っていた会社の数（0 なら「知らせる会社はありません」）", () => {
    expect(happenings(8)).toEqual([
      "その会社の Claude は、次に閉じた道具を使おうとした時から「いまのプランでは使えません」と返す",
      "Claude の中の Kaname の画面でも、閉じた操作は押せない形（理由つき）になる",
      "動いている途中の「実行」は最後まで走る（新しく始められないだけ）",
      "使っていた 8 か所の管理者に鈴で知らせる（文は下）",
      "誰が・いつ・前後・理由が「記録」に残る（消せない）",
    ]);
    expect(happenings(0)[3]).toBe("知らせる会社はありません");
  });
});

describe("K-1518 保存の後と取り合いの字", () => {
  it("K1518-UN-007 保存した帯：閉じただけ・開けただけ・両方・知らせ 0 の 4 つの形", () => {
    expect(savedText(CHANGES_A, { notified_places: 8, notified_people: 11 })).toEqual({
      title: "保存しました。いまから効いています",
      sub: "3 つを「できない」にしました。使っていた 8 か所の管理者に知らせました ・ 記録に残しました",
    });
    expect(savedText(IMPACT_OPEN.changes, { notified_places: 0, notified_people: 0 }).sub).toBe(
      "1 つを「できる」にしました。記録に残しました",
    );
    expect(savedText([...CHANGES_A, ...IMPACT_OPEN.changes], { notified_places: 2, notified_people: 3 }).sub).toBe(
      "3 つを「できない」、1 つを「できる」にしました。使っていた 2 か所の管理者に知らせました ・ 記録に残しました",
    );
    expect(savedText(CHANGES_A, { notified_places: 0, notified_people: 0 }).sub).toBe(
      "3 つを「できない」にしました。記録に残しました",
    );
  });

  it("K1518-UN-008 取り合いの字：名前は姓・時刻は日本時間の HH:mm。名前が無ければ「ほかの運営の人が」", () => {
    const tail = "読み直すと、あなたの変えは消えます。読み直してから、もう一度変えてください";
    expect(conflictText({ by_name: "佐野 美穂", at: "2026-12-06T01:08:00Z" })).toBe(
      `ほかの運営の人（佐野）が 10:08 に先に変えました。${tail}`,
    );
    expect(conflictText({ by_name: null, at: "2026-12-05T15:30:00Z" })).toBe(
      `ほかの運営の人が 00:30 に先に変えました。${tail}`,
    );
  });
});

describe("K-1518 記録", () => {
  it("K1518-UN-009 可否の記録の 1 行：「12/06 10:12」・姓・「が Claude から使える物を変えた」・プランと向きごとにまとめ「／」でつなぎ理由", () => {
    expect(mcpHistoryItem(MCP_HISTORY_A, GROUPS_A)).toEqual({
      at: "12/06 10:12",
      who: "高本",
      text: "が Claude から使える物を変えた",
      detail: `無料：渡す・実行 できる → できない ／ チーム：実行 できる → できない ・ 理由：${REASON}`,
    });
  });

  it("K1518-UN-010 記録を 1 つに：時刻の新しい順・種類 price は値段だけ・mcp は可否だけ・プランで絞ると可否はそのプランの変えを含む行だけ", () => {
    const all = planLogItems({ plan: HISTORY_A, mcp: CAPS_SAVED.history, groups: GROUPS_A, kind: null, planKey: null });
    expect(all).toHaveLength(6);
    expect(all[0]?.text).toBe("が Claude から使える物を変えた");
    expect(all.map((i) => i.at)).toEqual([
      "12/06 10:12",
      "11/04 16:40",
      "11/04 15:10",
      "11/04 11:20",
      "10/14 09:30",
      "04/01 10:00",
    ]);
    expect(
      planLogItems({ plan: HISTORY_A, mcp: CAPS_SAVED.history, groups: GROUPS_A, kind: "price", planKey: null }),
    ).toHaveLength(5);
    expect(
      planLogItems({ plan: HISTORY_A, mcp: CAPS_SAVED.history, groups: GROUPS_A, kind: "mcp", planKey: null }),
    ).toHaveLength(1);
    expect(
      planLogItems({ plan: [], mcp: CAPS_SAVED.history, groups: GROUPS_A, kind: "mcp", planKey: "team" }),
    ).toHaveLength(1);
    expect(
      planLogItems({ plan: [], mcp: CAPS_SAVED.history, groups: GROUPS_A, kind: "mcp", planKey: "business" }),
    ).toHaveLength(0);
  });

  it("K1518-UN-011 鈴の行の文：mcp.plan_closed は決まった字・行き先は口の href（/billing）・札は設定。画面の知らせの欄の字と同じ 1 つ", () => {
    const item = noticeItemOf(
      {
        id: "11111111-1111-4111-8111-111111115180",
        kind: "mcp.plan_closed",
        tag: "setting",
        href: "/billing",
        number: null,
        actor: null,
        params: { plan_key: "team", groups: ["run"] },
        read: false,
        created_at: "2026-12-06T01:12:00Z",
      },
      new Date("2026-12-06T01:15:00Z"),
    );
    expect(item.text).toBe(BELL);
    expect(MCP_PLAN_CLOSED_TEXT).toBe(BELL);
    expect(item.href).toBe("/billing");
    expect(item.kind).toBe("setting");
  });
});

describe("K-1518 答えの形", () => {
  it("K1518-UN-012 形を確かめる：7 欄が揃えば読める・groups が無い・plans が並びでない・version が字は読めない。影響は 6 欄", () => {
    expect(isCaps(CAPS_A)).toBe(true);
    expect(isCaps(capsOf({ groups: undefined }))).toBe(false);
    expect(isCaps(capsOf({ plans: {} }))).toBe(false);
    expect(isCaps(capsOf({ version: "3" }))).toBe(false);
    expect(isCaps(null)).toBe(false);
    expect(isImpact(IMPACT_A)).toBe(true);
    expect(isImpact({ ...IMPACT_A, rows: undefined })).toBe(false);
    expect(isImpact([])).toBe(false);
  });
});
