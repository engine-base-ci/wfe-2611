// K-1521「Claude の中のカード：作る・更新・渡すの確かめ」の画面の試験（実 Chrome）：
//   K-1519 の作り物の Claude（apps/web/tests/k/mcp-card-host.ts の openCard）の iframe の中に、束ねた confirm のカードを開き、
//   道具の名前（hostContext.toolInfo・決め P22）と入力と答えを送る。答えは K-1519 の okResult・errResult で作る。材料は値だけの ./k1521-confirm-data（決め P19）。
//   カードが送った tools/call・ui/message・ui/open-link は作り物の Claude が控える（控えと画面の印を待つ・時間で待たない）。
//   行 ID は 11_tickets/K-1521.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Locator } from "@playwright/test";
import { WEB, cardOverflowX, errResult, okResult, openCard } from "./mcp-card-host";
import {
  AUTH_TEXT,
  CONFLICT_TEXT,
  DOWN_TEXT,
  PLAN_TEXT,
  PLAN_WHY_CREATE,
  REDRAFT_TEXT,
  SEND_FAILED,
  T128,
  TOKEN,
  createBody,
  createInput,
  createdBody,
  handBody,
  handInput,
  updateBody,
  updateInput,
} from "./k1521-confirm-data";

/** 押せない（K-1519 の Act の off＝button の disabled 属性）。カードは主の iframe の中で手当ての門（HydrationGate・data-k-gate）を持たず、
 *  主の頁にも門が無いので、apps/web/tests/_lib/hydrated.ts の expectDisabled（頁の門を待つ）は使えない（k1522-run-kit.ts の expectOff と同じ確かめ） */
const expectOff = (target: Locator, message: string) => expect(target, message).toHaveAttribute("disabled");

test.describe("K-1521 確かめのカード（実 Chrome・作り物の Claude）", () => {
  // 材料の期限（k1521-confirm-data の due_on 2026-12-11・12-18）がまだ来ていない日なので、時計を材料より前の日に止める
  // （止めないとその日を過ぎた朝から字が替わる・scripts/ci/due_clock.py の DC1・K-1397）
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-01T09:00:00+09:00"));
  });

  test("K1521-UI-001 幅 700・375 × 明るい・暗いで、作る・直す・渡すのカードが横に溢れず、2 つの操作がカードの中に収まる", async ({
    page,
  }) => {
    const cases = [
      { tool: "create_ticket", input: createInput(), body: createBody() },
      { tool: "update_ticket", input: updateInput, body: updateBody() },
      { tool: "create_ticket_handover", input: handInput, body: handBody() },
    ];
    for (const width of [700, 375]) {
      for (const theme of ["light", "dark"] as const) {
        for (const c of cases) {
          const at = `${c.tool} ${width} ${theme}`;
          const card = await openCard(page, "confirm", {
            width,
            theme,
            toolName: c.tool,
            toolInput: c.input,
            toolResult: okResult(c.body),
          });
          await expect(card.card, at).toHaveAttribute("data-card-state", "draft");
          expect(await cardOverflowX(card.frame), `${at} の横溢れ`).toBe(0);
          const cardOverflow = await card.card.evaluate((el) => el.scrollWidth - el.clientWidth);
          expect(cardOverflow, `${at} のカードの横溢れ`).toBe(0);
          const box = await card.card.boundingBox();
          const buttons = card.card.getByRole("button");
          await expect(buttons, `${at} の操作は 2 つ`).toHaveCount(2);
          for (const b of await buttons.all()) {
            const bb = await b.boundingBox();
            expect(
              bb && box && bb.x >= box.x && bb.x + bb.width <= box.x + box.width + 0.5,
              `${at} のボタンがカードの中`,
            ).toBe(true);
            expect(bb && bb.height >= 32, `${at} のボタンの高さ 32 以上`).toBe(true);
          }
        }
      }
    }
  });

  test("K1521-UI-002 「作る」：tools/call を 1 回（create_ticket・input＋direct＋合言葉）・待つ間は「作っています…」で押せず二度押しても増えない・答えで「作りました」", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: okResult(createBody()),
      toolCalls: { create_ticket: [okResult(createdBody())] },
      holdToolCalls: true,
    });
    await card.card.getByRole("button", { name: "作る", exact: true }).click();
    const sent = await card.waitCalls("tools/call", 1);
    expect(sent[0]?.params).toEqual({
      name: "create_ticket",
      arguments: { ...createInput(), direct: true, draft_token: TOKEN },
    });
    await expect(card.card).toHaveAttribute("aria-busy", "true");
    const busy = card.card.getByRole("button", { name: "作っています…" });
    await expectOff(busy, "送る間の「作っています…」は押せない");
    await busy.click({ force: true });
    await card.releaseToolCall();
    await expect(card.card).toHaveAttribute("data-card-state", "done");
    await expect(card.card.getByText("作りました", { exact: true })).toBeVisible();
    await expect(card.card.getByText(`EG-129 ${T128.title}`)).toBeVisible();
    await expect(card.card.getByRole("button", { name: "作る", exact: true })).toHaveCount(0);
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-003 「Kaname で開く」：ui/open-link を 1 回・住所は Kaname の画面の元＋作る画面に題名を入れた道・道具は呼ばない", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: okResult(createBody()),
    });
    await card.card.getByRole("button", { name: "Kaname で開く" }).click();
    const links = await card.waitCalls("ui/open-link", 1);
    const q = new URLSearchParams([
      ["new", "1"],
      ["title", T128.title],
    ]).toString();
    expect(links[0]?.params).toEqual({ url: `${WEB}/tickets?${q}` });
    expect(await card.calls("tools/call")).toEqual([]);
  });

  test("K1521-UI-004 直すが先に直されていた（409）→「出し直してもらう」：ui/message を 1 回・字は出し直しの頼み・道具の呼びは「直す」の 1 回だけ", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "update_ticket",
      toolInput: updateInput,
      toolResult: okResult(updateBody()),
      toolCalls: { update_ticket: [errResult(409, "E-DUE-008", CONFLICT_TEXT)] },
    });
    await card.card.getByRole("button", { name: "直す", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "conflict");
    await expect(card.card.getByText("直せませんでした")).toBeVisible();
    await card.card.getByRole("button", { name: "出し直してもらう" }).click();
    const sent = await card.waitCalls("ui/message", 1);
    expect(sent[0]?.params).toEqual({ role: "user", content: [{ type: "text", text: REDRAFT_TEXT }] });
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-005 答えに Kaname の画面の元が無い：「Kaname で開く」は押せず、「作る」は押せて道具を 1 回呼ぶ", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: okResult(createBody(), null),
      toolCalls: { create_ticket: [okResult(createdBody(), null)] },
    });
    await expectOff(card.card.getByRole("button", { name: "Kaname で開く" }), "画面の元が無いと開けない");
    await card.card.getByRole("button", { name: "作る", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "done");
    expect(await card.calls("ui/open-link")).toEqual([]);
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-008 下書きの呼びがプランで断られた答え（draft なし）：道具の名前は器から・off-plan で「作る」は押せずプランの理由・道具は呼ばない", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: errResult(403, "MCP_PLAN_CLOSED", PLAN_TEXT),
    });
    await expect(card.card).toHaveAttribute("data-card-state", "off-plan");
    await expect(card.card.getByText("チケットを作る", { exact: true })).toBeVisible();
    await expectOff(card.card.getByRole("button", { name: "作る", exact: true }), "プランで閉じた「作る」は押せない");
    await expect(card.card.getByText(PLAN_WHY_CREATE)).toBeVisible();
    expect(await card.calls("tools/call")).toEqual([]);
  });

  test("K1521-UI-009 409 →「出し直してもらう」で会話に送れない（ui/message が isError）：送れなかった字が出て、道具の呼びは増えない", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "update_ticket",
      toolInput: updateInput,
      toolResult: okResult(updateBody()),
      toolCalls: { update_ticket: [errResult(409, "E-DUE-008", CONFLICT_TEXT)] },
      messageResult: { isError: true },
    });
    await card.card.getByRole("button", { name: "直す", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "conflict");
    await card.card.getByRole("button", { name: "出し直してもらう" }).click();
    await card.waitCalls("ui/message", 1);
    // 知らせの帯（Callout danger）も alert なので、送れなかった字の alert を名指しで待つ
    await expect(card.card.getByRole("alert").filter({ hasText: SEND_FAILED })).toHaveText(SEND_FAILED);
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-010 下書きの答えが 401 で画面の元（_meta）も無い：ログインの形・「Kaname にログインする」は押せない・開かない", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: errResult(401, null, AUTH_TEXT, null),
    });
    await expect(card.card).toHaveAttribute("data-card-state", "auth");
    const login = card.card.getByRole("button", { name: "Kaname にログインする" });
    await expectOff(login, "画面の元が無いとログインを開けない");
    await login.click({ force: true });
    expect(await card.calls("ui/open-link")).toEqual([]);
  });

  test("K1521-UI-011 localStorage が投げる：控えを読めなくても下書きが出て「作る」が押せ、道具を 1 回呼ぶ", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("denied", "SecurityError");
        },
      });
    });
    const card = await openCard(page, "confirm", {
      toolName: "create_ticket",
      toolInput: createInput(),
      toolResult: okResult(createBody()),
      toolCalls: { create_ticket: [okResult(createdBody())] },
    });
    await expect(card.card).toHaveAttribute("data-card-state", "draft");
    await card.card.getByRole("button", { name: "作る", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "done");
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-012 下書きの答えが 503 →「もう一度読む」：同じ道具を同じ引数で 1 回呼び、答えで下書きの形になる", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolName: "update_ticket",
      toolInput: updateInput,
      toolResult: errResult(503, "E-PAGE-003", DOWN_TEXT),
      toolCalls: { update_ticket: [okResult(updateBody())] },
    });
    await expect(card.card).toHaveAttribute("data-card-state", "read-error");
    await card.card.getByRole("button", { name: "もう一度読む" }).click();
    const sent = await card.waitCalls("tools/call", 1);
    expect(sent[0]?.params).toEqual({ name: "update_ticket", arguments: updateInput });
    await expect(card.card).toHaveAttribute("data-card-state", "draft");
    await expect(card.card.getByRole("button", { name: "直す", exact: true })).toBeEnabled();
  });
});
