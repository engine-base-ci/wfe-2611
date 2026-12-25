// K-1458「題名をその場で直す・種別とグループと節目を選ぶ欄で直す（R15・answer=995d11b3a16a・D-128.203〜205・節目は answer=64c4dc682019）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v104-notion の v104-notion-page の題名と属性の行（部品は K-1450 の notion-parts の InlineTitle・PropRow と D2 の KSelect）。
//   題名：h1（窓は h2）の中の「題名」の欄を押して直す。Enter か外を押すと保存・Esc で戻す。作るときと同じ決まり（前後の空白だけ落とす・NFKC で整えない・1〜200 字を生の字で数える・D-150.34）。
//     口は updateTicket に { title }（K-1456）。種別は { kind_id }・グループは { scope_id }（K-1457）。書けるのは can.actual が真の人（app.ticket_writable と同じ）。
//   グループの選び肢は外枠の答え（getShell の groups）のうち writable が真のグループだけ（画面のグループは外枠の口から読む）。種別の選び肢は欄を開いたときに 1 回だけ読む（頁を開いたときに口を足さない）。
//   口は網の手前で差し替える（tests/k/notion-detail-mock.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { mockList } from "./list-mock";
import { expectDisabled } from "../_lib/hydrated";
import { expectPeek, peek } from "./peek-kit";
import {
  KIND_REQ,
  MS_11,
  MS_12,
  SCOPE_KR,
  TITLE,
  err,
  mockNotion,
  ok,
  openNotion,
  propValue,
  props,
  ticketPart,
  titleBox,
} from "./notion-detail-mock";

const box = (page: Page) => titleBox(page).getByRole("textbox", { name: "題名", exact: true });
const note = (page: Page) => page.locator(".k-ntitle-err");
const combo = (page: Page, name: string) => props(page).getByRole("combobox", { name, exact: true });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
/** 節目の選び肢：顔（K-1434 の Face の milestone）は名前の後に期日の字（例「12/31」）を描くので、名前で始まるかで引く */
const msOption = (page: Page, name: string) => page.getByRole("option", { name: new RegExp(`^${name}`) });

test("K1458-UI-001 題名を直して Enter：前後の空白だけ落とし（全角の英字は NFKC で整えない）、updateTicket に { title } を 1 回。読み直した h1 が新しい題名", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("  ＡＢＣ商事の 12 月分の請求書を送る　");
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: "ＡＢＣ商事の 12 月分の請求書を送る" }]);
  await expect(titleBox(page)).toHaveText("ＡＢＣ商事の 12 月分の請求書を送る");
  await expect.poll(() => m.reads).toBe(2);
});

test("K1458-UI-002 題名を直して欄の外（本文）を押す：Enter と同じく { title } を 1 回送る", async ({ page }) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("請求書を送る（12 月分）");
  await page.getByRole("region", { name: "本文", exact: true }).click();
  await expect.poll(() => m.patches).toEqual([{ title: "請求書を送る（12 月分）" }]);
});

test("K1458-UI-003 題名を直して Esc：口は呼ばず、元の題名に戻る。変えずに Enter も口を呼ばない（欄から焦点が外れた後に、別の題名で Enter した 1 回だけが届く）", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("書きかけ");
  await page.keyboard.press("Escape");
  await expect(titleBox(page)).toHaveText(TITLE);
  await box(page).click();
  await page.keyboard.press("Enter");
  await expect(box(page)).not.toBeFocused();
  await expect(titleBox(page)).toHaveText(TITLE);
  // 印の送り：ここで送る 1 回だけが届いていれば、前の Esc と変えない Enter は送っていない
  await box(page).fill("印の題名");
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: "印の題名" }]);
  await expect.poll(() => m.reads).toBe(2);
});

test("K1458-UI-004 空（空白だけ）で Enter：口は呼ばず、題名の下に「題名を入れてください」。Esc で元の題名に戻り文は消える", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("　 ");
  await page.keyboard.press("Enter");
  await expect(note(page)).toHaveText("題名を入れてください");
  expect(m.patches).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(titleBox(page)).toHaveText(TITLE);
  await expect(note(page)).toHaveCount(0);
});

test("K1458-UI-005 字数の境：201 字は送らず「題名は 200 文字までです」。サロゲートの字（𠮷）200 字は 1 字ずつ数えて送る", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("あ".repeat(201));
  await page.keyboard.press("Enter");
  await expect(note(page)).toHaveText("題名は 200 文字までです");
  expect(m.patches).toEqual([]);
  const long = "𠮷".repeat(200);
  await box(page).fill(long);
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: long }]);
});

test("K1458-UI-006 口が 422（欄 title の details）：題名の下に口の文が出て、欄は書いた字のまま開いている", async ({
  page,
}) => {
  const m = await mockNotion(page);
  m.reply = () => err(422, "VALIDATION_ERROR", [{ field: "title", message: "題名に使えない字があります" }]);
  await openNotion(page, 1440);
  await box(page).fill("新しい題名");
  await page.keyboard.press("Enter");
  await expect(note(page)).toHaveText("題名に使えない字があります");
  await expect(box(page)).toHaveText("新しい題名");
});

test("K1458-UI-007 口が 403：知らせ「この操作をする権限がありません…」が出て、題名は元に戻る", async ({ page }) => {
  const m = await mockNotion(page);
  m.reply = () => err(403, "FORBIDDEN");
  await openNotion(page, 1440);
  await box(page).fill("新しい題名");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/この操作をする権限がありません/)).toBeVisible();
  await expect(titleBox(page)).toHaveText(TITLE);
});

test("K1458-UI-008 二度押し：答えが来る前に Enter をもう一度押しても、外を押しても、口は 1 回", async ({ page }) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  const open = m.hold();
  await box(page).fill("新しい題名");
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches.length).toBe(1);
  await page.keyboard.press("Enter");
  await page.getByRole("region", { name: "本文", exact: true }).click();
  open();
  await expect(titleBox(page)).toHaveText("新しい題名");
  await expect.poll(() => m.patches.length).toBe(1);
});

test("K1458-UI-009 書けない人（can.actual が偽）：題名に直す欄は無く（textbox 0）、種別とグループは字だけ（選ぶ欄 0）", async ({
  page,
}) => {
  await mockNotion(page, {
    t: { can: { delegate: false, complete: false, progress: false, actual: false, due: false } },
  });
  await openNotion(page, 1440);
  await expect(box(page)).toHaveCount(0);
  await expect(combo(page, "種別")).toHaveCount(0);
  await expect(combo(page, "グループ")).toHaveCount(0);
  await expect(propValue(page, "種別")).toContainText("タスク");
  await expect(propValue(page, "グループ")).toContainText("営業（EG）");
});

test("K1458-UI-010 種別：頁を開いた時は種別の一覧を読まず（先に節目の欄を開いて節目の一覧が届いた後でも 0）、欄を開いたときに 1 回だけ読む。選び肢はタスク・依頼・問い合わせ。依頼を選ぶと { kind_id } を 1 回送り、読み直した値は「依頼」", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await expect.poll(() => m.reads).toBe(1);
  // 印：後から起きる口（節目の一覧）が届いた後でも、種別の一覧は読んでいない
  await combo(page, "マイルストーン").click();
  await expect(msOption(page, "12月 締め")).toBeVisible();
  await expect.poll(() => m.milestoneReads).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect(m.kindReads).toBe(0);
  await combo(page, "種別").click();
  await expect(option(page, "問い合わせ")).toBeVisible();
  const names = (await page.getByRole("option").allTextContents()).map((s) => s.replace("✓", "").trim());
  expect(names).toEqual(["タスク", "依頼", "問い合わせ"]);
  await option(page, "依頼").click();
  await expect.poll(() => m.patches).toEqual([{ kind_id: KIND_REQ }]);
  await expect(combo(page, "種別")).toContainText("依頼");
  await combo(page, "種別").click();
  await expect(option(page, "タスク")).toBeVisible();
  await expect.poll(() => m.kindReads).toBe(1);
});

test("K1458-UI-011 グループ：選び肢は外枠の答えの groups のうち書けるグループだけ（書けない経理は出ない）", async ({
  page,
}) => {
  await mockNotion(page, { krWritable: false });
  await openNotion(page, 1440);
  await combo(page, "グループ").click();
  await expect(option(page, "営業（EG）")).toBeVisible();
  const names = (await page.getByRole("option").allTextContents()).map((s) => s.replace("✓", "").trim());
  expect(names).toEqual(["営業（EG）"]);
});

test("K1458-UI-012 グループ：経理を選ぶと { scope_id } を 1 回送り、読み直した値は「経理（KR）」。番号は替わらない（口の答えのまま）", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await combo(page, "グループ").click();
  await option(page, "経理（KR）").click();
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR }]);
  await expect(combo(page, "グループ")).toContainText("経理（KR）");
  await expect(page.locator(".k-ntop-number")).toHaveText("EG-571");
});

test("K1458-UI-013 種別の口が 404 E-PAGE-001（消された種別）・グループの口が 409 E-HND-004（佐藤さん宛ての渡しを待っている）：それぞれ正本の文の知らせが出て、値は元（タスク・営業（EG））に戻る", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  m.reply = () => ({
    status: 404,
    body: {
      error: "not_found",
      code: "E-PAGE-001",
      message: "見つかりませんでした。消されたか、見る権限が無いかもしれません",
    },
  });
  await combo(page, "種別").click();
  await option(page, "依頼").click();
  await expect(page.getByText("見つかりませんでした。消されたか、見る権限が無いかもしれません")).toBeVisible();
  await expect(combo(page, "種別")).toContainText("タスク");
  m.reply = () => ({
    status: 409,
    body: {
      error: "conflict",
      code: "E-HND-004",
      message: "いま{名前}さんの返事を待っています。先にその渡しを取り消してください",
      detail: { 名前: "佐藤" },
    },
  });
  await combo(page, "グループ").click();
  await option(page, "経理（KR）").click();
  await expect(page.getByText("いま佐藤さんの返事を待っています。先にその渡しを取り消してください")).toBeVisible();
  await expect(combo(page, "グループ")).toContainText("営業（EG）");
  await expect.poll(() => m.patches).toEqual([{ kind_id: KIND_REQ }, { scope_id: SCOPE_KR }]);
});

test("K1458-UI-014 節目（answer=64c4dc682019・K-1490・K-1492）：頁を開いたときは節目の一覧を読まず（先に種別の欄を開いて種別の一覧が届いた後でも 0）、属性の「節目」の選ぶ欄を開いたときに 1 回だけ読む。選び肢は 節目なし・11月 締め・12月 締め。「12月 締め」を選ぶと updateTicket に { milestone_id } を 1 回送り、読み直した値が「12月 締め」", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await expect.poll(() => m.reads).toBe(1);
  // 印：後から起きる口（種別の一覧）が届いた後でも、節目の一覧は読んでいない
  await combo(page, "種別").click();
  await expect(option(page, "問い合わせ")).toBeVisible();
  await expect.poll(() => m.kindReads).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  expect(m.milestoneReads).toBe(0);
  await combo(page, "マイルストーン").click();
  await expect(msOption(page, "12月 締め")).toBeVisible();
  const names = (await page.getByRole("option").allTextContents()).map((s) =>
    s
      .replace("✓", "")
      .replace(/\s*\d+\/\d+$/, "")
      .trim(),
  );
  expect(names).toEqual(["マイルストーンなし", "11月 締め", "12月 締め"]);
  await msOption(page, "12月 締め").click();
  await expect.poll(() => m.patches).toEqual([{ milestone_id: MS_12 }]);
  await expect(combo(page, "マイルストーン")).toContainText("12月 締め");
  await expect.poll(() => m.milestoneReads).toBe(1);
});

test("K1458-UI-015 右の窓の中：h2 の題名の欄で直して Enter すると { title } を 1 回送る（窓の h2 は題名の字のまま）", async ({
  page,
}) => {
  await mockList(page);
  const sent: unknown[] = [];
  await page.route(/\/api\/v1\/tickets\/[^/?]+$/, async (route, req) => {
    const id = new URL(req.url()).pathname.split("/").pop() ?? "";
    if (req.method() === "PATCH") {
      sent.push(req.postDataJSON());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ok({}).body) });
    }
    if (req.method() !== "GET") return route.fallback();
    const t = ticketPart();
    const n = Number(id.slice(-12));
    const body = ok({
      ...t,
      ticket: { ...t.ticket, id, number: `EG-${100 + n}`, title: `チケット ${n}` },
      sections: [],
    }).body;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets?view=all&sort=-due_on");
  await page.getByRole("link", { name: "EG-101" }).first().click();
  await expectPeek(page, "side");
  const h2 = peek(page).getByRole("heading", { level: 2 }).first();
  await h2.getByRole("textbox", { name: "題名", exact: true }).fill("チケット 1（直した）");
  await page.keyboard.press("Enter");
  await expect.poll(() => sent).toEqual([{ title: "チケット 1（直した）" }]);
});

test("K1458-UI-016 （D-128.205）詳細の頭の「…」（ほかの操作）に「ほかのグループへ移す」「種別を変える」が無い（属性の欄へ移した）。残りの 6 つ（複製する・ひな形にする・リンクをコピー・版と差分を見る・実行の記録を見る・消す）は前のまま", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  await page.getByRole("button", { name: "ほかの操作", exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^(ほかのグループへ移す|種別を変える)/ })).toHaveCount(0);
  await expect(menu.getByRole("menuitem")).toHaveCount(6);
});

test("K1458-UI-017 節目を外す：節目が「11月 締め」のチケットで「節目なし」を選ぶと { milestone_id: null } を 1 回送り、値は節目なし（空の案内）に戻る", async ({
  page,
}) => {
  const m = await mockNotion(page, { t: { milestone: { id: MS_11, name: "11月 締め", due_on: "2026-11-30" } } });
  await openNotion(page, 1440);
  await expect(combo(page, "マイルストーン")).toContainText("11月 締め");
  await combo(page, "マイルストーン").click();
  await msOption(page, "マイルストーンなし").click();
  await expect.poll(() => m.patches).toEqual([{ milestone_id: null }]);
  await expect(combo(page, "マイルストーン")).not.toContainText("11月 締め");
});

test("K1458-UI-018 節目の口が 404 E-PAGE-001（その間に消された・無い節目・K-1492）：知らせ「節目を選び直してください」が出て、値は元（節目なし）に戻り、次に欄を開くと選び肢を読み直す", async ({
  page,
}) => {
  const m = await mockNotion(page);
  m.reply = () => ({
    status: 404,
    body: {
      error: "not_found",
      code: "E-PAGE-001",
      message: "見つかりませんでした。消されたか、見る権限が無いかもしれません",
    },
  });
  await openNotion(page, 1440);
  await combo(page, "マイルストーン").click();
  await msOption(page, "11月 締め").click();
  await expect(page.getByText("マイルストーンを選び直してください")).toBeVisible();
  await expect(combo(page, "マイルストーン")).not.toContainText("11月 締め");
  await expect.poll(() => m.patches).toEqual([{ milestone_id: MS_11 }]);
  await expect.poll(() => m.milestoneReads).toBe(1);
  await combo(page, "マイルストーン").click();
  await expect(msOption(page, "12月 締め")).toBeVisible();
  await expect.poll(() => m.milestoneReads).toBe(2);
});

test("K1458-UI-019 節目が 0 件の会社：選び肢は「節目なし」だけ。今と同じ「節目なし」を選んでも送らない（一覧が閉じた後に別の欄で送った 1 回だけが届く）", async ({
  page,
}) => {
  const m = await mockNotion(page, { milestones: [] });
  await openNotion(page, 1440);
  await combo(page, "マイルストーン").click();
  await expect(msOption(page, "マイルストーンなし")).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(1);
  await msOption(page, "マイルストーンなし").click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect.poll(() => m.milestoneReads).toBe(1);
  // 印の送り：ここで送る 1 回だけが届いていれば、前の「節目なし」は送っていない
  await combo(page, "種別").click();
  await option(page, "依頼").click();
  await expect.poll(() => m.patches).toEqual([{ kind_id: KIND_REQ }]);
});

/** トークンの色を、同じ値を地に塗った見本の計算済みの色にして返す（rgb の字で比べる） */
const tokenColor = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => {
    const el = document.createElement("div");
    el.style.backgroundColor = `var(${n})`;
    document.body.append(el);
    const c = getComputedStyle(el).backgroundColor;
    el.remove();
    return c;
  }, name);

test("K1458-UI-020 題名の欄に焦点がある間（下絵 v104-notion-title-edit の面）：欄に data-editing が付き、地が --k-surface-variant の色。外（本文）を押して焦点が外れると data-editing は無い", async ({
  page,
}) => {
  await mockNotion(page);
  await openNotion(page, 1440);
  await expect(box(page)).not.toHaveAttribute("data-editing", /.*/);
  await box(page).click();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveAttribute("data-editing", /.*/);
  const want = await tokenColor(page, "--k-surface-variant");
  await expect.poll(() => box(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(want);
  await page.getByRole("region", { name: "本文", exact: true }).click();
  await expect(box(page)).not.toBeFocused();
  await expect(box(page)).not.toHaveAttribute("data-editing", /.*/);
});

test("K1458-UI-021 変換を確定する Enter（isComposing 真・keyCode 229）：保存せず欄は開いたまま（印の送り：その後に別の題名で Enter した 1 回だけが届く）", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("変換中の題名 1");
  await box(page).dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  await expect(box(page)).toBeFocused();
  await box(page).fill("変換中の題名 2");
  await box(page).dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229 });
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveText("変換中の題名 2");
  // 印の送り：ここで送る 1 回だけが届いていれば、前の 2 つの変換の Enter は送っていない
  await box(page).fill("確定した題名");
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: "確定した題名" }]);
});

test("K1458-UI-022 Shift+Enter：改行は入らず（br 0・innerText に改行 0）、保存もせず欄は開いたまま（印の送り：その後の Enter の 1 回だけが届く）", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("一行の題名");
  await page.keyboard.press("Shift+Enter");
  await expect(box(page)).toBeFocused();
  await expect(box(page).locator("br, div, p")).toHaveCount(0);
  expect(await box(page).evaluate((el) => (el as HTMLElement).innerText)).not.toMatch(/\n/);
  await box(page).fill("印の題名");
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: "印の題名" }]);
});

test('K1458-UI-023 書式つきの貼り付け（text/html と text/plain）：欄に要素は入らず字だけ「太字の題名」。Enter で { title: "太字の題名" } を 1 回', async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  await box(page).fill("");
  await box(page).evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/html", '<b>太字</b>の<a href="https://example.com">題名</a>');
    dt.setData("text/plain", "太字の題名");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(box(page)).toHaveText("太字の題名");
  await expect(box(page).locator("*")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect.poll(() => m.patches).toEqual([{ title: "太字の題名" }]);
});

test("K1458-UI-024 グループを選んで答え待ち：答えが来るまでグループの欄は disabled。答えの後は押せる形に戻り値は「経理（KR）」・口は 1 回", async ({
  page,
}) => {
  const m = await mockNotion(page);
  await openNotion(page, 1440);
  const open = m.hold();
  await combo(page, "グループ").click();
  await option(page, "経理（KR）").click();
  await expect.poll(() => m.patches.length).toBe(1);
  await expectDisabled(combo(page, "グループ"));
  open();
  await expect(combo(page, "グループ")).toBeEnabled();
  await expect(combo(page, "グループ")).toContainText("経理（KR）");
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR }]);
});
