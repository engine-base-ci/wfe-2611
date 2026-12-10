// K-1512「自分の PC をつなぐの画面（v1.0.5）」の画面の試験の続き（実 Chrome・K1512-UI-001・028・029）。
//   k1512-connect-pc-v105.spec.ts が 700 行を超えるので、見た目の突き合わせ（UI-001・正のモック /dev/mock/f3-pc の v105-*）・幅（UI-028）・キーボード（UI-029）をここに分けた。
//   道具と作り物の口は k1512-connect-pc-kit.ts、突き合わせの役と動かし方は k1512-connect-pc-drive.ts。本人の Bridge には届かせない。
//   固定の待ち（waitForTimeout）は使わない。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { MATCH_WIDTHS, matchMock, type MatchOptions } from "./stage2-match";
import {
  WAIT,
  MAC_UA,
  LOGIN_NG,
  checking,
  failed,
  mac,
  ping,
  release,
  setUa,
  remember,
  mockApi,
  open,
  step,
  row,
  card,
  steps,
  again,
  overflowX,
  UPDATING,
} from "./k1512-connect-pc-kit";
import { pairs, DRIVE } from "./k1512-connect-pc-drive";

test("K1512-UI-028 幅 320〜1440：小窓の確かめ中・置き換え中のカード・通らなかった行で横のはみ出し 0、押す物は 24px 以上", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const bad: string[] = [];
  const size = async (p: Page, name: string, w: number, loc: ReturnType<Page["locator"]>) => {
    const r = (await loc.first().boundingBox())!;
    if (!r || r.width < 24 || r.height < 24) bad.push(`幅 ${w}：${name} ${r?.width}×${r?.height}`);
    const o = await overflowX(p);
    if (o !== 0) bad.push(`幅 ${w}：${name} の時の横のはみ出し ${o}`);
  };
  for (const w of [320, 375, 768, 1024, 1440]) {
    const a = await page.context().newPage();
    // 幅ごとに初めての訪れから：前の幅の /ping が残した kaname.bridge.seen=1 を消す（残ると UI-016 の決めどおり小窓が開かず、1 段目の受け取るボタンが無い）
    await a.addInitScript(() => window.localStorage.removeItem("kaname.bridge.seen"));
    await setUa(a, MAC_UA);
    const ma = await mockApi(a);
    await open(a, w, 812);
    await size(a, "Mac 用を受け取る", w, step(a, 0).locator('[data-take="mac"]'));
    ma.devices = [mac({ ...checking(), verified_at: null })];
    await expect(steps(step(a, 2))).toBeVisible(WAIT);
    await size(a, "小窓の確かめ中", w, step(a, 2).locator(".k-step-dot"));
    await a.close();

    const b = await page.context().newPage();
    const mb = await mockApi(b);
    mb.local.ping = ping({ version: "0.9.4" });
    mb.latest = release("old");
    mb.local.progress = UPDATING("now", "todo");
    await open(b, w, 812);
    await size(b, "最新に置き換えてつなぐ", w, card(b).getByRole("button", { name: "最新に置き換えてつなぐ" }));
    await card(b).getByRole("button", { name: "最新に置き換えてつなぐ" }).click();
    await expect(card(b)).toHaveAttribute("data-this-pc", "updating");
    await size(b, "置き換え中のボタン", w, card(b).locator(".k-pc-btn"));
    await b.close();

    const c = await page.context().newPage();
    await mockApi(c, [mac({ ...failed(), health: [LOGIN_NG] })]);
    await open(c, w, 812);
    await size(c, "もう一度確かめる", w, again(row(c)));
    await c.close();
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1512-UI-029 キーボード：受け取るボタンに焦点 → Enter・通らなかった行の「もう一度確かめる」に焦点 → Enter", async ({
  page,
}) => {
  await setUa(page, MAC_UA);
  const m = await mockApi(page);
  await open(page);
  // 端末の見分けが済んでから焦点を置く（済む前は「分からない」の 2 つのボタンで、描き替えの間の Enter は口を呼ばない・束 3 の CI 5 回目の揺れ。UI-023 と同じ類）
  const take = step(page, 0).locator("[data-take]");
  await expect(take).toHaveCount(1);
  await expect(take).toHaveAttribute("data-take", "mac");
  await take.focus();
  await expect(take).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => m.downloads.map((d) => d.os)).toEqual(["mac"]);

  const p2 = await page.context().newPage();
  const m2 = await mockApi(p2, [mac({ ...failed(), health: [] })]);
  await open(p2);
  await again(row(p2)).focus();
  await expect(again(row(p2))).toBeFocused();
  await p2.keyboard.press("Enter");
  await expect.poll(() => m2.probes.length).toBe(1);
  await p2.close();
});

for (const [id, c] of Object.entries(DRIVE)) {
  for (const w of MATCH_WIDTHS) {
    test(`K1512-UI-001 ${id} 幅 ${w}：札・補足・進み・この PC のカード・小窓の段の中身・上の知らせの値がモック /dev/mock/f3-pc/${id} と同じ（共通の道具 matchMock）`, async ({
      browser,
    }) => {
      test.setTimeout(60_000);
      const opts = { pairs: pairs(), base: "/dev/mock/f3-pc", blur: true, skip: c.skip ?? [] } as MatchOptions;
      const { rows: got, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          if (c.ua) await setUa(page, c.ua, c.touch ?? 0);
          if (c.seen || c.device)
            await remember(page, { seen: c.seen ?? false, ...(c.device ? { device: c.device } : {}) });
          const m = await mockApi(page);
          await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
          await c.act(page, m);
          await page.evaluate(() => window.scrollTo(0, 0));
        },
        opts,
      );
      expect(got.length, "比べた役がある").toBeGreaterThan(1);
      expect(bad).toEqual([]);
    });
  }
}
