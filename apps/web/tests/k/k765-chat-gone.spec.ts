// K-765「前の会話の画面（/ai/chat）と道すじを消す」の画面の試験（実 Chrome・実装より先に積む）。
//   /ai/chat は /ai/talk へ送る（D-153.23・D-128.38）。?c=<会話の id> はそのまま持っていく。入口（/）の行き先（今日が無い間）も /ai/talk。
//   口は網の手前で差し替える（tests/k/talk-mock.ts の mockTalk・頭は room-mock.ts）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ROOT } from "./room-mock";
import { C2, mockTalk } from "./talk-mock";

test("K765-UI-001 /ai/chat を開くと /ai/talk へ送られ、話すの画面が出る（前の会話の画面は出ない）", async ({
  page,
}) => {
  await mockTalk(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ai/chat");
  await expect(page).toHaveURL(/\/ai\/talk/);
  await expect(
    page.getByRole("navigation", { name: "部屋のタブ", exact: true }).getByRole("link", { name: "話す", exact: true }),
  ).toHaveAttribute("aria-current", "page");
});

test("K765-UI-002 /ai/chat?c=<id> は /ai/talk?c=<id> へ送られ、その会話が開く", async ({ page }) => {
  const t = await mockTalk(page);
  await page.goto(`/ai/chat?c=${C2}`);
  await expect(page).toHaveURL(new RegExp(`/ai/talk\\?c=${C2}`));
  await expect.poll(() => t.reads.at(-1)).toBe(C2);
});

test("K765-UI-003 入口（/）の行き先：今日の画面が無い間の行き先が /ai/talk（/ai/chat に送らない・ファイルを読む）", () => {
  const home = readFileSync(join(ROOT, "apps/web/app/page.tsx"), "utf8");
  expect(home).not.toContain('"/ai/chat"');
  expect(home).toContain('"/ai/talk"');
});

test("K765-UI-004 前の会話の画面の部品が残っていない：/ai/chat の page は送るだけ（前の AgentChat・ConversationList を読まない・ファイルを読む）", () => {
  const page = readFileSync(join(ROOT, "apps/web/app/(app)/ai/chat/page.tsx"), "utf8");
  expect(page).not.toMatch(/AgentChat|ConversationList|useAgentChat/);
  expect(page).toMatch(/redirect|replace/);
});
