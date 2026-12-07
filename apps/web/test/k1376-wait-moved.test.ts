// K-1376「移った先が一瞬しか無い道を待つ・実行の仕事が済む前に［完了にする］を押しにいく」の 2 本の直しを止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1376-WT-…）は 11_tickets/K-1376.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（段 v1.0.2 の全部の CI 46285224921）:
//   K1008-UI-008：「見るのをやめる」で /ops へ移った後、外枠が本物の口 GET /api/v1/ops/shell を呼んで 403 → すぐ /ops/login へ。
//                 /ops にいたのは約 50ms で、toHaveURL(/\/ops$/) が取りこぼした
//   K770-M1-07  ：承認の直後、画面が承認の後の実行を読む前に PC が取って終えると、画面は「動いている → 終わった」の替わりを見ず
//                 チケットを読み直さないので、帯が止まったまま［完了にする］が出ず 15 秒で切れた（手元で本線でも 4 回に 1〜3 回）
// 止める決まり（直した 2 本だけを見る。同じ形の所はチケットの検索に件数と訳）:
//   WT-001 K1008-UI-008 は 2 回目の「見るのをやめる」を押す前に、運営の外枠の口と一覧の口（/api/v1/ops/(shell|workspaces)）の作り物を置き、
//          押した後に外枠の口を読んだことを poll で待ってから、もう一度 /ops にいることを見る
//   WT-002 K770-M1-07 は承認の後、PC に取らせる（takeSoon）前に帯が実行待ち（MSG.queued）になるのを待ち、
//          実行の仕事を終えた（finish）後、［完了にする］を押す前に帯の完了の案内（MSG.completeHint）が見えるのを待つ
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");

/** test("<ID> …") の本体（次の test( の前まで）。見つからなければ空 */
export function bodyOf(text: string, id: string): string {
  const start = text.indexOf(`test("${id} `);
  if (start < 0) return "";
  const next = text.indexOf("\ntest(", start + 1);
  return text.slice(start, next < 0 ? text.length : next);
}

/** WT-001 の決まり：外枠の口の作り物 → 2 回目の押し → URL → 外枠を読んだ poll → もう一度 URL */
export function checkPeek(body: string): string[] {
  const bad: string[] = [];
  const route = /page\.route\(\/\\\/api\\\/v1\\\/ops\\\/\(shell\|workspaces\)/;
  const clicks = [...body.matchAll(/await stopBtn\.click\(\);/g)].map((m) => m.index ?? -1);
  if (clicks.length < 2) bad.push("「見るのをやめる」を 2 回押していない");
  const second = clicks[1] ?? -1;
  const ir = body.search(route);
  if (ir < 0) bad.push("運営の外枠と一覧の口（/api/v1/ops/(shell|workspaces)）の作り物が無い");
  else if (second >= 0 && ir > second) bad.push("作り物を 2 回目の押しより後に置いている");
  const after = second >= 0 ? body.slice(second) : "";
  const poll = after.search(/expect\.poll\(\(\) => ops[^)]*\)\.toContain\("GET \/api\/v1\/ops\/shell"\)/);
  if (poll < 0) bad.push("押した後に外枠の口を読んだことを poll で待っていない");
  // もう一度 /ops を見る形は生の toHaveURL か expectArrived（K-1385 の 1 つの決まりで替えた形）
  // expect(page).toHaveURL で締め、.not.toHaveURL と旗つき（/…/i）を数えない。閉じは ) か ,
  else if (!/(?:expect\(page\)\.toHaveURL\(|expectArrived\(page, )\/\\\/ops\$\/[,)]/.test(after.slice(poll)))
    bad.push("外枠を読んだ後にもう一度 /ops にいることを見ていない");
  return bad;
}

/** WT-002 の決まり：承認 → 帯の実行待ち → PC が取る（takeSoon）→ finish → 帯の完了の案内 → ［完了にする］ */
export function checkComplete(body: string): string[] {
  const bad: string[] = [];
  const approved = body.indexOf('expect((await decided).status(), "承認の口が受ける").toBe(201);');
  const take = body.indexOf("await takeSoon(r");
  const fin = body.indexOf("r.w.finish(exec.job_id");
  const click = body.indexOf("await completeBtn(page).click();");
  if (approved < 0) bad.push("承認の口の答えを待っていない");
  if (take < 0) bad.push("PC が実行の仕事を取る takeSoon が無い");
  if (fin < 0) bad.push("実行の仕事を終える finish(exec.job_id …) が無い");
  if (click < 0) bad.push("［完了にする］を押していない");
  if (bad.length > 0) return bad;
  if (!(approved < take && take < fin && fin < click)) return ["承認 → 取る → 終える → 押す の順でない"];
  if (!/await expect\(execBand\(page\)[^;]*\)\.toContainText\(MSG\.queued\);/.test(body.slice(approved, take)))
    bad.push("PC に取らせる前に、画面の帯が実行待ち（MSG.queued）になるのを待っていない");
  if (
    !/await expect\(execBand\(page\)\.getByText\(MSG\.completeHint\)[^;]*\)\.toBeVisible\(\);/.test(
      body.slice(fin, click),
    )
  )
    bad.push("押す前に帯の完了の案内（MSG.completeHint）を待っていない");
  return bad;
}

describe("K-1376 移った先・実行の済みを待ってから見る（字を読む）", () => {
  it("K1376-WT-001 K1008-UI-008：2 回目の「見るのをやめる」の前に運営の外枠と一覧の口の作り物を置き、外枠を読んだのを待ってから /ops を見る", () => {
    const body = bodyOf(read("apps/web/tests/k/k1008-stop-peek.spec.ts"), "K1008-UI-008");
    expect(body, "K1008-UI-008 の本体が読めた").not.toBe("");
    expect(checkPeek(body)).toEqual([]);
  });

  it("K1376-WT-002 K770-M1-07：承認の後に帯の実行待ちを待ってから PC に取らせ、終えた後に帯の完了の案内を待ってから［完了にする］を押す", () => {
    const text = read("apps/web/tests/skeleton/k770-talk-create-check-approve.spec.ts");
    expect(text, "帯の完了の案内の字を持つ").toMatch(/completeHint: "完了の条件を確かめて完了にしてください"/);
    expect(text, "帯の実行待ちの字を持つ").toMatch(/queued: "実行待ち ・ PC が受け取るのを待っています"/);
    const body = bodyOf(text, "K770-M1-07");
    expect(body, "K770-M1-07 の本体が読めた").not.toBe("");
    expect(checkComplete(body)).toEqual([]);
  });

  it("K1376-WT-003 検査が当てる形と当てない形（作りもの）", () => {
    const peekOk = [
      'test("K1008-UI-008 x", async () => {',
      "  await stopBtn.click();",
      "  await page.route(/\\/api\\/v1\\/ops\\/(shell|workspaces)(\\?|$)/, (r) => r.fulfill());",
      "  await stopBtn.click();",
      "  await expect(page).toHaveURL(/\\/ops$/);",
      '  await expect.poll(() => ops, "読んだ").toContain("GET /api/v1/ops/shell");',
      "  await expect(page).toHaveURL(/\\/ops$/);",
    ].join("\n");
    expect(checkPeek(peekOk)).toEqual([]);
    // 最後の /ops の確かめが expectArrived の形（K-1385 の 1 つの決まり）でも緑
    const peekArrived = peekOk.replace(
      /\n {2}await expect\(page\)\.toHaveURL\(\/\\\/ops\$\/\);$/,
      '\n  await expectArrived(page, /\\/ops$/, { message: "x" });',
    );
    expect(peekArrived).toContain('expectArrived(page, /\\/ops$/, { message: "x" })');
    expect(checkPeek(peekArrived)).toEqual([]);
    // poll の後が .not.toHaveURL(/\/ops$/) だけなら、もう一度 /ops を見たことにならない
    const peekNot = peekOk.replace(
      /\n {2}await expect\(page\)\.toHaveURL\(\/\\\/ops\$\/\);$/,
      "\n  await expect(page).not.toHaveURL(/\\/ops$/);",
    );
    expect(peekNot).toContain("not.toHaveURL(/\\/ops$/)");
    expect(checkPeek(peekNot)).toEqual(["外枠を読んだ後にもう一度 /ops にいることを見ていない"]);
    expect(checkPeek(peekOk.replace(/ {2}await page\.route[^\n]*\n/, ""))).toHaveLength(1);
    expect(checkPeek(peekOk.replace(/ {2}await expect\.poll[^\n]*\n/, ""))).toEqual([
      "押した後に外枠の口を読んだことを poll で待っていない",
    ]);
    expect(checkPeek(peekOk.replace(/\n {2}await expect\(page\)\.toHaveURL\(\/\\\/ops\$\/\);$/, ""))).toEqual([
      "外枠を読んだ後にもう一度 /ops にいることを見ていない",
    ]);
    const lateRoute = [
      "  await stopBtn.click();",
      "  await stopBtn.click();",
      "  await page.route(/\\/api\\/v1\\/ops\\/(shell|workspaces)(\\?|$)/, (r) => r.fulfill());",
      '  await expect.poll(() => ops).toContain("GET /api/v1/ops/shell");',
      "  await expect(page).toHaveURL(/\\/ops$/);",
    ].join("\n");
    expect(checkPeek(lateRoute)).toEqual(["作り物を 2 回目の押しより後に置いている"]);

    const doneOk = [
      '  expect((await decided).status(), "承認の口が受ける").toBe(201);',
      '  await expect(execBand(page), "読んだ").toContainText(MSG.queued);',
      '  const exec = await takeSoon(r, "届く");',
      "  expect(await r.w.finish(exec.job_id, {})).toMatchObject({ status: 201 });",
      '  await expect(execBand(page).getByText(MSG.completeHint), "案内").toBeVisible();',
      "  await completeBtn(page).click();",
    ].join("\n");
    expect(checkComplete(doneOk)).toEqual([]);
    expect(checkComplete(doneOk.replace(/ {2}await expect\(execBand\(page\)\.getByText[^\n]*\n/, ""))).toEqual([
      "押す前に帯の完了の案内（MSG.completeHint）を待っていない",
    ]);
    expect(checkComplete(doneOk.replace(/ {2}await expect\(execBand\(page\), "読んだ"[^\n]*\n/, ""))).toEqual([
      "PC に取らせる前に、画面の帯が実行待ち（MSG.queued）になるのを待っていない",
    ]);
    const lateWait = doneOk.replace(
      /( {2}await expect\(execBand\(page\), "読んだ"[^\n]*\n)( {2}const exec[^\n]*\n)/,
      "$2$1",
    );
    expect(checkComplete(lateWait)).toEqual([
      "PC に取らせる前に、画面の帯が実行待ち（MSG.queued）になるのを待っていない",
    ]);
    expect(bodyOf('test("K1-X a", () => {});', "K1-Y")).toBe("");
  });
});
