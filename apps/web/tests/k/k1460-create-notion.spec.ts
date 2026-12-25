// K-1460「チケットを作る画面を Notion の頁の作法に（題名 → 属性の並び → 本文・固定の道具の帯なし・やり取りなし）」の画面の試験（実 Chrome）。
//   行 ID は 11_tickets/K-1460.md の行の表（K1460-UI-001〜014）。正の絵：/dev/mock/v104-notion/v104-notion-create（写し v104-notion-create-1440・375）。
//   口は網の手前で差し替える（create-mock.ts の mockCreate）。本文の浮く帯（toolbar「選んだ字の道具」）は K-1451、「/」の小窓（listbox「部品を入れる」）は K-1452、
//   属性の並び（section.k-props・region「属性」・行 .k-prop-row[data-prop]・名前 .k-prop-name・値 .k-prop-value）と確認項目（section.k-detail-specs）は K-1454 の当て所、選ぶ欄 KSelect は K-1435・K-1442、日付の欄は K-1436・K-1443 の名前どおり。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  SCOPE,
  TASK,
  acceptLeave,
  bodyBox,
  fillDue,
  form,
  jstDay,
  loaded,
  mockCreate,
  openCreate,
  overflowX,
  writeBody,
} from "./create-mock";
import { MASTER_3 } from "./items-mock";
import { matchMock } from "./stage2-match";
import { shellData } from "./shell-answer";

const WIDTHS = [375, 768, 1440] as const;
const titleBox = (page: Page) => page.getByRole("textbox", { name: "題名", exact: true });
const props = (page: Page) =>
  page.locator("section.k-props").and(page.getByRole("region", { name: "属性", exact: true }));
const specs = (page: Page) => page.locator("section.k-detail-specs");
const rowOf = (page: Page, key: string) => props(page).locator(`.k-prop-row[data-prop="${key}"]`);
const make = (page: Page) => page.locator("header.k-page-head").getByRole("button", { name: "作る", exact: true });
const top = async (l: Locator): Promise<number> => (await l.first().boundingBox())!.y;
const open = async (page: Page, width = 1440) => {
  const m = await mockCreate(page);
  await openCreate(page, width);
  await loaded(page);
  await expect(bodyBox(page)).toBeVisible();
  return m;
};
/** 属性の並びの行の名前（印 ＊ は除く）を上から順に */
const rowNames = (page: Page) =>
  props(page)
    .locator(".k-prop-name")
    .evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace(/[＊*]/g, "").trim()));
const twoGroups = (page: Page) =>
  page.route(/\/api\/v1\/shell$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: shellData({
          groups: [
            { id: SCOPE, name: "営業", ticket_prefix: "EG", writable: true, open_count: 0 },
            {
              id: "22222222-0000-4000-8000-000000000009",
              name: "受託開発",
              ticket_prefix: "JD",
              writable: true,
              open_count: 0,
            },
          ],
        }),
      }),
    }),
  );

test("K1460-UI-001 並び：題名 → 属性の並び（region「属性」）→ 本文 → 確認項目（本文の列・属性の外）→ つながりを足す → ファイルを置く → 知らせる人 の順に上から下。種別・グループの選ぶ欄は題名より下（属性の並びの中）。h1 は頭の 1 つ", async ({
  page,
}) => {
  await open(page);
  const order = [
    titleBox(page),
    props(page),
    bodyBox(page),
    specs(page),
    page.getByRole("button", { name: /つながりを足す/ }),
    page.getByRole("group", { name: "ファイルを置く" }),
    page.getByRole("textbox", { name: "作ったことを知らせる人" }),
  ];
  const ys: number[] = [];
  for (const l of order) ys.push(await top(l));
  expect(ys, "上から下の順").toEqual([...ys].sort((a, b) => a - b));
  const kind = page.getByRole("combobox", { name: "種別" });
  await expect(props(page).getByRole("combobox", { name: "種別" })).toBeVisible();
  expect(await top(kind)).toBeGreaterThan(await top(titleBox(page)));
  await expect(specs(page).getByRole("heading", { name: "確認項目" })).toBeVisible();
  await expect(props(page).locator("section.k-detail-specs")).toHaveCount(0);
  await expect(page.locator("h1")).toHaveCount(1);
});

test("K1460-UI-002 固定の道具の帯なし：toolbar「本文の道具」は 0。本文の字を選ぶと浮く帯「選んだ字の道具」が出て「太字」で太字になる。空の行の頭で「/」を打つと「部品を入れる」が開き、選ぶと部品が入る", async ({
  page,
}) => {
  const m = await open(page);
  await expect(page.getByRole("toolbar", { name: "本文の道具", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "ひな形を消す", exact: true }).click();
  await bodyBox(page).click();
  await page.keyboard.type("太くする字");
  await page.keyboard.press("Shift+Home");
  const bubble = page.getByRole("toolbar", { name: "選んだ字の道具", exact: true });
  await expect(bubble).toBeVisible();
  await bubble.getByRole("button", { name: "太字", exact: true }).click();
  await expect(bodyBox(page).locator("strong, b", { hasText: "太くする字" })).toBeVisible();
  // 帯の道具を押すと焦点は帯の中。Esc で本文へ戻す（K-1451）
  await page.keyboard.press("Escape");
  await expect(bodyBox(page)).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const slash = page.getByRole("listbox", { name: "部品を入れる", exact: true });
  await expect(slash).toBeVisible();
  await slash.getByRole("option", { name: /チェック/ }).click();
  await expect(slash).toHaveCount(0);
  await expect(bodyBox(page).locator('ul[data-type="taskList"]')).toHaveCount(1);
  expect(m.creates, "書いている間は作る口を呼ばない").toHaveLength(0);
});

test("K1460-UI-003 題名の欄：見出しの大きさの字（下絵の題名 .k-ntitle と同じ字の大きさと太さ）・白い面と薄い縁で入力欄だと分かる（K-1900）・空のとき案内「題名」・打った字が欄の値になる", async ({
  page,
}) => {
  await open(page);
  const box = titleBox(page);
  await expect(box).toHaveAttribute("placeholder", "題名");
  await expect(box).toHaveValue("");
  const look = await box.evaluate((e) => {
    const s = getComputedStyle(e);
    return { size: parseFloat(s.fontSize), weight: s.fontWeight, border: s.borderTopWidth, bg: s.backgroundColor };
  });
  const base = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  expect(look.size, "本文より大きい見出しの字").toBeGreaterThan(base);
  // K-1900：前は縁も面も無かった（ただの字に見えた）。面は入力欄の面（白）・縁は 1px
  const inputBg = await box.evaluate((e) => {
    const probe = document.createElement("span");
    probe.style.background = "var(--k-c-input-bg)";
    e.parentElement!.appendChild(probe);
    const bg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return bg;
  });
  expect(look.border, "縁").toBe("1px");
  expect(look.bg, "面は入力欄の面").toBe(inputBg);
  expect(look.bg === "rgba(0, 0, 0, 0)" || look.bg === "transparent", `面 ${look.bg}`).toBe(false);
  await box.fill("セイコー商事の 11 月分の請求書を送る");
  await expect(box).toHaveValue("セイコー商事の 11 月分の請求書を送る");
});

test("K1900-UI-002 まだ選んでいない欄（マイルストーンの「選ぶ」）は縁と面が出ている（透明でない）・予定時間の欄は短い（行の幅いっぱいにしない）", async ({
  page,
}) => {
  await open(page);
  const trigger = page.locator('.k-props .k-prop-row[data-prop="milestone"] .k-kselect-trigger');
  await expect(trigger).toBeVisible();
  await expect(trigger.locator(".k-kselect-placeholder")).toHaveText("選ぶ");
  const look = await trigger.evaluate((e) => {
    const s = getComputedStyle(e);
    return { bg: s.backgroundColor, line: s.borderTopColor, w: s.borderTopWidth };
  });
  const clear = (c: string) => c === "rgba(0, 0, 0, 0)" || c === "transparent";
  expect(clear(look.bg), `面 ${look.bg}`).toBe(false);
  expect(clear(look.line), `縁 ${look.line}`).toBe(false);
  expect(look.w, "縁の太さ").toBe("1px");
  const estimate = page.locator('.k-props .k-prop-row[data-prop="estimate"] input');
  await expect(estimate).toBeVisible();
  const [inputW, rowW] = await estimate.evaluate((e) => [
    e.getBoundingClientRect().width,
    e.closest(".k-prop-value")!.getBoundingClientRect().width,
  ]);
  expect(inputW, "予定時間の欄の幅").toBeLessThanOrEqual(96.5);
  expect(inputW, "行の幅より短い").toBeLessThan(rowW! / 2);
});

test("K1460-UI-004 属性の並びの行：名前は上から 状態・担当者・優先度・種別・期限・開始日・予定時間・節目・グループ・親 の順（K-1454 の詳細と同じ順・承認する人と実績時間は作る画面に無い・グループ 1 つでも行は出る）。最後は会社の項目で、確認項目は属性に無い。行は data-prop の鍵を持ち、名前の列の左端はそろう", async ({
  page,
}) => {
  await open(page);
  const names = await rowNames(page);
  const want = ["状態", "担当者", "優先度", "種別", "期限", "開始日", "予定時間", "マイルストーン", "グループ", "親"];
  expect(names.filter((n) => want.includes(n))).toEqual(want);
  expect(names).not.toContain("確認項目");
  expect(names).not.toContain("実績時間");
  expect(names).not.toContain("承認する人");
  const keys = await props(page)
    .locator(".k-prop-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-prop") ?? ""));
  const core = ["stage", "assignee", "priority", "kind", "due", "start", "estimate", "milestone", "group", "parent"];
  expect(keys.filter((k) => core.includes(k))).toEqual(core);
  // 会社の項目は K1460-UI-013（この準備では 0 件なので親が最後）
  expect(keys.indexOf("parent")).toBe(keys.length - 1);
  const xs = await props(page)
    .locator(".k-prop-name")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(xs).size, `名前の列の左端 ${xs.join(",")}`).toBe(1);
});

test("K1460-UI-005 グループ：書けるグループが 1 つなら「グループ」の行に名前「営業」を字で出し選ぶ欄は無く、作ると作る口の scope_id はそのグループ。2 つなら行に選ぶ欄が出て、選んだグループで作る", async ({
  page,
  browser,
}) => {
  const m1 = await open(page);
  await expect(rowOf(page, "group").locator(".k-prop-value")).toHaveText("営業");
  await expect(page.getByRole("combobox", { name: "グループ" })).toHaveCount(0);
  await titleBox(page).fill("請求書を送る");
  await page.getByRole("combobox", { name: "担当者" }).click();
  await page.getByRole("option", { name: "高本", exact: true }).click();
  await fillDue(page, jstDay(3));
  await make(page).click();
  await expect.poll(() => m1.creates.length).toBe(1);
  await expect.poll(() => (m1.creates[0] as { scope_id?: string }).scope_id).toBe(SCOPE);

  const p2 = await (await browser.newContext()).newPage();
  const m2 = await mockCreate(p2);
  await twoGroups(p2);
  await openCreate(p2);
  await loaded(p2);
  const pick = props(p2).getByRole("combobox", { name: "グループ" });
  await expect(pick).toBeVisible();
  await pick.click();
  await p2.getByRole("option", { name: "受託開発", exact: true }).click();
  await titleBox(p2).fill("請求書を送る");
  await p2.getByRole("combobox", { name: "担当者" }).click();
  await p2.getByRole("option", { name: "高本", exact: true }).click();
  await writeBody(p2, "本文");
  await fillDue(p2, jstDay(3));
  await make(p2).click();
  await expect.poll(() => m2.creates.length).toBe(1);
  await expect
    .poll(() => (m2.creates[0] as { scope_id?: string }).scope_id)
    .toBe("22222222-0000-4000-8000-000000000009");
});

test("K1460-UI-006 やり取りを出さない：作る画面に「やり取り・更新の記録」の区画・パネルのタブ・右のパネルが無い", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("region", { name: /やり取り/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /やり取り/ })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "パネルのタブ" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "チケットのパネル" })).toHaveCount(0);
});

test("K1460-UI-007 作る前の確かめ：空のまま「作る」で題名・担当者・期限の欄の下に赤い字が出て、キーボードの場所は一番上の誤りの題名に移る。作る口は呼ばない", async ({
  page,
}) => {
  const m = await open(page);
  await make(page).click();
  await expect(page.getByText("題名を入れてください", { exact: true })).toBeVisible();
  await expect(page.getByText("担当者を選んでください", { exact: true })).toBeVisible();
  await expect(page.getByText("期限を入れてください", { exact: true })).toBeVisible();
  await expect(titleBox(page)).toBeFocused();
  expect(m.creates).toHaveLength(0);
});

test("K1460-UI-008 キーボード：題名から Tab で属性の並びの欄に入り、本文はその後（題名 → 属性の欄 → 本文の順）", async ({
  page,
}) => {
  await open(page);
  await titleBox(page).focus();
  const seen: string[] = [];
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a) return "";
      if (a.closest("section.k-props")) return "props";
      if (a.getAttribute("aria-label") === "本文" || a.closest('[aria-label="本文"][role="textbox"]')) return "body";
      return "other";
    });
    seen.push(where);
    if (where === "body") break;
  }
  expect(seen[0], seen.join("|")).toBe("props");
  expect(seen.indexOf("body"), seen.join("|")).toBeGreaterThan(seen.indexOf("props"));
});

test("K1460-UI-009 幅 375・768・1440：横溢れ 0・どの幅も 1 列（属性の並びは本文の上・本文の左端と題名の左端がそろう）・頭の「作る」が画面の中・主ボタン（primary）は 1 つ", async ({
  page,
}) => {
  await mockCreate(page);
  // 書いたまま次の幅を開く（K-1471：書きかけで離れるときはブラウザの確かめが出るので受ける）
  acceptLeave(page);
  const bad: string[] = [];
  for (const w of WIDTHS) {
    await openCreate(page, w);
    await loaded(page);
    await writeBody(page, "長い本文 ".repeat(80));
    const o = await overflowX(page);
    if (o !== 0) bad.push(`幅 ${w}：横溢れ ${o}px`);
    const t = (await titleBox(page).boundingBox())!;
    const p = (await props(page).boundingBox())!;
    const b = (await bodyBox(page).boundingBox())!;
    if (!(p.y > t.y && b.y > p.y)) bad.push(`幅 ${w}：1 列の順でない`);
    if (Math.abs(p.x - t.x) > 1) bad.push(`幅 ${w}：属性の並びの左端 ${p.x} と題名 ${t.x}`);
    const mk = (await make(page).boundingBox())!;
    if (mk.x < 0 || mk.x + mk.width > w) bad.push(`幅 ${w}：作るが画面の外`);
    if ((await page.locator('#k-main .k-btn[data-variant="primary"]').count()) !== 1)
      bad.push(`幅 ${w}：主ボタンが 1 つでない`);
  }
  expect(bad).toEqual([]);
});

const PAIRS: FidelityPair[] = [
  {
    name: "title",
    role: "title",
    canvas: ".k-ntitle",
    app: ".k-ntitle",
    props: ["font-size", "font-weight", "line-height"],
  },
  {
    name: "prop-name",
    role: "prop-name",
    canvas: ".k-props .k-prop-row:first-child .k-prop-name",
    app: ".k-props .k-prop-row:first-child .k-prop-name",
    props: ["font-size", "color", "texts"],
  },
  // グループの欄（K-1441 の k442 の GROUP_PAIRS を K-1460 で外したので、選ぶ欄 KSelect の見た目の比べをここで持つ）。
  //   行は印 lucide-users で当てる（下絵の PropRow は data-prop を持たない）。本番は書けるグループ 2 つで選ぶ欄が出る形
  {
    name: "group-trigger",
    role: "group-trigger",
    canvas: ".k-props .k-prop-row:has(.lucide-users) .k-kselect-trigger",
    app: '.k-props .k-prop-row[data-prop="group"] .k-kselect-trigger',
    props: ["height", "font-size", "color", "background-color", "border-top-color", "border-top-left-radius"],
  },
];

test("K1460-UI-010 下絵との突き合わせ（v104-notion-create）：幅 375・768・1440 で題名の字（大きさ・太さ・行の高さ）と属性の 1 行目の名前（大きさ・色・字「状態」）と、グループの選ぶ欄 KSelect の引き金（.k-kselect-trigger の高さ・字・色・面・縁・角丸・書けるグループ 2 つの形）が下絵と同じ。人が確かめる：属性の値の札・本文の空の案内・並びの間隔が下絵と同じ", async ({
  browser,
}) => {
  for (const w of WIDTHS) {
    const { rows, bad } = await matchMock(
      browser,
      "v104-notion-create",
      w,
      async (page) => {
        await mockCreate(page);
        await twoGroups(page);
        await openCreate(page, w);
        await loaded(page);
      },
      { base: "/dev/mock/v104-notion", pairs: PAIRS, blur: true },
    );
    expect(rows.length, `幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
    expect(bad, bad.join("\n")).toEqual([]);
  }
});

test("K1460-UI-011 属性の並びの中で値を入れて作る：担当者・期限・種別を並びの欄で選び、本文を書いて「作る」→ 作る口 1 回に title・assignee_member_id・due_on・kind_id・body が入り、詳細へ移る", async ({
  page,
}) => {
  const m = await open(page);
  await titleBox(page).fill("請求書を送る");
  await props(page).getByRole("combobox", { name: "担当者" }).click();
  await page.getByRole("option", { name: "高本", exact: true }).click();
  await fillDue(page, jstDay(3));
  await writeBody(page, "請求書の本文");
  await make(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  const sent = (k: string) => (m.creates[0] as Record<string, unknown> | undefined)?.[k];
  await expect.poll(() => sent("title")).toBe("請求書を送る");
  await expect.poll(() => typeof sent("assignee_member_id")).toBe("string");
  await expect.poll(() => sent("due_on")).toBe(jstDay(3));
  await expect.poll(() => typeof sent("kind_id")).toBe("string");
  await expect.poll(() => JSON.stringify(sent("body") ?? null)).toContain("請求書の本文");
  await expect(form(page)).toHaveCount(0);
});

test("K1460-UI-012 種別を属性の並びで変える：本文のひな形の注「種別「…」のひな形が入っています」は本文の上に出たまま新しい種別の名前に替わる（並びを替えても K-442 の動きは同じ）", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByText(/種別「タスク」のひな形が入っています/)).toBeVisible();
  await props(page).getByRole("combobox", { name: "種別" }).click();
  const other = page.getByRole("option").filter({ hasNotText: "タスク" }).first();
  const name = ((await other.textContent()) ?? "").trim();
  await other.click();
  await expect(page.getByText(new RegExp(`種別「${name}」のひな形が入っています`))).toBeVisible();
  const note = page.getByText(new RegExp(`種別「${name}」のひな形`));
  expect(await top(note)).toBeGreaterThan(await top(props(page)));
  expect(await top(note)).toBeLessThan((await top(bodyBox(page))) + 1);
});

test('K1460-UI-013 会社の項目（種別の項目が 3 つ：支払期日・PJコード・請求額）：属性の並びの行（.k-prop-row[data-prop="field:<id>"]）として親の後ろにマスタの順で出る。必須の 2 つ（支払期日・PJコード）は data-required、請求額は付かない。属性の中に前の表の行（.k-f4d-pair）は無い', async ({
  page,
}) => {
  await mockCreate(page, { masters: { [TASK]: [...MASTER_3] } });
  await openCreate(page);
  await loaded(page);
  const keys = await props(page)
    .locator(".k-prop-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-prop") ?? ""));
  const fields = keys.slice(keys.indexOf("parent") + 1);
  expect(fields).toHaveLength(3);
  expect(
    fields.every((k) => /^field:.+/.test(k)),
    fields.join(","),
  ).toBe(true);
  const rows = props(page).locator('.k-prop-row[data-prop^="field:"]');
  await expect(rows.locator(".k-prop-name")).toContainText(["支払期日", "PJコード", "請求額"]);
  await expect(rows.nth(0)).toHaveAttribute("data-required", /.*/);
  await expect(rows.nth(1)).toHaveAttribute("data-required", /.*/);
  await expect(rows.nth(2)).not.toHaveAttribute("data-required", /.*/);
  await expect(props(page).locator(".k-f4d-pair")).toHaveCount(0);
  await expect(rows.nth(2).getByRole("textbox", { name: "請求額", exact: true })).toBeVisible();
});

// 節目の行（answer=64c4dc682019・D-128.211）：欄の中身（候補の読み方・選択肢・0 件の形・送り方）は CS-D の K-1442 の持ち物で、K-1442 の試験が見る。
//   この葉は行の殻だけ（data-prop="milestone"・順・行の中の欄は labelHidden／size="row"）を見る
test('K1460-UI-014 節目の行の殻：属性の並びに data-prop="milestone" の行が 1 つあり、名前は「節目」・中に combobox「節目」が 1 つ（欄の名前の字 .k-label は読み上げだけに残り幅 1px 以下）', async ({
  page,
}) => {
  await open(page);
  const row = rowOf(page, "milestone");
  await expect(row).toHaveCount(1);
  await expect(row.locator(".k-prop-name")).toHaveText(/^マイルストーン/);
  await expect(row.getByRole("combobox", { name: "マイルストーン" })).toHaveCount(1);
  // KSelect の labelHidden は .k-label を消さず .k-kselect-sr（1px の箱）で残すので、:visible の数ではなく幅で見る（K1435-UI-012 と同じ）
  const widths = await row.locator(".k-label").evaluateAll((es) => es.map((e) => e.getBoundingClientRect().width));
  expect(widths.filter((w) => w > 1)).toEqual([]);
});
