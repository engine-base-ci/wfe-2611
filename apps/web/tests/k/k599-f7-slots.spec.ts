// K-599「段 8 の差し込み口（外枠の鈴と探す欄・左のメニューの保存した条件・見え方のタブ・期限の印・数の札と絞りの札・詳細の期限と「…」・止まった帯の「自分で直す」）を、入れた時点では何も出さずに足す」の試験
//   （実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   差し込み口の名前と形（後ろの画面の葉 K-466・K-467・K-471・K-478〜K-482・K-484・K-486・K-590 が読む）：
//     features/F7/shell-slots.tsx  …… useNoticeSlot・NoticeSlot・useSearchSlot・SearchSlot・SavedViewSlot（外枠。Shell の props に渡す shellProps と、Shell の中に置く node）
//     features/F7/list-slots.tsx   …… OverviewSlot・CalendarSlot・GanttSlot・viewReady（見え方）・DueMarkSlot（表の期限セルの印）・NumberCardsSlot・MineChipsSlot（自分に関わるもの）
//     features/F7/detail-slots.tsx …… DueSlot（期限を変える）・MoreMenuSlot（「…」）・StoppedHandSlot（止まった帯の「自分で直す」）
//   3 つの入口は区画のファイル（features/F7/<区画>/…-slot.tsx）からの書き出しだけ。後ろの葉は自分の区画のファイルだけを直す。
//   どの差し込み口も、この葉では「中身（children＝今の要素）をそのまま返すか、何も出さない」。だから本番の外枠・一覧・詳細の見た目と操作は今のまま。
//   見え方のタブは viewReady（区画の READY）が true になるまで、今と同じ押せない形のまま。?view=overview|calendar|gantt は今は ?view=mine と同じ。
//   「今のまま」を確かめる行（UI）は、後ろの葉が区画を本物にしても崩れない形にした（鈴・探す欄・タブ・数の札を押せる形に変える葉が自分の試験で見る）：
//   見るのは「F7 の新しい口（知らせ・探す・保存した条件・概要・下見）を呼ばない」と「前からの物が残っている」だけ。
//   口は網の手前で差し替える（一覧は tests/k/list-mock.ts・詳細は前からの土台 tests/features/F5/approve-complete.harness.ts）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { mockApi, openTicket, ticketOf, withBand, type Band } from "../features/F5/approve-complete.harness";
import { items, mockList, open, rowsOf, views } from "./list-mock";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "../..");
const src = (rel: string) => readFileSync(join(WEB, rel), "utf8");
/** 宣言だけを見る（注を外す） */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** 書き出す名前（export function・export const・export { … } from のどれでも。区画のファイルからの書き出しに替わっても同じ名前を数える） */
const exportsOf = (s: string) => {
  const c = code(s);
  const direct = [...c.matchAll(/export\s+(?:function|const)\s+([A-Za-z]\w*)/g)].map((m) => m[1]!);
  const re = [...c.matchAll(/export\s*\{([^}]*)\}\s*from/g)].flatMap((m) =>
    m[1]!
      .split(",")
      .map((n) =>
        n
          .trim()
          .split(/\s+as\s+/)
          .pop()!
          .trim(),
      )
      .filter((n) => n && !n.startsWith("type ")),
  );
  return [...direct, ...re].sort();
};

const F7 = "features/F7";
const COLLECTORS: Record<string, readonly string[]> = {
  [`${F7}/shell-slots.tsx`]: ["NoticeSlot", "SavedViewSlot", "SearchSlot", "useNoticeSlot", "useSearchSlot"],
  [`${F7}/list-slots.tsx`]: [
    "CalendarSlot",
    "DueMarkSlot",
    "GanttSlot",
    "MineChipsSlot",
    "NumberCardsSlot",
    "OverviewSlot",
    "viewReady",
  ],
  [`${F7}/detail-slots.tsx`]: ["DueSlot", "MoreMenuSlot", "StoppedHandSlot"],
};
/** 区画のファイル（後ろの葉が自分のファイルだけを直す）。入口の書き出し元 */
const SECTIONS = [
  "notice/notice-slot",
  "search/search-slot",
  "saved/saved-view-slot",
  "overview/overview-slot",
  "calendar/calendar-slot",
  "gantt/gantt-slot",
  "due/due-mark-slot",
  "due/number-cards-slot",
  "due/mine-chips-slot",
  "due/due-slot",
  "delete/more-menu-slot",
  "stopped/stopped-hand-slot",
] as const;

// ---- ファイルを読む（ブラウザ不要） ----

test("K599-SL-001 差し込み口の入口 3 つ：shell-slots.tsx（5）・list-slots.tsx（7）・detail-slots.tsx（3）が、決めた名前をちょうど書き出す（export function でも export { … } from でもよい）。区画のファイルからの書き出しがある", () => {
  for (const [file, names] of Object.entries(COLLECTORS)) {
    const s = src(file);
    expect(exportsOf(s), file).toEqual([...names].sort());
    expect(s, `${file} が区画のファイルを読まない`).toMatch(/from "\.\/[a-z]+\/[a-z-]+-slot"/);
  }
});

test("K599-SL-002 区画のファイル 12 個が在り、3 つの入口のどれかがそのファイルを読む（読まれないファイルが無い）。区画のファイルは口を呼ぶ部品を直に import しない形にはまだ縛らない（後ろの葉が本物にする）", () => {
  const all = Object.keys(COLLECTORS)
    .map((f) => src(f))
    .join("\n");
  const bad: string[] = [];
  for (const s of SECTIONS) {
    try {
      readFileSync(join(WEB, F7, `${s}.tsx`), "utf8");
    } catch {
      bad.push(`${F7}/${s}.tsx が無い`);
      continue;
    }
    if (!all.includes(`from "./${s}"`)) bad.push(`入口が ${s} を読まない`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K599-SL-003 差し込み口は前からのファイルに入っている：ticket-shell.tsx（useNoticeSlot・useSearchSlot・NoticeSlot・SearchSlot・belowGroups に SavedViewSlot）・detail-panel.tsx（DueSlot）・detail-head.tsx（MoreMenuSlot）・delegate-band.tsx（StoppedHandSlot）・list-table.tsx（DueMarkSlot）・list-page.tsx（NumberCardsSlot・MineChipsSlot・OverviewSlot・CalendarSlot・GanttSlot）・list-views.tsx（viewReady）・use-ticket-list.ts（ListView に overview・calendar・gantt）", () => {
  const want: [string, string[]][] = [
    [
      "features/F4/create-ticket/ticket-shell.tsx",
      ["useNoticeSlot(", "useSearchSlot(", "<F7.NoticeSlot", "<F7.SearchSlot", "belowGroups={", "<F7.SavedViewSlot"],
    ],
    ["features/F4/create-ticket/detail-panel.tsx", ["<F7.DueSlot"]],
    ["features/F4/create-ticket/detail-head.tsx", ["<F7.MoreMenuSlot"]],
    ["features/F5/delegate/delegate-band.tsx", ["<F7.StoppedHandSlot"]],
    ["features/F4/ticket-list/list-table.tsx", ["<F7.DueMarkSlot"]],
    [
      "features/F4/ticket-list/list-page.tsx",
      ["<F7.NumberCardsSlot", "<F7.MineChipsSlot", "<F7.OverviewSlot", "<F7.CalendarSlot", "<F7.GanttSlot"],
    ],
    ["features/F4/ticket-list/list-views.tsx", ["viewReady("]],
  ];
  const bad: string[] = [];
  for (const [file, needles] of want) {
    const c = code(src(file));
    for (const n of needles) if (!c.includes(n)) bad.push(`${file} に ${n} が無い`);
  }
  const hook = code(src("features/F4/ticket-list/use-ticket-list.ts"));
  if (!/export type ListView = "mine" \| "all" \| "overview" \| "calendar" \| "gantt"/.test(hook))
    bad.push('use-ticket-list.ts の ListView が "mine" | "all" | "overview" | "calendar" | "gantt" でない');
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K599-SL-004 外枠 Shell は新しい任意の props を受ける（渡さなければ今と同じ）：belowGroups・bellExpanded・onSearchOpen・onSearchInput・onSearchClose・onSearchKeyDown・defaultSearching。「準備中」の字を新しく足さない", () => {
  const c = code(src("components/k/shell.tsx"));
  const bad: string[] = [];
  for (const p of [
    "belowGroups",
    "bellExpanded",
    "onSearchOpen",
    "onSearchInput",
    "onSearchClose",
    "onSearchKeyDown",
    "defaultSearching",
  ])
    if (!new RegExp(`\\b${p}\\?:`).test(c)) bad.push(`Shell の props に ${p}?: が無い`);
  if ((c.match(/準備中/g) ?? []).length > 5) bad.push("shell.tsx の「準備中」の字が増えた");
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K599-SL-005 入口に定義がある間は、口を呼ばず・状態を持たず・要素を描かない（中身 children をそのまま返すか null）。区画のファイルからの書き出しだけになったら見ない（区画の中身は各画面の葉の試験が見る）", () => {
  for (const file of Object.keys(COLLECTORS)) {
    const c = code(src(file));
    if (!/export\s+function\b/.test(c)) continue;
    expect(c, `${file} が口や状態を使う`).not.toMatch(/\bfetch\(|lib\/api|useQuery|useState|useEffect/);
    expect(c, `${file} が要素を描く`).not.toMatch(/<(div|span|section|aside|nav|button|a|p|tr|td)\b/);
  }
});

// ---- 本番の画面は今のまま（区画が本物になるまで） ----
//   区画のファイルは `export const READY = false` を持つ。本物にする葉が true にしたら、その区画の「今のまま」の確かめはやめて、READY が true であることだけを見る
//   （本物の動きは、その葉の試験が見る。後ろの葉が K-599 の試験を替えずに済む形）

/** 区画のファイルの READY が true か（本物になったか） */
const ready = (section: (typeof SECTIONS)[number]): boolean =>
  /export const READY\s*(?::\s*boolean\s*)?=\s*true\b/.test(src(`${F7}/${section}.tsx`));

/** 呼んではいけない F7 の口（区画が本物になるまで）。鈴・探す欄は開くまで呼ばないので、読み込みでは見ない */
function forbidden(): RegExp {
  const parts: string[] = [];
  if (!ready("saved/saved-view-slot")) parts.push("saved_views");
  if (!ready("overview/overview-slot")) parts.push("scopes\\/[^/]+\\/overview");
  if (!ready("delete/more-menu-slot")) parts.push("delete-preview", "restore");
  return new RegExp(`/api/v1/.*(${parts.join("|") || "$^"})`);
}
function watch(page: Page) {
  const hits: string[] = [];
  const re = forbidden();
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (re.test(u.pathname)) hits.push(`${r.method()} ${u.pathname}`);
  });
  return hits;
}

test("K599-SL-006 全部の区画のファイル（12 個）が `export const READY`（true か false）を持つ（この葉ではどれも false・本物にする葉が true にする）。viewReady は概要・カレンダー・ガントの READY を読む", () => {
  const bad: string[] = [];
  for (const s of SECTIONS) {
    const c = code(src(`${F7}/${s}.tsx`));
    if (!/export const READY\s*(?::\s*boolean\s*)?=\s*(true|false)\b/.test(c)) bad.push(`${s} に READY が無い`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
  const view = code(src(`${F7}/overview/overview-slot.tsx`));
  expect(view).toMatch(/export function viewReady\b/);
  for (const f of ["overview/overview-slot", "calendar/calendar-slot", "gantt/gantt-slot"])
    expect(view + code(src(`${F7}/${f}.tsx`)), f).toContain("READY");
});

const VIEWS = [
  ["概要", "overview", "overview/overview-slot"],
  ["カレンダー", "calendar", "calendar/calendar-slot"],
  ["ガント", "gantt", "gantt/gantt-slot"],
] as const;

test("K599-UI-001 自分に関わるもの（/tickets・幅 1440）は区画が本物になるまで今のまま：見え方のタブ 5 つ（概要・カレンダー・ガントは READY が false なら押せない形＝aria-disabled でリンクでない・true ならリンク）・今いるのは「自分に関わるもの」・数の札の組（4 つ）・絞りの札 5 つ（READY が false のとき）・鈴と探す欄が在る。F7 の新しい口を呼ばない", async ({
  page,
}) => {
  const hits = watch(page);
  await mockList(page, { list: () => ({ status: 200, body: { data: items(3), meta: { next_cursor: null } } }) });
  await open(page, "/tickets", 1440);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(views(page).locator(".k-list-view")).toHaveCount(5);
  for (const [name, , sec] of VIEWS) {
    const t = views(page).getByText(name, { exact: true });
    if (ready(sec)) {
      expect(await t.evaluate((e) => e.tagName), name).toBe("A");
      continue;
    }
    await expect(t, name).toHaveAttribute("aria-disabled", "true");
    expect(await t.evaluate((e) => e.tagName), name).not.toBe("A");
  }
  await expect(views(page).locator('[aria-current="page"]')).toHaveText("自分に関わるもの");
  await expect(page.getByRole("group", { name: "数の札" }).locator(":scope > *, :scope > * > *")).not.toHaveCount(0);
  if (!ready("due/number-cards-slot"))
    await expect(page.getByRole("group", { name: "数の札" }).locator(".k-list-card")).toHaveCount(4);
  if (!ready("due/mine-chips-slot"))
    await expect(page.getByRole("group", { name: "自分に関わるものの絞り込み" }).locator("[data-chip]")).toHaveCount(5);
  // 鈴と探す欄は在る（開く・押せるは K-467・K-471 の試験が見る。ここでは押さない：後ろの葉が入ると F7 の口を呼ぶ）
  await expect(page.locator("header.k-bar .k-bell")).toHaveCount(1);
  await expect(page.locator('header.k-bar input[name="q"]')).toHaveCount(1);
  expect(hits, hits.join("\n")).toEqual([]);
});

test("K599-UI-002 ?view=overview・?view=calendar・?view=gantt は、その区画の READY が false のあいだ ?view=mine と同じ（今いるのは「自分に関わるもの」・表が出る・F7 の新しい口を呼ばない）。true の区画は見ない（READY が true であることだけ）", async ({
  page,
}) => {
  const hits = watch(page);
  await mockList(page, { list: () => ({ status: 200, body: { data: items(3), meta: { next_cursor: null } } }) });
  for (const [, v, sec] of VIEWS) {
    if (ready(sec)) {
      expect(src(`${F7}/${sec}.tsx`)).toMatch(/READY\s*(?::\s*boolean\s*)?=\s*true/);
      continue;
    }
    await open(page, `/tickets?view=${v}`, 1440);
    await expect(rowsOf(page), v).toHaveCount(3);
    await expect(views(page).locator('[aria-current="page"]'), v).toHaveText("自分に関わるもの");
  }
  expect(hits, hits.join("\n")).toEqual([]);
});

const doing: Band = { stage: "doing", approval: null, can_delegate: true };

test("K599-UI-003 詳細（/tickets/:id・幅 1440）：「期限」の行の「期限を変える」と題名の行の「ほかの操作」が在る。それぞれの区画の READY が false のあいだは押せない形（aria-disabled）・押しても小窓もメニューも開かない。F7 の新しい口を呼ばない", async ({
  page,
}) => {
  const hits = watch(page);
  await mockApi(page, doing);
  await openTicket(page, 1440);
  const due = page.getByRole("button", { name: "期限を変える", exact: true });
  const more = page.getByRole("button", { name: "ほかの操作", exact: true });
  await expect(due).toBeVisible();
  await expect(more).toBeVisible();
  if (!ready("due/due-slot")) {
    await expect(due).toHaveAttribute("aria-disabled", "true");
    await due.click({ force: true });
  }
  if (!ready("delete/more-menu-slot")) {
    await expect(more).toHaveAttribute("aria-disabled", "true");
    await more.click({ force: true });
  }
  if (!ready("due/due-slot") && !ready("delete/more-menu-slot"))
    await expect(page.locator('[role="dialog"], [role="alertdialog"], [role="menu"]')).toHaveCount(0);
  expect(hits, hits.join("\n")).toEqual([]);
});

test("K599-UI-004 止まった帯（AI が止まった詳細・幅 1440）：理由の字が帯に出て、「自分で直す」が在る。止まった帯の区画の READY が false のあいだは押せない形で、押しても書く口を呼ばず小窓も開かない", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (/\/api\//.test(r.url()) && r.method() !== "GET" && r.method() !== "OPTIONS")
      writes.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  const stopped: Band = {
    stage: "doing",
    approval: null,
    can_delegate: true,
    run: { phase: "make", status: "stopped", pc: "live", stopped_reason: "金額が見積の月額と合いませんでした" },
  };
  const m = await mockApi(page, stopped);
  m.on.ticket = () => ({ status: 200, body: { data: withBand(stopped, ticketOf(stopped)) } });
  await openTicket(page, 1440);
  const band = page.locator("section.k62-band");
  await expect(band).toContainText("金額が見積の月額と合いませんでした");
  const self = band.getByRole("button", { name: "自分で直す", exact: true });
  await expect(self).toBeVisible();
  if (!ready("stopped/stopped-hand-slot")) {
    await expect(self).toHaveAttribute("aria-disabled", "true");
    await self.click({ force: true });
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0);
    expect(writes, writes.join("\n")).toEqual([]);
  }
});

test("K599-UI-005 表の期限セル（/tickets?view=all・期限切れの行）：期限切れの炎（読み上げ「期限切れ」）がちょうど 1 つ出る（差し込み口が印を二重に描かない。期限の印の区画が本物になっても炎は 1 つ）", async ({
  page,
}) => {
  await mockList(page, {
    list: () => ({
      status: 200,
      body: {
        data: [...items(2), { ...items(1, 3)[0], due_on: "2026-11-01", overdue: true }],
        meta: { next_cursor: null },
      },
    }),
  });
  await open(page, "/tickets?view=all", 1440);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(page.getByRole("img", { name: "期限切れ", exact: true })).toHaveCount(1);
});
