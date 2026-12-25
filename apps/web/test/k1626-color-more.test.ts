// K-1626「マイルストーン・追加項目の選択肢・グループの色を 16 色から」の単体の試験（ブラウザなし・口なし）。
//   行 ID（K1626-UT-…）は 11_tickets/K-1626.md の表と 1 対 1。
//   色の選びは部品 ColorPick 1 つ（並びと名前は契約）。送るのは、保存されている color_key と違う鍵だけ（選んでいない色を送らない）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { GroupMark } from "../components/k/color-tag";
import { colorOf } from "../components/k/color-of";
import { CustomFieldCell } from "../features/F4/ticket-list/custom-field-cell";
import { customOptionsOf, fieldsOfKinds } from "../features/F4/ticket-list/custom-fields";
import { SavedViewNav } from "../features/F7/saved/saved-view-nav";
import { shapeTree } from "../features/F9/knowledge/shape";
import { fieldCreateBody, newFieldDraft } from "../features/F9/settings/field-edit-shape";
import { fieldDraftOf, fieldPatch, type FieldAnswer } from "../features/F9/settings/fields-shape";
import { MilestonesPanel } from "../features/F9/settings/milestone-panel";
import {
  milestoneDraftOf,
  milestonePatch,
  shapeMilestones,
  type MilestoneAnswer,
} from "../features/F9/settings/milestones-shape";
import { OptionColorPick } from "../features/F9/settings/options-editor";
import { toGroups } from "../features/F10/members/members-shape";
import { diffScope } from "../features/F10/members/use-group-edit";
import { scopesOf } from "../features/F10/members/use-scopes";
import { REPO_ROOT, checkColors, loadConfig, readFiles } from "./_lib/color-gate";

const read = (p: string): string => readFileSync(join(REPO_ROOT, p), "utf8");
const noNotes = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const attr = (tag: string, name: string): string => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

interface Drawn {
  radios: { value: string; name: string; checked: boolean }[];
  tags: { color: string; text: string }[];
}
function draw(el: ReactElement): Drawn {
  const html = renderToString(el);
  return {
    radios: [...html.matchAll(/<input [^>]*data-choice="color-pick"[^>]*>/g)].map(([t]) => ({
      value: attr(t, "value"),
      name: attr(t, "aria-label"),
      checked: /\schecked=""/.test(t),
    })),
    tags: [
      ...html.matchAll(
        /<span class="k-color-tag" data-color="([^"]+)"[\s\S]*?<span class="k-color-tag-text">([^<]*)</g,
      ),
    ].map((m) => ({ color: m[1]!, text: m[2]! })),
  };
}
/** 16 色が契約の並びと名前で並び、印は 1 つ */
function expectPick(d: Drawn, checked: string): void {
  expect(d.radios.map((r) => r.value)).toEqual([...COLOR_KEYS]);
  expect(d.radios.map((r) => r.name)).toEqual(COLOR_KEYS.map((k) => COLOR_NAMES[k]));
  expect(d.radios.filter((r) => r.checked).map((r) => r.value)).toEqual([checked]);
}

const mile = (color_key: string): MilestoneAnswer =>
  ({
    id: "m1",
    name: "12 月の締め",
    due_on: "2026-12-25",
    description: null,
    color_key,
    position: 10,
    ticket_count: 0,
  }) as MilestoneAnswer;
const field = (options: NonNullable<FieldAnswer["options"]>): FieldAnswer => ({
  id: "f1",
  name: "契約の形",
  field_type: "select",
  options,
  kind_ids: ["k1"],
});
const group = (color_key: string | null) => ({ id: "g1", name: "赤い営業", ticket_prefix: "RED", color_key });

describe("K-1626 設定の画面の色の選び", () => {
  it("K1626-UT-001 マイルストーン・追加項目の選択肢：選びは COLOR_KEYS の 16・選ぶとタグが変わる・送るのは保存されている色と違う鍵だけ", () => {
    // マイルストーン：一覧の行のタグと、直す欄の見え方のタグ
    const rows = shapeMilestones([mile("sage")]);
    expect(rows[0]!.tone).toBe("sage");
    for (const key of COLOR_KEYS) {
      const live = {
        edit: {
          draft: { ...milestoneDraftOf(rows[0]!), tone: key },
          problems: {},
          onDraft: () => undefined,
          canSave: true,
          busy: false,
        },
        onEdit: () => undefined,
        onCancel: () => undefined,
        onSave: () => undefined,
        onDelete: () => undefined,
        onAdd: () => undefined,
        full: false,
        grip: undefined as never,
      };
      const d = draw(createElement(MilestonesPanel, { rows, editing: "m1", today: "2026-12-01", live }));
      expectPick(d, key);
      expect(d.tags).toEqual([
        { color: "sage", text: "12 月の締め" },
        { color: key, text: "12 月の締め" },
      ]);
    }
    // 選んでいなければ、保存されている色が選ばれて見え、色は送らない
    expectPick(draw(createElement(MilestonesPanel, { rows, editing: "m1", today: "2026-12-01" })), "sage");
    for (const from of COLOR_KEYS) {
      const base = milestoneDraftOf(shapeMilestones([mile(from)])[0]!);
      expect(milestonePatch(base, { ...base, name: "年末の締め" }, from)).toEqual({ name: "年末の締め" });
      for (const to of COLOR_KEYS)
        expect(milestonePatch(base, { ...base, tone: to }, from), `${from} → ${to}`).toEqual(
          from === to ? {} : { color_key: to },
        );
    }

    // 選択肢：1 つの選択肢の色の選び（名前が空のうちは色の名前のタグ）
    for (const key of COLOR_KEYS) {
      const el = (name: string) =>
        createElement(OptionColorPick, { name: "opt_1", option: { name, color_key: key }, onChange: () => undefined });
      expectPick(draw(el("保守")), key);
      expect(draw(el("保守")).tags).toEqual([{ color: key, text: "保守" }]);
      expect(draw(el("")).tags).toEqual([{ color: key, text: COLOR_NAMES[key] }]);
    }
    // 送る体：色を選び直した選択肢にだけ color_key が付く。名前だけの直し・並べ替えでは付かない（口が今の色を保つ）
    const base = field([
      { id: "o1", name: "保守", color_key: "blue", position: 1 },
      { id: "o2", name: "受託", color_key: "gray", position: 2 },
    ]);
    const draft = fieldDraftOf(base, ["k1"]);
    const [a, b] = draft.options as [(typeof draft.options)[number], (typeof draft.options)[number]];
    const send = (options: typeof draft.options) => fieldPatch(base, { ...draft, options }, ["k1"]);
    expect(send([a, b])).toEqual({});
    expect(send([{ ...a, name: "保守契約" }, b])).toEqual({
      options: [
        { id: "o1", name: "保守契約" },
        { id: "o2", name: "受託" },
      ],
    });
    expect(send([b, a])).toEqual({
      options: [
        { id: "o2", name: "受託" },
        { id: "o1", name: "保守" },
      ],
    });
    expect(send([{ ...a, color_key: "pink" }, b])).toEqual({
      options: [
        { id: "o1", name: "保守", color_key: "pink" },
        { id: "o2", name: "受託" },
      ],
    });
    expect(send([a, b, { name: "新しい", color_key: "red" }, { name: "色なし" }]).options?.slice(2)).toEqual([
      { name: "新しい", color_key: "red" },
      { name: "色なし" },
    ]);
    // 保存されている色が無い選択肢は灰に見えるが、灰を選んだら送る（見た目が同じだからと落とさない）
    const none = field([{ id: "o1", name: "保守", position: 1 }]);
    const nd = fieldDraftOf(none, ["k1"]);
    expect(fieldPatch(none, { ...nd, options: [{ ...nd.options[0]!, color_key: "gray" }] }, ["k1"])).toEqual({
      options: [{ id: "o1", name: "保守", color_key: "gray" }],
    });
    const added = fieldCreateBody(
      { ...newFieldDraft(["k1"]), type: "select", options: [{ name: "甲", color_key: "teal" }, { name: "乙" }] },
      ["k1"],
    );
    expect(added.options).toEqual([{ name: "甲", color_key: "teal" }, { name: "乙" }]);
  });

  it("K1626-UT-001 追加項目の値：一覧の列は、種別の口の答えの選択肢の色を持って出る（無ければ灰）", () => {
    const [def] = fieldsOfKinds([
      {
        fields: [
          {
            id: "C0000000-0000-4000-8000-000000000001",
            name: "契約の形",
            field_type: "multi_select",
            options: [
              { id: "c1000000-0000-4000-8000-000000000001", name: "保守", color_key: "pink", position: 1 },
              { id: "c1000000-0000-4000-8000-000000000002", name: "受託", position: 2 },
            ],
          },
        ],
      },
    ]);
    const value = [1, 2, 9].map((n) => `c1000000-0000-4000-8000-00000000000${n}`);
    const got = customOptionsOf(def!, value);
    expect(got.map((o) => [o.name, colorOf(o)])).toEqual([
      ["保守", "pink"],
      ["受託", "gray"],
      ["（見つからない選択肢）", "gray"],
    ]);
    expect(draw(createElement(CustomFieldCell, { field: def!, value })).tags).toEqual([
      { color: "pink", text: "保守" },
      { color: "gray", text: "受託" },
      { color: "gray", text: "（見つからない選択肢）" },
    ]);
  });
});

describe("K-1626 グループの印", () => {
  it("K1626-UT-002 色は口の color_key（無ければ gray）・名前や頭文字や並びの順から決めない", () => {
    // メンバーの画面・ナレッジの木：並びの順を入れ替えても、色はグループについて回る
    const g = (id: string, color_key: string | null) => ({ id, name: `${id} 組`, code: "RED", color_key, members: [] });
    const answer = (groups: ReturnType<typeof g>[]) =>
      ({ groups, invitations: [], alerts: [], count: 0 }) as unknown as Parameters<typeof toGroups>[0];
    const three = [g("a", "violet"), g("b", null), g("c", "no-such-color")];
    const tones = (gs: ReturnType<typeof g>[]) => toGroups(answer(gs)).map((x) => [x.id, x.tone]);
    expect(tones(three)).toEqual([
      ["a", "violet"],
      ["b", "gray"],
      ["c", "gray"],
    ]);
    expect(tones([...three].reverse())).toEqual([
      ["c", "gray"],
      ["b", "gray"],
      ["a", "violet"],
    ]);
    const tree = shapeTree(
      {
        company_name: "会社",
        company_nodes: [],
        groups: three.map((x) => ({ ...x, shared: false, nodes: [] })),
        my_nodes: [],
        can_write: { company: false, group_ids: [], me: true },
        admin_counts: null,
        truncated: false,
      },
      new Set(),
    );
    expect(tree.groups.map((x) => x.tone)).toEqual(["violet", "gray", "gray"]);

    // 保存した見方の並びの印・部品そのもの
    for (const key of COLOR_KEYS) {
      const html = renderToString(
        createElement(SavedViewNav, {
          group: { code: "RED", name: "赤い営業", tone: colorOf(group(key)) },
          views: [],
        }),
      );
      expect(html, key).toMatch(
        new RegExp(`<span class="k-color-mark k-f7-saved-nav-mark" data-color="${key}" aria-hidden="true">RED</span>`),
      );
    }
    const mark = renderToString(createElement(GroupMark, { color: colorOf(group(null)), className: "x" }, "RED"));
    expect(mark).toContain('data-color="gray"');
  });

  it("K1626-UT-002 グループを直す：保存されている色とそのまま比べる。色を選んでいない（null）グループの名前だけの直しで、色を送らない", () => {
    const row = (color: string | null) => scopesOf([{ id: "g1", name: "営業", color, managers: [] }])[0]!;
    expect(row(null).color).toBeNull();
    expect(row("violet").color).toBe("violet");
    const same = { name: "営業", manager: "" };
    expect(diffScope(row(null), { ...same, name: "営業部" })).toEqual({ name: "営業部" });
    expect(diffScope(row(null), same)).toBeNull();
    // 見た目が同じ灰でも、選んだら送る
    expect(diffScope(row(null), { ...same, tone: "gray" })).toEqual({ color: "gray" });
    for (const from of COLOR_KEYS)
      for (const to of COLOR_KEYS)
        expect(diffScope(row(from), { ...same, tone: to }), `${from} → ${to}`).toEqual(
          from === to ? null : { color: to },
        );
  });

  it("K1626-UT-002 画面のファイルに、グループの色を並びの番号や名前から決める表が残っていない", () => {
    for (const p of [
      "apps/web/features/F4/create-ticket/ticket-shell.tsx",
      "apps/web/features/F10/invite/use-members.ts",
      "apps/web/features/F10/members/members-shape.ts",
      "apps/web/features/F10/members/use-scopes.ts",
      "apps/web/features/F10/members/group-dialogs.tsx",
      "apps/web/features/F9/knowledge/shape.ts",
      "apps/web/features/F9/members/shape.ts",
      "apps/api/src/features/F9/knowledge/tree.ts",
    ]) {
      const code = noNotes(read(p));
      expect(code, p).not.toMatch(/\bTONES\b|\bSWATCHES\b|\btoneOf\b|\bscopeTone\b/);
      const keys = COLOR_KEYS.filter((k) => code.includes(`"${k}"`));
      expect(keys.length, `${p}：${keys.join("・")}`).toBeLessThan(3);
    }
  });
});

describe("K-1626 止める検査", () => {
  it("K1626-UT-003 color-gate.json の名簿の行が 0（全部の規則の pending が空）・検査が緑", () => {
    const cfg = loadConfig();
    expect(cfg.rules.flatMap((r) => r.pending.map((p) => `${r.id} ${p.ticket} ${p.path}`))).toEqual([]);
    expect(checkColors(cfg, readFiles(REPO_ROOT, cfg)).bad).toEqual([]);
  });
});
