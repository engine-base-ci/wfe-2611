// 丸い選択・四角い選択の置き換えの葉（K-1309〜K-1314）と部品の葉（K-642）が同じに使う道具（K-642 の切る段・2026-11-29）。
//   決まりの正本：~/.claude/rules/common/design-system.md §9（丸・四角は共通の部品だけ・印は字の 1 行目の真ん中・1px を超えたら赤）。
//   ・直書きの検査：scripts/ci/choice_direct_gate.py（visual-fidelity の写し）を --json で流し、葉が受け持つファイルの当たりだけを返す
//   ・置き場と本番の画面の測り：tests/_lib/choice-align.mjs（visual-fidelity の写し）で、置き場の流れの全部の状態と、
//     見た目の突き合わせに入れた組（04_design/fidelity.json の enrolled）を広い幅と狭い幅で測る
//   ・受け持ちの表：置き場の流れと突き合わせの組を、どの葉が測るかを 1 か所で持つ（K642-UI-005・008 が、受け持ちの無い流れと組を止める）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Browser, type Page } from "@playwright/test";
import { choiceAlignLines, choiceAlignOf } from "./choice-align.mjs";
import { FIDELITY_STATES } from "./fidelity-states";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const WEB = join(HERE, "../..");
export const MOCK_DIR = join(WEB, "app/(dev)/dev/mock");

/** 置き場の流れ（app/(dev)/dev/mock/<流れ>/page.tsx）を測る葉 */
export const MOCK_OWNERS: Record<string, string> = {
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

/** 突き合わせの組（fidelity.json の id）を測る葉。承認・完了・差し戻しの小窓と帯と承認の一覧は K-1311、ほかは K-1309 */
export function fidelityOwner(id: string): string {
  return /^(approve-modal|complete-modal|return-modal|approvals|approvals-empty|band-)/.test(id) ? "K-1311" : "K-1309";
}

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

/** 置き場の流れの全部の状態（索引のリンクの先）を幅 1440 と 375 で測る */
export async function measureMockFlow(page: Page, flow: string) {
  await guard(page);
  await open(page, `/dev/mock/${flow}`, 1440);
  const hrefs = await page
    .locator(`a[href^="/dev/mock/${flow}/"]`)
    .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))]);
  const states = hrefs.filter((h) => new RegExp(`^/dev/mock/${flow}/[^/?#]+$`).test(h)).sort();
  const bad: string[] = [];
  let measured = 0;
  for (const s of states) {
    for (const w of [1440, 375]) {
      if (w === 1440) await open(page, s, w);
      else await page.setViewportSize({ width: 375, height: 812 });
      const r = await choiceAlignOf(page);
      measured += r.measured;
      if (r.bad.length) bad.push(...choiceAlignLines(r, `${s}@${w}`));
    }
  }
  return { states: states.length, measured, bad };
}

/** 突き合わせの組の画面を、組の道具（FIDELITY_STATES）で整えて、組の幅の広い方と狭い方で測る。least は幅ごとの測った数の少ない方 */
export async function measureFidelity(browser: Browser, g: FidelityGroup) {
  const wide = Math.max(...g.widths);
  const narrow = Math.min(...g.widths);
  const page = await browser.newPage({ viewport: { width: wide, height: 1000 }, colorScheme: "light" });
  await FIDELITY_STATES[g.state]!(page, g.app);
  const bad: string[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (const w of wide === narrow ? [wide] : [wide, narrow]) {
    await page.setViewportSize({ width: w, height: 1000 });
    const r = await choiceAlignOf(page);
    least = Math.min(least, r.measured);
    if (r.bad.length) bad.push(...choiceAlignLines(r, `${g.id}@${w}`));
  }
  await page.close();
  return { least, bad, wide, narrow };
}
