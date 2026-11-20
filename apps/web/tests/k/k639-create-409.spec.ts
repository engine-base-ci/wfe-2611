// K-639「チケットを作る口が 409 を返したとき、画面は番号で欄の位置を決める」の画面の試験（実 Chrome）。行 ID（K639-UI-…）は 11_tickets/K-639.md の表と 1 対 1。
//   口（POST /api/v1/tickets）の 409 は欄・details を持たない（E-VAL-012：期限が今日より前／E-DUE-004：開始が期限より後）。
//   画面は番号で欄を決める：E-VAL-012 は「期限」の欄、E-DUE-004 は「開始日」の欄に正本の文を出し、欄は aria-invalid。書いたものは残る。
//   土台は create-mock.ts（K-224・K-225 と同じ網の手前の差し替え）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { fillRequired, loaded, mockCreate, openCreate } from "./create-mock";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const ERRORS = JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
  errors: { id: string; message: string }[];
};
const msg = (id: string): string => {
  const e = ERRORS.errors.find((x) => x.id === id);
  if (!e) throw new Error(`errors.json に ${id} が無い`);
  return e.message;
};

async function refuse(page: Page, code: string): Promise<void> {
  await mockCreate(page);
  await page.route(/\/api\/v1\/tickets$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "conflict", code, message: msg(code), detail: {} }),
        })
      : route.fallback(),
  );
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "断られる日付");
  await page.getByRole("button", { name: "作る", exact: true }).click();
}
const field = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });

test("K639-UI-001 口が 409・E-VAL-012（欄なし）：「期限」の欄に正本の文・aria-invalid。書いた題名は残る", async ({ page }) => {
  await refuse(page, "E-VAL-012");
  await expect(field(page, "期限")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(msg("E-VAL-012")).first()).toBeVisible();
  await expect(field(page, "題名")).toHaveValue("断られる日付");
});

test("K639-UI-002 口が 409・E-DUE-004（欄なし）：「開始日」の欄に正本の文・aria-invalid。期限の欄は赤くしない", async ({ page }) => {
  await refuse(page, "E-DUE-004");
  await expect(field(page, "開始日")).toHaveAttribute("aria-invalid", "true");
  await expect(field(page, "期限")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(msg("E-DUE-004")).first()).toBeVisible();
});
