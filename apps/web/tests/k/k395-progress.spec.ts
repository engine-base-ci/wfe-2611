// K-395「チケットの詳細で段を変える・保留・実績」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f6/prog-menu・prog-hold-dialog・prog-hold-band・prog-locked・prog-time・prog-readonly・prog-reopen・prog-hold-reason
//     （本番と同じ部品 features/F6/progress/views.tsx・K-382 が本線に入れる・下絵 OK answer=fabd031f9b37）。見比べは共通の道具 stage2-match.ts の matchMock だけ。
//   詳細の口は前からの土台 tests/features/F5/approve-complete.harness.ts の mockApi で網の手前で差し替え、getTicket の答えに口の葉 K-387 が足す
//     can.progress・hold・time を重ねる（形は K-395.md の「画面が読む値・送る値」）。段・保留・実績を変える口 updateTicket（PATCH /api/v1/tickets/:id）だけを
//     この試験の差し替えで受ける（後から足した差し替えが先に当たる。GET は土台へ回す）。
//   期待は代表の答え（① ② ③ ④ ⑤ ⑥ ㉒ ㉓・answer=eaa451436670・f5cd1647389f・56812da22008）とモックから書く。固定の待ちは使わない。
//   本人の Bridge（127.0.0.1:38617）には届かせない（土台と matchMock が網の手前で止める）。
//   K-1454・K-1455（v1.0.4・R15）：段の札と実績は題名の下の属性の行（.k-prop-row[data-prop="stage"]・[data-prop="actual"]）。窓（一覧から開く）でも頁と同じに段を変えられる（K395-UI-026）。
//     段は下絵 v104-notion-prop-stage どおり選ぶ欄 KSelect（combobox「状態」・K-1435）で選ぶ。前のメニューの訳の字（理由を書く・確かめて完了にする…・作業中にしてから・開き直す）は無く、
//     保留と完了は選んだ後に開く今の小窓が受ける（押せない完了は aria-disabled・K-1455 の表）。選ぶ欄の道具は K-1435 の tests/_lib/kselect.ts
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import {
  LOCKED,
  MSG,
  NAME,
  type S,
  HOLD,
  progressApi,
  openDetail,
  meta,
  stageBtn,
  stagePart,
  menu,
  stageItem,
  holdDialog,
  band,
  panel,
  actual,
  notice,
  itemTexts,
  openAttr,
  pickStage,
  openHold,
  reason,
  resume,
} from "./k395-progress-kit";

test.use({ timezoneId: "Asia/Tokyo" });

// ---------------------------------------------------------------- モックと本番の突き合わせ（共通の道具 matchMock）
const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const FLOW = ["width", "height", "background-color", "border-top-color", "border-top-left-radius"]; // 流れの中の物は y を比べない
/** 段 7 の進める所の役（モックと本番は同じ部品なので、セレクタは両方で同じ） */
// K-1454（v1.0.4・R15）：本番の段の札は頭の行（.k-detail-meta）から題名の下の属性の「状態」の行へ、実績は右のパネルから属性の「実績時間」の行へ移った。
//   下絵 /dev/mock/f6 も K-1454 の詳細の列（f5/states/notion-frame.tsx・D-128.220）に描き直したので、段の札・鍵の札・「理由を見る」は両方を状態の行で探す（APP_SEL を両方に使う）。
//   実績の値（time-*）は下絵では前のまま右のパネル（.k-detail-panel）に在るので、本番の側の探し方だけを替える（APP_SEL）。
//   形が変わる値は比べない（PROPS_NOW）：札のボタンは K-1455 で行の値の形（縁と地を出さない）になるので地・線・幅を、帯は列の幅と置き場が変わるので幅と x を
const STAGE_ROW = '.k-prop-row[data-prop="stage"]';
const ACTUAL_ROW = '.k-prop-row[data-prop="actual"]';
//   K-1455（下絵 v104-notion-prop-stage）：書ける人の段は選ぶ欄 KSelect になったので、段の字は引き金の字だけを比べ（stage は texts）、
//   前のメニューの役（stage-btn・menu・menu-item・menu-tag・menu-note）は比べない（GONE）。選ぶ欄の見た目の正は K-1435 の部品と K1455-UI-018 の人の確かめ
const GONE = new Set(["stage-btn", "menu", "menu-item", "menu-tag", "menu-note"]);
const APP_SEL: Record<string, string> = {
  stage: `${STAGE_ROW} .k-kselect-trigger, ${STAGE_ROW} [data-part="stage"]`,
  "stage-lock": `${STAGE_ROW} .k-prog-stage-locked`,
  "reason-btn": `${STAGE_ROW} .k-prog-reason-btn`,
  time: `${ACTUAL_ROW} .k-prog-time`,
  "time-sub": `${ACTUAL_ROW} .k-prog-time-sub`,
  "time-input": `${ACTUAL_ROW} .k-prog-time-edit .k-input`,
  "time-btn": `${ACTUAL_ROW} .k-prog-time-edit button, ${ACTUAL_ROW} .k-prog-time button`,
};
const PROPS_NOW: Record<string, string[]> = {
  stage: ["texts"],
  band: ["background-color", "border-top-color", "border-top-left-radius"],
};
const PROG_PAIRS: FidelityPair[] = (
  [
    ["stage", APP_SEL.stage!, [...FLOW.filter((p) => p !== "width"), ...TEXT]],
    ["stage-btn", `${STAGE_ROW} .k-prog-stage-btn`, [...FLOW, "font-size", "color"]],
    ["stage-lock", APP_SEL["stage-lock"]!, [...FLOW, ...TEXT]],
    ["menu", ".k-prog-menu", ["width", "background-color", "border-top-color", "border-top-left-radius"]],
    ["menu-item", ".k-prog-menu .k-prog-item", ["height", ...TEXT]],
    ["menu-tag", ".k-prog-menu .k-color-tag", ["height", "background-color", ...TEXT]],
    ["menu-note", ".k-prog-menu .k-prog-item-note", TEXT],
    ["reason-btn", APP_SEL["reason-btn"]!, [...FLOW, "font-size", "color", "texts"]],
    ["reason-box", ".k-prog-reason", ["width", "background-color", "border-top-color", "border-top-left-radius"]],
    ["reason-line", ".k-prog-reason p", TEXT],
    ["dialog", '[role="dialog"] .k-dialog-head', BOX],
    ["dialog-title", '[role="dialog"] .k-dialog-title', ["x", "y", ...TEXT]],
    ["dialog-target", '[role="dialog"] .k-dialog-target', ["x", "y", ...TEXT]],
    ["dialog-label", '[role="dialog"] .k-label', ["x", "y", ...TEXT]],
    ["dialog-input", '[role="dialog"] .k-input', BOX],
    ["dialog-err", '[role="dialog"] .k-err', ["x", "y", ...TEXT]],
    ["dialog-desc", '[role="dialog"] .k-desc', ["x", "y", ...TEXT]],
    ["dialog-btn", '[role="dialog"] .k-dialog-actions button', [...BOX, "font-size", "color", "texts"]],
    ["band", ".k-detail-bands .k-band", [...FLOW, "x"]],
    ["band-title", ".k-detail-bands .k-band-title", TEXT],
    ["band-sub", ".k-detail-bands .k-band-sub", TEXT],
    ["band-line", ".k-detail-bands .k-band-line", TEXT],
    ["band-btn", ".k-detail-bands .k-band-acts button", [...FLOW, "font-size", "color", "texts"]],
    ["time", ".k-detail-panel .k-prog-time", ["height", ...TEXT]],
    ["time-sub", ".k-detail-panel .k-prog-time-sub", TEXT],
    ["time-input", ".k-detail-panel .k-prog-time-edit .k-input", FLOW],
    [
      "time-btn",
      ".k-detail-panel .k-prog-time-edit button, .k-detail-panel .k-prog-time button",
      [...FLOW, "font-size", "color", "texts"],
    ],
  ] as [string, string, string[]][]
)
  .filter(([role]) => !GONE.has(role))
  .map(([role, sel, props]) => ({
    name: role,
    role,
    canvas: sel,
    app: APP_SEL[role] ?? sel,
    props: (PROPS_NOW[role] ?? props) as string[],
  }));

/** 状態ごとの本番の手順（モックと同じ値にする）。also：既定で比べない役のうち、その状態で比べる物
 *  （帯 band・実績 time は既定で比べない：モックの多くの状態はパネルがやり取りのタブで実績が無く、作業中の状態に今の完了の案内の帯（F5）を描いていない） */
const DRIVE: Record<string, { s: S; go: (page: Page) => Promise<void>; also?: "band" | "time"; blur?: boolean }> = {
  "prog-menu": {
    s: { stage: "todo", asMock: true },
    go: async (page) => {
      await stageBtn(page).click();
      await expect(menu(page)).toBeVisible();
    },
  },
  "prog-hold-dialog": {
    s: { stage: "doing", asMock: true },
    go: async (page) => {
      await openHold(page);
      await reason(page).fill(HOLD.reason);
      await holdDialog(page).getByRole("button", { name: "保留にする" }).click();
      await expect(holdDialog(page)).toContainText(MSG.resumeReq);
    },
    // 小窓は開くと最初の欄に焦点を置き（K-229）、焦点のある欄は項目名が濃い（D-128.193）。手順が押す・字を入れるで焦点を動かすので、両方の焦点を外して休んだ形を比べる（K-1440）
    blur: true,
  },
  "prog-hold-band": {
    s: { stage: "hold", asMock: true },
    go: async (page) => void (await expect(band(page)).toBeVisible()),
    also: "band",
  },
  "prog-locked": {
    s: { stage: "awaiting_approval", asMock: true },
    go: async (page) => void (await expect(meta(page).locator(".k-prog-stage-locked")).toBeVisible()),
  },
  "prog-time": {
    s: { stage: "doing", asMock: true },
    go: async (page) => {
      await openAttr(page);
      await actual(page).getByRole("button", { name: "直す" }).click();
      await expect(panel(page).getByRole("textbox", { name: "時間", exact: true })).toBeVisible();
    },
    also: "time",
  },
  "prog-readonly": { s: { stage: "doing", can: false, asMock: true }, go: openAttr, also: "time" },
  "prog-reopen": {
    s: { stage: "done", asMock: true },
    go: async (page) => {
      await stageBtn(page).click();
      await expect(menu(page)).toBeVisible();
    },
    also: "band",
  },
  // 保留の帯が承認と実行の帯に譲っている間の「理由を見る」（㉓）。帯はモックでは置き物（F5 の帯は今のまま）なので帯の役は比べない
  "prog-hold-reason": {
    s: {
      stage: "hold",
      run: { phase: "execute", status: "running", pc: "live" },
      asMock: true,
    },
    go: async (page) => {
      await meta(page).getByRole("button", { name: "理由を見る" }).click();
      await expect(page.locator(".k-prog-reason")).toBeVisible();
    },
  },
};
const pairsOf = (also?: "band" | "time") =>
  PROG_PAIRS.filter(
    (p) => !(p.name.startsWith("band") || p.name.startsWith("time")) || (also && p.name.startsWith(also)),
  );
for (const [id, d] of Object.entries(DRIVE)) {
  for (const w of MATCH_WIDTHS) {
    test(`K395-UI-001 ${id} 幅 ${w}：段の札・メニュー・保留の小窓・保留の帯・実績の値がモックと同じ（流れの中の物は y を比べない・帯と実績はその状態に在るときだけ）`, async ({
      browser,
    }) => {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await progressApi(page, d.s);
          await openDetail(page, w);
          await d.go(page);
        },
        { pairs: pairsOf(d.also), base: "/dev/mock/f6", blur: d.blur },
      );
      expect(new Set(rows.map((r) => r.part)), "段の札の役で比べた").toContain("stage");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 段のメニュー

test("K395-UI-002 未着手・書ける人が段の選ぶ欄を押す（マウス）／Esc で焦点が欄に戻り、そこから Enter・↓・Esc（キーボード）：選び肢は 未着手（選んだ印）・作業中・保留・完了（押せない）の順で、中は色つきの札。Esc で閉じて焦点は欄。開くだけでは口を呼ばない", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  await stageBtn(page).click();
  await expect(menu(page)).toBeVisible();
  expect(await itemTexts(page)).toEqual(["未着手", "作業中", "保留", "完了"]);
  await expect(stageItem(page, "todo")).toHaveAttribute("aria-selected", "true");
  await expect(stageItem(page, "done")).toHaveAttribute("aria-disabled", "true");
  await expect(menu(page).getByRole("option").locator(".k-color-tag")).toHaveCount(4);
  for (const c of await menu(page).getByRole("option").locator(".k-color-tag").all())
    await expect(c).toHaveAttribute("data-color", /.+/);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(stageBtn(page)).toBeFocused();
  // キーボードだけで開く
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(stageBtn(page)).toBeFocused();
  expect(p.patches).toEqual([]);
});

test('K395-UI-003 未着手で「作業中」を選ぶ：updateTicket が { stage_key: "doing" } でちょうど 1 回・詳細の読み直しが 1 回。札は「作業中」・知らせは出ない', async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  const before = p.reads();
  await pickStage(page, "doing");
  await expect(stagePart(page)).toHaveText("作業中");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "doing" }]);
  await expect.poll(() => p.reads() - before, "読み直しは 1 回").toBe(1);
  await expect(notice(page)).toHaveCount(0);
});

test('K395-UI-004 作業中で段の選ぶ欄を押す：選び肢は 未着手・作業中（選んだ印）・保留・完了（押せる）。「未着手」を選ぶと { stage_key: "todo" } が 1 回・札は「未着手」', async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await stageBtn(page).click();
  await expect(menu(page)).toBeVisible();
  expect(await itemTexts(page)).toEqual(["未着手", "作業中", "保留", "完了"]);
  await expect(stageItem(page, "doing")).toHaveAttribute("aria-selected", "true");
  await expect(stageItem(page, "done")).not.toHaveAttribute("aria-disabled", "true");
  await stageItem(page, "todo").click();
  await expect(stagePart(page)).toHaveText("未着手");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "todo" }]);
});

test("K395-UI-005 作業中で「完了」を選ぶ → 選んだ後に完了の流れ（K-572）：本文に未チェックが残るので小窓「完了にする」（対象の行つき・未チェックの注意）が開き、「このまま完了にする」で完了：updateTicket は呼ばず completeTicket が 1 回、札は「完了」・題名の下に「完了しました（…）」", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await pickStage(page, "done");
  const dlg = page.getByRole("dialog", { name: "完了にする" });
  await expect(dlg).toBeVisible();
  await expect(dlg.locator(".k-dialog-target")).toHaveText("EG-133 11 月分の請求書を送る");
  await expect(dlg).toContainText("本文に、チェックのないやることが 2 つ残っています");
  await dlg.getByRole("button", { name: "このまま完了にする" }).click();
  await expect(stagePart(page)).toHaveText("完了");
  await expect(page.locator(".k-detail-bands")).toContainText("完了しました（");
  await expect.poll(() => p.m.completes).toHaveLength(1);
  expect(p.patches).toEqual([]);
});

test("K395-UI-006 未着手・保留で選び肢「完了」は押せない（前の訳の字「作業中にしてから」の代わり）：aria-disabled・押しても小窓は開かず口は 0 回", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  for (const st of ["todo", "hold"]) {
    p.s = { stage: st };
    await page.reload();
    await stageBtn(page).click();
    const done = stageItem(page, "done");
    await expect(done).toHaveAttribute("aria-disabled", "true");
    await done.click({ force: true });
    await expect(page.getByRole("dialog", { name: "完了にする" })).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
  expect(p.patches).toEqual([]);
  expect(p.m.completes).toEqual([]);
});

// ---------------------------------------------------------------- 保留

test("K395-UI-007 作業中で保留にする：小窓「保留にします」（対象の行・補足）→ 理由と再開の条件で 1 回送る → 帯「保留中です」に字のまま出る（HTML は動かない・送る体は書いたとおり）", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openHold(page);
  await expect(holdDialog(page).locator(".k-dialog-target")).toHaveText("EG-133 11 月分の請求書を送る");
  await expect(holdDialog(page)).toContainText(MSG.holdNote);
  await reason(page).fill("先方の検収待ち");
  await resume(page).fill("検収の連絡が来たら");
  await holdDialog(page).getByRole("button", { name: "保留にする" }).click();
  await expect(holdDialog(page)).toHaveCount(0);
  await expect(stagePart(page)).toHaveText("保留");
  await expect(band(page)).toContainText("理由：先方の検収待ち");
  await expect(band(page)).toContainText("再開の条件：検収の連絡が来たら");
  await expect
    .poll(() => p.patches)
    .toEqual([{ stage_key: "hold", hold_reason: "先方の検収待ち", resume_condition: "検収の連絡が来たら" }]);
  // HTML やスクリプトの入った理由（TP-XSS-L01）
  const evil = "<img src=x onerror=alert(1)>";
  p.s = { stage: "doing" };
  await page.reload();
  await openHold(page);
  await reason(page).fill(evil);
  await resume(page).fill("すぐ");
  await holdDialog(page).getByRole("button", { name: "保留にする" }).click();
  await expect(band(page)).toContainText(`理由：${evil}`);
  await expect(band(page).locator("img")).toHaveCount(0);
  await expect.poll(() => p.patches.at(-1)).toEqual({ stage_key: "hold", hold_reason: evil, resume_condition: "すぐ" });
});

test("K395-UI-008 保留の小窓の確かめ：両方空・理由だけ・空白だけ（全角も）では口を呼ばず、空の欄の下に文。入れ直すと送れる", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openHold(page);
  const send = holdDialog(page).getByRole("button", { name: "保留にする" });
  await send.click();
  await expect(holdDialog(page)).toContainText(MSG.reasonReq);
  await expect(holdDialog(page)).toContainText(MSG.resumeReq);
  await reason(page).fill("先方待ち");
  await send.click();
  await expect(holdDialog(page)).not.toContainText(MSG.reasonReq);
  await expect(holdDialog(page)).toContainText(MSG.resumeReq);
  await resume(page).fill(" 　 ");
  await send.click();
  await expect(holdDialog(page)).toContainText(MSG.resumeReq);
  expect(p.patches).toEqual([]);
  await resume(page).fill("返事が来たら");
  await send.click();
  await expect(holdDialog(page)).toHaveCount(0);
  await expect
    .poll(() => p.patches)
    .toEqual([{ stage_key: "hold", hold_reason: "先方待ち", resume_condition: "返事が来たら" }]);
});

test("K395-UI-009 保留の小窓で書いてから「やめる」・Esc・×：閉じて口は 0 回・札は作業中のまま。開き直すと欄は空", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  for (const close of ["やめる", "Escape", "閉じる"] as const) {
    await openHold(page);
    await expect(reason(page)).toHaveValue("");
    await reason(page).fill("書きかけ");
    if (close === "Escape") await page.keyboard.press("Escape");
    else await holdDialog(page).getByRole("button", { name: close }).click();
    await expect(holdDialog(page)).toHaveCount(0);
    await expect(stagePart(page)).toHaveText("作業中");
  }
  expect(p.patches).toEqual([]);
});

test('K395-UI-010 保留中を開く：帯の小さな字は「11/01 10:41 佐藤 が保留にした」（by が無ければ「11/01 10:41 に保留にした」）。「作業中に戻す」で { stage_key: "doing" } が 1 回・帯は消え札は「作業中」', async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "hold", hold: { ...HOLD, by: null } });
  await openDetail(page);
  await expect(band(page).locator(".k-band-sub")).toHaveText("11/01 10:41 に保留にした");
  p.s = { stage: "hold" };
  await page.reload();
  await expect(band(page).locator(".k-band-sub")).toHaveText("11/01 10:41 佐藤 が保留にした");
  await expect(band(page)).toContainText(`理由：${HOLD.reason}`);
  await expect(band(page)).toContainText(`再開の条件：${HOLD.resume}`);
  await band(page).getByRole("button", { name: "作業中に戻す" }).click();
  await expect(band(page)).toHaveCount(0);
  await expect(stagePart(page)).toHaveText("作業中");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "doing" }]);
});

test("K395-UI-011 保留 ＋ 承認と実行の帯が「実行中」を出している（AI が動いている間は保留の帯が譲る・K-620）：保留の帯は出ず、札の横の「理由を見る」で理由・再開の条件・保留にした人と時刻。保留でない段・帯が出る保留では出ない", async ({
  page,
}) => {
  const running = { phase: "execute", status: "running", pc: "live" };
  const p = await progressApi(page, { stage: "hold", run: running });
  await openDetail(page);
  await expect(page.locator(".k-detail-bands")).toContainText("実行中");
  await expect(band(page)).toHaveCount(0);
  const why = meta(page).getByRole("button", { name: "理由を見る" });
  await why.click();
  const box = page.getByRole("menu");
  await expect(box).toContainText(`理由：${HOLD.reason}`);
  await expect(box).toContainText(`再開の条件：${HOLD.resume}`);
  await expect(box).toContainText("11/01 10:41 佐藤 が保留にした");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  // 帯が出ている保留・保留でない段では出さない
  p.s = { stage: "hold" };
  await page.reload();
  await expect(band(page)).toBeVisible();
  await expect(meta(page).getByRole("button", { name: "理由を見る" })).toHaveCount(0);
  p.s = { stage: "doing", run: running };
  await page.reload();
  await expect(meta(page).getByRole("button", { name: "理由を見る" })).toHaveCount(0);
  expect(p.patches).toEqual([]);
});

// ---------------------------------------------------------------- 変えられない段・人

test("K395-UI-012 確認中・承認待ち・実行中（書ける人）：鍵の札で button ではない・title と読み上げに訳。押してもメニューは開かず口は 0 回。その間も実績は can.actual で「直す」が出る", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "checking" });
  await openDetail(page);
  for (const st of ["checking", "awaiting_approval", "running"]) {
    p.s = { stage: st };
    await page.reload();
    const lock = meta(page).locator(".k-prog-stage-locked");
    await expect(lock).toHaveText(NAME[st]!);
    await expect(lock).toHaveAttribute("title", LOCKED);
    await expect(lock).toHaveAttribute("aria-label", `${NAME[st]}（${LOCKED}）`);
    await expect(stageBtn(page)).toHaveCount(0);
    await lock.click();
    await expect(menu(page)).toHaveCount(0);
  }
  // 仕組みの段の間は口が can.progress を false で返すが、書ける人なら can.actual は true（実績は入れられる・K-387）
  p.s = { stage: "awaiting_approval", can: false, actual: true };
  await page.reload();
  await expect(meta(page).locator(".k-prog-stage-locked")).toHaveText("承認待ち");
  await openAttr(page);
  await expect(actual(page).getByRole("button", { name: "直す" })).toBeVisible();
  expect(p.patches).toEqual([]);
});

test("K395-UI-013 閲覧のみ（can.progress・can.actual false）× 作業中・保留：札は字だけ・実績に「直す」が無い・保留の帯に「作業中に戻す」が無い・口は 0 回", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing", can: false });
  await openDetail(page);
  await expect(stagePart(page)).toHaveText("作業中");
  await expect(stageBtn(page)).toHaveCount(0);
  await openAttr(page);
  await expect(actual(page).getByRole("button", { name: "直す" })).toHaveCount(0);
  p.s = { stage: "hold", can: false };
  await page.reload();
  await expect(band(page)).toBeVisible();
  await expect(band(page).getByRole("button", { name: "作業中に戻す" })).toHaveCount(0);
  await stagePart(page).click();
  await expect(menu(page)).toHaveCount(0);
  expect(p.patches).toEqual([]);
});
