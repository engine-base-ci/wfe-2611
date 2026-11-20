// K-451「テスト仕様の抜けを点検する小窓（機械の点検の結果・見つかった行の「直す」・必須の確認が無いときの「足す」・自分で項目を足す欄）を契約の口 lintTestSpecs につなぐ」の試験
//   （実 Chrome・口は網の手前で差し替え：K-450 が持つ tests/k/test-spec-mock.ts の上・実装より先に積む）。
//   口の形は口の葉 K-436 の md（lintTestSpecs：体は {}・答えは { data: { missing, warnings } }・Item＝{ code, message, spec_ids, title }）と同じ。
//   点検の 6 つの code（no_specs・required_missing・required_off・empty_title・no_judge_type・duplicate_title）を、小窓の 4 つの見出し
//   （空の項目・判定の型が無い・同じ題名・必須の確認が無い）に分ける。文は口の message をそのまま出す（画面で文を作らない）。
//   「AI でも点検する」「足した項目を業務の型にも入れる」は押せない形（段 6・D-145.9）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { countWrites, expectInert } from "./kit";
import {
  DIALOG_PAIRS,
  SPEC_PAIRS,
  WIDTHS,
  block,
  choose,
  conflict,
  dialogOf,
  FORBIDDEN_TEXT,
  expectSameAsMock,
  failed,
  invalid,
  msg,
  openSpecs,
  overflowX,
  reloadSpecs,
  rowOf,
  spec,
  toastOf,
  useBox,
  type LintItem,
  type SpecApi,
} from "./test-spec-mock";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

// モック f4-spec-lint の表（判定の型が無い・題名が空・同じ題名）と、口が返す点検の答え
const G1 = spec("一次返信のメールが送られている", { params: { target: "送信済みの日時" } });
const G2 = spec("返信に回答の期日が書かれている", { judge_type: null, params: {} });
const G3 = spec("", { check_kind: "human", judge_type: null, params: {} });
const G4 = spec("送る前に文面を目で見る", { check_kind: "human", judge_type: null, params: {} });
const G5 = spec("送る前に文面を目で見る", { check_kind: "human", judge_type: null, params: {} });
const GAP: SpecApi[] = [G1, G2, G3, G4, G5];
const EMPTY: LintItem = {
  code: "empty_title",
  message: "題名が空白だけのテスト仕様があります",
  spec_ids: [G3.id],
  title: null,
};
const NOJUDGE: LintItem = {
  code: "no_judge_type",
  message: "① 機械の確認「返信に回答の期日が書かれている」に判定の型が決まっていません",
  spec_ids: [G2.id],
  title: "返信に回答の期日が書かれている",
};
const DUP: LintItem = {
  code: "duplicate_title",
  message: "同じ題名「送る前に文面を目で見る」のテスト仕様が 2 個あります",
  spec_ids: [G4.id, G5.id],
  title: "送る前に文面を目で見る",
};
const FOUND3 = { missing: [], warnings: [EMPTY, NOJUDGE, DUP] };

const openBtn = (page: Page): Locator => block(page).getByRole("button", { name: "抜けを点検する", exact: true });
/** 「抜けを点検する」を押して、結果が出る（足りないかもの数の札が出る）まで待つ */
async function openLint(page: Page): Promise<Locator> {
  await openBtn(page).click();
  const d = dialogOf(page, "抜けを点検する");
  await expect(d).toBeVisible();
  await expect(d.getByText(/^足りないかも \d+$/)).toBeVisible();
  return d;
}
const list = (d: Locator, name: string): Locator => d.getByRole("list", { name });

test("K451-UI-001 入口：「抜けを点検する」を押すと、口 lintTestSpecs が体 {} で 1 回呼ばれ（押す前は 0 回）、小窓「抜けを点検する」（補足「機械で見られる点検の結果（中身の良し悪しは見ません）」）が開く。一覧の口は読み直さない", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  expect(s.lints.length, "押す前").toBe(0);
  const reads = s.reads;
  const d = await openLint(page);
  await expect(d).toContainText("機械で見られる点検の結果（中身の良し悪しは見ません）");
  expect(s.lints.length).toBe(1);
  expect(s.lints[0]).toEqual({});
  expect(s.reads, "表は持っている物で点検する・読み直さない").toBe(reads);
});

test("K451-UI-002 結果（見つかった）：口が missing なし・warnings 3（empty_title・no_judge_type・duplicate_title）を返すと、札「足りないかも 3」「今ので足りている 1」。「足りないかも」の並びは口の順の 3 行で、見出しの札（空の項目・判定の型が無い・同じ題名）・口の message のままの文・「直す」。「今ので足りている」には「✓ 必須の確認はそろっている」だけ", async ({
  page,
}) => {
  await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  await expect(d.getByText("足りないかも 3", { exact: true })).toBeVisible();
  await expect(d.getByText("今ので足りている 1", { exact: true })).toBeVisible();
  const items = list(d, "足りないかも").getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("空の項目");
  await expect(items.nth(0)).toContainText(EMPTY.message);
  await expect(items.nth(1)).toContainText("判定の型が無い");
  await expect(items.nth(1)).toContainText(NOJUDGE.message);
  await expect(items.nth(2)).toContainText("同じ題名");
  await expect(items.nth(2)).toContainText(DUP.message);
  await expect(d.getByRole("button", { name: "直す", exact: true })).toHaveCount(3);
  await expect(list(d, "今ので足りている").getByRole("listitem")).toHaveText(["✓ 必須の確認はそろっている"]);
});

test("K451-UI-003 結果（全部足りている）：口が missing・warnings とも空を返すと、札「足りないかも 0」「今ので足りている 4」・「足りないかもしれない所は見つかりませんでした。」（role=status）・「今ので足りている」に 4 つの ✓（題名が空の項目は無い・① 機械の項目に、判定の型が決まっていないものは無い・同じ題名の項目は無い・必須の確認はそろっている）。「直す」は 0 個", async ({
  page,
}) => {
  await openSpecs(page);
  const d = await openLint(page);
  await expect(d.getByText("足りないかも 0", { exact: true })).toBeVisible();
  await expect(d.getByText("今ので足りている 4", { exact: true })).toBeVisible();
  await expect(
    d.getByRole("status").filter({ hasText: "足りないかもしれない所は見つかりませんでした。" }),
  ).toBeVisible();
  await expect(list(d, "今ので足りている").getByRole("listitem")).toHaveText([
    "✓ 題名が空の項目は無い",
    "✓ ① 機械の項目に、判定の型が決まっていないものは無い",
    "✓ 同じ題名の項目は無い",
    "✓ 必須の確認はそろっている",
  ]);
  await expect(d.getByRole("button", { name: "直す", exact: true })).toHaveCount(0);
});

test("K451-UI-004 入力：口の code を 4 つの見出しに分ける（実在する組：required_missing 2 件・required_off・empty_title・no_judge_type・duplicate_title。同じ見出しが 3 行並んでも行が重ならない）。no_specs（項目が 1 つも無いとき missing はこれだけ・K451-UI-006）・required_missing・required_off は「必須の確認が無い」、empty_title は「空の項目」、no_judge_type は「判定の型が無い」、duplicate_title は「同じ題名」。文は口の message のまま。口の順（missing → warnings）を並べ替えず、見つかった見出しは「今ので足りている」から外れる", async ({
  page,
}) => {
  const all: LintItem[] = [
    {
      code: "required_missing",
      message: "種別が必須とする確認「金額が合っている」がありません",
      spec_ids: [],
      title: "金額が合っている",
    },
    {
      code: "required_missing",
      message: "種別が必須とする確認「振込先が正しい」がありません",
      spec_ids: [],
      title: "振込先が正しい",
    },
  ];
  const warn: LintItem[] = [
    EMPTY,
    NOJUDGE,
    DUP,
    {
      code: "required_off",
      message: "種別が必須とする確認「添付に保守契約書が付いている」が OFF になっています",
      spec_ids: [G1.id],
      title: "添付に保守契約書が付いている",
    },
  ];
  await openSpecs(page, { specs: GAP, lintAnswer: { missing: all, warnings: warn } });
  const d = await openLint(page);
  await expect(d.getByText("足りないかも 6", { exact: true })).toBeVisible();
  await expect(d.getByText("今ので足りている 0", { exact: true })).toBeVisible();
  const items = list(d, "足りないかも").getByRole("listitem");
  const want: [string, string][] = [
    ["必須の確認が無い", "種別が必須とする確認「金額が合っている」がありません"],
    ["必須の確認が無い", "種別が必須とする確認「振込先が正しい」がありません"],
    ["空の項目", EMPTY.message],
    ["判定の型が無い", NOJUDGE.message],
    ["同じ題名", DUP.message],
    ["必須の確認が無い", "種別が必須とする確認「添付に保守契約書が付いている」が OFF になっています"],
  ];
  await expect(items).toHaveCount(6);
  for (const [i, [label, text]] of want.entries()) {
    await expect(items.nth(i), `${i + 1} 行目`).toContainText(label);
    await expect(items.nth(i), `${i + 1} 行目`).toContainText(text);
  }
  await expect(list(d, "今ので足りている").getByRole("listitem")).toHaveCount(0);
});

test("K451-UI-005 入口：見つかった行の「直す」。点検の小窓が閉じ、その項目の「テスト項目を直す」小窓が開く（空の項目→確認すること空・判定の型が無い→① 機械で型は未選択・同じ題名→最初の項目）。口は PATCH も一覧の読み直しも 0 回", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const reads = s.reads;
  for (const [i, title, kind] of [
    [0, "", "③ 人"],
    [1, "返信に回答の期日が書かれている", "① 機械"],
    [2, "送る前に文面を目で見る", "③ 人"],
  ] as const) {
    const d = await openLint(page);
    await list(d, "足りないかも")
      .getByRole("listitem")
      .nth(i)
      .getByRole("button", { name: "直す", exact: true })
      .click();
    await expect(dialogOf(page, "抜けを点検する")).toHaveCount(0);
    const e = dialogOf(page, "テスト項目を直す");
    await expect(e).toBeVisible();
    await expect(e.getByLabel("確認すること", { exact: true })).toHaveValue(title);
    await expect(e.getByRole("combobox", { name: "種類", exact: true })).toContainText(kind);
    if (i === 1) await expect(e.getByRole("combobox", { name: "判定の型", exact: true })).not.toContainText("必須の欄");
    await e.getByRole("button", { name: "やめる", exact: true }).click();
  }
  expect(s.updates.length).toBe(0);
  expect(s.reads).toBe(reads);
});

test("K451-UI-006 入口：「必須の確認が無い」の「足す」。口 0 回で、小窓の下の「自分で項目を足す」の確認することに、口の title（required_missing 2 件のどちらでも、その行の題名）が入り、そこに焦点が移る。no_specs（項目が 1 つも無いとき・title なし）の「足す」は確認することが空のまま焦点だけ移る。点検の小窓は開いたまま", async ({
  page,
}) => {
  const miss: LintItem = {
    code: "required_missing",
    message: "種別が必須とする確認「振込先が正しい」がありません",
    spec_ids: [],
    title: "振込先が正しい",
  };
  const miss2: LintItem = {
    code: "required_missing",
    message: "種別が必須とする確認「金額が合っている」がありません",
    spec_ids: [],
    title: "金額が合っている",
  };
  const none: LintItem = { code: "no_specs", message: "ON のテスト仕様が 1 つもありません", spec_ids: [], title: null };
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: { missing: [miss2, miss], warnings: [] } });
  let d = await openLint(page);
  const items = list(d, "足りないかも").getByRole("listitem");
  await expect(items.nth(1).getByRole("button", { name: "足す", exact: true })).toBeVisible();
  await items.nth(1).getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("振込先が正しい");
  await expect(d.getByLabel("確認すること", { exact: true })).toBeFocused();
  await items.nth(0).getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("金額が合っている");
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  s.lintAnswer = { missing: [none], warnings: [] };
  d = await openLint(page);
  await list(d, "足りないかも").getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("");
  await expect(d.getByLabel("確認すること", { exact: true })).toBeFocused();
  await expect(d).toBeVisible();
  expect(s.adds.length + s.updates.length).toBe(0);
});

test("K451-UI-007 入力：必須の確認が OFF（required_off・口の spec_ids の項目）の行の「直す」は、小窓を出さず口に 1 回 { version: 3, off_reason: null }（使うに戻す）。そのあと点検を 1 回やり直し（口 2 回目・答えは見つからない）、行は消え、表のその項目は「使う」になり、「使うに戻しました」が出る", async ({
  page,
}) => {
  const off = spec("添付に保守契約書が付いている", {
    off_reason: "今回は添付なしで返すため",
    version: 3,
    judge_type: "size",
    params: { target: "添付", max_files: 1 },
  });
  const item: LintItem = {
    code: "required_off",
    message: "種別が必須とする確認「添付に保守契約書が付いている」が OFF になっています",
    spec_ids: [off.id],
    title: off.title,
  };
  const { s } = await openSpecs(page, { specs: [off], lintAnswer: { missing: [], warnings: [item] } });
  const d = await openLint(page);
  s.lintAnswer = { missing: [], warnings: [] };
  await list(d, "足りないかも").getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(1);
  expect(s.updates[0]!.body).toEqual({ version: 3, off_reason: null });
  await expect(page.getByRole("dialog", { name: "テスト項目を直す" })).toHaveCount(0);
  await expect.poll(() => s.lints.length).toBe(2);
  await expect(d.getByText("足りないかも 0", { exact: true })).toBeVisible();
  await expect(toastOf(page, "使うに戻しました")).toBeVisible();
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(useBox(page, off.title)).toBeChecked();
});

test("K451-UI-008 入力：自分で項目を足す（正常）。確認すること・判定の型・調べる対象を入れて「項目を足す」→口 createTestSpec に 1 回（K-450 と同じ体：{ check_kind: machine, title, judge_type, params } と Idempotency-Key）。小窓が閉じ「項目を足しました」が出て、表に新しい行。開き直して口を読み直しても同じ行が出る", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  await d.getByLabel("確認すること", { exact: true }).fill("振込先が正しい");
  await choose(d, page, "判定の型", "登録値との照合");
  await d.getByLabel("調べる対象", { exact: true }).fill("振込先");
  await d.getByLabel("登録値の名前", { exact: true }).fill("取引先");
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  expect(s.adds[0]!.body).toEqual({
    check_kind: "machine",
    title: "振込先が正しい",
    judge_type: "registry_match",
    params: { target: "振込先", registry: "取引先" },
  });
  expect(s.adds[0]!.key, "Idempotency-Key").toBeTruthy();
  await expect(dialogOf(page, "抜けを点検する")).toHaveCount(0);
  await expect(toastOf(page, "項目を足しました")).toBeVisible();
  await expect(rowOf(page, "振込先が正しい")).toContainText("登録値との照合（振込先）");
  await reloadSpecs(page);
  await expect(rowOf(page, "振込先が正しい")).toBeVisible();
});

test("K451-UI-009 入力の誤り（手元）：確認すること空・全角の空白だけ→欄の下に「確認することを書いてください」、① で型なし→「判定の型を選んでください」。口に 0 回・aria-invalid・小窓は開いたまま・点検の結果の一覧はそのまま", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  await d.getByLabel("確認すること", { exact: true }).fill("　　");
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect(d.getByText("確認することを書いてください", { exact: true })).toBeVisible();
  await expect(d.getByText("判定の型を選んでください", { exact: true })).toBeVisible();
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveAttribute("aria-invalid", "true");
  expect(s.adds.length).toBe(0);
  await expect(list(d, "足りないかも").getByRole("listitem")).toHaveCount(3);
});

test("K451-UI-010 失敗：足すのに口が 422（params）→ 設定値の欄の下に口の文。409（E-SPEC-001・完了後）→ 小窓の上の role=alert に口の文。503 → E-PAGE-003 の文。どれも書いた中身と点検の結果は残り、小窓は開いたまま。押し直すと同じ Idempotency-Key で送る", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("to");
  s.on.add = () => invalid("params", "対象の形が合いません");
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect(d.getByText("対象の形が合いません", { exact: true })).toBeVisible();
  s.on.add = () => conflict("E-SPEC-001");
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-SPEC-001"));
  s.on.add = () => failed();
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-PAGE-003"));
  expect(s.adds.length).toBe(3);
  expect(new Set(s.adds.map((a) => a.key)).size, "押し直しは同じ Idempotency-Key").toBe(1);
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("宛先が正しい");
  await expect(list(d, "足りないかも").getByRole("listitem")).toHaveCount(3);
});

test("K451-UI-011 入口：「AI でも点検する」は押せない形（aria-disabled・薄さ 0.55・押しても口が呼ばれず小窓の数が変わらない）。「足した項目を業務の型にも入れる」のチェックは disabled・title「まだ使えません」で、押しても入らない（段 6 の物・D-145.9）", async ({
  page,
}) => {
  const w = countWrites(page);
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  await expectInert(page, d.getByRole("button", { name: /^AI でも点検する/ }), "AI でも点検する", w, 1);
  const box = d.getByRole("checkbox", { name: "足した項目を業務の型にも入れる（次から最初から入る）" });
  await expect(box).toBeDisabled();
  await expect(d.locator("label[title='まだ使えません']")).toHaveCount(1);
  await box.click({ force: true });
  await expect(box).not.toBeChecked();
  expect(s.lints.length, "点検の口は開いた 1 回だけ").toBe(1);
});

test("K451-UI-012 失敗：点検の口が 503 → 小窓の中に role=alert で口の文（E-PAGE-003）と「もう一度点検」。口が 403（入口の FORBIDDEN・message 無し・権限を外された直後）→ 既定の文（「この操作をする権限がありません。権限が変わったかもしれません。画面を読み直してください」）。口が 404（NOT_FOUND・message 無し）→ E-PAGE-001 の文。自分で項目を足す欄は使える。口を直して「もう一度点検」を押すと口の次の回で結果が出る", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  s.lintStatus = 503;
  await openBtn(page).click();
  const d = dialogOf(page, "抜けを点検する");
  await expect(d.getByRole("alert")).toContainText(msg("E-PAGE-003"));
  await expect(d.getByLabel("確認すること", { exact: true })).toBeEnabled();
  s.lintStatus = 403;
  await d.getByRole("button", { name: "もう一度点検", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(FORBIDDEN_TEXT);
  s.lintStatus = 404;
  await d.getByRole("button", { name: "もう一度点検", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-PAGE-001"));
  s.lintStatus = 201;
  await d.getByRole("button", { name: "もう一度点検", exact: true }).click();
  await expect(d.getByText("足りないかも 3", { exact: true })).toBeVisible();
  await expect(d.getByRole("alert")).toHaveCount(0);
  expect(s.lints.length).toBe(4);
});

test("K451-UI-013 入口：点検を待つ間。答えを止めている間は小窓に role=status「点検しています」（aria-busy）が出て、結果の札と一覧は出ない。答えが来ると消えて結果が出る", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const release = s.hold();
  await openBtn(page).click();
  const d = dialogOf(page, "抜けを点検する");
  await expect.poll(() => s.lints.length).toBe(1);
  await expect(d.getByRole("status").filter({ hasText: "点検しています" })).toBeVisible();
  await expect(d.getByText(/^足りないかも \d+$/)).toHaveCount(0);
  release();
  await expect(d.getByText("足りないかも 3", { exact: true })).toBeVisible();
  await expect(d.getByRole("status").filter({ hasText: "点検しています" })).toHaveCount(0);
});

test("K451-UI-014 操作の揺れ：二度押し。答えを止めた間に「項目を足す」を押し、口に 1 回届いたのを待ってからボタンが押せない（busy）のを見てもう 1 回押す：createTestSpec は 1 回だけ。答えを返すと小窓が閉じる", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const d = await openLint(page);
  const release = s.hold();
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("to");
  await d.getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  await expect(d.getByRole("button", { name: "項目を足す", exact: true })).toBeDisabled();
  await d.getByRole("button", { name: "項目を足す", exact: true }).click({ force: true });
  expect(s.adds.length).toBe(1);
  release();
  await expect(dialogOf(page, "抜けを点検する")).toHaveCount(0);
  expect(s.adds.length).toBe(1);
});

test("K451-UI-015 守り（速さ）：小窓を開くたびに点検の口 lintTestSpecs は 1 回だけ（閉じて開き直すと 2 回目で最新の答え）。一覧の口 listTestSpecs は小窓では 0 回（K-450 の持っている項目で点検の行を直す先を決める）。「直す」「足す」を押すだけでは口は増えない", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  const reads = s.reads;
  let d = await openLint(page);
  expect(s.lints.length).toBe(1);
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(d).toHaveCount(0);
  s.lintAnswer = { missing: [], warnings: [EMPTY] };
  d = await openLint(page);
  expect(s.lints.length).toBe(2);
  await expect(d.getByText("足りないかも 1", { exact: true })).toBeVisible();
  expect(s.reads).toBe(reads);
  expect(s.updates.length + s.adds.length + s.deletes.length).toBe(0);
});

test("K451-UI-016 入口：キーボード。「抜けを点検する」に焦点 → Enter で小窓 → Esc で閉じ、焦点は「抜けを点検する」に戻る。「やめる」でも閉じて口は点検の 1 回だけ", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  await openBtn(page).focus();
  await page.keyboard.press("Enter");
  const d = dialogOf(page, "抜けを点検する");
  await expect(d.getByText("足りないかも 3", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  await expect(openBtn(page)).toBeFocused();
  expect(s.lints.length).toBe(1);
});

test("K451-UI-017 入口：幅 375・768・1440 で、点検の小窓（結果が 3 行出ている状態）を開いても横溢れ 0。小窓は画面の中（左 0 以上・右が幅以下・足のボタンが画面の高さの中）", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openSpecs(page, { specs: GAP, lintAnswer: FOUND3 });
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    const d = await openLint(page);
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
    const r = await d.evaluate((e) => {
      const b = e.getBoundingClientRect();
      const body = e.querySelector(".k-dialog-body");
      const foot = e.querySelector(".k-dialog-actions button")?.getBoundingClientRect();
      return {
        left: b.left,
        right: b.right,
        foot: foot?.bottom ?? 0,
        vw: innerWidth,
        vh: innerHeight,
        scrolls: body ? body.scrollWidth - body.clientWidth : 0,
      };
    });
    expect(r.left, `幅 ${w} の左`).toBeGreaterThanOrEqual(0);
    expect(r.right, `幅 ${w} の右`).toBeLessThanOrEqual(r.vw);
    expect(r.foot, `幅 ${w} の足のボタン`).toBeLessThanOrEqual(r.vh);
    expect(r.scrolls, `幅 ${w} の小窓の本文の横溢れ`).toBeLessThanOrEqual(0);
    await d.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(d).toHaveCount(0);
  }
});

const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const BOX = ["width", "height", "background-color", "border-top-color", "border-top-left-radius"];
const TXT = ["font-size", "font-weight", "color", "line-height"];
/** 点検の小窓だけの役。message の字は口の文（下絵の字と違ってよい）なので body は字を比べない */
const LINT_PAIRS: FidelityPair[] = [
  pair("chips", ".k-f4-lint-chips", ["height"]),
  pair("item", ".k-f4-lint-item", BOX),
  pair("body", ".k-f4-lint-body", TXT),
  pair("item-btn", ".k-f4-lint-item button", [
    "width",
    "height",
    "font-size",
    "color",
    "background-color",
    "border-top-color",
    "texts",
  ]),
  pair("ok", ".k-f4-lint-ok li", [...TXT, "texts"]),
  pair("sub", ".k-f4-lint-sub", [...TXT, "texts"]),
  pair("off", ".k-f4-lint-off", ["opacity", "texts"]),
];

test("K451-UI-018 入力：モックとの突き合わせ（f4-spec-lint × 幅 375・768・1440）。モックと同じ表（判定の型が無い・題名が空・同じ題名）と同じ 3 つの見つかった点検を本番で出して、小窓・見出しの札・行・ボタン・「自分で項目を足す」の役の値がモックと同じ（px は ±2。位置は比べない・message の字は口の文なので比べない）", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const w of WIDTHS) {
    await expectSameAsMock(
      browser,
      "f4-spec-lint",
      w,
      { specs: GAP, lintAnswer: FOUND3 },
      async (page) => {
        await openLint(page);
      },
      { pairs: [...SPEC_PAIRS, ...DIALOG_PAIRS, ...LINT_PAIRS] },
    );
  }
});
