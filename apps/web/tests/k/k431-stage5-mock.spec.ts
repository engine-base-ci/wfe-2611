// K-431「段 5 の部品とモック（/dev/mock/f4 の全部の状態・MOCKS が正）を本線に入れ、F4 の区画のファイルを今の見た目のまま置いて、
//   詳細・作る面・一覧の前からのファイルの呼び出しを差し替える（K-59 の葉・4-W0）」の試験
//   （実 Chrome と、ファイル・検査の道具を読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4（索引）と /dev/mock/f4/<状態>・本番の作る面 /tickets?new=1・詳細 /tickets/:id・空の一覧 /tickets（口は網の手前で差し替え）。
//   モックは本番と同じ部品（features/F4/<区画>/views.tsx・components/k）を決めた値で並べたもの（代表の OK は下絵を見た会話・11_tickets/K-431.md の UI-012）。
//   見ること：MOCKS の状態が全部描ける・幅 375／768／1440 で横のはみ出し 0・状態の持ち主は画面の葉・区画のファイル 14 個が在って
//   前からのファイルから呼ばれる・区画のファイルは口を呼ばない・K-380 の差し込み口の形は変えない・正本の値の検査が緑・
//   作る面と詳細と空の一覧は「今のまま」（後ろの画面の葉が区画のファイルを本物にしても崩れない形：ラベルと押せない物のうち段 6 以降のものだけを見る）。
//   K431-UI-013（代表が下絵を見る）は人が確かめる行で、md の judge-skip に書いた（試験は置かない）。
//   速さの台帳（perf_budget.json）は緩めない：今の数（詳細 6・作る面 9）のままを見る（K431-PB-001）。
//   前からの試験：create-ticket.spec.ts の K60-UI-021 は K-437 が本物の状態（404）にするのに合わせて替えた（carry）。k224 は K-443 が 1 つの版で持つ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { mockApi, openTicketSettled } from "../features/F5/approve-complete.harness";
import { fillRequired, loaded, mockCreate, openCreate } from "./create-mock";
import { mockList, ok, open as openList } from "./list-mock";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const WEB = join(HERE, "../..");
const F4 = join(WEB, "features/F4");
const CT = join(F4, "create-ticket");
const MOCKS_SRC = join(WEB, "app/(dev)/dev/mock/f4/mocks.tsx");
const SHOTS_SRC = join(ROOT, "07_functional/段5-F4/mock-shots.mjs");
const DESIGN = join(ROOT, "04_design/DESIGN-kaname.md");
const TOKENS = join(WEB, "styles/k-tokens.css");
const GATE = join(ROOT, "design-gate.json");

/** 状態の持ち主になれる画面の葉（口の葉 K-432〜K-441・K-459・K-560 は持てない）。状態の数と持ち主の表は持たず、MOCKS を正にする（K-431：数を書かない） */
const PAGE_LEAVES = new Set([
  "K-431",
  "K-442",
  "K-443",
  "K-444",
  "K-445",
  "K-446",
  "K-447",
  "K-448",
  "K-449",
  "K-450",
  "K-451",
  "K-452",
  "K-453",
  "K-458",
]);

/** 区画のファイル 14 個：置き場（features/F4 から）・書き出す名前・呼ぶ前からのファイル（create-ticket の中は dir、ticket-list は list-empty）。
 *  lint-dialog は K-450 の test-spec-block が呼ぶので、この葉ではどこからも読まれない */
const SECTION_FILES: { file: string; name: string; also?: string[]; callers: string[] }[] = [
  { file: "sections/section-fields.tsx", name: "SectionFields", callers: ["create-ticket/create-sections.tsx"] },
  { file: "sections/section-body.tsx", name: "SectionBody", callers: ["create-ticket/ticket-detail.tsx"] },
  { file: "sections/section-arrange.tsx", name: "SectionArrange", callers: ["create-ticket/ticket-detail.tsx"] },
  {
    file: "parent/parent-field.tsx",
    name: "ParentField",
    also: ["ParentRow"],
    callers: ["create-ticket/create-ticket.tsx", "create-ticket/detail-panel.tsx"],
  },
  {
    file: "due/due-field.tsx",
    name: "DueField",
    also: ["DueChange"],
    callers: ["create-ticket/create-ticket.tsx", "create-ticket/detail-panel.tsx"],
  },
  {
    file: "work-type/work-type-field.tsx",
    name: "WorkTypeField",
    callers: ["create-ticket/create-ticket.tsx", "create-ticket/detail-panel.tsx"],
  },
  { file: "duplicate/duplicate-entry.tsx", name: "DuplicateEntry", callers: ["create-ticket/create-head.tsx"] },
  { file: "duplicate/duplicate-button.tsx", name: "DuplicateButton", callers: ["create-ticket/detail-head.tsx"] },
  { file: "versions/versions-button.tsx", name: "VersionsButton", callers: ["create-ticket/ticket-detail.tsx"] },
  { file: "test-spec/test-spec-block.tsx", name: "TestSpecBlock", callers: ["create-ticket/ticket-detail.tsx"] },
  { file: "test-spec/lint-dialog.tsx", name: "LintDialog", callers: [] },
  { file: "links/links-block.tsx", name: "LinksBlock", callers: ["create-ticket/ticket-detail.tsx"] },
  { file: "home/home-empty.tsx", name: "HomeSuggest", callers: ["ticket-list/list-empty.tsx"] },
  { file: "detail-more/more-menu.tsx", name: "DetailMore", callers: ["create-ticket/detail-head.tsx"] },
];
/** 見た目だけの部品（口・路・生の色や大きさを持たない） */
const VIEW_DIRS = [
  "sections",
  "parent",
  "due",
  "work-type",
  "duplicate",
  "home",
  "versions",
  "test-spec",
  "links",
  "detail-more",
] as const;

const read = (f: string) => readFileSync(f, "utf8");
/** 宣言だけを見る（注を外す） */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

function mockEntries(): { id: string; screen: string; ticket: string }[] {
  const src = read(MOCKS_SRC);
  const arr = /export const MOCKS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src)?.[1] ?? "";
  return [
    ...arr.matchAll(/\{\s*id: "([^"]+)",\s*screen: "([^"]+)",\s*label:\s*"[^"]*",\s*ticket: "([^"]+)"[^{}]*\}/g),
  ].map((m) => ({ id: m[1]!, screen: m[2]!, ticket: m[3]! }));
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

/** MOCKS の状態の id（モックの置き場が正）。UI の行はこの全部を開く */
const ALL: string[] = mockEntries().map((e) => e.id);

async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
}

async function openState(page: Page, id: string, width: number) {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`/dev/mock/f4/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await expect(page.locator(".k-shell")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const runPy = (args: string[]) =>
  execFileSync("python3", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 });

/** 開いている間に呼ばれた口の道（id は :id にそろえる） */
function recordApi(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith("/api/")) seen.push(p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id"));
  });
  return seen;
}

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K431-MK-001 モックの状態は MOCKS（mocks.tsx）が正：重なりが無く、37 個以上（空を読んで緑にしない）で、どの状態の持ち主も画面の葉（K-431・K-442〜K-453・K-458）。数と持ち主の表は試験に書かない（状態が増えても直さない）", () => {
  const entries = mockEntries();
  const ids = entries.map((e) => e.id);
  expect(ids.length).toBeGreaterThanOrEqual(37);
  expect(new Set(ids).size, "同じ id が 2 つある").toBe(ids.length);
  const bad = entries
    .filter((e) => !PAGE_LEAVES.has(e.ticket))
    .map((e) => `${e.id}：持ち主 ${e.ticket} は画面の葉でない`);
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K431-MK-002 各状態の screen は tickets。leaf の欄と K-0 の字が mocks.tsx に無い。mock-shots.mjs が MOCKS の状態を全部 375・768・1440 で /dev/mock/f4 から撮る。道の一覧に /dev/mock/f4 と /dev/mock/f4/<状態> が在る", () => {
  const bad = mockEntries()
    .filter((e) => e.screen !== "tickets")
    .map((e) => `${e.id}：screen ${e.screen}`);
  expect(bad, bad.join("\n")).toEqual([]);
  const src = read(MOCKS_SRC);
  expect(src).not.toMatch(/\bleaf:/);
  expect(src).not.toMatch(/\bK-0\b/);
  const shots = read(SHOTS_SRC);
  expect(shots).toMatch(/mock\/f4\/mocks\.tsx|mock\/\$\{[a-z]+\}\/mocks\.tsx/);
  expect(shots).toMatch(/\/dev\/mock\/f4|\/dev\/mock\/\$\{/);
  expect(shots).toContain('process.argv[3] ?? "f4"');
  expect(shots).toMatch(/375[\s\S]{0,20}768[\s\S]{0,20}1440/);
  expect(isBuilt("/dev/mock/f4")).toBe(true);
  expect(isBuilt(`/dev/mock/f4/${ALL[0]}`)).toBe(true);
});

test("K431-MK-004 部品は見た目だけ：F4 の各区画の views.tsx（input-・edit-・add-・lint-views と dates.ts を含む）は口を呼ばない（fetch・lib/api・useRouter・lib/auth）・生の色や大きさを書かない（style=・#色・px）・空の関数を置かない", () => {
  const files = VIEW_DIRS.flatMap((d) => walk(join(F4, d))).filter((f) => /(views\.tsx|dates\.ts)$/.test(f));
  expect(files.length, "見た目の部品が 12 個より少ない").toBeGreaterThanOrEqual(12);
  const bad: string[] = [];
  for (const f of files) {
    const s = code(read(f));
    if (/\bfetch\(|lib\/api|useRouter|from "@\/lib\/auth/.test(s)) bad.push(`${f}：口・路を呼ぶ`);
    if (/style=\{|#[0-9a-fA-F]{3,6}\b|\d+px/.test(s)) bad.push(`${f}：生の色・大きさ`);
    if (/\(\) => undefined/.test(s)) bad.push(`${f}：空の関数`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

/** md の頭の欄 carry: の道の並び */
function carryOf(): string[] {
  const head = read(join(ROOT, "11_tickets/K-431.md")).split("\n---")[0]!;
  const m = /^carry:\s*\[(.*)\]\s*$/m.exec(head);
  expect(m, "K-431.md に carry: が読めない").not.toBeNull();
  return m![1]!.split(",").map((x) => x.trim());
}

/** F4 の部品・モックの置き場から import でたどれる自前のファイル（features/F4 の中・create-ticket と区画のファイルの外） */
function reachedFromMocks(): string[] {
  const seen = new Set<string>();
  const todo = walk(join(WEB, "app/(dev)/dev/mock/f4")).filter((f) => /\.(tsx?|css)$/.test(f));
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/")
      ? join(WEB, spec.slice(2))
      : spec.startsWith(".")
        ? join(dirname(from), spec)
        : null;
    if (!base) return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.css`, join(base, "index.ts")])
      if (existsSync(c) && statSync(c).isFile()) return c;
    return null;
  };
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (/\.css$/.test(f)) continue;
    for (const m of read(f).matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) {
      const r = resolve(f, m[1]!);
      if (r && r.startsWith(F4) && !r.startsWith(CT)) todo.push(r);
    }
  }
  return [...seen].filter((f) => f.startsWith(F4));
}

test("K431-MK-005 carry の抜け：モックの置き場（mock/f4 の全部のファイル）・段 5 の文書（07_functional/段5-F4 の全部）・モックが import でたどる F4 の部品と css の全部（spec-fields.tsx・spec-types.ts を含む）が、K-431.md の carry: に 1 つも抜けず在る（区画のファイル 14 個は carry でなく K-431 が作る）", () => {
  const carry = new Set(carryOf());
  const sections = new Set(SECTION_FILES.map((s) => `apps/web/features/F4/${s.file}`));
  const rel = (f: string) => f.slice(ROOT.length + 1);
  const want = [
    ...walk(join(WEB, "app/(dev)/dev/mock/f4")),
    ...walk(join(ROOT, "07_functional/段5-F4")),
    ...reachedFromMocks(),
  ]
    .map(rel)
    .filter((f) => !sections.has(f));
  const missing = [...new Set(want)].filter((f) => !carry.has(f));
  expect(missing, `carry に無い：\n${missing.join("\n")}`).toEqual([]);
  expect(want.length, "たどれていない").toBeGreaterThan(30);
  const gone = [...carry].filter((c) => !existsSync(join(ROOT, c)));
  expect(gone, `carry にあるが実在しない：\n${gone.join("\n")}`).toEqual([]);
});

test("K431-SL-001 区画のファイル 14 個が在り、それぞれ決めた名前の部品（ParentField と ParentRow・DueField と DueChange を含む）と props の型（<名前>Props）を書き出す。「比べる」の合図 sections/compare-event.ts が OPEN_VERSIONS_EVENT・openVersions・OpenVersionsDetail を書き出し、openVersions を呼ぶと detail（ticketId・sectionKey）つきで window に届く", async () => {
  expect(SECTION_FILES.length).toBe(14);
  const bad: string[] = [];
  for (const s of SECTION_FILES) {
    const p = join(F4, s.file);
    if (!existsSync(p)) {
      bad.push(`${s.file} が無い`);
      continue;
    }
    const c = code(read(p));
    for (const n of [s.name, ...(s.also ?? [])]) {
      if (!new RegExp(`export function ${n}\\b`).test(c)) bad.push(`${s.file} が ${n} を書き出さない`);
      if (!new RegExp(`export (interface|type) ${n}Props\\b`).test(c))
        bad.push(`${s.file} が ${n}Props を書き出さない（後ろの葉が props の形を読む）`);
    }
  }
  expect(bad, bad.join("\n")).toEqual([]);
  // 「比べる」の合図（K-447 が呼び K-449 が聞く・K-449 が K-447 を待たないため K-431 が持つ）
  const evFile = join(F4, "sections/compare-event.ts");
  expect(existsSync(evFile), "sections/compare-event.ts が無い").toBe(true);
  const src = read(evFile);
  expect(src).toMatch(/export const OPEN_VERSIONS_EVENT\s*=\s*"kaname:f4:open-versions"/);
  expect(src).toMatch(/export function openVersions\(\s*ticketId: string,\s*sectionKey: string\s*\): void/);
  expect(src).toMatch(/export type OpenVersionsDetail\s*=\s*\{\s*ticketId: string;\s*sectionKey: string\s*\}/);
  const ts = await import("typescript");
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const win = new EventTarget();
  const mod: { exports: Record<string, unknown> } = { exports: {} };
  runInNewContext(js, { module: mod, exports: mod.exports, window: win, CustomEvent });
  const got: unknown[] = [];
  win.addEventListener("kaname:f4:open-versions", (e) => got.push((e as CustomEvent).detail));
  (mod.exports["openVersions"] as (t: string, k: string) => void)("t-1", "purpose");
  expect(got).toEqual([{ ticketId: "t-1", sectionKey: "purpose" }]);
});

test("K431-SL-002 前からの 7 ファイル（create-sections・create-ticket・create-head・detail-panel・detail-head・ticket-detail・list-empty）が区画のファイルを読んで呼ぶ", () => {
  const callers = new Map<string, string[]>();
  for (const s of SECTION_FILES)
    for (const c of s.callers) callers.set(c, [...(callers.get(c) ?? []), s.file.replace(/\.tsx$/, "")]);
  expect([...callers.keys()].sort()).toEqual(
    [
      "create-ticket/create-head.tsx",
      "create-ticket/create-sections.tsx",
      "create-ticket/create-ticket.tsx",
      "create-ticket/detail-head.tsx",
      "create-ticket/detail-panel.tsx",
      "create-ticket/ticket-detail.tsx",
      "ticket-list/list-empty.tsx",
    ].sort(),
  );
  const bad: string[] = [];
  for (const [caller, files] of callers) {
    const c = code(read(join(F4, caller)));
    for (const f of files) {
      const stem = f.split("/").at(-1)!;
      const dir = f.split("/")[0]!;
      if (!new RegExp(`from "[^"]*/${dir}/${stem}"`).test(c)) bad.push(`${caller} が ${f} を読まない`);
    }
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K431-SL-003 探して選ぶ道具 features/F4/pick/use-ticket-search.ts（親・複製元・つながりが使う）：useTicketSearch を書き出し、探す字・状態（idle／ok／failed）・候補の行を返す。一覧の口 listTickets を打ち終わってから 300ms 待って 1 回だけ引き、後から打った字の答えを優先する（打つたびに口を呼ばない・G-16）。`setText` は探す字を 100 字で切る（今の ParentPicker の Q_MAX と同じ）。画面の部品（views.tsx）は口を呼ばない（K431-MK-004）", () => {
  const p = join(F4, "pick/use-ticket-search.ts");
  expect(existsSync(p), "use-ticket-search.ts が無い").toBe(true);
  const c = code(read(p));
  expect(c).toMatch(/export function useTicketSearch\b/);
  for (const t of ["TicketSearchRow", "TicketSearchState"])
    expect(c, `${t} を書き出さない`).toMatch(new RegExp(`export (interface|type) ${t}\\b`));
  for (const k of ["idle", "ok", "failed"]) expect(c, `状態 ${k}`).toContain(`"${k}"`);
  expect(c).toContain("listTickets");
  expect(c).toMatch(/\b300\b/);
  expect(c, "後から打った字の答えを優先する印が無い").toMatch(/seq|latest|stale|cancel/i);
  expect(c, "探す字を 100 字で切っていない（setText）").toMatch(/(?:MAX|Q_MAX|LIMIT)\w*\s*=\s*100|slice\(0,\s*100\)/);
});

test("K431-SL-004 前からのファイルは区画のファイルへ渡した中身を持たない：create-sections に textarea・create-head に「過去のチケットから複製」・create-ticket に業務の型の OffField と期限の欄と ParentPicker・detail-head に複製と「…」の InertButton・detail-panel に空の「業務の型」「親」の行と「期限を変える」・ticket-detail に「版と差分」「子を足す」「つながりを足す」と Prose・list-empty に提案 3 つが無い", () => {
  const f = (rel: string) => code(read(join(F4, rel)));
  const must = (rel: string, re: RegExp, why: string, bad: string[]) => {
    if (re.test(f(rel))) bad.push(`${rel}：${why}`);
  };
  const bad: string[] = [];
  must("create-ticket/create-sections.tsx", /<textarea/, "区画の欄を持ったまま", bad);
  must("create-ticket/create-head.tsx", /過去のチケットから複製/, "作り方を持ったまま", bad);
  must("create-ticket/create-ticket.tsx", /<ParentPicker|from "\.\/parent-picker"/, "親の欄を持ったまま", bad);
  must("create-ticket/create-ticket.tsx", /name="due_on"/, "期限の欄を持ったまま", bad);
  must("create-ticket/create-ticket.tsx", /OFF_BEFORE_DUE\s*=\s*\[[^\]]*業務の型/, "業務の型の飾りを持ったまま", bad);
  must("create-ticket/detail-head.tsx", /<InertButton>\s*複製/, "複製のボタンを持ったまま", bad);
  must("create-ticket/detail-head.tsx", /label="ほかの操作"/, "「…」のボタンを持ったまま", bad);
  must("create-ticket/detail-panel.tsx", /\["業務の型",\s*""\]|\["親",\s*""\]/, "空の行を持ったまま", bad);
  must("create-ticket/detail-panel.tsx", /label="期限を変える"/, "期限のボタンを持ったまま", bad);
  must("create-ticket/ticket-detail.tsx", />\s*版と差分\s*</, "版と差分のボタンを持ったまま", bad);
  must("create-ticket/ticket-detail.tsx", />\s*(子を足す|つながりを足す)\s*</, "子・つながりのボタンを持ったまま", bad);
  must("create-ticket/ticket-detail.tsx", /<Prose>/, "区画の本文の描き方を持ったまま", bad);
  must("ticket-list/list-empty.tsx", /SUGGEST|今月の請求書を送る/, "おすすめの 3 つを持ったまま", bad);
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K431-SL-005 K-380 の形は変えない：ticket-detail の区画は F6.SectionSlot が SectionBody を包み、帯の順・F8 の担当者の差し込み口・DetailScope は今のまま。InertButton は inert-button.tsx に在り detail-head から今までどおり読める（F5 の 3 ファイルとモックが読む）", () => {
  const detail = code(read(join(CT, "ticket-detail.tsx")));
  const slot = detail.indexOf("<F6.SectionSlot");
  expect(slot, "F6.SectionSlot が無い").toBeGreaterThan(-1);
  const body = detail.indexOf("<SectionBody", slot);
  const close = detail.indexOf("</F6.SectionSlot>", slot);
  expect(body > slot && body < close, "SectionBody が F6.SectionSlot の中に無い").toBe(true);
  for (const n of ["<F6.DetailScope", "<F8.DetailScope", "<F8.HandoverBandSlot", "<F6.HoldBandSlot", "<F6.TitleSlot"])
    expect(detail, `${n} が無い`).toContain(n);
  expect(code(read(join(CT, "detail-panel.tsx")))).toContain("<F8.AssigneeSlot");
  const head = code(read(join(CT, "detail-head.tsx")));
  expect(head).toMatch(/export \{[^}]*\bInertButton\b[^}]*\} from "\.\/inert-button"/);
  expect(code(read(join(CT, "inert-button.tsx")))).toMatch(/export function InertButton\b/);
  expect(head).toMatch(/export function StagePill\b/);
  expect(head).toMatch(/stageSlot\??\s*:/);
});

test("K431-SL-006 親の欄は書き出す名前だけ見る（K-443 が小窓に書き直しても赤にならない）：parent-field.tsx は ParentField と ParentRow を書き出す。parent-picker.tsx は今の ParentPicker を書き出したままか、K-443 が消した後は無い", () => {
  const field = code(read(join(F4, "parent/parent-field.tsx")));
  expect(field).toMatch(/export function ParentField\b/);
  expect(field).toMatch(/export function ParentRow\b/);
  const picker = join(CT, "parent-picker.tsx");
  if (existsSync(picker)) expect(code(read(picker))).toMatch(/export function ParentPicker\b/);
});

test("K431-SL-007 作る面の道具の受け渡し：create-form.ts が CreateForm（draft・set・errors・kindId・scopeId・extra・setExtra）と CreateSeed（token・title・draft・extra）を書き出す。create-ticket.tsx は WorkTypeField に form、ParentField・DueField に value・onChange・error（ParentField に onCopy）を渡し、作る口の体に extra を足し、口が欄つきで断ったら番号が何でも欄の下に出し、作れなかった知らせ（failure）を自分で赤い Callout に出し、任意の seed を受けて当てる。tickets-page.tsx は URL の title・parent から最初の seed を作り、CreateHead と CreateTicket をつなぐ（後ろの葉が create-ticket.tsx・tickets-page.tsx を直さずに済む）", () => {
  const form = code(read(join(CT, "create-form.ts")));
  expect(form).toMatch(/export interface CreateForm\b/);
  for (const k of ["draft", "set", "errors", "kindId", "scopeId", "extra", "setExtra"])
    expect(form, `CreateForm に ${k} が無い`).toMatch(new RegExp(`\\b${k}\\s*:`));
  expect(form).toMatch(/export interface CreateSeed\b/);
  for (const k of ["token", "title", "draft", "extra"])
    expect(form, `CreateSeed に ${k} が無い`).toMatch(new RegExp(`\\b${k}\\??\\s*:`));
  const create = code(read(join(CT, "create-ticket.tsx")));
  expect(create).toMatch(/<WorkTypeField[^>]*\bform=\{form\}/);
  for (const n of ["ParentField", "DueField"])
    expect(create, `${n} に value・onChange を渡していない`).toMatch(
      new RegExp(`<${n}[^>]*\\bvalue=[^>]*\\bonChange=`),
    );
  expect(create).toMatch(/<ParentField[^>]*\bonCopy=/);
  expect(create).toMatch(/\.\.\.extra\b/);
  expect(create, "口が欄つきで断ったときを番号に関わらず欄に出す分岐が無い").toMatch(
    /Object\.keys\(r\.fields\)\.length/,
  );
  expect(create, "作れなかった知らせ（failure）の Callout が無い").toMatch(/作れませんでした/);
  expect(create, "例外を握って failure に入れていない").toMatch(
    /catch[\s\S]{0,200}setFailure|setFailure[\s\S]{0,400}catch/,
  );
  expect(create, "CreateTicket が seed を受けない").toMatch(/\bseed\?\s*:\s*CreateSeed/);
  expect(code(read(join(CT, "create-head.tsx")))).toMatch(/<DuplicateEntry[^>]*\bonSeed=/);
  expect(code(read(join(F4, "duplicate/duplicate-entry.tsx")))).toMatch(/\bonSeed\?\s*:/);
  const page = code(read(join(CT, "tickets-page.tsx")));
  expect(page).toMatch(/<CreateHead[^>]*\bonSeed=/);
  expect(page).toMatch(/<CreateTicket[^>]*\bseed=/);
  expect(page, "URL の title を読まない").toMatch(/get\("title"\)/);
  expect(page, "URL の parent を読まない").toMatch(/get\("parent"\)/);
  expect(code(read(join(F4, "work-type/work-type-field.tsx"))), "WorkTypeField が CreateForm を読まない").toMatch(
    /CreateForm/,
  );
});

test("K431-ST-001 前からの画面の試験と道具：create-ticket.spec.ts の K60-UI-021 は選べない選び先を 404・E-PAGE-001（欄なし・field・details なし）で答え、赤い箱に 1 つの文を出す（E-VAL-014 の 404・field つきはやめた）。create-ticket.tsx は 409 の E-VAL-015（欄なし）を見る分岐を残し、E-VAL-014 の分岐は持たない。create-mock.ts の fillRequired は期限を日付の欄でも小窓のボタンでも入れられる。detail-kit.ts は後ろの葉が本物にする 5 つ（複製・ほかの操作・版と差分・子を足す・つながりを足す）を DETAIL_INERT から外して DETAIL_LATER に置き、k226 の K226-UI-008 はそれを「在る」だけ見る。k224 は K-443 が 1 つの版で持つのでこの葉は替えない", () => {
  const a = read(join(WEB, "tests/features/F4/create-ticket.spec.ts"));
  expect(a).toMatch(/status:\s*404,\s*body:\s*\{\s*error:\s*"not_found",\s*code:\s*"E-PAGE-001"\s*\}/);
  expect(a).not.toMatch(/code:\s*"E-VAL-014"/);
  const screen = code(read(join(CT, "create-ticket.tsx")));
  expect(screen).not.toMatch(/code === "E-VAL-014"/);
  expect(screen).toMatch(/code === "E-VAL-015"/);
  const mock = read(join(HERE, "create-mock.ts"));
  expect(mock).toMatch(/getByRole\("textbox",\s*\{\s*name:\s*"期限"/);
  expect(mock).toMatch(/getByRole\("button",\s*\{\s*name:\s*"期限"/);
  expect(mock).toContain("来週の月曜");
  const kit = read(join(HERE, "detail-kit.ts"));
  const inert = /export const DETAIL_INERT = \[([^\]]*)\]/.exec(kit)?.[1] ?? "";
  const later = /export const DETAIL_LATER = \[([^\]]*)\]/.exec(kit)?.[1] ?? "";
  for (const n of ["複製", "ほかの操作", "版と差分", "子を足す", "つながりを足す"]) {
    expect(later, `DETAIL_LATER に ${n} が無い`).toContain(`"${n}"`);
    expect(inert, `DETAIL_INERT に ${n} が残っている`).not.toContain(`"${n}"`);
  }
  expect(kit, "detailRows が DETAIL_LATER を数えない").toMatch(/\.\.\.DETAIL_LATER/);
  const k226 = read(join(HERE, "k226-ticket-detail.spec.ts"));
  expect(k226).toMatch(/for \(const n of DETAIL_LATER\)[^\n]*toHaveCount\(1\)/);
});

test("K431-DS-001 正本の値の検査（design_gate --part --scales --usage）に FAIL が無い", () => {
  const out = runPy([
    "scripts/ci/design_gate.py",
    "--design",
    "04_design/DESIGN-kaname.md",
    "--mocks",
    "apps/web/components/k",
    "apps/web/features",
    "--css",
    "apps/web/styles/k-tokens.css",
    "--part",
    "--scales",
    "--usage",
    "apps/web",
    "apps/bridge/src",
  ]);
  expect(out).not.toMatch(/\bFAIL\b/);
  expect(out).toMatch(/\bPASS\b/);
});

test("K431-DS-002 生の長さ（D8・design_gate --raw-lengths --no-base）に FAIL が無い（運ぶ F4 の CSS に生の px・dvh が無い）", () => {
  const out = runPy([
    "scripts/ci/design_gate.py",
    "--design",
    "04_design/DESIGN-kaname.md",
    "--mocks",
    "apps/web/components/k",
    "apps/web/features",
    "--css",
    "apps/web/styles/k-tokens.css",
    "--part",
    "--no-components",
    "--raw-lengths",
    "--no-base",
  ]);
  expect(out).not.toMatch(/\bFAIL\b/);
  expect(out).toMatch(/\bPASS\b/);
});

test("K431-DS-003 足す値 5 つを正本に足した：DESIGN-kaname.md の components に due-day（高さ 34）・check-box（14×14）・edit-frame（紺の太線 2px）・versions-list（幅 280）・more-popup（幅 280）が在り、k-tokens.css に 6 つのトークン、design-gate.json の component_exempt に 5 つの訳。部品の CSS は代用していたトークン（ボタンの高さ・字の大きさ・タブの下線・右の列の幅）でなく新しいトークンを読む", () => {
  const design = read(DESIGN);
  expect(design).toMatch(/\n {2}due-day:[^\n]*\n\s+height: "34px"/);
  expect(design).toMatch(/\n {2}check-box:[^\n]*\n\s+width: "14px"\n\s+height: "14px"/);
  expect(design).toMatch(/\n {2}edit-frame:[^\n]*\n\s+border: "2px solid \{colors\.primary\}"/);
  expect(design).toMatch(/\n {2}versions-list:[^\n]*\n\s+width: "280px"/);
  expect(design).toMatch(/\n {2}more-popup:[^\n]*\n\s+width: "280px"/);
  const tokens = read(TOKENS);
  for (const t of [
    "--k-c-due-day-height: 34px;",
    "--k-c-check-box-width: 14px;",
    "--k-c-check-box-height: 14px;",
    "--k-c-edit-frame-border: 2px solid var(--k-primary);",
    "--k-c-versions-list-width: 280px;",
    "--k-c-more-popup-width: 280px;",
  ])
    expect(tokens, t).toContain(t);
  const gate = JSON.parse(read(GATE)) as { component_exempt?: { part: string; reason: string }[] };
  for (const part of ["due-day", "check-box", "edit-frame", "versions-list", "more-popup"]) {
    const row = (gate.component_exempt ?? []).find((r) => r.part === part);
    expect(row?.reason.trim().length ?? 0, `${part} の訳`).toBeGreaterThan(0);
  }
  const css = (rel: string) => read(join(F4, rel));
  const due = css("due/due.css");
  expect(due.match(/var\(--k-c-due-day-height\)/g)?.length, "日のマスと空きの 2 つ").toBe(2);
  expect(due.match(/var\(--k-c-dialog-button-height\)/g)?.length, "すぐ決めるボタンの 1 つだけ").toBe(1);
  const input = css("sections/input.css");
  expect(input).toContain("var(--k-c-check-box-width)");
  expect(input).toContain("var(--k-c-check-box-height)");
  expect(input).not.toMatch(/(width|height):\s*var\(--k-text-body-md\)/);
  expect(css("sections/edit.css")).toContain("var(--k-c-edit-frame-border)");
  expect(css("sections/edit.css")).not.toContain("--k-c-list-view-border-bottom");
  expect(css("versions/versions.css")).toContain("var(--k-c-versions-list-width)");
  expect(css("versions/versions.css")).not.toContain("--k-c-create-aside-width");
  expect(css("detail-more/more.css")).toContain("var(--k-c-more-popup-width)");
  expect(css("detail-more/more.css")).not.toContain("--k-c-create-aside-width");
});

test("K431-CL-001 クラスの検査（class_gate G67・--no-base）が緑：運ぶ F4 の部品に CSS に無いクラス（versions の k-f4-ver-block など）が無い", () => {
  const out = runPy(["scripts/ci/class_gate.py", "--no-base"]);
  expect(out).toMatch(/class_gate：緑/);
  expect(out).not.toMatch(/赤 \d/);
});

test("K431-PB-001 速さの台帳（scripts/ci/perf_budget.json）は緩めない：詳細 /tickets/:id は口 6・作る面 /tickets?new=1 は 9・一覧 /tickets は 8・承認待ち /approvals は 4・どの画面も直列の段 1 のまま。calls にテスト仕様・つながり・業務の型の候補の道を足さない（長い一覧は区画が見えたとき・小窓を開いたときに読む）。k237_perf_ledger_test.py の目標も 6・9 のまま", () => {
  const d = JSON.parse(read(join(ROOT, "scripts/ci/perf_budget.json"))) as {
    screens: { path: string; calls: string[]; max_calls: number; max_stages: number }[];
  };
  const screen = (p: string) => d.screens.find((s) => s.path === p);
  expect(screen("/tickets/:id")?.max_calls).toBe(6);
  expect(screen("/tickets?new=1")?.max_calls).toBe(9);
  expect(screen("/tickets")?.max_calls).toBe(8);
  expect(screen("/approvals")?.max_calls).toBe(4);
  for (const s of d.screens) {
    expect(s.max_stages, s.path).toBe(1);
    for (const c of s.calls)
      expect(c, `${s.path} の calls に増やした口`).not.toMatch(/test-specs|\/links|work-type-candidates/);
  }
  const ledger = read(join(ROOT, "scripts/ci/k237_perf_ledger_test.py"));
  expect(ledger).toMatch(/"\/tickets\?new=1":\s*9/);
  expect(ledger).toMatch(/"\/tickets\/:id":\s*6/);
});

// ---- 作る面・詳細・空の一覧は今のまま（口は網の手前で差し替え） ----

test("K431-UI-006 作る面（幅 1440・/tickets?new=1）が開く：グループ・種別の選ぶ欄と題名の欄・区画の見出し（目的・完了の条件・実施事項）・「振り分け」・「作る前に」・「作る」「下書きのまま閉じる」が在り、題名が書け、「AI と話して作る」（段 6）は押せない。pageerror 0。口は前からの 10 本（作る面の口の数 9 の台帳 K431-PB-001）の中だけ。業務の型・期限・親・作り方は後ろの葉が本物にするので、ここでは見ない", async ({
  page,
}) => {
  const seen = recordApi(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  for (const name of ["グループ", "種別"])
    await expect(page.getByRole("combobox", { name, exact: true }), name).toBeVisible();
  const title = page.getByRole("textbox", { name: "題名", exact: true });
  await title.fill("請求書を送る");
  await expect(title).toHaveValue("請求書を送る");
  for (const h of ["目的", "完了の条件", "実施事項", "振り分け", "作る前に"])
    await expect(page.getByRole("heading", { level: 2, name: h, exact: true }), h).toBeVisible();
  await expect(page.getByRole("button", { name: "作る", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "下書きのまま閉じる", exact: true })).toBeVisible();
  const ai = page.getByText("AI と話して作る", { exact: true });
  await expect(ai).toHaveAttribute("aria-disabled", "true");
  const before = page.url();
  await ai.click({ force: true });
  expect(page.url()).toBe(before);
  expect(errors).toEqual([]);
  const ALLOWED = new Set([
    "/api/auth/get-session",
    "/api/auth-ext/me",
    "/api/v1/scopes",
    "/api/v1/ticket_kinds",
    "/api/v1/members",
    "/api/v1/approvals/queue",
    "/api/v1/bridge/devices",
    "/api/v1/me/ticket-drafts",
    "/api/v1/tickets",
    "/api/v1/me/setup-tasks",
  ]);
  expect([...new Set(seen)].filter((p) => !ALLOWED.has(p))).toEqual([]);
});

test("K431-UI-007 詳細（幅 1440・/tickets/:id）が開く：題名の h1・区画の見出し（目的・完了の条件・実施事項）と本文・「子チケット・つながり」の区画・右のパネルの行の名前（担当者・業務の型・承認する人・開始日・期限・グループ・優先度・親）が 1 つずつ在り、「〈名前〉のAI と話す」（段 6）は押せない。pageerror 0。口は前からの 7 本（詳細の口の数 6 の台帳 K431-PB-001）の中だけ", async ({
  page,
}) => {
  const seen = recordApi(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockApi(page, { stage: "in_progress" });
  await openTicketSettled(page);
  await expect(page.getByRole("heading", { level: 1, name: /11 月分の請求書を送る/ })).toBeVisible();
  for (const [h, text] of [
    ["目的", "月末の請求を出す"],
    ["完了の条件", "先方が請求書を受け取った"],
    ["実施事項", "請求書を作る"],
  ] as const) {
    await expect(page.getByRole("heading", { level: 2, name: h, exact: true }), h).toBeVisible();
    await expect(page.getByText(text).first(), text).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "子チケット・つながり", exact: true })).toBeVisible();
  const panel = page.getByRole("complementary", { name: "チケットのパネル" });
  for (const k of ["担当者", "業務の型", "承認する人", "開始日", "期限", "グループ", "優先度", "親"])
    await expect(panel.locator("dt", { hasText: new RegExp(`^${k}$`) }), k).toHaveCount(1);
  const before = page.url();
  const ai = page.getByRole("button", { name: "高本のAI と話す", exact: true });
  await expect(ai).toHaveAttribute("aria-disabled", "true");
  await ai.click({ force: true });
  expect(page.url()).toBe(before);
  expect(errors).toEqual([]);
  const ALLOWED = new Set([
    "/api/auth-ext/me",
    "/api/auth/get-session",
    "/api/v1/scopes",
    "/api/v1/approvals/queue",
    "/api/v1/bridge/devices",
    "/api/v1/tickets/:id",
    "/api/v1/tickets/:id/runs",
  ]);
  expect([...new Set(seen)].filter((p) => !ALLOWED.has(p))).toEqual([]);
});

test("K431-UI-008 空の一覧（幅 1440・/tickets・0 件の書ける人）は今のまま：「まだチケットはありません」・主「＋ チケットを作る」（押すと作る面）・「分身と話して作る」は押せない（段 6）・おすすめの欄「はじめての 1 枚におすすめ」が在る", async ({
  page,
}) => {
  await mockList(page, { list: () => ok([], { next_cursor: null }) });
  await openList(page);
  const empty = page.locator('[data-state="empty"]');
  await expect(empty.getByRole("heading", { name: "まだチケットはありません" })).toBeVisible();
  await expect(empty.getByText("はじめての 1 枚におすすめ")).toBeVisible();
  const ai = empty.getByText("分身と話して作る", { exact: true });
  await expect(ai).toHaveAttribute("aria-disabled", "true");
  const before = page.url();
  await ai.click({ force: true });
  expect(page.url()).toBe(before);
  await empty.getByRole("button", { name: "＋ チケットを作る" }).click();
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
});

test("K431-UI-009 作る面・詳細・空の一覧は幅 375・768・1440 で横のはみ出し 0（3 画面とも口は網の手前で差し替え）", async ({
  browser,
}) => {
  const bad: string[] = [];
  const widths = [375, 768, 1440] as const;
  const create = await browser.newPage();
  await mockCreate(create);
  for (const w of widths) {
    await openCreate(create, w);
    await loaded(create);
    const o = await overflowX(create);
    if (o !== 0) bad.push(`作る面 幅 ${w}：横溢れ ${o}px`);
  }
  await create.close();
  const detail = await browser.newPage();
  await mockApi(detail, { stage: "in_progress" });
  for (const w of widths) {
    await openTicketSettled(detail, w);
    const o = await overflowX(detail);
    if (o !== 0) bad.push(`詳細 幅 ${w}：横溢れ ${o}px`);
  }
  await detail.close();
  const list = await browser.newPage();
  await mockList(list, { list: () => ok([], { next_cursor: null }) });
  for (const w of widths) {
    await openList(list, "/tickets", w);
    await expect(list.locator('[data-state="empty"]')).toBeVisible();
    const o = await overflowX(list);
    if (o !== 0) bad.push(`空の一覧 幅 ${w}：横溢れ ${o}px`);
  }
  await list.close();
  expect(bad, bad.join("\n")).toEqual([]);
});

const NEW_TITLE = "おすすめから入る題名";
const PARENT = "0193c5a0-0000-7000-8000-00000000c431";
const DRAFT = "0193c5a0-0000-7000-8000-00000000d431";

test("K431-UI-010 作れなかったとき：作る口が 500 を答えても、網が切れても、赤い知らせ「作れませんでした」（role=alert）が出て、書いた題名は残り、前の読み込めない画面（data-state=error）に替わらない。押し直すと口がもう 1 回呼ばれ、知らせは出し直す", async ({
  page,
}) => {
  await mockCreate(page);
  let mode: "500" | "abort" = "500";
  let hits = 0;
  await page.route(/\/api\/v1\/tickets$/, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    hits += 1;
    return mode === "500"
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "internal", code: null }),
        })
      : route.abort("failed");
  });
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "書いたまま残る題名");
  const alert = page.getByRole("alert").filter({ hasText: "作れませんでした" });
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect(alert).toBeVisible();
  expect(hits).toBe(1);
  await expect(page.locator('[data-state="error"]')).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("書いたまま残る題名");
  mode = "abort";
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => hits).toBe(2);
  await expect(alert).toBeVisible();
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("書いたまま残る題名");
});

test("K431-UI-011 URL から入る作る面（seed）：/tickets?new=1&title=… を直に開くと題名にその字が入る。書きかけの題名が在れば書きかけが勝つ。parent=<uuid> は作る口の体の parent_ticket_id になり、uuid でない parent は無いのと同じ", async ({
  browser,
}) => {
  const fresh = async (path: string, o: Parameters<typeof mockCreate>[1] = {}) => {
    const p = await browser.newPage();
    const m = await mockCreate(p, o);
    await p.setViewportSize({ width: 1440, height: 900 });
    expect((await p.goto(path))?.status()).toBe(200);
    await loaded(p);
    return { p, m };
  };
  const title = (p: Page) => p.getByRole("textbox", { name: "題名", exact: true });
  const a = await fresh(`/tickets?new=1&title=${encodeURIComponent(NEW_TITLE)}`);
  await expect(title(a.p)).toHaveValue(NEW_TITLE);
  await a.p.close();
  const b = await fresh(`/tickets?new=1&title=${encodeURIComponent(NEW_TITLE)}`, {
    drafts: [{ draft_id: DRAFT, body: { title: "書きかけの題名" }, saved_at: "2026-11-16T01:42:00Z" }],
  });
  await expect(title(b.p)).toHaveValue("書きかけの題名");
  await b.p.close();
  const c = await fresh(`/tickets?new=1&parent=${PARENT}`);
  await fillRequired(c.p, "親つきで作る");
  await c.p.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => c.m.creates.length).toBe(1);
  expect(c.m.creates[0]?.["parent_ticket_id"]).toBe(PARENT);
  await c.p.close();
  const d = await fresh("/tickets?new=1&parent=abc");
  await fillRequired(d.p, "親は無効");
  await d.p.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => d.m.creates.length).toBe(1);
  expect(d.m.creates[0]).not.toHaveProperty("parent_ticket_id");
  await d.p.close();
});

test("K431-UI-012 口の断り：欄ごとの理由を口の答えの欄から出すのは 422 の形の誤り（欄つき）だけ（番号が何でも E-VAL-016 でも答えの欄 sections.purpose の理由を口の文で出す）。選べない選び先の 404 E-PAGE-001・選べない業務の型の 404 E-WT-001・親が深すぎる 409 E-VAL-015 は欄なし（field・details なし）なので、答えの code の文を 1 つ赤い箱（data-state=error・data-code）に出す。今日で決まる期限（409 E-VAL-012）・開始が期限より後（409 E-VAL-028）・DB の種別の形で決まる必須の区画（409 E-VAL-013）も欄なしだが、画面が code で欄を決めて期限の欄・必須の区画の欄の下に正本の文を出す（赤い箱は出ない）。どれも書いた題名は残る", async ({
  page,
}) => {
  await mockCreate(page);
  const MSG = "この区画は短くしてください（試験用の文）";
  type Reply = { status: number; body: Record<string, unknown> };
  let reply: Reply = {
    status: 422,
    body: {
      error: "validation",
      code: "E-VAL-016",
      field: "sections.purpose",
      message: MSG,
      details: [{ field: "sections.purpose", message: MSG }],
    },
  };
  await page.route(/\/api\/v1\/tickets$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) })
      : route.fallback(),
  );
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "断られても残る題名");
  const send = page.getByRole("button", { name: "作る", exact: true });
  const title = page.getByRole("textbox", { name: "題名", exact: true });
  await send.click();
  await expect(page.getByText(MSG).first(), "422 の欄つき").toBeVisible();
  await expect(title).toHaveValue("断られても残る題名");
  reply = { status: 404, body: { error: "not_found", code: "E-PAGE-001" } };
  await send.click();
  const gone = page.locator('[data-state="error"][data-code="E-PAGE-001"]');
  await expect(gone, "404 E-PAGE-001（欄なし）").toBeVisible();
  await expect(page.getByText(MSG)).toHaveCount(0);
  await expect(title).toHaveValue("断られても残る題名");
  reply = { status: 404, body: { error: "not_found", code: "E-WT-001" } };
  await send.click();
  const wt = page.locator('[data-state="error"][data-code="E-WT-001"]');
  await expect(wt, "404 E-WT-001（欄なし）は E-WT-001 の箱").toBeVisible();
  await expect(gone, "E-WT-001 の答えに E-PAGE-001 の箱は出ない").toHaveCount(0);
  await expect(title).toHaveValue("断られても残る題名");
  reply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
  await send.click();
  await expect(gone, "code が正本に無い 404 は E-PAGE-001 の箱に倒す").toBeVisible();
  await expect(wt).toHaveCount(0);
  reply = { status: 409, body: { error: "conflict", code: "E-VAL-015" } };
  await send.click();
  const deep = page.locator('[data-state="error"][data-code="E-VAL-015"]');
  await expect(deep, "409 E-VAL-015（欄なし）").toBeVisible();
  await expect(deep).toContainText("3 段まで");
  await expect(title).toHaveValue("断られても残る題名");
  // 409・欄なしでも、欄は画面が code で決める（PM の決め 2026-11-21 02:00・D-150.34）：E-VAL-012・E-VAL-028 → 期限の欄の下／E-VAL-013 → 必須の区画の欄の下
  const DUE_MSG = "期限は今日か、それより後の日にしてください";
  const SEC_MSG = "この区画は書かないと作れません";
  reply = { status: 409, body: { error: "conflict", code: "E-VAL-012", message: DUE_MSG } };
  await send.click();
  await expect(page.getByText(DUE_MSG, { exact: true }).first(), "409 E-VAL-012（欄なし）は期限の欄の下").toBeVisible();
  await expect(page.locator('[data-state="error"]'), "赤い箱は出ない").toHaveCount(0);
  await expect(deep).toHaveCount(0);
  await expect(title).toHaveValue("断られても残る題名");
  const START_MSG = "開始日は期限より前の日にしてください";
  reply = { status: 409, body: { error: "conflict", code: "E-VAL-028", message: START_MSG } };
  await send.click();
  await expect(
    page.getByText(START_MSG, { exact: true }).first(),
    "409 E-VAL-028（欄なし）も期限の欄の下",
  ).toBeVisible();
  await expect(page.getByText(DUE_MSG, { exact: true }), "E-VAL-028 に E-VAL-012 の文は出ない").toHaveCount(0);
  await expect(page.locator('[data-state="error"]'), "赤い箱は出ない").toHaveCount(0);
  await expect(title).toHaveValue("断られても残る題名");
  reply = { status: 409, body: { error: "conflict", code: "E-VAL-013", message: SEC_MSG } };
  await send.click();
  await expect(
    page.getByText(SEC_MSG, { exact: true }).first(),
    "409 E-VAL-013（欄なし）は必須の区画の下",
  ).toBeVisible();
  await expect(page.getByText(DUE_MSG, { exact: true }), "E-VAL-013 に期限の理由は出ない").toHaveCount(0);
  await expect(page.getByText(START_MSG, { exact: true }), "E-VAL-013 に開始の理由は出ない").toHaveCount(0);
  await expect(page.locator('[data-state="error"]'), "赤い箱は出ない").toHaveCount(0);
  await expect(title).toHaveValue("断られても残る題名");
});

// ---- モックの置き場（実 Chrome） ----

test("K431-UI-001 索引 /dev/mock/f4 に MOCKS の状態の数だけリンク（/dev/mock/f4/<状態>）が過不足なく在る", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/f4"))?.status()).toBe(200);
  const links = page.locator('a[href^="/dev/mock/f4/"]');
  await expect(links).toHaveCount(ALL.length);
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect([...hrefs].sort()).toEqual(ALL.map((id) => `/dev/mock/f4/${id}`).sort());
});

/** MOCKS の全部の状態を幅 w で開き、「この状態はまだありません」と横のはみ出しを数える */
async function allStatesAt(page: Page, w: number) {
  await guard(page);
  const bad: string[] = [];
  for (const id of ALL) {
    await openState(page, id, w);
    if ((await page.getByText("この状態はまだありません").count()) > 0) bad.push(`${id}：この状態はまだありません`);
    const o = await overflowX(page);
    if (o !== 0) bad.push(`${id}：横溢れ ${o}px`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
}

test("K431-UI-002 幅 375：MOCKS の全部の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({
  page,
}) => {
  await allStatesAt(page, 375);
});

test("K431-UI-003 幅 768：MOCKS の全部の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({
  page,
}) => {
  await allStatesAt(page, 768);
});

test("K431-UI-004 幅 1440：MOCKS の全部の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({
  page,
}) => {
  await allStatesAt(page, 1440);
});

test("K431-UI-005 MOCKS の全部の状態で pageerror と hydration の知らせが 0", async ({ page }) => {
  await guard(page);
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) errs.push(m.text());
  });
  for (const id of ALL) await openState(page, id, 1440);
  expect(errs).toEqual([]);
});
