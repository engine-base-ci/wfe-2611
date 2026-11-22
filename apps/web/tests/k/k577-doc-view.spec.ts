// K-577「本文の読む形の描き（DocView）と、編集の部品の遅い読み込み」の試験（実 Chrome・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f4v2-editor/f4v2-editor-tools（K-567 が作った頁。K-577 が ?mode=edit|read と、読む形の取り扱い・危ない href の文書への切り替えのボタンを足す）。
//     頁：読む形は data-testid="doc-read"・編集の入力欄は『本文』・チェックの箱を押した記録（[位置, 付いたか] の並び）は "task-log"。
//   見ること：読む形は編集の部品を読み込まない・編集に入るときだけ読み込む・文書の木どおりに描く・チェックの箱の取り扱い・リンクの守り・幅。
//   画面に出す字と並びは下絵（features/F4/doc の FreeDoc・Checks・BillTable・Img）が正。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";

const BASE = "/dev/mock/f4v2-editor/f4v2-editor-tools";
const WIDTHS = [375, 768, 1440] as const;
const EDITOR_CHUNK = /prosemirror-(state|view|model)|@tiptap\/core/i;

async function open(page: Page, doc: string, width = 1440, mode: "edit" | "read" = "read") {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "部品は口を呼ばない" }));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}?doc=${doc}&mode=${mode}`);
  expect(res?.status(), "頁を開けない").toBe(200);
  await expect(page.locator('[data-mock="f4v2-editor-tools"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
const body = (page: Page) => page.getByRole("textbox", { name: "本文", exact: true });
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K577-UI-001 読む形は編集の部品を読み込まない：読む形の頁を開いて待っても、どの script にも編集の部品（prosemirror・@tiptap/core）が入っていない", async ({
  page,
}) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") bodies.push(r.text().catch(() => ""));
  });
  await open(page, "full", 1440, "read");
  await expect(page.getByTestId("doc-read")).toBeVisible();
  await page.waitForLoadState("networkidle");
  const all = await Promise.all(bodies);
  expect(all.length).toBeGreaterThan(0);
  expect(all.some((s) => EDITOR_CHUNK.test(s))).toBe(false);
  await expect(body(page)).toHaveCount(0);
});

test("K577-UI-002 編集に入ると編集の部品を読み込む：『編集に切り替える』を押すと本文の入力欄が出て、そのときだけ編集の部品の script が読まれる。『読む形に切り替える』で読む形に戻る", async ({
  page,
}) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") bodies.push(r.text().catch(() => ""));
  });
  await open(page, "plain", 1440, "read");
  await page.waitForLoadState("networkidle");
  expect((await Promise.all(bodies.splice(0))).some((s) => EDITOR_CHUNK.test(s))).toBe(false);
  await page.getByRole("button", { name: "編集に切り替える", exact: true }).click();
  await expect(body(page)).toBeVisible();
  await expect.poll(async () => (await Promise.all([...bodies])).some((s) => EDITOR_CHUNK.test(s))).toBe(true);
  await page.getByRole("button", { name: "読む形に切り替える", exact: true }).click();
  await expect(page.getByTestId("doc-read")).toBeVisible();
  await expect(body(page)).toHaveCount(0);
});

test("K577-UI-003 読む形の描き：見出し・段落・箇条書き・チェックの箱・表・引用・コード・画像の置き場が文書の木どおりに出て、色は data-c・印は b／i／mark で出る。薄い字は薄い見た目", async ({
  page,
}) => {
  await open(page, "full", 1440, "read");
  const view = page.getByTestId("doc-read");
  await expect(view.getByRole("heading", { level: 2, name: "目的", exact: true })).toBeVisible();
  await expect(view.locator("ul").first()).toContainText("明細を集める");
  await expect(view.getByRole("checkbox")).toHaveCount(2);
  await expect(view.getByRole("checkbox", { name: "送った", exact: true })).toBeChecked();
  await expect(view.getByRole("checkbox", { name: "控える", exact: true })).not.toBeChecked();
  await expect(view.getByRole("table")).toBeVisible();
  await expect(view.locator("th")).toHaveText(["項目", "数量"]);
  await expect(view.locator("blockquote")).toContainText("先月と同じ書式で");
  await expect(view.locator("pre")).toContainText("b = 2");
  await expect(view.getByRole("img", { name: "先月の請求書の見本.png", exact: true })).toBeVisible();
  await expect(view.locator('[data-c="red"]')).toContainText("支払期日は 12/15");
  await expect(view.locator("b, strong")).toContainText("支払期日は 12/15");
  await expect(view.locator(".k-f4d-ghost, .k-f4d-ghost-h")).not.toHaveCount(0);
  expect(await overflowX(page)).toBe(0);
});

test("K577-UI-004 読む形のチェックの箱：押したときの取り扱いを渡さない読む形では押せず（disabled）、渡した読む形では押すと [位置, 付いたか] が渡る。押しても文書は部品の中で書き換わらない", async ({
  page,
}) => {
  await open(page, "full", 1440, "read");
  const view = page.getByTestId("doc-read");
  await expect(view.getByRole("checkbox").first()).toBeDisabled();
  await page.getByRole("button", { name: "箱を押せる読む形にする", exact: true }).click();
  const box = view.getByRole("checkbox", { name: "控える", exact: true });
  await expect(box).toBeEnabled();
  await box.click();
  await expect(page.getByTestId("task-log")).toHaveText(JSON.stringify([[1, true]]));
  await expect(box).not.toBeChecked();
});

test("K577-UI-005 読む形のリンクの守り：http・https・mailto のリンクは rel に noopener noreferrer・target _blank の a になり、危ない href（javascript: など）を持つ文書でも a にならず字だけが出る", async ({
  page,
}) => {
  await open(page, "full", 1440, "read");
  const view = page.getByTestId("doc-read");
  const a = view.getByRole("link", { name: "資料", exact: true });
  await expect(a).toHaveAttribute("href", "https://example.com/a");
  await expect(a).toHaveAttribute("rel", /noopener/);
  await expect(a).toHaveAttribute("rel", /noreferrer/);
  await expect(a).toHaveAttribute("target", "_blank");
  await page.getByRole("button", { name: "危ない href の文書にする", exact: true }).click();
  await expect(view).toContainText("悪いリンク");
  await expect(view.getByRole("link", { name: "悪いリンク", exact: true })).toHaveCount(0);
  expect(await view.locator('a[href^="javascript:" i]').count()).toBe(0);
});

test("K577-UI-006 幅 375・768・1440：読む形は広い表と長い字を含む文書でも頁の横のはみ出しが 0 で、表は読む形の中でだけ横に流れる。薄い字・引用・コードも収まる", async ({
  page,
}) => {
  for (const w of WIDTHS) {
    await open(page, "full", w, "read");
    await expect(page.getByTestId("doc-read")).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    await page.getByRole("button", { name: "広い表と長い字の文書にする", exact: true }).click();
    await expect(page.getByTestId("doc-read").getByRole("table")).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・広い表`).toBe(0);
  }
});
