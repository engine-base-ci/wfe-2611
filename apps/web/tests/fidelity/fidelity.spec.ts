// K-216 キャンバスとの見た目の突き合わせ（実 Chrome・本番の形で組み立てた画面の上）。
//   設定 04_design/fidelity.json の組のうち、突き合わせに入れた組（enrolled）だけを、組の幅ごとに 1 本ずつ流す。
//   キャンバスの絵（04_design/canvas/<絵>.dc.html）と画面（組の app の道を、画面を整える道具 FIDELITY_STATES[組の state] で整えた後）を
//   同じ幅で描き、組の値（大きさ・色・太さ・書体・幅と高さ）を比べる。1 つでも違えば赤（比べ方は scripts/ci/fidelity_compare.mjs）。
//   入れていない組は流さない（持ち主の画面のチケットが直して enrolled にする・入れた組は外せない＝scripts/ci/fidelity_config.py）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { compareRows, mismatches, readVals } from "../../../../scripts/ci/fidelity_compare.mjs";
import { FIDELITY_STATES } from "../_lib/fidelity-states";

interface Pair {
  name: string;
  canvas: string;
  app: string;
  props: string[];
}
interface Group {
  id: string;
  canvas: string;
  app: string;
  state: string;
  widths: number[];
  pairs: Pair[];
  owner: string;
  enrolled: boolean;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const CFG = JSON.parse(readFileSync(join(ROOT, "04_design/fidelity.json"), "utf8")) as { groups: Group[] };
const ENROLLED = CFG.groups.filter((g) => g.enrolled);

test("K216-VF-013 設定を読み、組が 1 つ以上在り、入れた組はどれも画面を整える道具を持つ（入れた組の数を出す）", () => {
  expect(CFG.groups.length).toBeGreaterThan(0);
  for (const g of ENROLLED) expect(FIDELITY_STATES[g.state], `${g.id} の state ${g.state}`).toBeTruthy();
  test
    .info()
    .annotations.push({ type: "突き合わせに入れた組", description: `${ENROLLED.length} / ${CFG.groups.length}` });
});

for (const g of ENROLLED) {
  for (const w of g.widths) {
    test(`K216-VF-014 ${g.id}（${g.canvas}）幅 ${w}：組の値がキャンバスと同じ`, async ({ browser }) => {
      const canvasPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await canvasPage.goto(pathToFileURL(join(ROOT, `04_design/canvas/${g.canvas}.dc.html`)).href);
      await canvasPage.evaluate(() => document.fonts.ready);
      const canvasVals = await readVals(canvasPage, g.pairs, "canvas");
      await canvasPage.close();

      const appPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await FIDELITY_STATES[g.state]!(appPage, g.app);
      await appPage.evaluate(() => document.fonts.ready);
      const appVals = await readVals(appPage, g.pairs, "app");
      await appPage.close();

      const rows = compareRows(g.pairs, canvasVals, appVals);
      const bad = rows.filter((r) => !r.ok).map((r) => `${r.part}・${r.prop}：キャンバス ${r.canvas} ／ 画面 ${r.app}`);
      expect(mismatches(rows), bad.join("\n")).toBe(0);
    });
  }
}
