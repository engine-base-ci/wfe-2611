// K-1544「別のタブで開く押しの試験を、本物のタブを開かない確かめ方に替える」の道具 _lib/open-elsewhere の試験（実 Chrome）。
//   道具が「止めていない押し」を通し、「止めた押し・届かない押し・window.open・ふつうの左押し」を見分けることを、作った小さな頁で見る。
//   頁は作り物の出どころ（http://k1544.test）を page.route で答える（本物の口・Next の頁は使わない）。固定の待ちは使わない。
//   行 ID は 11_tickets/K-1544.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { holdOpenElsewhere } from "../_lib/open-elsewhere";

const ORIGIN = "http://k1544.test";
const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>K-1544</title></head><body>
<a id="free" href="/tickets/t-1">任せる</a>
<a id="stop" href="/tickets/t-2" onclick="event.preventDefault()" onauxclick="event.preventDefault()">止める</a>
<a id="cut" href="/tickets/t-3" onclick="event.preventDefault(); event.stopPropagation()">泡立ちを止める</a>
<a id="win" href="/tickets/t-4" onclick="window.open('/tickets/t-4', '_blank')">窓で開く</a>
<a id="hash" href="#here">同じ頁の中</a>
</body></html>`;

async function openFixture(page: Page): Promise<void> {
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: HTML }),
  );
  await page.goto(`${ORIGIN}/start`);
  await expect(page.locator("#free")).toBeVisible();
}
const link = (page: Page, id: string) => page.locator(`#${id}`);

for (const how of ["ControlOrMeta", "middle", "Shift"] as const)
  test(`K1544-UI-001 止めない a を別のタブで開く押し（${how}）：記録は 1 回・止めていない・道は /tickets/t-1・本物の別のタブは開かず URL も同じ`, async ({
    page,
    context,
  }) => {
    await openFixture(page);
    const press = await holdOpenElsewhere(page);
    if (how === "middle") await link(page, "free").click({ button: "middle" });
    else await link(page, "free").click({ modifiers: [how] });
    const got = await press.expectLeftToBrowser("/tickets/t-1", { message: how });
    expect(got).toMatchObject({ defaultPrevented: false, href: "/tickets/t-1", path: "/tickets/t-1" });
    expect(got.type).toBe(how === "middle" ? "auxclick" : "click");
    expect(context.pages()).toHaveLength(1);
    expect(page.url()).toBe(`${ORIGIN}/start`);
  });

test("K1544-UI-002 製品が押しを止める a（preventDefault）：記録は defaultPrevented true で、expectLeftToBrowser は「既定の動きに任せる」の文で赤", async ({
  page,
}) => {
  await openFixture(page);
  const press = await holdOpenElsewhere(page);
  await link(page, "stop").click({ modifiers: ["ControlOrMeta"] });
  await expect.poll(async () => (await press.read()).presses.length).toBe(1);
  expect((await press.read()).presses[0]?.defaultPrevented).toBe(true);
  await expect(press.expectLeftToBrowser("/tickets/t-2")).rejects.toThrow(/既定の動き/);
});

test("K1544-UI-003 製品が泡立ちを止める a（stopPropagation）：記録は 0 件で、expectLeftToBrowser は「窓まで 1 回届く」の文で赤", async ({
  page,
}) => {
  await openFixture(page);
  const press = await holdOpenElsewhere(page);
  await link(page, "cut").click({ modifiers: ["ControlOrMeta"] });
  await expect(press.expectLeftToBrowser("/tickets/t-3", { timeout: 1_000 })).rejects.toThrow(/窓まで 1 回届く/);
  expect((await press.read()).presses).toEqual([]);
});

test("K1544-UI-004 製品が window.open で開く a：opens に 1 件・本物の窓は開かず、expectLeftToBrowser は「window.open」の文で赤", async ({
  page,
  context,
}) => {
  await openFixture(page);
  const press = await holdOpenElsewhere(page);
  await link(page, "win").click({ modifiers: ["Shift"] });
  await expect.poll(async () => (await press.read()).opens).toEqual(["/tickets/t-4"]);
  await expect(press.expectLeftToBrowser("/tickets/t-4")).rejects.toThrow(/window\.open/);
  expect(context.pages()).toHaveLength(1);
});

test("K1544-UI-005 ふつうの左押し（修飾キー無し）は受けない：記録は 0 件で、既定の動き（#here への移り）は止まらない", async ({
  page,
}) => {
  await openFixture(page);
  const press = await holdOpenElsewhere(page);
  await link(page, "hash").click();
  await expect.poll(() => new URL(page.url()).hash).toBe("#here");
  expect((await press.read()).presses).toEqual([]);
});

test("K1544-UI-006 違う道の a：記録は止めていなくても、expectLeftToBrowser は「href の道」の文で赤", async ({
  page,
}) => {
  await openFixture(page);
  const press = await holdOpenElsewhere(page);
  await link(page, "free").click({ modifiers: ["ControlOrMeta"] });
  await expect(press.expectLeftToBrowser("/tickets/other")).rejects.toThrow(/href の道/);
});
