// K-1375「待つ的が前の形にも当たり、口の答えを待たずに数える・?do= で開いた小窓を消す動きと競って一瞬だけ見て通す」を止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1375-WT-…）は 11_tickets/K-1375.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（段 v1.0.2 の全部の CI 46277655960）:
//   ① K691-UI-016：「書き終える」を押した後に article.k-f9-card が見えるのを待って公開の口を数えた。書いている形も同じ
//      article.k-f9-card なので、待ちは押した直後に通り、公開の口の頼みが着く前に数えて 0 になった
//   ② K820-UI-002：?do=also で開いた直後に小窓を探した。開く → URL から do を消す、の順を待たず、読み直しの 0 も描く前に数えていた
// 止める決まり:
//   WT-001 押した後（3 文以内に .click(・goto と reload は越えない）の待ちに、書いている形にも当たる CARD（article.k-f9-card）を使わない（READ を使う）
//   WT-002 goto(…?do=…) で開いた小窓は、URL の do が消えた後（toHaveURL の後）に見えることを確かめる。
//          3 文以内に小窓の中を操作する（pick・click・fill）試験は、操作が開いたままを確かめるので外す。
//          ?do= を関数で包んで開く形（openAt・openAs・path:・go）は見ない（チケットの検索に 7 件と訳）
//   WT-004 K820-UI-002 の読み直しは、1 人の口の答えと中身を待ってから「開き直さない」を数える
// 限り：待つ的が前の形にも当たるかは、字では CARD の形しか分からない。ほかの数え（419 か所）は v1.0.3 送り
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TESTS = join(ROOT, "apps", "web", "tests");

type Hit = { file: string; line: number; text: string };
type Scan = { cardWaits: number; cardBad: Hit[]; doGotos: number; doChecked: number; doActed: number; doBad: Hit[] };

const BROAD_CARD = /const CARD = "article\.k-f9-card";/;
const CARD_WAIT = /^await expect\(\w+\.locator\(CARD\)\)\.toBeVisible\(\);/;
const DO_GOTO = /\.goto\(`[^`]*\?do=[^`]*`\);/;
const DLG_VISIBLE = /^await expect\((\w+)\(page\)\)\.toBeVisible\(\);/;
const ACT = /\b(pick\(|\.click\(|\.fill\()/;

function specFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...specFiles(p));
    else if (n.endsWith(".spec.ts")) out.push(p);
  }
  return out;
}

/** 文の並び（空の行と // の注記の行を落とし、前後の空白を落とす）。行の番号を持つ */
function statements(text: string): { line: number; s: string }[] {
  return text
    .split("\n")
    .map((s, i) => ({ line: i + 1, s: s.trim() }))
    .filter((x) => x.s !== "" && !x.s.startsWith("//"));
}

export function scanSource(file: string, text: string): Scan {
  const r: Scan = { cardWaits: 0, cardBad: [], doGotos: 0, doChecked: 0, doActed: 0, doBad: [] };
  const st = statements(text);
  const broad = BROAD_CARD.test(text);
  st.forEach((x, i) => {
    if (broad && CARD_WAIT.test(x.s)) {
      r.cardWaits++;
      // 3 文前までさかのぼる。goto・reload は越えない（開き直した後の待ちは前の形に当たらない）
      const before: string[] = [];
      for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
        if (/\.(goto|reload)\(/.test(st[k]!.s)) break;
        before.push(st[k]!.s);
      }
      if (before.some((b) => b.includes(".click("))) r.cardBad.push({ file, line: x.line, text: x.s });
    }
    if (DO_GOTO.test(x.s)) {
      r.doGotos++;
      const after = st.slice(i + 1, i + 5).map((y) => y.s);
      if (after.slice(0, 3).some((a) => ACT.test(a) && !DLG_VISIBLE.test(a))) {
        r.doActed++;
        return;
      }
      // URL の do が消えた（toHaveURL）後に、小窓の toBeVisible が 1 つでもあれば確かめた（前に見ていてもいなくても）
      // URL の確かめは生の toHaveURL か、着いて落ち着くのを待つ expectArrived（K-1385 の 1 つの決まりで替えた形）
      const url = after.findIndex((a) => a.includes("toHaveURL(") || a.includes("expectArrived("));
      const again = url >= 0 && after.slice(url + 1).some((a) => DLG_VISIBLE.test(a));
      if (again) r.doChecked++;
      else r.doBad.push({ file, line: x.line, text: x.s });
    }
  });
  return r;
}

function scanTree(): Scan & { files: number } {
  const all: Scan & { files: number } = {
    cardWaits: 0,
    cardBad: [],
    doGotos: 0,
    doChecked: 0,
    doActed: 0,
    doBad: [],
    files: 0,
  };
  for (const p of specFiles(TESTS)) {
    const s = scanSource(relative(ROOT, p), readFileSync(p, "utf8"));
    all.files++;
    all.cardWaits += s.cardWaits;
    all.cardBad.push(...s.cardBad);
    all.doGotos += s.doGotos;
    all.doChecked += s.doChecked;
    all.doActed += s.doActed;
    all.doBad.push(...s.doBad);
  }
  return all;
}
const show = (h: Hit[]) => h.map((x) => `${x.file}:${x.line} ${x.text}`).join("\n");

describe("K-1375 待つ的と ?do= の小窓の確かめ", () => {
  it("K1375-WT-001 本物の木：押した後の待ちに、書いている形にも当たる CARD（article.k-f9-card）を使う所が 0（読んだ spec 300 本以上・CARD の待ち 4 か所以上）", () => {
    const t = scanTree();
    expect(t.files).toBeGreaterThanOrEqual(300);
    expect(t.cardWaits).toBeGreaterThanOrEqual(4);
    expect(t.cardBad, show(t.cardBad)).toEqual([]);
  });

  it("K1375-WT-002 本物の木：goto(…?do=…) で開いた小窓は、URL の do が消えた後にもう一度見えるのを確かめる（?do= の goto 7 か所以上・確かめ 5・小窓の中を操作 2）", () => {
    const t = scanTree();
    expect(t.doGotos).toBeGreaterThanOrEqual(7);
    expect(t.doBad, show(t.doBad)).toEqual([]);
    expect(t.doChecked).toBeGreaterThanOrEqual(5);
    expect(t.doActed).toBeGreaterThanOrEqual(2);
  });

  it("K1375-WT-003 作りもの：赤の形（押した後の CARD の待ち・小窓を見ただけ・URL を見て後に見直さない）は赤、緑の形（開いた後の CARD・押した後に開き直した CARD・READ・見直す・URL の後だけ見る・中を操作する）は 0", () => {
    const head = 'const CARD = "article.k-f9-card";\n';
    const red1 = scanSource(
      "r1",
      `${head}await done(page).click();\nawait expect(page.locator(CARD)).toBeVisible();\nexpect(mk.count("publish")).toBe(1);\n`,
    );
    const red2 = scanSource(
      "r2",
      `${head}await d.getByRole("button").click();\nawait expect(page.locator(DLG)).toHaveCount(0);\n// 注記\nawait expect(page.locator(CARD)).toBeVisible();\n`,
    );
    const red3 = scanSource(
      "r3",
      "await page.goto(`${PATH}?do=also`);\nawait expect(alsoDlg(page)).toBeVisible();\n});\n",
    );
    const red4 = scanSource(
      "r4",
      'await page.goto(`${PATH}?do=move`);\nawait expect(moveDlg(page)).toBeVisible();\nawait expect(page).toHaveURL(new RegExp(`${PATH}$`));\nexpect(mk.count("x")).toBe(0);\n',
    );
    expect([red1.cardBad.length, red2.cardBad.length, red3.doBad.length, red4.doBad.length]).toEqual([1, 1, 1, 1]);
    const green = scanSource(
      "g",
      `${head}await page.goto("/knowledge/x");\nawait expect(page.locator(CARD)).toBeVisible();\nawait done(page).click();\nawait expect(page.locator(READ)).toBeVisible();\n` +
        "await page.goto(`${PATH}?do=move`);\nawait expect(moveDlg(page)).toBeVisible();\nawait expect(page).toHaveURL(new RegExp(`${PATH}$`));\nawait expect(moveDlg(page)).toBeVisible();\n" +
        'await page.goto(`/members/${id}?do=also`);\nconst also = page.getByRole("dialog");\nawait pick(page, also.getByRole("combobox"), G.tokyo);\n' +
        "await page.goto(`${PATH}?do=remove`);\nawait expect(page).toHaveURL(new RegExp(`${PATH}$`));\nawait expect(dlg(page)).toBeVisible();\n" +
        "await openRaise(page).click();\nawait page.goto(`/knowledge/${P}`);\nawait expect(page.locator(CARD)).toBeVisible();\n",
    );
    expect([
      green.cardWaits,
      green.cardBad.length,
      green.doGotos,
      green.doChecked,
      green.doActed,
      green.doBad.length,
    ]).toEqual([2, 0, 3, 2, 1, 0]);
    // CARD が広い形でないファイル（READ を定めない・別の CARD）は数えない
    expect(
      scanSource("n", 'const CARD = ".k-card";\nawait x.click();\nawait expect(page.locator(CARD)).toBeVisible();\n')
        .cardWaits,
    ).toBe(0);
  });

  it("K1375-WT-004 K820-UI-002：読み直しの後、1 人の口の答え（getMember の数が増える）と中身（見出し・グループと役割）を待ってから、開き直さないを数える", () => {
    const text = readFileSync(join(TESTS, "k", "k820-member-groups.spec.ts"), "utf8");
    const i = text.indexOf('test("K820-UI-002');
    const body = text.slice(i, text.indexOf("\ntest(", i + 10));
    const r = body.indexOf("await page.reload();");
    const zero = body.indexOf("await expect(moveDlg(page)).toHaveCount(0);", r);
    expect(r).toBeGreaterThan(0);
    expect(zero).toBeGreaterThan(r);
    const between = body.slice(r, zero);
    expect(between).toContain('expect.poll(() => mk.count("getMember")).toBeGreaterThan(');
    expect(between).toContain('page.locator("h1", { hasText: "鈴木 一郎" })');
    expect(between).toContain("groupsCard(page)).toBeVisible()");
  });
});
