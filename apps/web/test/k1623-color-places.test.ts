// K-1623「一覧・詳細・選ぶ欄・探す帯・Claude のカードの状態／種別／優先度を、色のタグ ColorTag と colorOf に替える」の単体の試験。
//   テストの名前の頭の行 ID（K1623-UT-…）は 11_tickets/K-1623.md の表の行に 1 対 1 で結ぶ。
//   見ること：色は口の color_key だけで決まる（名前・key を替えても変わらない）・どの場所も同じ鍵で出る・前の表と前のクラスが残っていない。
//   優先度は一覧の表に列が無い（口 listTickets も返さない）ので、一覧の画面で優先度の色が出る所＝検索条件の帯の選ぶ欄で見る
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLOR_KEYS } from "@kaname/contracts";
import { Face, type Look } from "@/components/k/chip";
import { KSelect } from "@/components/k/kselect";
import { KindPill, StagePill } from "@/features/F4/create-ticket/detail-head";
import { toChildRows, toLinkRows, type ApiLink } from "@/features/F4/links/link-search";
import { FilterBar, type FilterChoices, type FilterValue } from "@/features/F4/ticket-list/filter-bar";
import { cellOf } from "@/features/F4/ticket-list/list-table";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { hitViewOf } from "@/features/F7/search/search-hit-view";
import {
  CALENDAR_KEY,
  CREATE_MILESTONES_KEY,
  GANTT_KEY,
  LIST_KINDS_KEY,
  LIST_STAGES_KEY,
  MILESTONES_KEY,
  PRIORITIES_KEY,
  SEARCH_KEY,
  SETTINGS_FIELDS_KEY,
  SETTINGS_KINDS_KEY,
  SETTINGS_STAGES_KEY,
  TICKET_KINDS_KEY,
  rereadMaster,
  rereadTemplateMasters,
} from "@/lib/api/master-keys";
import { readList } from "../../mcp-ui/cards/list/model";
import { shapeTicket } from "../../mcp-ui/cards/ticket/ticket-shape";
import { REPO_ROOT, checkColors, hitsOf, loadConfig, readFiles } from "./_lib/color-gate";

const html = (node: ReactNode): string => renderToString(createElement("div", null, node));
/** 描いた字の中の色のタグ（色の鍵と字）を並びのまま */
const tagsOf = (s: string): { color: string; name: string }[] =>
  [...s.matchAll(/class="k-color-tag" data-color="([^"]+)"[\s\S]*?class="k-color-tag-text">([^<]*)</g)].map((m) => ({
    color: m[1]!,
    name: m[2]!,
  }));

const row = (o: Partial<ListItem> = {}): ListItem => ({
  id: "t1",
  number: "EG-101",
  title: "請求書を送る",
  kind: { id: "k1", name: "請求", color_key: "brown" },
  stage: { id: "s1", name: "確認中", key: "checking", color_key: "pink" },
  assignee: null,
  delegated_to_clone: false,
  due_on: null,
  overdue: false,
  updated_at: "2026-11-15T00:00:00Z",
  ...o,
});
const cell = (key: "kind" | "stage", r: ListItem) => tagsOf(html(cellOf(key, r).body));

const VALUE: FilterValue = {
  stage: "すべて",
  kinds: [],
  priorities: [],
  milestone: null,
  assignees: [],
  delegated: null,
  q: "",
};
const CHOICES: FilterChoices = {
  me: { id: "m1", name: "高本" },
  people: [],
  stages: [
    { id: "s2", name: "作業中", color_key: "indigo" },
    { id: "s1", name: "確認中", color_key: "pink" },
    { id: "s9", name: "社内レビュー", color_key: "violet" },
    { id: "s8", name: "完了", color_key: "green" },
  ],
  kinds: [{ id: "k1", name: "請求", color_key: "brown" }],
  priorities: [{ key: "high", name: "高", color_key: "coral", dir: "up" }],
  milestones: [],
};
const bar = (choices: Partial<FilterChoices> = {}, value: Partial<FilterValue> = {}): string =>
  html(
    createElement(FilterBar, {
      where: "一覧",
      value: { ...VALUE, ...value },
      choices: { ...CHOICES, ...choices },
    }),
  );
/** 帯の状態の札（ボタンの字）と、その中の色 */
const chipsOf = (s: string): { name: string; color: string | null }[] =>
  [...s.matchAll(/<button[^>]*class="k-filter-stage"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({
    // 札の中の字だけ（タグの外にある字をつなぐ）
    name: [...`>${m[1]!}<`.matchAll(/>([^<]*)</g)].map((x) => x[1]!).join(""),
    color: tagsOf(m[1]!)[0]?.color ?? null,
  }));

const link = (stage: ApiLink["other"]["stage"]): ApiLink => ({
  id: "l1",
  kind: "related",
  side: null,
  other: { id: "t2", number: "EG-102", title: "相手", stage, scope: null, visible: true },
  can_remove: false,
});

describe("K-1623 どの場所の色も口の color_key だけで決まる", () => {
  it("K1623-UT-001 一覧の行（種別・状態）と帯の優先度：色は口の color_key と同じ。名前・key を替えても色は変わらず、color_key を替えると変わる", () => {
    expect(cell("kind", row())).toEqual([{ color: "brown", name: "請求" }]);
    expect(cell("stage", row())).toEqual([{ color: "pink", name: "確認中" }]);
    // 名前と key だけを替える：色はそのまま
    const renamed = row({
      kind: { id: "k1", name: "QA", color_key: "brown" },
      stage: { id: "s1", name: "完了", key: "done", color_key: "pink" },
    });
    expect(cell("kind", renamed)).toEqual([{ color: "brown", name: "QA" }]);
    expect(cell("stage", renamed)).toEqual([{ color: "pink", name: "完了" }]);
    // color_key だけを替える：16 の鍵のどれでもその色
    for (const color_key of COLOR_KEYS) {
      expect(cell("kind", row({ kind: { id: "k1", name: "請求", color_key } }))[0]?.color).toBe(color_key);
      expect(cell("stage", row({ stage: { id: "s1", name: "確認中", key: "checking", color_key } }))[0]?.color).toBe(
        color_key,
      );
    }
    const prio = (key: string, color_key: string) =>
      tagsOf(bar({ priorities: [{ key, name: "高", color_key, dir: "up" }] }, { priorities: [key] })).find(
        (t) => t.name === "高",
      )?.color;
    expect(prio("high", "coral")).toBe("coral");
    expect(prio("low", "coral"), "key を替えても同じ").toBe("coral");
    expect(prio("high", "plum")).toBe("plum");
  });

  it("K1623-UT-002 color_key が無い・null・16 の外は gray、前の名前 danger・neutral は red・gray で出る（どの場所も落ちない）", () => {
    const cases: [string | null | undefined, string][] = [
      [undefined, "gray"],
      [null, "gray"],
      ["#6B5B99", "gray"],
      ["crimson", "gray"],
      ["danger", "red"],
      ["neutral", "gray"],
    ];
    for (const [color_key, want] of cases) {
      const ref = color_key === undefined ? {} : { color_key };
      const why = String(color_key);
      expect(cell("kind", row({ kind: { id: "k", name: "QA", ...ref } }))[0]?.color, why).toBe(want);
      expect(cell("stage", row({ stage: { id: "s", name: "完了", key: "done", ...ref } }))[0]?.color, why).toBe(want);
      expect(tagsOf(html(createElement(StagePill, { stage: { name: "完了", key: "done", ...ref } })))[0], why).toEqual({
        color: want,
        name: "完了",
      });
      expect(tagsOf(html(createElement(KindPill, { kind: { name: "QA", ...ref } })))[0]?.color, why).toBe(want);
      expect(toLinkRows([link({ key: "done", name: "完了", ...ref })])[0]?.color, why).toBe(want);
      expect(
        toChildRows([{ id: "c", number: "1", title: "子", stage: { key: "done", name: "完了", ...ref } }])[0]?.color,
        why,
      ).toBe(want);
      const hit = { kind: "ticket" as const, id: "t", title: "題", snippet: "EG-1・完了", url: "/tickets/t" };
      expect(hitViewOf({ ...hit, ...ref }).tag, why).toEqual({ label: "完了", color: want });
    }
    expect(cell("kind", row({ kind: null }))).toEqual([]);
    expect(cell("stage", row({ stage: null }))).toEqual([]);
  });

  it("K1623-UT-003 選ぶ欄の顔：見え方（ColorLook）は color が要る（型）。選んだ値と選ぶ欄の行（inPick）が同じ色・同じ形", () => {
    // @ts-expect-error color の無い状態の見え方は型で通らない
    const stage: Look = { kind: "stage", name: "確認中" };
    // @ts-expect-error color の無い種別の見え方は型で通らない
    const kind: Look = { kind: "kind", name: "請求" };
    expect([stage.name, kind.name]).toEqual(["確認中", "請求"]);
    const looks: Look[] = [
      { kind: "stage", name: "確認中", color: "pink" },
      { kind: "kind", name: "請求", color: "brown" },
      { kind: "priority", name: "高", color: "coral", dir: "up" },
      { kind: "milestone", name: "公開", color: "indigo" },
    ];
    for (const look of looks) {
      const shown = html(createElement(Face, { look }));
      const inRow = html(createElement(Face, { look, inPick: true }));
      expect(inRow, look.kind).toBe(shown);
      const picked = html(
        createElement(KSelect, {
          label: "欄",
          name: "x",
          value: "v",
          options: [{ value: "v", label: look.name, look }],
        }),
      );
      expect(tagsOf(picked), look.kind).toEqual(tagsOf(shown));
      expect(tagsOf(shown), look.kind).toEqual([{ color: "color" in look ? look.color : "", name: look.name }]);
    }
  });

  it("K1623-UT-004 探す帯の状態の札：状態のマスタの並びと色で並ぶ（すべて → マスタ → 完了以外）。マスタに無い状態（渡し中・実行中）は出ない", () => {
    expect(chipsOf(bar())).toEqual([
      { name: "すべて", color: null },
      { name: "作業中", color: "indigo" },
      { name: "確認中", color: "pink" },
      { name: "社内レビュー", color: "violet" },
      { name: "完了", color: "green" },
      { name: "完了以外", color: null },
    ]);
    // 並びを替え・名前だけを替えたマスタ：その並びと、同じ色
    const other = [
      { id: "s8", name: "おわり", color_key: "green" },
      { id: "s2", name: "作業中", color_key: "red" },
    ];
    expect(chipsOf(bar({ stages: other })).slice(1, -1)).toEqual([
      { name: "おわり", color: "green" },
      { name: "作業中", color: "red" },
    ]);
    // マスタを読む前・読めないとき：色の札は出さず「すべて」「完了以外」だけ
    expect(chipsOf(bar({ stages: [] })).map((c) => c.name)).toEqual(["すべて", "完了以外"]);
  });

  it("K1623-UT-005 Claude のカード：一覧のカードと 1 枚のカードの状態が同じ鍵で出る（名前・key を見ない）・cards.generated.ts が作り直してある", () => {
    const NOW = new Date("2026-11-02T03:00:00Z");
    for (const [color_key, want] of [
      ["pink", "pink"],
      ["danger", "red"],
      [undefined, "gray"],
    ] as const) {
      const stage = { id: "s1", key: "done", name: "完了", ...(color_key ? { color_key } : {}) };
      const list = readList(
        { structuredContent: { data: [{ id: "t1", number: "EG-1", title: "題", stage }] }, content: [] },
        {},
        NOW,
      );
      expect(list.kind === "rows" ? list.rows[0]?.color : null, String(color_key)).toBe(want);
      const one = shapeTicket({ ticket: { id: "t1", number: "EG-1", title: "題" }, stage }, NOW);
      expect(one?.stageColor, String(color_key)).toBe(want);
    }
    // 生成物が古いと 1 で終わる（execFileSync が投げる）
    execFileSync(process.execPath, [join(REPO_ROOT, "apps/mcp-ui/build/build.mjs"), "--check"], { stdio: "pipe" });
  });

  it("K1623-UT-006 止める検査：名簿に K-1623 の行が 1 つも無く、検査は緑。替えたファイルに前の表・前のクラス・前の見え方が無い", () => {
    const cfg = loadConfig();
    const files = readFiles(REPO_ROOT, cfg);
    for (const r of cfg.rules)
      expect(
        r.pending.filter((p) => p.ticket === "K-1623").map((p) => p.path),
        r.id,
      ).toEqual([]);
    expect(checkColors(cfg, files).bad).toEqual([]);
    const mine = [
      "apps/mcp-ui/cards/list/model.ts",
      "apps/mcp-ui/cards/ticket/ticket-card.tsx",
      "apps/web/features/F11/portal/work.tsx",
      "apps/web/features/F11/share/frame.tsx",
      "apps/web/features/F4/create-ticket/detail-head.tsx",
      "apps/web/features/F4/create-ticket/detail-props.tsx",
      "apps/web/features/F4/create-ticket/ticket-detail.css",
      "apps/web/features/F4/links/link-search.ts",
      "apps/web/features/F4/links/views.tsx",
      "apps/web/features/F4/ticket-list/filter-bar.tsx",
      "apps/web/features/F4/ticket-list/list-table.tsx",
      "apps/web/features/F4/ticket-list/ticket-list.css",
      "apps/web/features/F6/progress/progress.css",
      "apps/web/features/F6/progress/slot.tsx",
      "apps/web/features/F6/progress/views.tsx",
      "apps/web/features/F6/thread/thread.css",
      "apps/web/features/F7/search/search-hit-view.ts",
    ];
    for (const p of mine) {
      const src = files.get(p);
      expect(src, `${p} を読んでいる`).toBeDefined();
      for (const r of cfg.rules) expect(hitsOf(r, p, src!), `${r.id} ${p}`).toEqual([]);
    }
  });

  it("K1623-UT-007 設定で書いた後の読み直し：書いたマスタを覚えている読み（設定・帯・詳細・作る面・行を持つ見え方）が全部古い印になり、ほかのマスタと人・本人の読みは触らない。鍵の字は lib/api/master-keys.ts だけ・設定の書く口は rereadMaster だけを使う", async () => {
    const ROWS = [
      [...GANTT_KEY, "bars", "s1"],
      [...CALENDAR_KEY, "month", "s1"],
      [...SEARCH_KEY, "請求"],
    ];
    const ALL: QueryKey[] = [
      SETTINGS_STAGES_KEY,
      SETTINGS_KINDS_KEY,
      SETTINGS_FIELDS_KEY,
      PRIORITIES_KEY,
      MILESTONES_KEY,
      LIST_STAGES_KEY,
      LIST_KINDS_KEY,
      TICKET_KINDS_KEY,
      CREATE_MILESTONES_KEY,
      ...ROWS,
      ["list-names", "members"],
      ["me"],
    ];
    const staleAfter = async (write: (qc: QueryClient) => Promise<void>): Promise<string[]> => {
      const qc = new QueryClient();
      for (const k of ALL) qc.setQueryData(k, []);
      await write(qc);
      const out = ALL.filter((k) => qc.getQueryState(k)?.isInvalidated).map((k) => k.join("/"));
      qc.clear();
      return out.sort();
    };
    const names = (...ks: QueryKey[]) => ks.map((k) => k.join("/")).sort();
    const kinds = [LIST_KINDS_KEY, TICKET_KINDS_KEY];
    expect(await staleAfter((qc) => rereadMaster(qc, SETTINGS_STAGES_KEY)), "状態").toEqual(
      names(SETTINGS_STAGES_KEY, LIST_STAGES_KEY, ...ROWS),
    );
    expect(await staleAfter((qc) => rereadMaster(qc, SETTINGS_KINDS_KEY)), "種別").toEqual(
      names(SETTINGS_KINDS_KEY, ...kinds, ...ROWS),
    );
    expect(await staleAfter((qc) => rereadMaster(qc, SETTINGS_FIELDS_KEY)), "追加項目").toEqual(
      names(SETTINGS_FIELDS_KEY, ...kinds),
    );
    expect(await staleAfter((qc) => rereadMaster(qc, PRIORITIES_KEY)), "優先度").toEqual(
      names(PRIORITIES_KEY, ...ROWS),
    );
    expect(await staleAfter((qc) => rereadMaster(qc, MILESTONES_KEY)), "マイルストーン").toEqual(
      names(MILESTONES_KEY, CREATE_MILESTONES_KEY, ...ROWS),
    );
    expect(await staleAfter(rereadTemplateMasters), "ひな形の更新").toEqual(
      names(SETTINGS_STAGES_KEY, SETTINGS_KINDS_KEY, SETTINGS_FIELDS_KEY, LIST_STAGES_KEY, ...kinds, ...ROWS),
    );

    const web = join(REPO_ROOT, "apps/web");
    const sources = ["features", "components", "lib"].flatMap((d) =>
      readdirSync(join(web, d), { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => `${d}/${f.split("\\").join("/")}`),
    );
    const code = (f: string) => readFileSync(join(web, f), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    // 前が字や括弧の [ は、答えの欄の読み（d["milestones"]）で鍵ではない
    const LITERAL =
      /(?<![\w)\]])\[\s*("k70[789]"|"ticket_kinds"|"priorities"|"milestones"|"f7-(gantt|calendar|search)"|"list-names",\s*"(stages|kinds)"|"create",\s*"ticket_)/;
    expect(sources.filter((f) => LITERAL.test(code(f)))).toEqual(["lib/api/master-keys.ts"]);
    const settings = sources.filter((f) => /^features\/F9\/settings\/use-/.test(f));
    expect(settings.length).toBeGreaterThan(5);
    expect(settings.filter((f) => code(f).includes("invalidateQueries"))).toEqual([]);
  });

  it("K1623-UT-008 帯の状態の札：読む間は押せない空の札 7 つで場所を取る。読めないときは「状態を読めませんでした」と「もう一度読む」、状態の指定があれば押せない「指定あり」（押した形）。読めたら知らせも空の札も無い", () => {
    const stagesOf = (c: Partial<FilterChoices>) =>
      /<div class="k-filter-stages"[\s\S]*?<\/div>/.exec(bar(c, { stage: "" }))?.[0] ?? "";
    const waits = (s: string) => (s.match(/class="k-filter-stage-wait"/g) ?? []).length;

    const loading = stagesOf({ stages: [], stagesState: "loading", stageChosen: true });
    expect(waits(loading)).toBe(7);
    expect(chipsOf(loading).map((c) => c.name)).toEqual(["すべて", "完了以外"]);
    expect(loading).not.toContain("状態を読めませんでした");

    const failed = stagesOf({ stages: [], stagesState: "error", stageChosen: true });
    expect(waits(failed)).toBe(0);
    expect(chipsOf(failed).map((c) => c.name)).toEqual(["すべて", "指定あり", "完了以外"]);
    const chosen = /<button[^>]*>指定あり<\/button>/.exec(failed)?.[0] ?? "";
    expect(chosen).toMatch(/ disabled=""/);
    expect(chosen).toContain('aria-pressed="true"');
    expect(failed).toContain("状態を読めませんでした");
    expect(failed).toContain("もう一度読む");

    const free = stagesOf({ stages: [], stagesState: "error", stageChosen: false });
    expect(chipsOf(free).map((c) => c.name)).toEqual(["すべて", "完了以外"]);
    expect(free).toContain("状態を読めませんでした");

    const ok = stagesOf({ stagesState: "ok", stageChosen: true });
    expect(waits(ok)).toBe(0);
    expect(ok).not.toContain("指定あり");
    expect(ok).not.toContain("もう一度読む");
  });
});
