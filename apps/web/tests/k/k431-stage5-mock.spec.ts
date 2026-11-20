// K-431「段 5 の部品とモック（/dev/mock/f4 の 37 の状態）を本線に入れ、F4 の区画のファイルを今の見た目のまま置いて、
//   詳細・作る面・一覧の前からのファイルの呼び出しを差し替える（K-59 の葉・4-W0）」の試験
//   （実 Chrome と、ファイル・検査の道具を読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4（索引）と /dev/mock/f4/<状態>・本番の作る面 /tickets?new=1・詳細 /tickets/:id・空の一覧 /tickets（口は網の手前で差し替え）。
//   モックは本番と同じ部品（features/F4/<区画>/views.tsx・components/k）を決めた値で並べたもの（代表の OK は下絵を見た会話・11_tickets/K-431.md の UI-012）。
//   見ること：37 の状態が全部描ける・幅 375／768／1440 で横のはみ出し 0・状態の持ち主は画面の葉・区画のファイル 14 個が在って
//   前からのファイルから呼ばれる・区画のファイルは口を呼ばない・K-380 の差し込み口の形は変えない・正本の値の検査が緑・
//   作る面と詳細と空の一覧は「今のまま」（後ろの画面の葉が区画のファイルを本物にしても崩れない形：ラベルと押せない物のうち段 6 以降のものだけを見る）。
//   K431-UI-012（代表が下絵を見る）は人が確かめる行で、md の judge-skip に書いた（試験は置かない）。
//   前からの試験 2 本（create-ticket.spec.ts の K60-UI-021・k224-create-frame.spec.ts の K224-UI-028）は、K-437 が本物の状態（404・409）にするのに合わせて替えた（carry）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";
import { mockApi, openTicketSettled } from "../features/F5/approve-complete.harness";
import { loaded, mockCreate, openCreate } from "./create-mock";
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

/** 画面の葉と、その葉が本物にするモックの状態（11_tickets/K-431.md の MK-001・切り方.md 2 章） */
const LEAVES: Record<string, readonly string[]> = {
  "K-431": ["f4-more-menu"],
  "K-442": ["f4-create-text", "f4-create-checklist", "f4-create-table", "f4-create-missing", "f4-create-error"],
  "K-443": ["f4-parent-dialog", "f4-parent-none", "f4-parent-limit"],
  "K-444": ["f4-due-dialog", "f4-due-reason", "f4-due-past"],
  "K-445": ["f4-wt-auto", "f4-wt-pick", "f4-wt-none"],
  "K-446": ["f4-dup-pick", "f4-dup-dialog", "f4-dup-error"],
  "K-447": ["f4-edit-section", "f4-edit-conflict"],
  "K-448": ["f4-add-section", "f4-add-section-name", "f4-remove-section"],
  "K-449": ["f4-versions", "f4-versions-restore"],
  "K-450": ["f4-specs", "f4-specs-empty", "f4-spec-off", "f4-spec-edit", "f4-spec-add", "f4-spec-delete"],
  "K-451": ["f4-spec-lint"],
  "K-452": ["f4-links", "f4-links-empty", "f4-link-remove", "f4-link-add"],
  "K-453": ["f4-home-empty"],
};
const ALL = Object.values(LEAVES).flat();
const OWNER = new Map(Object.entries(LEAVES).flatMap(([k, ids]) => ids.map((id) => [id, k] as const)));

/** 区画のファイル 14 個：置き場（features/F4 から）・書き出す名前・呼ぶ前からのファイル（create-ticket の中は dir、ticket-list は list-empty）。
 *  lint-dialog は K-450 の test-spec-block が呼ぶので、この葉ではどこからも読まれない */
const SECTION_FILES: { file: string; name: string; callers: string[] }[] = [
  { file: "sections/section-fields.tsx", name: "SectionFields", callers: ["create-ticket/create-sections.tsx"] },
  { file: "sections/section-body.tsx", name: "SectionBody", callers: ["create-ticket/ticket-detail.tsx"] },
  { file: "sections/section-arrange.tsx", name: "SectionArrange", callers: ["create-ticket/ticket-detail.tsx"] },
  {
    file: "parent/parent-field.tsx",
    name: "ParentField",
    callers: ["create-ticket/create-ticket.tsx", "create-ticket/detail-panel.tsx"],
  },
  {
    file: "due/due-field.tsx",
    name: "DueField",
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

test("K431-MK-001 モックの状態は 37 個で、画面の葉 13 本（K-431 1・K-442 5・K-443 3・K-444 3・K-445 3・K-446 3・K-447 2・K-448 3・K-449 2・K-450 6・K-451 1・K-452 4・K-453 1）が持つ状態の和とちょうど同じ（余りも欠けも重なりも 0）", () => {
  const ids = mockEntries().map((e) => e.id);
  expect(ids.length).toBe(37);
  expect(new Set(ids).size, "同じ id が 2 つある").toBe(ids.length);
  expect([...ids].sort()).toEqual([...ALL].sort());
});

test("K431-MK-002 各状態の持ち主は画面の葉（口の葉 K-432〜K-441 を指さない）・screen は tickets。leaf の欄と K-0 の字が mocks.tsx に無い", () => {
  const entries = mockEntries();
  expect(entries.length, "ticket を持つ状態が 37 個ない").toBe(37);
  const bad = entries
    .filter((e) => OWNER.get(e.id) !== e.ticket || e.screen !== "tickets")
    .map((e) => `${e.id}：${e.ticket}・${e.screen}（正は ${OWNER.get(e.id) ?? "無い"}）`);
  expect(bad, bad.join("\n")).toEqual([]);
  const src = read(MOCKS_SRC);
  expect(src).not.toMatch(/\bleaf:/);
  expect(src).not.toMatch(/\bK-0\b/);
});

test("K431-MK-003 写しを撮る台本（mock-shots.mjs）は f4 の mocks.tsx の状態を全部、幅 375・768・1440 で /dev/mock/f4 から撮る", () => {
  const src = read(SHOTS_SRC);
  expect(src).toMatch(/mock\/f4\/mocks\.tsx|mock\/\$\{[a-z]+\}\/mocks\.tsx/);
  expect(src).toMatch(/\/dev\/mock\/f4|\/dev\/mock\/\$\{/);
  expect(src).toContain('process.argv[3] ?? "f4"');
  expect(src).toMatch(/375[\s\S]{0,20}768[\s\S]{0,20}1440/);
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

test("K431-MK-005 道の一覧：/dev/mock/f4 と /dev/mock/f4/f4-create-text が作った道", () => {
  expect(isBuilt("/dev/mock/f4")).toBe(true);
  expect(isBuilt("/dev/mock/f4/f4-create-text")).toBe(true);
});

test("K431-SL-001 区画のファイル 14 個が在り、それぞれ決めた名前の部品と props の型（<名前>Props）を書き出す", () => {
  expect(SECTION_FILES.length).toBe(14);
  const bad: string[] = [];
  for (const s of SECTION_FILES) {
    const p = join(F4, s.file);
    if (!existsSync(p)) {
      bad.push(`${s.file} が無い`);
      continue;
    }
    const c = code(read(p));
    if (!new RegExp(`export function ${s.name}\\b`).test(c)) bad.push(`${s.file} が ${s.name} を書き出さない`);
    if (!new RegExp(`export (interface|type) ${s.name}Props\\b`).test(c))
      bad.push(`${s.file} が ${s.name}Props を書き出さない（後ろの葉が props の形を読む）`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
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

test("K431-SL-003 区画のファイルは口を呼ばない・路を使わない：fetch・lib/api・call(・useRouter・useQuery・lib/auth・useEffect が 14 個のどれにも無い（本物の値と動きは後ろの画面の葉がつなぐ）", () => {
  const bad: string[] = [];
  for (const s of SECTION_FILES) {
    const p = join(F4, s.file);
    if (!existsSync(p)) {
      bad.push(`${s.file} が無い`);
      continue;
    }
    const c = code(read(p));
    if (/\bfetch\(|lib\/api|\bcall\(|useRouter|useQuery|useMutation|from "@\/lib\/auth|useEffect/.test(c))
      bad.push(`${s.file}：口・路・見張りを使う`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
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

test("K431-SL-006 親の欄は今の欄のまま：parent-field.tsx は作る面で今の ParentPicker（parent-picker.tsx）を描き、詳細の「親」は今と同じ空。parent-picker.tsx は残る（小窓に置き換えるのは K-443）", () => {
  const field = code(read(join(F4, "parent/parent-field.tsx")));
  expect(field).toMatch(/import \{ ParentPicker \} from "[^"]*create-ticket\/parent-picker"/);
  expect(field).toContain("<ParentPicker");
  expect(code(read(join(CT, "parent-picker.tsx")))).toMatch(/export function ParentPicker\b/);
});

test("K431-SL-007 作る面の道具の受け渡し：create-form.ts が CreateForm（draft・set・errors・kindId・scopeId・extra・setExtra）を書き出し、create-ticket.tsx は親・期限・業務の型の 3 つに form を渡し、作る口の体に extra を足す（後ろの葉が create-ticket.tsx を直さずに、区画のファイルの中から値を足せる）", () => {
  const form = code(read(join(CT, "create-form.ts")));
  expect(form).toMatch(/export interface CreateForm\b/);
  for (const k of ["draft", "set", "errors", "kindId", "scopeId", "extra", "setExtra"])
    expect(form, `CreateForm に ${k} が無い`).toMatch(new RegExp(`\\b${k}\\s*:`));
  const create = code(read(join(CT, "create-ticket.tsx")));
  for (const n of ["ParentField", "DueField", "WorkTypeField"])
    expect(create, `${n} に form を渡していない`).toMatch(new RegExp(`<${n}[^>]*\\bform=\\{form\\}`));
  expect(create).toMatch(/\.\.\.extra\b/);
  for (const [file, name] of [
    ["parent/parent-field.tsx", "ParentField"],
    ["due/due-field.tsx", "DueField"],
    ["work-type/work-type-field.tsx", "WorkTypeField"],
  ] as const)
    expect(code(read(join(F4, file))), `${name} が CreateForm を読まない`).toMatch(/CreateForm/);
});

test("K431-ST-001 前からの画面の試験 2 本は、K-437 が本物の状態にするのに合わせた：create-ticket.spec.ts の K60-UI-021 は E-VAL-014 を 404（not_found）、k224-create-frame.spec.ts の K224-UI-028 は E-VAL-015 を 409（conflict）で答える（422 でない）。画面は code を先に見て欄に出すので、画面のコードは変えない", () => {
  const a = read(join(WEB, "tests/features/F4/create-ticket.spec.ts"));
  expect(a).toMatch(/status:\s*404,\s*body:\s*\{\s*error:\s*"not_found",\s*code:\s*"E-VAL-014"/);
  expect(a).not.toMatch(/status:\s*422,\s*body:\s*\{\s*error:\s*"validation",\s*code:\s*"E-VAL-014"/);
  const b = read(join(WEB, "tests/k/k224-create-frame.spec.ts"));
  expect(b).toMatch(/status:\s*409,[\s\S]{0,200}error:\s*"conflict",\s*code:\s*"E-VAL-015"/);
  expect(b).not.toMatch(/status:\s*422,[\s\S]{0,200}code:\s*"E-VAL-015"/);
  const screen = code(read(join(CT, "create-ticket.tsx")));
  expect(screen).toMatch(/code === "E-VAL-014"/);
  expect(screen).toMatch(/code === "E-VAL-015"/);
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

// ---- 作る面・詳細・空の一覧は今のまま（口は網の手前で差し替え） ----

test("K431-UI-006 作る面（幅 1440・/tickets?new=1）は今のまま：グループ・種別・題名・担当者・期限・業務の型の欄と「作る」「下書きのまま閉じる」が在り、「AI と話して作る」は押せない（段 6）。口は前からの 9 つだけ", async ({
  page,
}) => {
  const seen = recordApi(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  for (const name of ["グループ", "種別", "担当者"])
    await expect(page.getByRole("combobox", { name, exact: true }), name).toBeVisible();
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "期限", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "業務の型", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "作る", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "下書きのまま閉じる", exact: true })).toBeVisible();
  const how = page.getByLabel("作り方", { exact: true });
  await expect(how.getByText("自分で書く", { exact: true })).toBeVisible();
  const ai = how.getByText("AI と話して作る", { exact: true });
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

test("K431-UI-007 詳細（幅 1440・/tickets/:id）は今のまま：題名の h1・区画の見出し（目的・完了の条件・実施事項）と本文・子チケット・つながりの区画・右のパネルの行の名前（担当者・業務の型・承認する人・期限・親ほか）が在り、段 6 のものの「やり取り」「〈名前〉のAI と話す」は押せない。口は前からの 6 つだけ", async ({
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
  for (const name of ["やり取り", "高本のAI と話す"]) {
    const it = page.getByRole("button", { name, exact: true });
    await expect(it, name).toHaveAttribute("aria-disabled", "true");
    await it.click({ force: true });
    expect(page.url(), name).toBe(before);
  }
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

test("K431-UI-009 作る面は幅 375・768・1440 で横のはみ出し 0", async ({ page }) => {
  await mockCreate(page);
  const bad: string[] = [];
  for (const w of [375, 768, 1440]) {
    await openCreate(page, w);
    await loaded(page);
    const o = await overflowX(page);
    if (o !== 0) bad.push(`幅 ${w}：横溢れ ${o}px`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K431-UI-010 詳細は幅 375・768・1440 で横のはみ出し 0", async ({ page }) => {
  await mockApi(page, { stage: "in_progress" });
  const bad: string[] = [];
  for (const w of [375, 768, 1440]) {
    await openTicketSettled(page, w);
    const o = await overflowX(page);
    if (o !== 0) bad.push(`幅 ${w}：横溢れ ${o}px`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K431-UI-011 空の一覧は幅 375・768・1440 で横のはみ出し 0", async ({ page }) => {
  await mockList(page, { list: () => ok([], { next_cursor: null }) });
  const bad: string[] = [];
  for (const w of [375, 768, 1440]) {
    await openList(page, "/tickets", w);
    await expect(page.locator('[data-state="empty"]')).toBeVisible();
    const o = await overflowX(page);
    if (o !== 0) bad.push(`幅 ${w}：横溢れ ${o}px`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

// ---- モックの置き場（実 Chrome） ----

test("K431-UI-001 索引 /dev/mock/f4 に 37 のリンク（/dev/mock/f4/<状態>）", async ({ page }) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/f4"))?.status()).toBe(200);
  const links = page.locator('a[href^="/dev/mock/f4/"]');
  await expect(links).toHaveCount(37);
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect([...hrefs].sort()).toEqual(ALL.map((id) => `/dev/mock/f4/${id}`).sort());
});

/** 37 の状態を幅 w で開き、「この状態はまだありません」と横のはみ出しを数える */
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

test("K431-UI-002 幅 375：37 の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({ page }) => {
  await allStatesAt(page, 375);
});

test("K431-UI-003 幅 768：37 の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({ page }) => {
  await allStatesAt(page, 768);
});

test("K431-UI-004 幅 1440：37 の状態が開き、「この状態はまだありません」が無く、横のはみ出し 0", async ({ page }) => {
  await allStatesAt(page, 1440);
});

test("K431-UI-005 37 の状態で pageerror と hydration の知らせが 0", async ({ page }) => {
  await guard(page);
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) errs.push(m.text());
  });
  for (const id of ALL) await openState(page, id, 1440);
  expect(errs).toEqual([]);
});
