// K-1624「カレンダー・概要・ガントの棒の色を、状態の色の鍵（colorOf）に」の単体の試験（ブラウザなし・口なし）。
//   行 ID（K1624-UT-…）は 11_tickets/K-1624.md の表と 1 対 1。
//   色は口の color_key だけで決まる（名前・key を見ない・無ければ gray）。完了・期限切れは印と読み上げの字を持つ。
//   コントラストの測り方は K-1620 の試験（apps/api/test/k1620-color-keys.test.ts の K1620-UT-007 ほか）と同じ：正本の値を読み、WCAG の比で測る
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLOR_KEYS } from "@kaname/contracts";
import type { ITask } from "@svar-ui/react-gantt";
import { calItem, dayItem } from "../features/F7/calendar/calendar-view";
import { CalendarCell } from "../features/F7/calendar/calendar-grid";
import { DayRow } from "../features/F7/calendar/day-dialog";
import { buildMonthCells } from "../features/F7/calendar/month";
import { GanttBar } from "../features/F7/gantt/gantt-bar";
import { toTasks } from "../features/F7/gantt/gantt-chart";
import type { GanttItem } from "../features/F7/gantt/gantt-read";
import { rowsOf } from "../features/F7/gantt/gantt-view";
import type { ListItem } from "../features/F4/ticket-list/use-ticket-list";
import { milestoneRowsOf, overviewOf, statusOf } from "../features/F7/overview/overview-data";
import { MilestoneList, StatusBar } from "../features/F7/overview/panels";
import { REPO_ROOT, checkColors, loadConfig, readFiles } from "./_lib/color-gate";

const read = (p: string): string => readFileSync(join(REPO_ROOT, p), "utf8");
const noNotes = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** 描いた物の色の鍵を順に */
const colorsOf = (html: string): string[] => [...html.matchAll(/data-color="([^"]+)"/g)].map((m) => m[1]!);
/** CSS の、その選び方 1 つの規則の中身 */
function ruleOf(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} の規則が在る`).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}

interface StageRef {
  id: string;
  key: string | null;
  name: string;
  color_key?: string | null;
}
const row = (id: string, stage: StageRef | null, o: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  number: `EG-${id}`,
  title: `題 ${id}`,
  assignee: { id: "u1", display_name: "鈴木" },
  stage,
  start_on: "2026-11-02",
  due_on: "2026-11-05",
  overdue: false,
  parent_ticket_id: null,
  ...o,
});
const barHtml = (task: ITask | undefined): string => {
  expect(task, "棒が在る").toBeDefined();
  return renderToString(createElement(GanttBar, { data: task! } as Parameters<typeof GanttBar>[0]));
};
/** 口の答えの形（木と範囲つき・K-1678）にそろえる */
const items = (rows: Record<string, unknown>[]): GanttItem[] =>
  rows.map((r) => {
    const parent = (r["parent_ticket_id"] as string | null) ?? null;
    const kids = rows.filter((x) => x["parent_ticket_id"] === r["id"]).length;
    return {
      ...r,
      id: String(r["id"]),
      tree: { depth: parent ? 1 : 0, parent_id: parent, child_count: kids, context: false },
      span: { start: String(r["start_on"]), end: String(r["due_on"]) },
    };
  });
const barOf = (rows: Record<string, unknown>[], id: string): string =>
  barHtml(toTasks(rowsOf(items(rows))).find((t) => t["number"] === `EG-${id}`));

describe("K-1624 ガント", () => {
  it("K1624-UT-001 棒の色の鍵は状態の color_key（同じ名前・同じ key でも color_key の色・前の名前 danger は red）。無い・16 の外は gray", () => {
    const stage = (color_key?: string | null): StageRef => ({
      id: "s",
      key: "doing",
      name: "作業中",
      ...(color_key === undefined ? {} : { color_key }),
    });
    for (const [given, want] of [
      ["pink", "pink"],
      ["teal-light", "teal-light"],
      ["danger", "red"],
      ["neutral", "gray"],
      [null, "gray"],
      [undefined, "gray"],
      ["no-such-color", "gray"],
    ] as const) {
      const rows = [row("1", stage(given))];
      expect(rowsOf(items(rows))[0]!.color, String(given)).toBe(want);
      expect(colorsOf(barOf(rows, "1")), String(given)).toEqual([want]);
    }
    // 状態の無い行も落ちない
    expect(colorsOf(barOf([row("1", null)], "1"))).toEqual(["gray"]);
  });

  it("K1624-UT-002 棒の形：完了は淡い地＋線＋チェック・期限切れは外側の輪＋炎・親の帯は親の状態の色（子の色でない）", () => {
    const done = barOf([row("1", { id: "d", key: "done", name: "済み", color_key: "violet" })], "1");
    expect(done).toContain('data-done="true"');
    expect(done).toContain('aria-label="完了"');
    expect(done).toContain("<svg");
    // 完了は色でなく終わりの状態（key）で決める：緑を選んだだけの作業中は完了の形にしない
    const green = barOf([row("1", { id: "g", key: "doing", name: "作業中", color_key: "green" })], "1");
    expect(green).not.toContain("data-done");
    expect(green).not.toContain('aria-label="完了"');

    const late = barOf([row("1", { id: "s", key: "todo", name: "未着手", color_key: "blue" }, { overdue: true })], "1");
    expect(late).toContain('data-late="true"');
    expect(late).toContain('aria-label="期限切れ"');
    expect(colorsOf(late)).toEqual(["blue"]);

    const family = [
      row("1", { id: "p", key: "doing", name: "作業中", color_key: "indigo" }),
      row("2", { id: "c", key: "checking", name: "確認中", color_key: "pink" }, { parent_ticket_id: "1" }),
    ];
    const parent = barOf(family, "1");
    expect(parent).toContain('data-kind="parent"');
    expect(colorsOf(parent)).toEqual(["indigo"]);
    expect(colorsOf(barOf(family, "2"))).toEqual(["pink"]);

    const css = noNotes(read("apps/web/features/F7/gantt/gantt.css"));
    const base = ruleOf(css, "\n.k-f7-gantt-bar");
    expect(base).toMatch(/background:\s*var\(--k-tag-solid\)/);
    expect(base).toMatch(/color:\s*var\(--k-on-palette-solid\)/);
    const doneCss = ruleOf(css, "\n.k-f7-gantt-bar[data-done]");
    expect(doneCss).toMatch(/background:\s*var\(--k-tag-soft\)/);
    expect(doneCss).toMatch(/color:\s*var\(--k-tag-ink\)/);
    expect(doneCss).toMatch(/box-shadow:\s*inset[^;]*var\(--k-tag-solid\)/);
    expect(doneCss).not.toMatch(/opacity/);
    const lateCss = ruleOf(css, "\n.k-f7-gantt-bar[data-late]");
    expect(lateCss).toMatch(/outline:[^;]*var\(--k-error\)/);
    expect(lateCss).toMatch(/outline-offset:/);
  });
});

describe("K-1624 カレンダー", () => {
  const item: ListItem = {
    id: "t1",
    number: "EG-1",
    title: "更新の見積",
    kind: { id: "k", name: "請求", color_key: "brown" },
    stage: { id: "s", name: "確認中", key: "checking", color_key: "pink" },
    assignee: { id: "u1", display_name: "鈴木" },
    delegated_to_clone: false,
    due_on: "2026-11-05",
    overdue: true,
    updated_at: "2026-11-01T00:00:00Z",
  };
  it("K1624-UT-003 予定の印は種別の色で日の小窓の種別と同じ鍵・小窓の状態は状態の color_key。月の組み立て（month.ts）は色の表を持たない", () => {
    const cells = buildMonthCells({
      year: 2026,
      month: 11,
      today: new Date(2026, 10, 2),
      byDay: { 5: [calItem(item)] },
    });
    const cell = cells.find((c) => c.items.length > 0)!;
    const grid = renderToString(createElement(CalendarCell, { cell }));
    expect(colorsOf(grid)).toEqual(["brown"]);
    // 期限切れは印と読み上げの字でも分かる
    expect(grid).toContain('aria-label="期限切れ"');
    const day = renderToString(createElement(DayRow, { item: dayItem(item) }));
    expect(colorsOf(day)).toEqual(["brown", "pink"]);
    expect(day).toContain("確認中");
    // color_key が無ければ gray（既定の名前から色を決めない）
    const plain = { ...item, kind: { id: "k", name: "タスク" }, stage: { id: "s", name: "完了", key: "done" } };
    expect(colorsOf(renderToString(createElement(DayRow, { item: dayItem(plain) })))).toEqual(["gray", "gray"]);

    const month = noNotes(read("apps/web/features/F7/calendar/month.ts"));
    for (const key of COLOR_KEYS) expect(month, key).not.toContain(`"${key}"`);
    expect(month).not.toMatch(/Tone\b/);
  });
});

describe("K-1624 概要", () => {
  it("K1624-UT-004 状態ごとの数（タグと内訳の棒）とマイルストーン（旗のタグと進み）の色が、口の答えの color_key と同じ。無ければ gray", () => {
    const o = overviewOf({
      by_stage: [
        { stage: { id: "a", key: "doing", name: "作業中", color_key: "pink" }, count: 2 },
        { stage: { id: "b", key: "done", name: "完了", color_key: "violet" }, count: 1 },
        { stage: { id: "c", key: null, name: "自作の段" }, count: 1 },
      ],
      milestones: [
        { milestone: { id: "m1", name: "締め", due_on: "2026-11-30", color_key: "sage" }, total: 2, done: 2 },
        { milestone: { id: "m2", name: "更新", due_on: "2026-12-30" }, total: 2, done: 1 },
      ],
      recent: [],
      total: 4,
    });
    const status = statusOf(o.stages, o.total);
    expect(status.counts.map((c) => c.color)).toEqual(["pink", "violet", "gray"]);
    // 内訳の棒 3 つ → 数のタグ 3 つ
    expect(colorsOf(renderToString(createElement(StatusBar, status)))).toEqual([
      "pink",
      "violet",
      "gray",
      "pink",
      "violet",
      "gray",
    ]);
    const items = milestoneRowsOf(o.milestones, "sc");
    expect(items.map((m) => m.color)).toEqual(["sage", "gray"]);
    // 1 件ごとに 名前の旗のタグ → 進み。全部完了でも選んだ色のまま（終わりは「MM/DD 終了」の字で伝える）
    const html = renderToString(createElement(MilestoneList, { items }));
    expect(colorsOf(html)).toEqual(["sage", "sage", "gray", "gray"]);
    expect(html).toContain("11/30 終了");
  });
});

// ---- コントラスト（K-1620 と同じ測り方：正本の明るい・暗いの値を読み、WCAG 2.x の相対輝度の比）
const FRONT = read("04_design/DESIGN-kaname.md").split(/^---$/m)[1] ?? "";
const DARK_AT = FRONT.search(/^dark:$/m);
const THEMES = [
  { name: "明るい", src: FRONT.slice(0, DARK_AT), indent: "" },
  { name: "暗い", src: FRONT.slice(DARK_AT), indent: "  " },
] as const;
const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function lum(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** 色のトークン 1 つの値 */
function tokenOf(src: string, name: string): string {
  const m = new RegExp(`^\\s*${name}: "(#[0-9A-Fa-f]{6})"`, "m").exec(src);
  if (!m) throw new Error(`色のトークン ${name} が無い`);
  return m[1]!;
}
/** 選べる色 1 つの 3 つの値 */
function paletteOf(src: string, indent: string, key: string): { solid: string; soft: string; ink: string } {
  const from = src.indexOf(`\n${indent}palette:\n`);
  const line = new RegExp(`^${indent}  ${key}: \\{(.*)\\}\\s*$`, "m").exec(src.slice(from))?.[1] ?? "";
  const get = (k: string): string => {
    const v = new RegExp(`\\b${k}: "(#[0-9A-Fa-f]{6})"`).exec(line)?.[1];
    if (!v) throw new Error(`${key} の ${k} が読めない`);
    return v;
  };
  return { solid: get("solid"), soft: get("soft"), ink: get("ink") };
}

describe("K-1624 コントラスト", () => {
  it("K1624-UT-005 棒の字／濃い色 4.5 以上・完了の字／淡い地 4.5 以上・期限切れの輪／カードの地 3 以上（16 色・明るい・暗い）", () => {
    for (const t of THEMES) {
      const onSolid = tokenOf(t.src, "on-palette-solid");
      expect(ratio(tokenOf(t.src, "error"), tokenOf(t.src, "card")), `${t.name} 輪`).toBeGreaterThanOrEqual(3);
      for (const key of COLOR_KEYS) {
        const p = paletteOf(t.src, t.indent, key);
        expect(ratio(onSolid, p.solid), `${t.name} ${key} 棒の字`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(p.ink, p.soft), `${t.name} ${key} 完了の字`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("K-1624 止める検査", () => {
  it("K1624-UT-006 color-gate.json の pending にこのチケットの行が 0・検査が緑・data-color と --k-tag-* を読むガントのファイルは gantt-bar.tsx と gantt.css だけ", () => {
    const cfg = loadConfig();
    const mine = cfg.rules.flatMap((r) =>
      r.pending.filter((p) => p.ticket === "K-1624").map((p) => `${r.id} ${p.path}`),
    );
    expect(mine).toEqual([]);
    const files = readFiles(REPO_ROOT, cfg);
    expect(checkColors(cfg, files).bad).toEqual([]);
    const F7 = /^apps\/web\/features\/F7\/(?:gantt|calendar|overview)\//;
    const hits = [...files]
      .filter(([path, text]) => F7.test(path) && /\bdata-color\b|--k-tag-(?:solid|soft|ink)\b/.test(noNotes(text)))
      .map(([path]) => path)
      .sort();
    expect(hits).toEqual(["apps/web/features/F7/gantt/gantt-bar.tsx", "apps/web/features/F7/gantt/gantt.css"]);
  });
});
