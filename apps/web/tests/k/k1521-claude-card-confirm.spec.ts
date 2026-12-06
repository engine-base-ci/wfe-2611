// K-1521「Claude の中のカード：作る・更新・渡すの確かめ」の画面の試験（実 Chrome）：
//   K-1519 の作り物の Claude（apps/web/tests/k/mcp-card-host.ts の openCard）の iframe の中に、束ねた confirm のカードを開き、
//   道具の入力と答えを送る。カードが送った tools/call・ui/message・ui/open-link は作り物の Claude が控える（控えと画面の印を待つ・時間で待たない）。
//   行 ID は 11_tickets/K-1521.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { WEB, WEB_META_KEY, cardOverflowX, openCard, type ToolResult } from "./mcp-card-host";
import {
  NEW_ID,
  T128,
  TOKEN,
  bad,
  createDraft,
  createInput,
  handDraft,
  ok,
  updateDraft,
  type ToolReply,
} from "../../../mcp-ui/test/k1521-confirm.fixture";

/** 材料の答えに Kaname の画面の元（_meta["kaname/web"]・K-1516 が付ける）を足す。web が null なら付けない */
const host = (r: ToolReply, web: string | null = WEB): ToolResult => ({
  ...(r as ToolResult),
  ...(web === null ? {} : { _meta: { [WEB_META_KEY]: web } }),
});
const created = () => host(ok({ data: { id: NEW_ID, number: "EG-129", title: T128.title } }));

test.describe("K-1521 確かめのカード（実 Chrome・作り物の Claude）", () => {
  test("K1521-UI-001 幅 700・375 × 明るい・暗いで、作る・直す・渡すのカードが横に溢れず、2 つの操作がカードの中に収まる", async ({
    page,
  }) => {
    const cases = [
      { tool: "create_ticket", result: createDraft() },
      { tool: "update_ticket", result: updateDraft() },
      { tool: "create_ticket_handover", result: handDraft() },
    ];
    for (const width of [700, 375]) {
      for (const theme of ["light", "dark"] as const) {
        for (const c of cases) {
          const at = `${c.tool} ${width} ${theme}`;
          const card = await openCard(page, "confirm", { width, theme, toolInput: {}, toolResult: host(c.result) });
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
      toolInput: createInput(),
      toolResult: host(createDraft()),
      toolCalls: { create_ticket: [created()] },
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
    await expectDisabled(busy, "送る間の「作っています…」は押せない");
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
    const card = await openCard(page, "confirm", { toolInput: createInput(), toolResult: host(createDraft()) });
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
      toolInput: {},
      toolResult: host(updateDraft()),
      toolCalls: {
        update_ticket: [
          host(bad(409, "E-DUE-008", "ほかの人が先に期限を変えました。開き直してから、もう一度変えてください")),
        ],
      },
    });
    await card.card.getByRole("button", { name: "直す", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "conflict");
    await expect(card.card.getByText("直せませんでした")).toBeVisible();
    await card.card.getByRole("button", { name: "出し直してもらう" }).click();
    const sent = await card.waitCalls("ui/message", 1);
    expect(sent[0]?.params).toEqual({
      role: "user",
      content: [{ type: "text", text: "EG-128 の直す案を、今の値でもう一度作ってください" }],
    });
    expect(await card.calls("tools/call")).toHaveLength(1);
  });

  test("K1521-UI-005 答えに Kaname の画面の元が無い：「Kaname で開く」は押せず、「作る」は押せて道具を 1 回呼ぶ", async ({
    page,
  }) => {
    const card = await openCard(page, "confirm", {
      toolInput: createInput(),
      toolResult: host(createDraft(), null),
      toolCalls: { create_ticket: [created()] },
    });
    await expectDisabled(card.card.getByRole("button", { name: "Kaname で開く" }), "画面の元が無いと開けない");
    await card.card.getByRole("button", { name: "作る", exact: true }).click();
    await expect(card.card).toHaveAttribute("data-card-state", "done");
    expect(await card.calls("ui/open-link")).toEqual([]);
    expect(await card.calls("tools/call")).toHaveLength(1);
  });
});
