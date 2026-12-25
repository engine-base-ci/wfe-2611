// K-478「絞る」の画面の試験の続き（K478-UI-016〜030・一覧・幅・突き合わせ）。K-1507 で k478-filter.spec.ts から 800 行の上限で分けた・中身は前のまま。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { groupAt } from "../../../../scripts/ci/fidelity_compare.mjs";
import { routeCanvasFonts } from "../_lib/fidelity-states";
import { countWrites, expectInert, overflowX, WIDTHS } from "./kit";
import { CFG, ROOT, item, ok, open, rowsOf } from "./list-mock";
import { KIND_QA, STAGE_DOING, SUZUKI, mockMine, queryOf, todayJst } from "./f7-list-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
import { kList, kPick, kPickMany } from "../_lib/kselect";
import { cards, card, chip, sortBtn, settingsBtn, box, builder, lastQueryCalls, weekOf } from "./k478-filter-kit";

test.use({ timezoneId: "Asia/Tokyo" });

// ---------------------------------------------------------------- 一覧：かんたん・条件を組む・表示設定
test("K478-UI-016 一覧のかんたん：状態の札（作業中・完了以外）・親子（親だけ・子だけ）・担当者・種別・AI に任せている を選ぶと口に stage_id・done=false・parent=none/any・assignee_id・kind_id・delegated=true。全部は同時に重なり（AND）、「すべて」で外れる", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  const b = box(page);
  await b
    .getByRole("group", { name: "状態", exact: true })
    .getByRole("button", { name: "作業中", exact: true })
    .click();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ view: "all", stage_id: STAGE_DOING });
  await b
    .getByRole("group", { name: "状態", exact: true })
    .getByRole("button", { name: "完了以外", exact: true })
    .click();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ done: "false" });
  await expect.poll(() => lastQueryCalls(m)["stage_id"]).toBeUndefined();
  await b
    .getByRole("group", { name: "親子", exact: true })
    .getByRole("button", { name: "親だけ", exact: true })
    .click();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ done: "false", parent: "none" });
  await b
    .getByRole("group", { name: "親子", exact: true })
    .getByRole("button", { name: "子だけ", exact: true })
    .click();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ parent: "any" });
  // 担当者・種別は複数選べる帯（v1.0.4 K-1446）：口の欄は assignee_ids・kind_ids（K-1449）
  await kPickMany(page, b.getByRole("combobox", { name: "担当者", exact: true }), [/鈴木/]);
  await kPickMany(page, b.getByRole("combobox", { name: "種別", exact: true }), ["QA"]);
  await kPick(page, b.getByRole("combobox", { name: "AI に任せている", exact: true }), "任せている");
  await expect
    .poll(() => lastQueryCalls(m))
    .toMatchObject({
      done: "false",
      parent: "any",
      assignee_ids: SUZUKI,
      kind_ids: KIND_QA,
      delegated: "true",
    });
  await b
    .getByRole("group", { name: "状態", exact: true })
    .getByRole("button", { name: "すべて", exact: true })
    .click();
  await expect.poll(() => lastQueryCalls(m)["done"]).toBeUndefined();
  await expect.poll(() => m.reads.members).toBeLessThanOrEqual(1);
  await expect.poll(() => m.reads.stages).toBeLessThanOrEqual(1);
  await expect.poll(() => m.reads.kinds).toBeLessThanOrEqual(1);
});

test("K478-UI-017 一覧のかんたん：分類・節目の選びは押せない形のまま（口に絞りの欄が無い）。言葉の欄（題名か番号）は前からのとおり打ち終わってから 1 回だけ口を呼び、状態の札と重なる", async ({
  page,
}) => {
  const m = await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  // 分類・節目は共通の選ぶ欄（KSelect）のネイティブの disabled（v1.0.4 K-1446）。押しても口を呼ばず書く口も 0
  for (const t of ["分類", "マイルストーン"]) {
    const it = box(page).getByRole("combobox", { name: t, exact: true });
    await expectDisabled(it, t);
    const before = m.listCalls.length;
    await it.click({ force: true });
    await expect.poll(() => m.listCalls.length, t).toBe(before);
    expect(writes.n, t).toBe(0);
  }
  // 「検索条件を保存」（scope の無い一覧で押せない形）は K-479 の SaveViewButton の物で、K479-UI-024 が見る（持ち主を 1 つに）
  await box(page)
    .getByRole("group", { name: "状態", exact: true })
    .getByRole("button", { name: "完了以外", exact: true })
    .click();
  const calls = m.listCalls.length;
  await box(page)
    .getByRole("searchbox", { name: "題名か番号で絞る", exact: true })
    .pressSequentially("EG-102", { delay: 30 });
  await expect.poll(() => m.listCalls.length).toBe(calls + 1);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ q: "EG-102", done: "false" });
});

test("K478-UI-018 「詳しく」を押すと「条件を組む」が開き、「かんたんに戻す」で閉じる。条件を足して「この条件で見る」を押すと口に条件の欄が飛ぶ。「いま N 件」は出さない（口が総数を返さない）", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(builder(page)).toHaveCount(0);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  await expect(builder(page)).toBeVisible();
  await expect(builder(page)).not.toContainText("いま");
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  const row = builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem").first();
  await kPick(page, row.getByRole("combobox", { name: "項目", exact: true }), "担当者");
  await kPick(page, row.getByRole("combobox", { name: "値", exact: true }), "鈴木");
  const calls = m.listCalls.length;
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => m.listCalls.length).toBe(calls + 1);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ view: "all", assignee_id: SUZUKI });
  await builder(page).getByRole("button", { name: "かんたんに戻す", exact: true }).click();
  await expect(builder(page)).toHaveCount(0);
});

test("K478-UI-019 条件の期限：「今週」を選ぶと due_from＝今週の月曜・due_to＝日曜、「状態 でない 完了」は done=false、「種別 が QA」は kind_id。条件の × で外すと欄が口から消える", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  const list = () => builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem");
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  await kPick(page, list().nth(0).getByRole("combobox", { name: "項目", exact: true }), "期限");
  await kPick(page, list().nth(0).getByRole("combobox", { name: "値", exact: true }), "今週");
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  await kPick(page, list().nth(1).getByRole("combobox", { name: "項目", exact: true }), "状態");
  await kPick(page, list().nth(1).getByRole("combobox", { name: "言い方", exact: true }), "でない");
  await kPick(page, list().nth(1).getByRole("combobox", { name: "値", exact: true }), "完了");
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  await kPick(page, list().nth(2).getByRole("combobox", { name: "項目", exact: true }), "種別");
  await kPick(page, list().nth(2).getByRole("combobox", { name: "値", exact: true }), "QA");
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  const week = weekOf(todayJst());
  await expect.poll(() => lastQueryCalls(m)["kind_id"]).toBe(KIND_QA);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ due_from: week.from, due_to: week.to, done: "false" });
  await list().nth(2).getByRole("button", { name: "外す：種別", exact: true }).click();
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => lastQueryCalls(m)["kind_id"]).toBeUndefined();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ due_from: week.from, done: "false" });
});

test("K478-UI-020 条件の誤り：期限を「範囲」にして始めが終わりより後なら、欄の下に「期限の始めは終わりより前にしてください」・口は呼ばない。値を選んでいない条件は「値を選んでください」で、押しても口は呼ばない", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  const calls = m.listCalls.length;
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  const row = builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem").first();
  await kPick(page, row.getByRole("combobox", { name: "項目", exact: true }), "担当者");
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect(row.getByText("値を選んでください", { exact: true })).toBeVisible();
  await kPick(page, row.getByRole("combobox", { name: "項目", exact: true }), "期限");
  await kPick(page, row.getByRole("combobox", { name: "値", exact: true }), "範囲を決める");
  await row.getByLabel("から", { exact: true }).fill("2026-12-05");
  await row.getByLabel("まで", { exact: true }).fill("2026-12-01");
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect(row.getByText("期限の始めは終わりより前にしてください", { exact: true })).toBeVisible();
  await expect.poll(() => m.listCalls.length).toBe(calls);
});

test("K478-UI-021 条件を組むの押せない物：「まとまり」を足す・「ことばで探す」の「条件にする」・項目の「分類」は押せない形（口が AND だけ・分類の欄が無い）。押しても口を呼ばず、条件の行は増えない", async ({
  page,
}) => {
  await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  await expectInert(
    page,
    builder(page).getByRole("button", { name: "＋ まとまり", exact: true }),
    "＋ まとまり",
    writes,
  );
  await expectInert(page, builder(page).getByRole("button", { name: "条件にする", exact: true }), "条件にする", writes);
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  const row = builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem").first();
  // 項目の選ぶ欄は共通の KSelect（K-1444）：開いた一覧（portal）の「分類」は押せない項目（aria-disabled）
  await row.getByRole("combobox", { name: "項目", exact: true }).click();
  await expect(kList(page).getByRole("option", { name: "分類", exact: true })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect(builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem")).toHaveCount(1);
});

test("K478-UI-022 一覧の表示設定（箱の名前は前からの「一覧の見え方」・列の group は「表に出す列」）：「1 行の高さ」を「詰める」にすると行が低くなり、開き直しても残る。「並べ方」は口の sort に出る。「まとめる」は「親子」が選ばれ「なし」と 2 つが押せる（K-1594）・「状態」「担当」と「この見え方をグループの全員の既定にする」は押せない形。箱は 1 つで「はじめに戻す」も 1 つ", async ({
  page,
}) => {
  const m = await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  const h = () =>
    rowsOf(page)
      .first()
      .evaluate((e) => e.getBoundingClientRect().height);
  const before = await h();
  await settingsBtn(page).click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(dlg.getByRole("button", { name: "はじめに戻す", exact: true })).toHaveCount(1);
  await expect(dlg.getByRole("group", { name: "表に出す列", exact: true }).getByRole("checkbox")).toHaveCount(9);
  await dlg.getByRole("button", { name: "詰める", exact: true }).click();
  await expect(dlg.getByRole("button", { name: "詰める", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await h()).toBeLessThan(before);
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  expect(await h()).toBeLessThan(before);
  await settingsBtn(page).click();
  const sel = dlg.getByRole("combobox", { name: "並べ方", exact: true });
  await expect(sel).toHaveText("更新が新しい順");
  await kPick(page, sel, "期限の近い順");
  await expect.poll(() => lastQueryCalls(m)["sort"]).toBe("due_on");
  // K-1594：「親子」（既定）と「なし」は押せる。開け閉めと平らな一覧は K-1594 の試験（K1594-UI-014）が見る
  const groupBy = dlg.getByRole("group", { name: "まとめる", exact: true });
  await expect(groupBy.getByRole("button", { name: "親子", exact: true })).toHaveAttribute("aria-pressed", "true");
  for (const t of ["親子", "なし"])
    await expect(groupBy.getByRole("button", { name: t, exact: true }), t).not.toHaveAttribute("aria-disabled");
  for (const t of ["状態", "担当"]) {
    const it = groupBy.locator('[aria-disabled="true"]', { hasText: t });
    await expectInert(page, it, `まとめる ${t}`, writes, 1);
  }
  await expectInert(
    page,
    dlg.getByRole("switch", { name: "この見え方をグループの全員の既定にする", exact: true }),
    "グループの全員の既定",
    writes,
    1,
  );
});

test("K478-UI-026 並びの既定の字：自分に関わるものは「期限の近い順」・一覧（view=all）は「更新が新しい順」で、どちらも既定のときは口に sort を付けない。既定と違う並びを選ぶと sort が付き、既定に戻すと外れる（URL も同じ）", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(sortBtn(page)).toHaveText(/^並び：期限の近い順/);
  await expect.poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams())["sort"]).toBeUndefined();
  await sortBtn(page).click();
  await page.getByRole("menuitem", { name: "更新が新しい順", exact: true }).click();
  await expect.poll(() => lastQueryCalls(m)["sort"]).toBe("updated_at");
  await sortBtn(page).click();
  await page.getByRole("menuitem", { name: "期限の近い順", exact: true }).click();
  await expect(sortBtn(page)).toHaveText(/^並び：期限の近い順/);
  await expect.poll(() => lastQueryCalls(m)["sort"]).toBeUndefined();
  await expect(page).not.toHaveURL(/sort=/);
  const p2 = await page.context().newPage();
  const m2 = await mockMine(p2);
  await open(p2, "/tickets?view=all");
  await expect(rowsOf(p2)).toHaveCount(3);
  await expect.poll(() => queryOf(m2.listCalls[0] ?? new URLSearchParams())["sort"]).toBeUndefined();
  await settingsBtn(p2).click();
  const sel = p2.getByRole("dialog", { name: "一覧の見え方", exact: true }).getByRole("combobox", {
    name: "並べ方",
    exact: true,
  });
  await expect(sel).toHaveText("更新が新しい順");
  await kPick(p2, sel, "期限の近い順");
  await expect.poll(() => lastQueryCalls(m2)["sort"]).toBe("due_on");
  await expectArrived(p2, /[?&]sort=due_on(&|$)/);
  await kPick(p2, sel, "更新が新しい順");
  await expect.poll(() => lastQueryCalls(m2)["sort"]).toBeUndefined();
  await expect(p2).not.toHaveURL(/sort=/);
});

test("K478-UI-027 URL に絞りの欄が付いて直に開く：かんたんの欄（担当者・種別・状態の完了以外・親子・AI に任せている）は最初の口の問い合わせから付き、操作の部品が同じ値を指す（絞りなしを先に読まない）。stage_id が付いたときは口にそのまま送り、状態のマスタ（1 回だけ読む・K-1623）の名前でその札が押した形になる（「すべて」を押すと外れる）", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(
    page,
    `/tickets?view=all&assignee_ids=${SUZUKI}&kind_ids=${KIND_QA}&done=false&parent=none&delegated=true`,
  );
  await expect(rowsOf(page)).toHaveCount(3);
  await expect
    .poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams()))
    .toMatchObject({
      view: "all",
      assignee_ids: SUZUKI,
      kind_ids: KIND_QA,
      done: "false",
      parent: "none",
      delegated: "true",
    });
  const b = box(page);
  // 選ぶ欄（KSelect）は選んだ物の顔を欄の中に出す（v1.0.4 K-1446）
  await expect(b.getByRole("combobox", { name: "担当者", exact: true })).toContainText("鈴木");
  await expect(b.getByRole("combobox", { name: "種別", exact: true })).toContainText("QA");
  await expect(b.getByRole("combobox", { name: "AI に任せている", exact: true })).toContainText("任せている");
  await expect(
    b.getByRole("group", { name: "状態", exact: true }).getByRole("button", { name: "完了以外", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    b.getByRole("group", { name: "親子", exact: true }).getByRole("button", { name: "親だけ", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const p2 = await page.context().newPage();
  const m2 = await mockMine(p2);
  await open(p2, `/tickets?view=all&stage_id=${STAGE_DOING}`);
  await expect(rowsOf(p2)).toHaveCount(3);
  await expect
    .poll(() => queryOf(m2.listCalls[0] ?? new URLSearchParams()))
    .toMatchObject({ view: "all", stage_id: STAGE_DOING });
  const states = box(p2).getByRole("group", { name: "状態", exact: true });
  await expect(states.locator('[aria-pressed="true"]')).toHaveText(["作業中"]);
  await expect.poll(() => m2.reads.stages).toBe(1);
  await states.getByRole("button", { name: "すべて", exact: true }).click();
  await expect.poll(() => lastQueryCalls(m2)["stage_id"]).toBeUndefined();
  await expect.poll(() => m2.reads.stages).toBe(1);
});

// ---------------------------------------------------------------- 幅・書く口・口の数・モック
test("K478-UI-023 幅 320・375・768・1024・1440：自分に関わるもの・一覧（条件を組む・表示設定を開いたまま）とも横溢れ 0。375 以下の自分に関わるものは 1 件 1 行で、絞りの札が押せ、ガントのタブは出ない", async ({
  page,
}) => {
  await mockMine(page);
  for (const w of WIDTHS) {
    await open(page, "/tickets", w);
    await expect(rowsOf(page).or(page.locator(".k-f7-overview-mrow")).filter({ visible: true }).first()).toBeVisible();
    expect(await overflowX(page), `自分に関わるもの 幅 ${w}`).toBe(0);
    await open(page, "/tickets?view=all", w);
    await expect(rowsOf(page)).toHaveCount(3);
    await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
    await settingsBtn(page).click();
    expect(await overflowX(page), `一覧 幅 ${w}`).toBe(0);
  }
  await open(page, "/tickets", 375);
  await expect(page.getByRole("link", { name: "ガント", exact: true })).toBeHidden();
  await chip(page, "自分が担当").click();
  await expect(chip(page, "自分が担当")).toHaveAttribute("aria-pressed", "true");
});

test("K478-UI-029 タブと数の札の間は 16px（自分に関わるもの・幅 1440）／幅 375 は一覧の並びだけが縦に送れる（頁の全体は送れず、上の帯と絞りの札は並びを送っても動かない）", async ({
  page,
}) => {
  await mockMine(page);
  await open(page, "/tickets", 1440);
  await expect(cards(page)).toBeVisible();
  // タブの帯（見出しの帯 header.k-list-head）の下の線から数の札の上まで。タブの並びの箱の下には帯の下の線（1px）がある（下絵も同じ）
  const tabs = (await page.locator("header.k-list-head").boundingBox())!;
  const top = (await cards(page).boundingBox())!;
  expect(Math.round(top.y - (tabs.y + tabs.height)), "タブの下から数の札の上まで").toBe(16);
  await open(page, "/tickets", 375);
  await expect(page.locator(".k-f7-overview-mrow").first()).toBeVisible();
  const list = page.locator(".k-f7-overview-phone-list");
  expect(await list.evaluate((e) => getComputedStyle(e).overflowY), "一覧の並びが縦に送れる").toBe("auto");
  const page375 = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
  expect(page375, "頁の全体は縦に送れない").toBeLessThanOrEqual(0);
  const chipsY = (await page.locator(".k-f7-overview-phone-chips").boundingBox())!.y;
  const barY = (await page.locator("header.k-bar").boundingBox())!.y;
  await list.evaluate((e) => e.scrollTo(0, e.scrollHeight));
  expect((await page.locator(".k-f7-overview-phone-chips").boundingBox())!.y, "絞りの札は動かない").toBe(chipsY);
  expect((await page.locator("header.k-bar").boundingBox())!.y, "上の帯は動かない").toBe(barY);
});

test("K478-UI-024 絞るのは読むだけ：札・絞りの札・並び・条件・表示設定をひととおり操作しても、書く口（POST・PATCH・DELETE）は 0 回。口の数は 開いたとき一覧 1 回・絞るたびに 1 回で、人・段・種別の口は多くて 1 回ずつ（同じ口を二重に読まない）", async ({
  page,
}) => {
  const m = await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => m.listCalls).toHaveLength(1);
  expect(m.reads.stages, "段の口は自分に関わるものを開いたときには読まない（状態の札の帯が無い）").toBe(0);
  await card(page, "期限切れ").click();
  await expect.poll(() => m.listCalls.length).toBe(2);
  await chip(page, "自分が担当").click();
  await expect.poll(() => m.listCalls.length).toBe(3);
  await sortBtn(page).click();
  await page.getByRole("menuitem", { name: "作った順", exact: true }).click();
  await expect.poll(() => m.listCalls.length).toBe(4);
  await expect
    .poll(() => new Set(m.listCalls.map((q) => q.toString())).size, "同じ問い合わせを二重に読んでいない")
    .toBe(m.listCalls.length);

  expect(writes.n).toBe(0);
  await expect.poll(() => m.reads.members).toBeLessThanOrEqual(1);
});

// ---------------------------------------------------------------- モックとの突き合わせ（共通の道具 matchMock・base は /dev/mock/f7）
const CTRL = ["width", "height", "x", "y", "font-size", "color", "background-color", "border-top-color"];
const BOXP = ["width", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const pair = (role: string, sel: string, props: string[]) => ({ name: role, role, canvas: sel, app: sel, props });
const MINE_PAIRS = [
  pair("tabs", ".k-list-views", ["y", "height"]),
  pair("cards", '[aria-label="数の札"]', BOXP),
  pair("card", '[aria-label="数の札"] > button', CTRL),
  pair("chips", '[aria-label="絞りの札"]', ["x", "y", "width"]),
  pair("chip", '[aria-label="絞りの札"] > button', CTRL),
  pair("filter-bar", '[aria-label="自分に関わるものの絞り込み"]', BOXP),
];
// 設定の箱は 1 つ（本番は前からの箱 `.k-list-columns` に class `k-f7-saved-pop` を足す）。本番の箱には「表に出す列」の group も入るので、
// group は class の数でなく役の名前で当てる：自分に関わるもの＝モックと同じ 3 つの group の名前／一覧＝箱の直下の role=group（モックの「出す列」・本番の「表に出す列」の 1 つ）
const MINE_SET_PAIRS = [
  pair("pop", ".k-f7-saved-pop", BOXP),
  pair("pop-cards", '[role="group"][aria-label="上の数字（つかんで並べ替え）"]', ["x", "width"]),
  pair("pop-side", '[role="group"][aria-label="右に出すもの（つかんで並べ替え）"]', ["x", "width"]),
  pair("pop-include", '[role="group"][aria-label="入れるもの"]', ["x", "width"]),
];
const VIEW_SET_PAIRS = [
  pair("pop", ".k-f7-saved-pop", BOXP),
  pair("pop-group", '.k-f7-saved-pop > [role="group"]', ["x", "width"]),
];
// モックの見本の行は 3 行（担当者が 鈴木・期限が 今週・状態でない 完了。まとまりの行は無い）。本番も同じ 3 行を組んで数をそろえる
const COND_PAIRS = [pair("cond", ".k-f7-saved-cond", BOXP), pair("cond-row", ".k-f7-saved-cond-row", ["x", "height"])];
const BASE = "/dev/mock/f7";
/** モックの見本と同じ 3 行（担当者が 鈴木・期限が 今週・状態でない 完了）を組む（口には飛ばさない） */
async function addSampleRows(p: Page): Promise<void> {
  const list = () => builder(p).getByRole("list", { name: "条件", exact: true }).getByRole("listitem");
  const add = () => builder(p).getByRole("button", { name: "＋ 条件", exact: true }).click();
  await add();
  await kPick(p, list().nth(0).getByRole("combobox", { name: "項目", exact: true }), "担当者");
  await kPick(p, list().nth(0).getByRole("combobox", { name: "値", exact: true }), "鈴木");
  await add();
  await kPick(p, list().nth(1).getByRole("combobox", { name: "項目", exact: true }), "期限");
  await kPick(p, list().nth(1).getByRole("combobox", { name: "値", exact: true }), "今週");
  await add();
  await kPick(p, list().nth(2).getByRole("combobox", { name: "項目", exact: true }), "状態");
  await kPick(p, list().nth(2).getByRole("combobox", { name: "言い方", exact: true }), "でない");
  await kPick(p, list().nth(2).getByRole("combobox", { name: "値", exact: true }), "完了");
  await expect(list()).toHaveCount(3);
}

for (const w of MATCH_WIDTHS.filter((x) => x !== 768)) {
  test(`K478-UI-025 モックとの突き合わせ 幅 ${w}：f7-mine・f7-tidy-numbers・f7-mine-settings（1440）／f7-mine-mobile（375）／f7-view-settings・f7-filter-advanced（375・1440）の、数の札・絞りの札・絞りの行・設定の箱・条件を組むの値（位置・大きさ・色・角丸。数と字は見本の値なので比べない）が本番と同じ`, async ({
    browser,
  }) => {
    const bad: string[] = [];
    const run = async (id: string, pairs: ReturnType<typeof pair>[], drive: (p: Page) => Promise<void>) => {
      const r = await matchMock(browser, id, w, drive, { pairs, base: BASE });
      bad.push(...r.bad);
    };
    const mine = async (p: Page, then?: () => Promise<void>) => {
      await mockMine(p);
      await open(p, "/tickets", w);
      await expect(rowsOf(p).or(p.locator(".k-f7-overview-mrow")).filter({ visible: true }).first()).toBeVisible();
      await then?.();
    };
    const all = async (p: Page, then: () => Promise<void>) => {
      await mockMine(p);
      await open(p, "/tickets?view=all", w);
      await expect(rowsOf(p)).toHaveCount(3);
      await then();
    };
    if (w === 1440) {
      await run("f7-mine", MINE_PAIRS, (p) => mine(p));
      await run("f7-tidy-numbers", MINE_PAIRS, (p) =>
        mine(p, async () => {
          await card(p, "期限切れ").click();
          await expect(card(p, "期限切れ")).toHaveAttribute("aria-pressed", "true");
        }),
      );
      await run("f7-mine-settings", MINE_SET_PAIRS, (p) =>
        mine(p, async () => {
          await settingsBtn(p).click();
          await expect(p.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true })).toBeVisible();
        }),
      );
    } else {
      await run("f7-mine-mobile", [pair("phone-chips", ".k-f7-overview-phone-chips", ["x", "width"])], (p) => mine(p));
    }
    await run("f7-view-settings", VIEW_SET_PAIRS, (p) =>
      all(p, async () => {
        await settingsBtn(p).click();
        await expect(p.getByRole("dialog", { name: "一覧の見え方", exact: true })).toBeVisible();
      }),
    );
    await run("f7-filter-advanced", COND_PAIRS, (p) =>
      all(p, async () => {
        await box(p).getByRole("button", { name: "詳しく", exact: true }).click();
        await expect(builder(p)).toBeVisible();
        await addSampleRows(p);
      }),
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

test("K478-UI-028 「もっと見る」の続きの鍵が読めない（口が 409・E-LST-001）：続きを足さず（行は 3 のまま）、鍵なしで最初の分を 1 回読み直し、表の下に正本の文が出る。「もっと見る」はもう一度押せて、押すと続きが足される", async ({
  page,
}) => {
  let broken = true;
  const FIRST = [item(1), item(2), item(3)];
  const m = await mockMine(page, {
    // 体は口の答えと同じ形で message を持たない（画面は code から正本の文を引く）
    reply: (q) => {
      if (!q.get("cursor")) return ok(FIRST, { next_cursor: "QUJD" });
      if (broken) {
        broken = false;
        return { status: 409, body: { error: "conflict", code: "E-LST-001" } };
      }
      return ok([item(4)], { next_cursor: null });
    },
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  const more = page.getByRole("button", { name: "もっと見る", exact: true });
  await more.click();
  await expect(page.getByText("一覧の続きを読めませんでした。最初から読み直してください")).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => m.listCalls).toHaveLength(3);
  await expect.poll(() => queryOf(m.listCalls[1] ?? new URLSearchParams())["cursor"]).toBe("QUJD");
  await expect.poll(() => queryOf(m.listCalls[2] ?? new URLSearchParams())["cursor"]).toBeUndefined();
  await expect(more).toBeEnabled();
  await more.click();
  await expect(rowsOf(page)).toHaveCount(4);
});

// ---------------------------------------------------------------- 幅 375 の正の絵（組 tickets-main の at・K-1301）
test("K478-UI-030 幅 375 の tickets-main の正は絵 MobileList とスマホの本文（組の at の 375・ticket K-478・決定 D-143.5）：groupAt で解いた絵は MobileList、対 3 つ（見出し・見出しの帯・本文の箱）は絵の側が包み header.kn-mlist-head・div.kn-mlist-body（K-1301）で画面の側は組のまま。その絵で対の要素が 1 つずつ見える。幅 1440 は組のまま（Main）", async ({
  browser,
}) => {
  const g = CFG.groups.find((x) => x.id === "tickets-main");
  expect(g, "組 tickets-main が設定に無い").toBeTruthy();
  const rec = g!.at?.["375"];
  expect(rec, "tickets-main に幅 375 の記録（at）が無い").toBeTruthy();
  expect([rec!.canvas, rec!.ticket, rec!.decision]).toEqual(["MobileList", "K-478", "D-143.5"]);
  const m = groupAt(g!, 375);
  expect(m.canvas).toBe("MobileList");
  expect(Object.fromEntries(m.pairs.map((p) => [p.name, [p.canvas, p.app]]))).toEqual({
    見出し: ["header.kn-mlist-head h1", ".k-page-head h1"],
    見出しの帯: ["header.kn-mlist-head", ".k-list-head"],
    本文の箱: ["div.kn-mlist-body", ".k-list-body"],
  });
  const wide = groupAt(g!, 1440);
  expect(wide.canvas).toBe("Main");
  expect(wide.pairs).toEqual(g!.pairs);
  const page = await browser.newPage({ viewport: { width: 375, height: 1000 }, colorScheme: "light" });
  await routeCanvasFonts(page);
  await page.goto(pathToFileURL(join(ROOT, "04_design/canvas/MobileList.dc.html")).href);
  for (const p of m.pairs) await expect(page.locator(p.canvas).filter({ visible: true }), p.name).toHaveCount(1);
  await page.close();
});
