// K-450「詳細のテスト仕様の表（読む・足す・直す・消す・使わない（OFF）の理由・種類と判定の型の選び・空・読めない）を契約の口につなぐ」の試験
//   （実 Chrome・口は網の手前で差し替え：前からの土台 mockApi の上に tests/k/test-spec-mock.ts・実装より先に積む）。
//   口の形は口の葉 K-434（listTestSpecs・createTestSpec）・K-435（updateTestSpec・deleteTestSpec）の md と同じ。モックとの突き合わせは /dev/mock/f4 の 6 つの状態。
//   見ること：書く・直す・使わないにする・消すの結果は、画面の表だけでなく、開き直して口を読み直した答えにも出る（作った答えだけで合格にしない）。
//   画面は役の名前で出し分けず、口の答え（meta.can_edit）で出し分ける。固定の待ちは使わない（要素と口の数を待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { countWrites, expectInert } from "./kit";
import {
  DIALOG_PAIRS,
  SPEC_PAIRS,
  WIDTHS,
  block,
  choose,
  conflict,
  dialogOf,
  expectSameAsMock,
  failed,
  invalid,
  msg,
  notFound,
  openAdd,
  openEdit,
  openSpecs,
  reloadSpecs,
  overflowX,
  removeBtn,
  rowOf,
  spec,
  specTable,
  toastOf,
  useBox,
  type SpecApi,
} from "./test-spec-mock";
import { TICKET, ticketOf, withBand } from "../features/F5/approve-complete.harness";

const T1 = "一次返信のメールが送られている";
const T3 = "返信に回答の期日が書かれている";
const T4 = "保守の範囲どおりの答えになっている";
const T5 = "送る前に文面を目で見る";
const T6 = "添付に保守契約書が付いている";
const trOf = (page: Page, title: string) => page.locator(".k-f4-spec tbody tr").filter({ hasText: title });
const SPEC_ROUTE = /\/api\/v1\/(tickets\/[^/]+\/test-specs|test_specs\/)/;

test("K450-UI-001 読む：書ける人の詳細の本文の下に見出し「テスト仕様」（種類と判定のしかたを確かめる）と、表「項目 6 件（使う 5 件）」。行は 6：題名・種類の札（① 機械 ② AI ③ 人）・判定のしかた（①は「型の言い方（対象）」・②は「別のセッションで 2 回判定・引用つき」・③は「承認する人がチェック」）。使わない項目は薄く「使わない理由：…」が出て「使う」のチェックだけ外れている。口は 1 回だけ読む", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  await expect(block(page).getByRole("heading", { level: 2 })).toContainText("テスト仕様");
  await expect(block(page).getByRole("heading", { level: 2 })).toContainText("種類と判定のしかたを確かめる");
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 5 件）");
  await expect(specTable(page).getByRole("row")).toHaveCount(7); // 見出しの行 + 6
  await expect(rowOf(page, T1)).toContainText("① 機械");
  await expect(rowOf(page, T1)).toContainText("必須の欄（送信済みの日時）");
  await expect(rowOf(page, "返信の宛先が山田様になっている")).toContainText("登録値との照合（取引先の連絡先）");
  await expect(rowOf(page, T3)).toContainText("日付の前後と範囲（今日から 7 日以内）");
  await expect(rowOf(page, T4)).toContainText("② AI");
  await expect(rowOf(page, T4)).toContainText("別のセッションで 2 回判定・引用つき");
  await expect(rowOf(page, T5)).toContainText("③ 人");
  await expect(rowOf(page, T5)).toContainText("承認する人がチェック");
  await expect(rowOf(page, T6)).toContainText("使わない理由：今回は添付なしで返すため");
  await expect(useBox(page, T6)).not.toBeChecked();
  await expect(useBox(page, T1)).toBeChecked();
  expect(s.reads, "一覧の口の回数").toBe(1);
});

test("K450-UI-002 空：項目が 0 件の詳細は、表の代わりに role=status「テスト仕様の項目がありません」と、中の「項目を足す」。道具の行の「＋ 項目を足す」「抜けを点検する」も押せる。「項目を足す」を押すと足す小窓が開く", async ({
  page,
}) => {
  await openSpecs(page, { specs: [] });
  await expect(block(page).getByRole("status")).toContainText("テスト仕様の項目がありません");
  await expect(specTable(page)).toHaveCount(0);
  await expect(block(page).getByRole("button", { name: "＋ 項目を足す", exact: true })).toBeEnabled();
  await expect(block(page).getByRole("button", { name: "抜けを点検する", exact: true })).toBeEnabled();
  await block(page).getByRole("button", { name: "項目を足す", exact: true }).click();
  await expect(dialogOf(page, "テスト項目を足す")).toBeVisible();
});

test("K450-UI-003 読めない：一覧の口が 503 のとき、区画の見出しの下に role=alert で口の文（E-PAGE-003）と「もう一度読む」。本文の区画は読める。口を直して「もう一度読む」を押すと口を読み直して表が出る（読み直しの 2 回目で成功）", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { readStatus: 503 });
  await expect(block(page).getByRole("alert")).toContainText(msg("E-PAGE-003"));
  await expect(specTable(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "目的" })).toBeVisible();
  s.readStatus = 200;
  await block(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 5 件）");
  await expect(block(page).getByRole("alert")).toHaveCount(0);
  expect(s.reads, "読み直しの回数").toBe(2);
});

test("K450-UI-004 守り：口の答え meta.can_edit が false の詳細（読むだけの人・完了したチケット）は、表は読めるが「＋ 項目を足す」「抜けを点検する」「AI の案を出す」と行の「直す」「消す」が 0 個で、「使う」のチェックは押せない（disabled）。無理に押しても書く口は 0 回", async ({
  page,
}) => {
  const w = countWrites(page);
  const { s } = await openSpecs(page, { canEdit: false });
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 5 件）");
  await expect(block(page).getByRole("button", { name: "＋ 項目を足す", exact: true })).toHaveCount(0);
  await expect(block(page).getByRole("button", { name: "抜けを点検する", exact: true })).toHaveCount(0);
  await expect(block(page).getByRole("button", { name: /^AI の案を出す/ })).toHaveCount(0);
  await expect(block(page).getByRole("button", { name: /を直す$/ })).toHaveCount(0);
  await expect(block(page).getByRole("button", { name: /を消す$/ })).toHaveCount(0);
  await expect(useBox(page, T1)).toBeDisabled();
  await useBox(page, T1).click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(w.n, "書く口").toBe(0);
  expect(s.updates.length + s.adds.length + s.deletes.length).toBe(0);
});

test("K450-UI-005 入口：「AI の案を出す」は押せない形（aria-disabled・薄さ 0.55）。押しても Enter でも道が変わらず・書く口が呼ばれず・小窓が開かない（段 6 の物）", async ({
  page,
}) => {
  const w = countWrites(page);
  await openSpecs(page);
  await expectInert(page, block(page).getByRole("button", { name: /^AI の案を出す/ }), "AI の案を出す", w);
});

test("K450-UI-006 足す小窓の中身：「＋ 項目を足す」を押すと小窓「テスト項目を足す」（対象にこのチケットの番号と題名）。確認すること（必須の印・空）・種類（既定「① 機械」）・判定の型（口の meta.judge_types の 8 つの言い方を並べた順）・足すときは「やめる」「足す」。開いても口は 0 回", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const before = s.reads;
  const d = await openAdd(page);
  await expect(d).toContainText("EG-133 11 月分の請求書を送る");
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("");
  await expect(d.getByRole("combobox", { name: "種類", exact: true })).toContainText("① 機械");
  await d.getByRole("combobox", { name: "判定の型", exact: true }).click();
  const names = await page.getByRole("option").allInnerTexts();
  expect(names.map((n) => n.replace(/^✓\s*/, "").trim())).toEqual([
    "必須の欄",
    "数値の一致と計算",
    "日付の前後と範囲",
    "登録値との照合",
    "禁止語と必須語",
    "形式",
    "文字数と添付",
    "他の成果物や前回との一致",
  ]);
  await page.keyboard.press("Escape");
  await expect(d.getByRole("button", { name: "やめる", exact: true })).toBeEnabled();
  await expect(d.getByRole("button", { name: "足す", exact: true })).toBeEnabled();
  expect(s.adds.length, "足す口").toBe(0);
  expect(s.reads, "開いて読み直していない").toBe(before);
});

test("K450-UI-007 入力：① 機械を足す（正常）。前後の空白（全角も）は落とす。口に 1 回、{ check_kind: machine, title, judge_type: required_field, params: { target: purpose } } と Idempotency-Key。小窓が閉じ「項目を足しました」が出て、表に新しい行（caption 7 件）。開き直して口を読み直しても同じ行が出る", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("　 一次返信の宛先を確かめる 　");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("purpose");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  expect(s.adds[0]!.body).toEqual({
    check_kind: "machine",
    title: "一次返信の宛先を確かめる",
    judge_type: "required_field",
    params: { target: "purpose" },
  });
  expect(s.adds[0]!.key, "Idempotency-Key").toBeTruthy();
  await expect(dialogOf(page, "テスト項目を足す")).toHaveCount(0);
  await expect(toastOf(page, "項目を足しました")).toBeVisible();
  await expect(specTable(page).locator("caption")).toHaveText("項目 7 件（使う 6 件）");
  await expect(rowOf(page, "一次返信の宛先を確かめる")).toContainText("必須の欄（purpose）");
  const reads = s.reads;
  await reloadSpecs(page);
  await expect(rowOf(page, "一次返信の宛先を確かめる")).toBeVisible();
  expect(s.reads, "開き直すと口を読み直す").toBeGreaterThan(reads);
});

test("K450-UI-008 入力：種類を ② AI にすると判定の型と設定値の欄が消え「別のセッションで 2 回判定・引用つき」の注が出て、体は { check_kind: ai, title } だけ（judge_type・params を送らない）。③ 人は「承認する人がチェック」で { check_kind: human, title }", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: [] });
  let d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("文面が丁寧である");
  await choose(d, page, "種類", "② AI");
  await expect(d.getByRole("combobox", { name: "判定の型", exact: true })).toHaveCount(0);
  await expect(d).toContainText("別のセッションで 2 回判定・引用つき");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  expect(s.adds[0]!.body).toEqual({ check_kind: "ai", title: "文面が丁寧である" });
  await expect(dialogOf(page, "テスト項目を足す")).toHaveCount(0);
  d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("送る前に目で見る");
  await choose(d, page, "種類", "③ 人");
  await expect(d).toContainText("承認する人がチェック");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(2);
  expect(s.adds[1]!.body).toEqual({ check_kind: "human", title: "送る前に目で見る" });
  await expect(rowOf(page, "送る前に目で見る")).toContainText("③ 人");
});

test("K450-UI-009 入力の誤り（手元）：確認すること空・全角の空白だけ→欄の下に「確認することを書いてください」、① で判定の型が無い→型の下に「判定の型を選んでください」、調べる対象が空→「調べる対象を書いてください」。どれも口に 0 回・欄は aria-invalid・小窓は開いたまま・書いた字は残る", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: [] });
  const d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("　　");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText("確認することを書いてください", { exact: true })).toBeVisible();
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(d.getByText("判定の型を選んでください", { exact: true })).toBeVisible();
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText("調べる対象を書いてください", { exact: true })).toBeVisible();
  await expect(d.getByLabel("調べる対象", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("宛先が正しい");
  expect(s.adds.length, "口").toBe(0);
  await expect(dialogOf(page, "テスト項目を足す")).toBeVisible();
});

test("K450-UI-010 入力の誤り（口）：手元を通った値でも口が 422（details の field と message）を返したら、その欄の下に口の文（title→確認すること・judge_type→判定の型・params→設定値の先頭の欄）。小窓は開いたまま・書いた中身は残る・押し直せる", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: [] });
  s.on.add = () => invalid("params", "対象の形が合いません");
  const d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("to");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  await expect(d.getByText("対象の形が合いません", { exact: true })).toBeVisible();
  await expect(d.getByLabel("調べる対象", { exact: true })).toHaveValue("to");
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("宛先が正しい");
  await expect(d.getByRole("button", { name: "足す", exact: true })).toBeEnabled();
  s.on.add = () => invalid("title", "題名は 200 字までです");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText("題名は 200 字までです", { exact: true })).toBeVisible();
});

test("K450-UI-011 操作の揺れ：二度押し。答えを止めた間に「足す」を押し、口に 1 回届いたのを待ってから、ボタンが押せない（busy）のを見てもう 1 回押す：口は 1 回だけ。答えを返すと小窓が閉じ、行が 1 つだけ増える", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: [] });
  const release = s.hold();
  const d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("to");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(1);
  await expect(d.getByRole("button", { name: "足す", exact: true })).toBeDisabled();
  await d.getByRole("button", { name: "足す", exact: true }).click({ force: true });
  expect(s.adds.length).toBe(1);
  release();
  await expect(dialogOf(page, "テスト項目を足す")).toHaveCount(0);
  await expect(specTable(page).getByRole("row")).toHaveCount(2); // 見出しの行 + 1
  expect(s.adds.length).toBe(1);
});

test("K450-UI-012 失敗：足すのに口が 409（E-SPEC-001・完了後）→ 小窓の上の role=alert に口の文。口が 503 → 同じ場所に E-PAGE-003 の文。どちらも書いた中身は残り・小窓は開いたまま。押し直すと同じ Idempotency-Key で 2 回目を送り（2 回目は 201）、小窓が閉じる", async ({
  page,
}) => {
  const { s } = await openSpecs(page, { specs: [] });
  s.on.add = () => conflict("E-SPEC-001");
  const d = await openAdd(page);
  await d.getByLabel("確認すること", { exact: true }).fill("宛先が正しい");
  await choose(d, page, "判定の型", "必須の欄");
  await d.getByLabel("調べる対象", { exact: true }).fill("to");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-SPEC-001"));
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("宛先が正しい");
  s.on.add = () => failed();
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-PAGE-003"));
  const key = s.adds[1]!.key;
  expect(s.adds.length).toBe(2);
  s.on.add = (req) => {
    const b = req.postDataJSON() as Record<string, unknown>;
    const row = spec(String(b["title"]), { judge_type: "required_field", params: { target: "to" } });
    s.specs = [...s.specs, row];
    return { status: 201, body: { data: row } };
  };
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => s.adds.length).toBe(3);
  expect(s.adds[2]!.key, "押し直しは同じ Idempotency-Key").toBe(key);
  await expect(dialogOf(page, "テスト項目を足す")).toHaveCount(0);
  await expect(rowOf(page, "宛先が正しい")).toBeVisible();
});

test("K450-UI-013 直す小窓の中身：行の「直す」を押すと小窓「テスト項目を直す」（対象はこのチケット）に、その行の今の値（確認すること・種類・①なら判定の型と設定値）が入っている。口は 0 回（読み直さない）・足すボタンの名前は「直す」", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const before = s.reads;
  const d = await openEdit(page, T3);
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue(T3);
  await expect(d.getByRole("combobox", { name: "種類", exact: true })).toContainText("① 機械");
  await expect(d.getByRole("combobox", { name: "判定の型", exact: true })).toContainText("日付の前後と範囲");
  await expect(d.getByLabel("調べる対象", { exact: true })).toHaveValue("今日から 7 日以内");
  await expect(d.getByLabel("この日より前", { exact: true })).toHaveValue("2026-11-27");
  await expect(d.getByRole("button", { name: "直す", exact: true })).toBeEnabled();
  expect(s.updates.length).toBe(0);
  expect(s.reads).toBe(before);
});

test("K450-UI-014 入力：題名を直す（正常）。変えた欄だけを送る：口に 1 回、{ version: 1, title: 新しい題名 }。小窓が閉じ「項目を直しました」が出て行の題名が替わる。開き直しても新しい題名。続けてもう 1 回直すと version は 2 を送る（答えの版 +1 を覚えている）", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const d = await openEdit(page, T1);
  await d.getByLabel("確認すること", { exact: true }).fill("　一次返信が今日中に送られている　");
  await d.getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(1);
  expect(s.updates[0]!.body).toEqual({ version: 1, title: "一次返信が今日中に送られている" });
  await expect(dialogOf(page, "テスト項目を直す")).toHaveCount(0);
  await expect(toastOf(page, "項目を直しました")).toBeVisible();
  await expect(rowOf(page, "一次返信が今日中に送られている")).toBeVisible();
  const d2 = await openEdit(page, "一次返信が今日中に送られている");
  await d2.getByLabel("確認すること", { exact: true }).fill("一次返信が今日中に届いている");
  await d2.getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(2);
  expect(s.updates[1]!.body).toEqual({ version: 2, title: "一次返信が今日中に届いている" });
  await reloadSpecs(page);
  await expect(rowOf(page, "一次返信が今日中に届いている")).toBeVisible();
});

test("K450-UI-015 入力：種類を変える。① → ③ は { version, check_kind: human } だけ（型・設定値を送らない）で行が「③ 人」「承認する人がチェック」に。② → ① は判定の型と対象を選んで { version, check_kind: machine, judge_type: format, params: { target, format } } を一緒に送り、行が「形式（本文）」に", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  let d = await openEdit(page, T1);
  await choose(d, page, "種類", "③ 人");
  await d.getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(1);
  expect(s.updates[0]!.body).toEqual({ version: 1, check_kind: "human" });
  await expect(rowOf(page, T1)).toContainText("③ 人");
  await expect(rowOf(page, T1)).toContainText("承認する人がチェック");
  d = await openEdit(page, T4);
  await choose(d, page, "種類", "① 機械");
  await choose(d, page, "判定の型", "形式");
  await d.getByLabel("調べる対象", { exact: true }).fill("本文");
  await d.getByLabel("形式", { exact: true }).fill("メールの文面");
  await d.getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(2);
  expect(s.updates[1]!.body).toEqual({
    version: 1,
    check_kind: "machine",
    judge_type: "format",
    params: { target: "本文", format: "メールの文面" },
  });
  await expect(rowOf(page, T4)).toContainText("形式（本文）");
});

test("K450-UI-016 操作の揺れ：先に直された（口が 409・E-SPEC-020）。小窓の上の role=alert に口の文と「読み直す」。書いた字は残り小窓は開いたまま。「読み直す」で口を 1 回読み直すと表は先に直された題名になり、書いた字は残ったまま、もう一度「直す」を押すと新しい版（2）で送って通る", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const d = await openEdit(page, T1);
  const id = s.specs[0]!.id;
  s.specs = s.specs.map((x) => (x.id === id ? { ...x, version: 2, title: "先に直された題名" } : x));
  await d.getByLabel("確認すること", { exact: true }).fill("自分が書いた題名");
  await d.getByRole("button", { name: "直す", exact: true }).click();
  await expect(d.getByRole("alert")).toContainText(msg("E-SPEC-020"));
  expect(s.updates[0]!.body).toEqual({ version: 1, title: "自分が書いた題名" });
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("自分が書いた題名");
  const reads = s.reads;
  await d.getByRole("button", { name: "読み直す", exact: true }).click();
  await expect.poll(() => s.reads).toBe(reads + 1);
  await expect(trOf(page, "先に直された題名")).toHaveCount(1);
  await expect(d.getByLabel("確認すること", { exact: true })).toHaveValue("自分が書いた題名");
  await d.getByRole("button", { name: "直す", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(2);
  expect(s.updates[1]!.body).toEqual({ version: 2, title: "自分が書いた題名" });
  await expect(dialogOf(page, "テスト項目を直す")).toHaveCount(0);
  await expect(rowOf(page, "自分が書いた題名")).toBeVisible();
});

test("K450-UI-017 入力：使わない（OFF）。担当者でない書ける人の詳細でも、「使う」のチェックを外すと小窓「この項目を使わない」（対象は項目の題名・「使わない理由」必須）。理由を入れて「使わない」→口に 1 回、{ version, off_reason }。小窓が閉じ、行が薄く「使わない理由：…」・チェックは外れ・caption は使う 4 件。開き直しても同じ", async ({
  page,
}) => {
  const { m, s } = await openSpecs(page);
  m.on.ticket = () => ({
    status: 200,
    body: {
      data: withBand({ stage: "doing" }, { ...ticketOf({ stage: "doing" }), assignee: { display_name: "佐藤" } }),
    },
  });
  await reloadSpecs(page);
  await expect(block(page)).toBeVisible();
  await useBox(page, T1).uncheck();
  const d = dialogOf(page, "この項目を使わない");
  await expect(d).toBeVisible();
  await expect(d).toContainText(T1);
  await d.getByLabel("使わない理由", { exact: true }).fill("今回は手で見る");
  await d.getByRole("button", { name: "使わない", exact: true }).click();
  await expect.poll(() => s.updates.length).toBe(1);
  expect(s.updates[0]!.body).toEqual({ version: 1, off_reason: "今回は手で見る" });
  await expect(d).toHaveCount(0);
  await expect(rowOf(page, T1)).toContainText("使わない理由：今回は手で見る");
  await expect(useBox(page, T1)).not.toBeChecked();
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 4 件）");
  await reloadSpecs(page);
  await expect(rowOf(page, T1)).toContainText("使わない理由：今回は手で見る");
});

test("K450-UI-018 入力の誤り：使わない理由が空・全角の空白だけ→理由の欄の下に「使わない理由を書いてください」・口に 0 回・aria-invalid・小窓は開いたまま。口が 422（off_reason）なら口の文が同じ欄の下に出る。「やめる」で閉じると口は 0 回で、チェックは「使う」のまま（外れたままにならない）", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  await useBox(page, T1).uncheck();
  const d = dialogOf(page, "この項目を使わない");
  await d.getByLabel("使わない理由", { exact: true }).fill("　　");
  await d.getByRole("button", { name: "使わない", exact: true }).click();
  await expect(d.getByText("使わない理由を書いてください", { exact: true })).toBeVisible();
  await expect(d.getByLabel("使わない理由", { exact: true })).toHaveAttribute("aria-invalid", "true");
  expect(s.updates.length).toBe(0);
  s.on.update = () => invalid("off_reason", "理由は空白だけにできません");
  await d.getByLabel("使わない理由", { exact: true }).fill("あ");
  await d.getByRole("button", { name: "使わない", exact: true }).click();
  await expect(d.getByText("理由は空白だけにできません", { exact: true })).toBeVisible();
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(useBox(page, T1)).toBeChecked();
  expect(s.updates.length, "やめたあとは口を呼ばない").toBe(1);
});

test("K450-UI-019 入力：使うに戻す。使わない行のチェックを入れると、小窓を出さず口に 1 回、{ version: 3, off_reason: null }。行が通常の濃さで理由の字が消え、caption は使う 6 件。開き直しても使うのまま", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  await useBox(page, T6).check();
  await expect.poll(() => s.updates.length).toBe(1);
  expect(s.updates[0]!.body).toEqual({ version: 3, off_reason: null });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowOf(page, T6)).not.toContainText("使わない理由");
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 6 件）");
  await reloadSpecs(page);
  await expect(useBox(page, T6)).toBeChecked();
});

test("K450-UI-020 入口：行の「消す」を押すと確かめ「「送る前に文面を目で見る」を消しますか」（説明「表からなくなります。使わないだけにしたいときは、「使う」のチェックを外してください。」・「消す」「やめる」）。「やめる」で閉じると口は 0 回で行はそのまま", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  await removeBtn(page, T5).click();
  const c = page.getByRole("alertdialog");
  await expect(c).toContainText(`「${T5}」を消しますか`);
  await expect(c).toContainText("表からなくなります。使わないだけにしたいときは、「使う」のチェックを外してください。");
  await c.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect(rowOf(page, T5)).toBeVisible();
  expect(s.deletes.length).toBe(0);
});

test("K450-UI-021 入力：消す（正常）。確かめの「消す」→口に DELETE 1 回（体なし・道は /api/v1/test_specs/<その行の id>）。確かめが閉じ、行が表から消え、caption は 5 件（使う 4 件）。開き直しても出ない。最後の 1 件を消すと空の表示になる", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  const id = s.specs[4]!.id;
  await removeBtn(page, T5).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => s.deletes.length).toBe(1);
  expect(s.deletes[0]).toBe(id);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(rowOf(page, T5)).toHaveCount(0);
  await expect(specTable(page).locator("caption")).toHaveText("項目 5 件（使う 4 件）");
  await reloadSpecs(page);
  await expect(rowOf(page, T5)).toHaveCount(0);
  // 最後の 1 件
  const only: SpecApi[] = [spec("たった 1 つ")];
  s.specs = only;
  await reloadSpecs(page);
  await removeBtn(page, "たった 1 つ").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "消す", exact: true }).click();
  await expect(block(page).getByRole("status")).toContainText("テスト仕様の項目がありません");
  await expect(specTable(page)).toHaveCount(0);
});

test("K450-UI-022 失敗：消すのに口が 409（E-SPEC-001・完了後）→ 確かめの中の role=alert に口の文・確かめは閉じず・行は残る。口が 404（もう消えていた・E-PAGE-001／入口が返す NOT_FOUND）→ どちらも同じ場所に E-PAGE-001 の文（状態コード 404 で出し分ける）。口が 503 → E-PAGE-003 の文。押し直して 200 になると確かめが閉じ行が消える", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  s.on.remove = () => conflict("E-SPEC-001");
  await removeBtn(page, T5).click();
  const c = page.getByRole("alertdialog");
  await c.getByRole("button", { name: "消す", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText(msg("E-SPEC-001"));
  await expect(trOf(page, T5)).toHaveCount(1);
  s.on.remove = () => notFound();
  await c.getByRole("button", { name: "消す", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText(msg("E-PAGE-001"));
  s.on.remove = () => notFound("NOT_FOUND");
  await c.getByRole("button", { name: "消す", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText(msg("E-PAGE-001"));
  s.on.remove = () => failed();
  await c.getByRole("button", { name: "消す", exact: true }).click();
  await expect(c.getByRole("alert")).toContainText(msg("E-PAGE-003"));
  expect(s.deletes.length).toBe(4);
  s.on.remove = (req) => {
    const id = new URL(req.url()).pathname.split("/").at(-1)!;
    const cur = s.specs.find((x) => x.id === id)!;
    s.specs = s.specs.map((x) => (x.id === id ? { ...cur, deleted_at: "2026-11-20T02:00:00Z" } : x));
    return { status: 200, body: { data: cur } };
  };
  await c.getByRole("button", { name: "消す", exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect(rowOf(page, T5)).toHaveCount(0);
});

test("K450-UI-023 守り（速さ）：区画を画面に入れたとき、テスト仕様の口は一覧 1 回だけ（二重なし・見えた区画だけが読む・K450-UI-027）。足す・直す・使わない・消すの小窓を開くだけでは、どの口も 0 回。判定の型の一覧は一覧の口の meta で来るので別の口を呼ばない", async ({
  page,
}) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (/\/api\//.test(r.url()) && r.method() !== "OPTIONS") seen.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  const { s } = await openSpecs(page);
  await expect.poll(() => seen.filter((x) => x.endsWith("/test-specs")).length).toBe(1);
  expect(seen.filter((x) => SPEC_ROUTE.test(x)).length, "テスト仕様の口").toBe(1);
  const before = seen.length;
  const add = await openAdd(page);
  await add.getByRole("button", { name: "やめる", exact: true }).click();
  const ed = await openEdit(page, T1);
  await ed.getByRole("button", { name: "やめる", exact: true }).click();
  await useBox(page, T1).uncheck();
  await dialogOf(page, "この項目を使わない").getByRole("button", { name: "やめる", exact: true }).click();
  await removeBtn(page, T1).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "やめる", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(seen.length - before, "小窓を開いて閉じるだけで増えた口").toBe(0);
  expect(s.reads).toBe(1);
});

test("K450-UI-024 入口：幅 375・768・1440 で、区画と足す小窓・使わない小窓・消す確かめを開いても横溢れ 0。小窓は画面の中（左 0 以上・右が幅以下・足のボタンが画面の高さの中）", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openSpecs(page);
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    await expect(block(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w} の区画`).toBeLessThanOrEqual(0);
    const add = await openAdd(page);
    const dialogs = [add];
    for (const d of dialogs) {
      const r = await d.evaluate((e) => {
        const b = e.getBoundingClientRect();
        const last = e.querySelector(".k-dialog-actions button")?.getBoundingClientRect();
        return { left: b.left, right: b.right, bottom: last?.bottom ?? 0, vw: innerWidth, vh: innerHeight };
      });
      expect(r.left, `幅 ${w} の小窓の左`).toBeGreaterThanOrEqual(0);
      expect(r.right, `幅 ${w} の小窓の右`).toBeLessThanOrEqual(r.vw);
      expect(r.bottom, `幅 ${w} の足のボタン`).toBeLessThanOrEqual(r.vh);
    }
    expect(await overflowX(page), `幅 ${w} の足す小窓`).toBeLessThanOrEqual(0);
    await add.getByRole("button", { name: "やめる", exact: true }).click();
    await useBox(page, T1).uncheck();
    expect(await overflowX(page), `幅 ${w} の使わない小窓`).toBeLessThanOrEqual(0);
    await dialogOf(page, "この項目を使わない").getByRole("button", { name: "やめる", exact: true }).click();
    await removeBtn(page, T1).click();
    expect(await overflowX(page), `幅 ${w} の消す確かめ`).toBeLessThanOrEqual(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "やめる", exact: true }).click();
  }
});

test("K450-UI-025 入力：モックとの突き合わせ（7 の状態 × 幅 375・768・1440）。f4-specs・f4-specs-readonly・f4-specs-empty・f4-spec-off・f4-spec-edit・f4-spec-add・f4-spec-delete を本番で同じ形にして、区画と小窓の役の値（大きさ・色・字・字の中身）がモックと同じ（px は ±2。位置は比べない・f4-spec-add の誤りの欄は数が違う道なので当たった数を除く）", async ({
  browser,
}) => {
  test.setTimeout(480_000);
  const cases: {
    id: string;
    specs?: SpecApi[];
    canEdit?: boolean;
    drive: (page: Page) => Promise<void>;
    skip?: string[];
  }[] = [
    { id: "f4-specs", drive: async () => undefined },
    { id: "f4-specs-readonly", canEdit: false, drive: async () => undefined },
    { id: "f4-specs-empty", specs: [], drive: async () => undefined },
    {
      id: "f4-spec-off",
      drive: async (page) => {
        await useBox(page, T3).uncheck();
        await dialogOf(page, "この項目を使わない")
          .getByLabel("使わない理由", { exact: true })
          .fill("今回は期日を口頭で伝えるため");
      },
    },
    { id: "f4-spec-edit", drive: async (page) => void (await openEdit(page, T3)) },
    {
      id: "f4-spec-add",
      drive: async (page) => {
        const d = await openAdd(page);
        await d.getByRole("button", { name: "足す", exact: true }).click();
        await expect(d.getByText("確認することを書いてください", { exact: true })).toBeVisible();
      },
      skip: ["err:当たった数"],
    },
    { id: "f4-spec-delete", drive: async (page) => void (await removeBtn(page, T6).click()) },
  ];
  for (const c of cases) {
    for (const w of WIDTHS) {
      await expectSameAsMock(
        browser,
        c.id,
        w,
        { ...(c.specs ? { specs: c.specs } : {}), ...(c.canEdit !== undefined ? { canEdit: c.canEdit } : {}) },
        async (page) => c.drive(page),
        { pairs: [...SPEC_PAIRS, ...DIALOG_PAIRS], ...(c.skip ? { skip: c.skip } : {}) },
      );
    }
  }
});

test("K450-UI-026 入口：キーボード。「使う」のチェックは Space で切り替わり、使わない小窓は Esc で閉じて焦点はそのチェックに戻る（チェックは使うのまま・口 0 回）。足す小窓も Esc で閉じて焦点は「＋ 項目を足す」に戻る", async ({
  page,
}) => {
  const { s } = await openSpecs(page);
  await useBox(page, T1).focus();
  await page.keyboard.press("Space");
  await expect(dialogOf(page, "この項目を使わない")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogOf(page, "この項目を使わない")).toHaveCount(0);
  await expect(useBox(page, T1)).toBeFocused();
  await expect(useBox(page, T1)).toBeChecked();
  const add = block(page).getByRole("button", { name: "＋ 項目を足す", exact: true });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(dialogOf(page, "テスト項目を足す")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogOf(page, "テスト項目を足す")).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(s.updates.length + s.adds.length).toBe(0);
});

test("K450-UI-027 守り（速さ）：詳細を開いても、テスト仕様の口は呼ばない。区画が画面の外にあるあいだは枠と見出しだけ（「読み込み中」の字も、表も、空の表示も、押せる物も出ない・D-144.8）。区画を画面に入れると口を 1 回読んで表が出る。画面の外へ出して戻しても読み直さない（口 6 の数え方で、開いたときの口にテスト仕様は入らない）", async ({
  page,
}) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (/\/api\//.test(r.url()) && r.method() !== "OPTIONS") seen.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  const { s } = await openSpecs(page, { long: true, stay: true });
  await expect.poll(() => seen.some((x) => x === `GET /api/v1/tickets/${TICKET}`)).toBe(true);
  const inView = await block(page).evaluate((e) => e.getBoundingClientRect().top < window.innerHeight);
  expect(inView, "区画が最初の画面の外にある").toBe(false);
  await expect(block(page).getByRole("heading", { level: 2 })).toContainText("テスト仕様");
  await expect(page.locator(".k-f4-spec-idle")).toHaveCount(1);
  await expect(specTable(page)).toHaveCount(0);
  await expect(block(page).getByRole("status")).toHaveCount(0);
  await expect(block(page).getByRole("button")).toHaveCount(0);
  expect(s.reads, "画面の外では読まない").toBe(0);
  expect(seen.filter((x) => SPEC_ROUTE.test(x)).length, "テスト仕様の口").toBe(0);
  await block(page).scrollIntoViewIfNeeded();
  await expect.poll(() => s.reads).toBe(1);
  await expect(specTable(page).locator("caption")).toHaveText("項目 6 件（使う 5 件）");
  await expect(page.locator(".k-f4-spec-idle")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await block(page).scrollIntoViewIfNeeded();
  expect(s.reads, "見えるたびには読まない").toBe(1);
});
