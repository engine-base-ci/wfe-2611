// 丸い選択・四角い選択の置き換えの葉（K-1309〜K-1315）と部品の葉（K-642）が同じに使う道具（K-642 の切る段・2026-11-29）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9（丸・四角は共通の部品だけ・印は字の 1 行目の真ん中・1px を超えたら赤・何も測っていないのに緑にしない）。
//   ・受け持ちの表 CHOICE_FILES：直書きの検査（scripts/ci/choice_direct_gate.py・visual-fidelity の 2026-11-29 の版）が本線 b05d95102c で出した
//     49 ファイル 95 か所と Bridge の窓の 1 ファイルの、受け持ちの葉と「どの頁で測るか」。表の外のファイルの直書きは K642-UI-006 が止め、
//     頁がそのファイルに届かない・測る頁も訳も無いファイルは各葉の UI-001 が止める
//   ・印の持ち主：印（input）から近い順に先祖をたどり（自分を含む）、葉ごとの当て先（LEAF_SCOPES）に最初に当たった葉の物とする。
//     どの葉にも当たらない印は、その置き場の流れの受け持ち（MOCK_OWNERS）か組の受け持ち（fidelityOwner）の物。
//     自分の葉の物でない印は見えなくして（visibility:hidden）から測る
//     ＝ 1 つの置き場に別の葉の物が出ても、その葉の受け持ちの部分だけを測り、違う葉を戻さない。
//     置き換える葉は、置き換えた Checkbox・Radio の className（label に付く・字の無い印は input に付く）に、自分の当て先に当たるクラスを必ず持たせる
//   ・下限：受け持ちのファイルを描く頁は、幅 1440 で測った自分の印（字のある印＋字の無い印）の数が下限より少なければ赤（§9 の 6）
//   ・測る関数は tests/_lib/choice-align.mjs（visual-fidelity の scripts/choice_align.mjs の写し）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, type Browser, type Page } from "@playwright/test";
import { choiceAlignLines, choiceAlignOf } from "./choice-align.mjs";
import { FIDELITY_STATES } from "./fidelity-states";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const WEB = join(HERE, "../..");
export const MOCK_DIR = join(WEB, "app/(dev)/dev/mock");
export const LEAVES = ["K-642", "K-1309", "K-1310", "K-1311", "K-1312", "K-1313", "K-1314", "K-1315"] as const;
export type Leaf = (typeof LEAVES)[number];

/** 置き場の流れ（app/(dev)/dev/mock/<流れ>/page.tsx）の受け持ち。どの葉の当て先にも当たらない印は、この葉の物として測る */
export const MOCK_OWNERS: Record<string, Leaf> = {
  f1: "K-1309",
  f2: "K-1309",
  f3: "K-1309",
  "f3-pc": "K-1309",
  f4: "K-1309",
  f6: "K-1309",
  k190: "K-1309",
  f4v2: "K-1310",
  "f4v2-editor": "K-1310",
  f5: "K-1311",
  f7: "K-1311",
  f8: "K-1312",
  f9: "K-1312",
  f10: "K-1313",
  f11: "K-1314",
  "f12-ops": "K-1314",
  "f12-ops-invoice": "K-1314",
  "f12-ops-setup": "K-1314",
  "f12-ops2": "K-1314",
  "f12-user": "K-1314",
};

/** 葉ごとの印の当て先（CSS のセレクタ・印から近い順の先祖に当てる・自分を含む） */
export const LEAF_SCOPES: Record<string, string[]> = {
  "K-1309": [
    ".cmem",
    "[data-notify]",
    '[class*="k-terms-"]',
    '[class*="k-pc-"]',
    '[class*="k-create-check"]',
    '[class*="k-list-"]',
  ],
  "K-1310": ['[class*="k-f4d-"]', '[class*="k-f4-"]'],
  "K-1311": ['[class*="k-more-"]', '[class*="k-room-"]', '[class*="k-f7-"]'],
  "K-1312": ['[class*="k-hnd-"]', '[class*="k-ap-"]', '[class*="k-f9-"]', '[class*="k-f9s-"]'],
  "K-1313": ['[class*="k-f10"]'],
  "K-1314": ['[class*="k-f11"]', '[class*="k-uh-"]', '[class*="k-op-"]'],
};

/**
 * 測る頁。
 *   mock＝置き場の流れの全部の状態（索引のリンクの先）。当て先で持ち主を分ける
 *   page＝開発用の 1 つの頁（source はその頁のソース）。own なら頁の全部の印を自分の物として測る（受け持ちのファイルだけを描く頁）
 *   fid＝突き合わせの組（measureFidelity で測る）
 *   file＝素の HTML のファイル（Bridge の窓）。頁の全部の印を自分の物として測る
 *   min＝幅 1440 で測った自分の印（字のある印＋字の無い印）の下限（無ければ 1）
 */
export type ChoicePage =
  | { kind: "mock"; flow: string }
  | { kind: "page"; path: string; source: string; own?: boolean; min?: number }
  | { kind: "fid"; id: string }
  | { kind: "file"; path: string; min?: number };
export interface ChoiceFile {
  leaf: Leaf;
  pages: ChoicePage[];
  /** 丸・四角を描かない（検査の当たりが的の字・検索の欄など）。測る頁を持たない訳 */
  norender?: string;
}
const mock = (flow: string): ChoicePage => ({ kind: "mock", flow });
const W = "apps/web/";
const DEV = `${W}app/(dev)/dev`;
/** K-1309 が作る開発用の頁：知らせの設定（NotifyToggles）の四角 2 つと、会話の「記憶に使わない」（MemoryToggle）を、口もログインも無しで描く */
const CHOICE_AI: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-ai",
  source: `${DEV}/k/choice-ai/page.tsx`,
  own: true,
  min: 3,
};
/** K-1310 が作る開発用の頁：会社の項目の入力（CustomInput）の「複数選ぶ」（選択肢 2 つ）と「チェック」を描く */
const CHOICE_F4: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-f4",
  source: `${DEV}/k/choice-f4/page.tsx`,
  own: true,
  min: 3,
};
/** 確認項目の欄の置き場（K-450・在る）の作る面に 2 行（行の頭の四角は字の無い印） */
const F4_SPECS: ChoicePage = {
  kind: "page",
  path: "/dev/f4-specs?mode=create&n=2",
  source: `${DEV}/f4-specs/page.tsx`,
  own: true,
  min: 2,
};
/** K-1314 が作る開発用の頁：ひな形の項目の小窓（TemplateItemDialog）を part=field で開いて「必須」の四角を描く（色の丸は札の形で不透明度 0） */
const CHOICE_OPS: ChoicePage = {
  kind: "page",
  path: "/dev/k/choice-ops?part=field",
  source: `${DEV}/k/choice-ops/page.tsx`,
  own: true,
  min: 1,
};
/** 直書きの検査の当たりの 49 ファイル（本線 b05d95102c・スキルの 2026-11-29 の版で 95 か所）と Bridge の窓（例外・部品と同じ形で書く） */
export const CHOICE_FILES: Record<string, ChoiceFile> = {
  [`${W}components/k/search-field.tsx`]: {
    leaf: "K-642",
    pages: [],
    norender:
      "検索の欄（type=search）。spread を type の前に置き直して検査が type を読める形にするだけで、丸・四角を描かない",
  },
  [`${W}components/ai/composer.tsx`]: { leaf: "K-1309", pages: [CHOICE_AI] },
  [`${W}components/ai/settings.tsx`]: { leaf: "K-1309", pages: [CHOICE_AI] },
  [`${W}features/F1/consent-terms/consent-terms.tsx`]: {
    leaf: "K-1309",
    pages: [{ kind: "fid", id: "consent-terms" }],
  },
  [`${W}features/F3/connect-pc/pc-row-parts.tsx`]: { leaf: "K-1309", pages: [mock("f3-pc")] },
  [`${W}features/F4/create-ticket/notify-picker.tsx`]: { leaf: "K-1309", pages: [mock("f4")] },
  [`${W}features/F4/ticket-list/list-columns.tsx`]: { leaf: "K-1309", pages: [mock("f4")] },
  [`${W}features/F4/ticket-list/list-table.tsx`]: { leaf: "K-1309", pages: [mock("f4")] },
  [`${W}features/F4/doc/create-views.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/doc/detail-extra.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/doc/editor/doc-view-live.tsx`]: { leaf: "K-1310", pages: [mock("f4v2-editor")] },
  [`${W}features/F4/doc/editor/doc-view.tsx`]: { leaf: "K-1310", pages: [mock("f4v2-editor")] },
  [`${W}features/F4/doc/views.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/duplicate/views.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/items/custom-input.tsx`]: { leaf: "K-1310", pages: [CHOICE_F4] },
  [`${W}features/F4/links/views.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/parent/views.tsx`]: { leaf: "K-1310", pages: [mock("f4v2")] },
  [`${W}features/F4/specs/spec-row.tsx`]: { leaf: "K-1310", pages: [F4_SPECS] },
  [`${W}features/F5/approve-complete/approve-confirm.tsx`]: { leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F5/approve-complete/return-dialog.tsx`]: {
    leaf: "K-1311",
    pages: [mock("f5"), { kind: "fid", id: "return-modal" }],
  },
  [`${W}features/F5/checks/approve-pending.tsx`]: { leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F5/more/choice.tsx`]: { leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F5/more/fills/queue-bulk.tsx`]: { leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F5/room/proposal.tsx`]: { leaf: "K-1311", pages: [mock("f5")] },
  [`${W}features/F7/delete/delete-dialogs.tsx`]: { leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/due/due-popover.tsx`]: { leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/gantt/move-impact-dialog.tsx`]: { leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/notice/notice-filter.tsx`]: { leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F7/saved/parts.tsx`]: { leaf: "K-1311", pages: [mock("f7")] },
  [`${W}features/F8/handover/views.tsx`]: { leaf: "K-1312", pages: [mock("f8")] },
  [`${W}app/(dev)/dev/mock/f8/mocks.tsx`]: { leaf: "K-1312", pages: [mock("f8")] },
  [`${W}features/F9/knowledge/dialogs.tsx`]: { leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/knowledge/ticket-views.tsx`]: { leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/settings/field-dialogs.tsx`]: { leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F9/settings/use-field-edit.ts`]: {
    leaf: "K-1312",
    pages: [],
    norender:
      "焦点を移す的の字（input[type=checkbox] の選び方）が検査に当たるだけで、丸・四角を描かない。的を部品のクラスに替える",
  },
  [`${W}features/F9/settings/views.tsx`]: { leaf: "K-1312", pages: [mock("f9")] },
  [`${W}features/F10/account/menu.tsx`]: { leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/account/notify.tsx`]: { leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/account/profile.tsx`]: { leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/member/dialog-remove.tsx`]: { leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F10/members/group-dialogs.tsx`]: { leaf: "K-1313", pages: [mock("f10")] },
  [`${W}features/F11/requests/dialogs.tsx`]: { leaf: "K-1314", pages: [mock("f11")] },
  [`${W}features/F11/share/views.tsx`]: { leaf: "K-1314", pages: [mock("f11")] },
  [`${W}features/F12/help/views.tsx`]: { leaf: "K-1314", pages: [mock("f12-user")] },
  [`${W}features/F12/ops/ops-parts.tsx`]: { leaf: "K-1314", pages: [mock("f12-ops")] },
  [`${W}features/F12/ops/views-team.tsx`]: { leaf: "K-1314", pages: [mock("f12-ops")] },
  [`${W}features/F12/ops2/notice-write-view.tsx`]: { leaf: "K-1314", pages: [mock("f12-ops2")] },
  [`${W}features/F12/ops2/template-item-dialog.tsx`]: { leaf: "K-1314", pages: [CHOICE_OPS] },
  [`${W}features/F12/ops2/views-notices.tsx`]: { leaf: "K-1314", pages: [mock("f12-ops2")] },
  "apps/bridge/src/renderer/index.html": {
    leaf: "K-1315",
    pages: [{ kind: "file", path: "apps/bridge/src/renderer/index.html", min: 3 }],
  },
};
export const filesOf = (leaf: Leaf): string[] =>
  Object.keys(CHOICE_FILES)
    .filter((f) => CHOICE_FILES[f]!.leaf === leaf)
    .sort();

/** 置き場の流れのフォルダ（page.tsx を持つ物）。後から段のモックが入っても拾う */
export const MOCK_FLOWS: string[] = existsSync(MOCK_DIR)
  ? readdirSync(MOCK_DIR)
      .filter((d) => existsSync(join(MOCK_DIR, d, "page.tsx")))
      .sort()
  : [];

export interface FidelityGroup {
  id: string;
  app: string;
  state: string;
  widths: number[];
  enrolled: boolean;
}
export const FIDELITY: FidelityGroup[] = (
  JSON.parse(readFileSync(join(ROOT, "04_design/fidelity.json"), "utf8")) as { groups: FidelityGroup[] }
).groups.filter((g) => g.enrolled);
/** 突き合わせの組を測る葉。承認・完了・差し戻しの小窓と帯と承認の一覧は K-1311、ほかは K-1309 */
export function fidelityOwner(id: string): Leaf {
  return /^(approve-modal|complete-modal|return-modal|approvals|approvals-empty|band-)/.test(id) ? "K-1311" : "K-1309";
}

// ---- 静的なつながり（頁のソースから import をたどって、受け持ちのファイルに届くか） ----

const EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs"];
const IMPORT_RX =
  /(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
function resolveImport(from: string, spec: string): string | null {
  let p: string;
  if (spec.startsWith("@/")) p = join(WEB, spec.slice(2));
  else if (spec.startsWith(".")) p = normalize(join(dirname(from), spec));
  else return null;
  for (const c of [p, ...EXTS.map((e) => p + e), ...EXTS.map((e) => join(p, `index${e}`))])
    if (existsSync(c) && statSync(c).isFile() && EXTS.some((e) => c.endsWith(e))) return c;
  return null;
}
function sourcesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sourcesUnder(p));
    else if (EXTS.some((e) => n.endsWith(e))) out.push(p);
  }
  return out;
}
/** 根のファイルから import をたどって届くファイル（ROOT からの相対） */
export function reachFrom(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = roots.map((r) => join(ROOT, r));
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(IMPORT_RX)) {
      const r = resolveImport(f, m[1] ?? m[2] ?? m[3]!);
      if (r) stack.push(r);
    }
  }
  return new Set([...seen].map((f) => f.slice(ROOT.length + 1)));
}
/** 測る頁がそのファイルに届くか（mock は流れのフォルダの全部・page は頁のソース・fid は組が在るか・file はそのファイル自身） */
export function pageReaches(page: ChoicePage, file: string): boolean {
  if (page.kind === "fid") return FIDELITY.some((g) => g.id === page.id);
  if (page.kind === "file") return page.path === file && existsSync(join(ROOT, file));
  if (page.kind === "mock" && !existsSync(join(MOCK_DIR, page.flow))) return false;
  const roots =
    page.kind === "mock" ? sourcesUnder(join(MOCK_DIR, page.flow)).map((p) => p.slice(ROOT.length + 1)) : [page.source];
  return reachFrom(roots).has(file);
}

// ---- 直書きの検査 ----

export interface GateResult {
  ok: boolean;
  files: number;
  direct: string[];
  errors: string[];
  exceptions: string[];
}
/** 直書きの検査を根で流す（終わり方 0 緑・1 直書きか設定の誤り・2 設定が無い）。出力の JSON を返す */
export function runChoiceGate(root = ROOT): { code: number; out: string; result: GateResult | null } {
  const p = spawnSync("python3", ["scripts/ci/choice_direct_gate.py", "--root", root, "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  let result: GateResult | null;
  try {
    result = JSON.parse(p.stdout) as GateResult;
  } catch {
    result = null;
  }
  return { code: p.status ?? -1, out: `${p.stdout}${p.stderr}`, result };
}
/** 直書きの当たり（「<ファイル>:<行> <形>：<字>」）のうち、files のどれかのもの */
export function directIn(files: readonly string[]): string[] {
  const r = runChoiceGate();
  expect(r.result, `choice_direct_gate.py の出力が JSON でない：\n${r.out}`).not.toBeNull();
  expect(r.result!.files, "直書きの検査が読んだファイルが少ない").toBeGreaterThan(100);
  const set = new Set(files);
  return r.result!.direct.filter((d) => set.has(d.split(":")[0]!));
}

const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** ファイルが共通の部品（components/k の Checkbox・Radio・RadioGroup のどれか）を import して使っているか */
export function usesChoiceParts(rel: string): boolean {
  const src = noComments(readFileSync(join(ROOT, rel), "utf8"));
  const imp = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](?:@\/components\/k|[./]+components\/k)["']/g)]
    .map((m) => m[1]!)
    .join(",");
  return ["Checkbox", "Radio", "RadioGroup"].some(
    (n) => new RegExp(`\\b${n}\\b`).test(imp) && new RegExp(`<${n}\\b`).test(src),
  );
}

// ---- 実ブラウザ ----

/** 口と本人の Bridge に届かせない（置き場は口を呼ばない） */
export async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "置き場は口を呼ばない" }));
}
export async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(path);
  expect(res?.status(), `${path} を開けない`).toBe(200);
  await page.locator("main").first().waitFor({ state: "visible" });
  await page.evaluate(() => document.fonts.ready);
}

/** 自分の葉の物でない印を見えなくする（ブラウザの中で動く・外の変数を使わない）。scopes が空なら全部が自分の物 */
function keepOwn(arg: { me: string; scopes: Record<string, string[]>; fallback: string }): number {
  const SEL = 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]';
  let own = 0;
  for (const el of document.querySelectorAll<HTMLElement>(SEL)) {
    let owner = arg.fallback;
    let best = Number.POSITIVE_INFINITY;
    for (const [leaf, sels] of Object.entries(arg.scopes)) {
      for (const sel of sels) {
        const hit = el.closest(sel);
        if (!hit) continue;
        let d = 0;
        for (let e: Element | null = el; e && e !== hit; e = e.parentElement) d += 1;
        if (d < best) {
          best = d;
          owner = leaf;
        }
      }
    }
    if (owner === arg.me) own += 1;
    else el.style.setProperty("visibility", "hidden", "important");
  }
  return own;
}
async function measureOwn(page: Page, me: Leaf, fallback: string, all: boolean) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(keepOwn, { me, scopes: all ? {} : LEAF_SCOPES, fallback: all ? me : fallback });
  return choiceAlignOf(page);
}

export interface OwnResult {
  /** 測った状態の数（mock は索引のリンクの先の数） */
  pages: number;
  /** 幅 1440 で測った自分の印（字のある印＋字の無い印）の数の合計 */
  count: number;
  bad: string[];
}
/** 1 つの測る頁で、自分の葉の印だけを幅 1440 と 375 で測る。mock は流れの全部の状態（索引のリンクの先） */
export async function measurePage(page: Page, cp: ChoicePage, me: Leaf): Promise<OwnResult> {
  const bad: string[] = [];
  let count = 0;
  const at = async (where: string, fallback: string, all: boolean, go: () => Promise<void>) => {
    await go();
    for (const w of [1440, 375]) {
      if (w === 375) await page.setViewportSize({ width: 375, height: 812 });
      const r = await measureOwn(page, me, fallback, all);
      if (w === 1440) count += r.measured + r.bare.length;
      if (r.bad.length) bad.push(...choiceAlignLines(r, `${where}@${w}`));
    }
  };
  await guard(page);
  if (cp.kind === "mock") {
    await open(page, `/dev/mock/${cp.flow}`, 1440);
    const hrefs = await page
      .locator(`a[href^="/dev/mock/${cp.flow}/"]`)
      .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))]);
    const states = hrefs.filter((h) => new RegExp(`^/dev/mock/${cp.flow}/[^/?#]+$`).test(h)).sort();
    expect(states.length, `/dev/mock/${cp.flow} の索引に状態のリンクが無い`).toBeGreaterThan(0);
    for (const s of states) await at(s, MOCK_OWNERS[cp.flow] ?? "", false, () => open(page, s, 1440));
    return { pages: states.length, count, bad };
  }
  if (cp.kind === "page") {
    await at(cp.path, me, cp.own === true, () => open(page, cp.path, 1440));
    return { pages: 1, count, bad };
  }
  if (cp.kind === "file") {
    await at(cp.path, me, true, async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(pathToFileURL(join(ROOT, cp.path)).href);
      await page.locator("main").first().waitFor({ state: "visible" });
    });
    return { pages: 1, count, bad };
  }
  throw new Error("fid の頁は measureFidelity で測る");
}

/** 突き合わせの組の画面を、組の道具（FIDELITY_STATES）で整えて、組の幅の広い方と狭い方で、自分の葉の印だけを測る。least は幅ごとの自分の印の数の少ない方 */
export async function measureFidelity(browser: Browser, g: FidelityGroup, me: Leaf) {
  const wide = Math.max(...g.widths);
  const narrow = Math.min(...g.widths);
  const page = await browser.newPage({ viewport: { width: wide, height: 1000 }, colorScheme: "light" });
  await FIDELITY_STATES[g.state]!(page, g.app);
  const bad: string[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (const w of wide === narrow ? [wide] : [wide, narrow]) {
    await page.setViewportSize({ width: w, height: 1000 });
    const r = await measureOwn(page, me, fidelityOwner(g.id), false);
    least = Math.min(least, r.measured + r.bare.length);
    if (r.bad.length) bad.push(...choiceAlignLines(r, `${g.id}@${w}`));
  }
  await page.close();
  return { least, bad, wide, narrow };
}

/** 葉が測る頁（fid は別）と下限：受け持ちのファイルを描く頁は min（無ければ 1）・受け持ちの流れでファイルを描かない物は 0 */
export function pagesOf(me: Leaf): { page: ChoicePage; floor: number; why: string }[] {
  const out = new Map<string, { page: ChoicePage; floor: number; why: string }>();
  const key = (p: ChoicePage) => JSON.stringify(p);
  for (const f of filesOf(me))
    for (const p of CHOICE_FILES[f]!.pages)
      if (p.kind !== "fid") {
        const was = out.get(key(p));
        const floor = p.kind === "mock" ? 1 : (p.min ?? 1);
        out.set(key(p), {
          page: p,
          floor,
          why: `${was ? `${was.why}・` : "受け持ちのファイルを描く頁："}${f.split("/").slice(-2).join("/")}`,
        });
      }
  for (const [flow, o] of Object.entries(MOCK_OWNERS))
    if (o === me && !out.has(key(mock(flow))))
      out.set(key(mock(flow)), {
        page: mock(flow),
        floor: 0,
        why: "受け持ちの流れ。この葉のファイルを描かないので下限 0（どの葉の当て先にも当たらない印だけを測る）",
      });
  return [...out.values()];
}
export const pageName = (p: ChoicePage): string =>
  p.kind === "mock" ? `/dev/mock/${p.flow}` : p.kind === "fid" ? `組 ${p.id}` : p.path;
