// K-454 中間テスト（段 5・M1）：複製する／型を選んで作る（K-446・K-445・K-442）→ 本文の区画を書き直す（K-447）→ テスト仕様を足す（K-450）→ 版を戻す（K-449）を、
//   本物のブラウザ・本物の DB・本物の口で、1 本の筋としてつなぐ（段 5 の中間テスト 1・D-128.131）。中の 1 本 1 本の分岐は単体の試験（口：apps/api/test/features/F4・
//   画面：apps/web/tests/k の k442〜k450）が持つ。ここは「つないだときにだけ出るもの」を見る：複製で写ったものが次の画面（書き直す・テスト仕様・版）にそのまま出るか・
//   書き直すたびに版が 1 つずつ増えて戻すと新しい版が足されるか・戻してもテスト仕様は変わらないか・元のチケットは変わらないか・同時に直したときに書いた中身が残るか・
//   書き直した実施事項が完了の小窓（F5）にそのまま出て古い確認が止められるか。
//   口は網の手前で差し替えない（page.route で答えを作らない。1 人目だけ届く頭 x-forwarded-for を足す・K-64 と同じ）。準備は DB に直に入れる（まだ無い口を使わない）。
//   人は newcomer.ts（登録の画面と受け箱）。PC・AI は使わない（段 5 は AI を呼ばない）。メールは出ない（複製・書き直し・版を戻すは知らせを送らない）。
//   固定の待ちは置かない（押した結果は口の答え・画面の要素・DB の値が変わるのを待つ）。
//   ★前提：CI の web の組の G59 と同じ（API を試験の受け箱へ・画面は BASE_URL）。★K-387（段 7）の後でないと動かない所は無い（この試験は updateTicket の期限・親を押さない。
//   詳細で業務の型を選ぶ所だけ updateTicket（K-459）を通る）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import {
  COMPLETE_RE,
  UPDATE_TICKET_RE,
  SECTION_RE,
  addHumanSpec,
  addWorkType,
  answered,
  appendAndFinish,
  childOf,
  childrenOf,
  chooseType,
  conflictBand,
  createOnScreen,
  duplicateFromCreate,
  duplicateOnDetail,
  esc,
  finishBtn,
  frameOf,
  linksOf,
  markTodoChecked,
  noWorkTypes,
  openCreateFromMenu,
  openTicket,
  openVersions,
  readSection,
  releaseNext,
  restoreSection,
  restoreWorkTypes,
  sectionAt,
  sectionNow,
  seedSpecs,
  setDoing,
  showSpecs,
  specCaption,
  specsOf,
  startAndAppend,
  startBtn,
  statusOf,
  tagOf,
  ticketRow,
  typeButton,
  typeDialog,
  verItem,
  vdialog,
} from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { ticketOf } from "../_lib/prep";

const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
// 1 本の上限：登録（画面とメール）・準備・画面の行き来が 1 本に 8〜15 回。CI の台は VM が同時に走るので 150 秒（K-416 の 120 秒に 1 筋ぶん足した）
test.describe.configure({ timeout: 150_000 });
test.beforeEach(async ({ context }) => {
  await context.clearCookies();
  await ownIp(context, 70);
});
// 業務の型は運営の会社の表で会社をまたぐ。置いた型を消した扱いにし、退避した型を戻す（置かなかった筋では何もしない）
test.afterEach(async () => {
  await restoreWorkTypes();
});

/** 文言（K-442〜K-450 の md・画面の試験・errors.json の正本から。実装から書かない） */
const MSG = {
  noTypes: "使える型がまだありません。このまま作れます", // K-445 の作る面（候補 0 件）
  typeV1: "選んだ型 v1", // K-445 の詳細の行（getTicket の版のまま）
  again: "選び直す",
  autosaved: "自動で保存しました", // K-447 の保存の印（時刻は後ろに付く）
  conflictCode: "E-SEC-004", // 区画の版が合わない（K-432）
  conflictWords: "先に直されました", // 口の文の一部（名前の無い決まった文・K-432 の E-SEC-004）
  reopenedBand: "ほかの人が先に直しました", // 開き直した後の帯（409 の直後と同じ名前なしの固定の題・K447-UI-021）
  todoChanged: "実施事項が変わりました。読み直してから完了にしてください", // E-CONF-017（K-63）
  confirmed: "完了の条件を満たしたことを確かめました", // 完了の小窓の確かめ
} as const;
const SECTIONS = {
  purpose: "先方に出す見積のたたき台を作って送る",
  done: "- 先方が見積を受け取った",
  todo: "- 見積を作る\n- 先方に送る",
} as const;
const EXTRA = "控えを残す";
const SEEDS = [
  { check_kind: "machine", title: "目的の欄が空でない", judge_type: "required_field", params: { target: "purpose" } },
  { check_kind: "human", title: "送る前に文面を目で見る" },
] as const;

interface Ready {
  me: Newcomer;
  /** 題名に入れた目印（探す欄に打つ） */
  tag: string;
  t: string;
  title: string;
  child: string | null;
  /** 子の題名（元の題名・探す字を含まない：元を選ぶ小窓の候補が 2 つに当たらない） */
  childTitle: string;
}
/** 人を 1 人作り、元のチケットを口で 1 枚作る。opts で、子 1 件・済みの実施事項の行・テスト仕様 2 件を DB に直に足す */
async function ready(
  page: Page,
  tag: string,
  opts: { child?: boolean; checked?: boolean; specs?: boolean } = {},
): Promise<Ready> {
  const me = await newcomer(page, box, tag);
  const mark = tagOf(tag);
  const title = `見積を送る 中間5 ${mark}`;
  const t = await ticketOf(page, me, title, SECTIONS);
  const childTitle = `内訳の下ごしらえ ${tagOf("child")}`;
  let child: string | null = null;
  if (opts.child) child = await childOf(page, me, t, childTitle, SECTIONS);
  if (opts.checked) await markTodoChecked(t, "- [x] 見積を作る\n- 先方に送る");
  if (opts.specs) await seedSpecs(t, me.memberId, [...SEEDS]);
  return { me, tag: mark, t, title, child, childTitle };
}
const itemCount = (text: string): number => text.split("\n").filter((l) => l.trim() !== "").length;

/** 書き直す → テスト仕様を足す → 版を戻す の 3 手（複製の筋と型の筋で同じ）。id の詳細が開いている上で通し、前後を DB と画面で確かめる */
async function editSpecRestore(page: Page, id: string, spec: string): Promise<void> {
  // ① 実施事項を書き直す：項目を 1 つ足して書き終える → 版が 1 つ増え、読む形に出る
  const before = await sectionNow(id, "todo");
  expect(before.version, "写した直後・作った直後は版 1").toBe(1);
  expect(await appendAndFinish(page, "実施事項", EXTRA, itemCount(before.text)), "区画を直す口が受ける").toBe(200);
  const after = await sectionNow(id, "todo");
  expect(after).toMatchObject({ version: 2, text: `${before.text}\n- ${EXTRA}`, versions: 2 });
  await expect(readSection(page, "実施事項")).toContainText(EXTRA);
  // ② テスト仕様を足す：表が 1 件増える（元の項目も残る）
  const specsBefore = await specsOf(id);
  await showSpecs(page);
  await expect(specCaption(page)).toHaveText(`項目 ${specsBefore.length} 件（使う ${specsBefore.length} 件）`);
  expect(await addHumanSpec(page, spec), "テスト仕様を足す口が受ける").toBe(201);
  const specsAfter = await specsOf(id);
  expect(specsAfter.map((s) => s.title)).toEqual([...specsBefore.map((s) => s.title), spec]);
  expect(specsAfter.at(-1)).toMatchObject({ check_kind: "human", version: 1, off_reason: null });
  await expect(specCaption(page)).toHaveText(`項目 ${specsAfter.length} 件（使う ${specsAfter.length} 件）`);
  // ③ 版を戻す：実施事項を版 1 に戻すと、新しい版 3 が足されて中身は版 1。版 2 は消えない。テスト仕様は変わらない（区画ごとに戻す・D-150.14）
  expect(await restoreSection(page, "実施事項", 1), "戻す口が受ける").toBeLessThan(300);
  const back = await sectionNow(id, "todo");
  expect(back).toMatchObject({ version: 3, text: before.text, versions: 3 });
  expect(await sectionAt(id, "todo", 2), "版 2 は残る（追記だけ）").toBe(after.text);
  await expect(readSection(page, "実施事項")).not.toContainText(EXTRA);
  expect((await specsOf(id)).map((s) => s.title), "本文を戻してもテスト仕様は変わらない").toEqual(specsAfter.map((s) => s.title));
  await expect(specCaption(page)).toHaveText(`項目 ${specsAfter.length} 件（使う ${specsAfter.length} 件）`);
}

test("K454-M1-01 複製（詳細から）：「複製」で子もテスト仕様も写す → 元へのつながり・本文・テスト仕様・子が写り実施事項のチェックは外れる → 書き直す → テスト仕様を足す → 版を戻す。元は変わらない", async ({
  page,
}) => {
  const r = await ready(page, "m1-01", { child: true, checked: true, specs: true });
  const copyTitle = `${r.title}（複製）`;
  await openTicket(page, r.t, r.title);
  const dup = await duplicateOnDetail(page, copyTitle);
  expect(dup.status, "複製の口（作る口）が受ける").toBe(201);
  expect(dup.id).not.toBe(r.t);
  // 写ったもの（DB）：元へのつながり 1 行・本文・チェックの外れた実施事項（版 1）・テスト仕様（版 1・元と同じ題名の並び）・子 1 件
  expect(await linksOf(dup.id)).toEqual([{ from_ticket_id: dup.id, to_ticket_id: r.t, kind: "derived_from" }]);
  expect(await sectionNow(dup.id, "purpose")).toMatchObject({ version: 1, text: SECTIONS.purpose });
  expect(await sectionNow(dup.id, "todo")).toMatchObject({ version: 1, text: "- 見積を作る\n- 先方に送る" });
  const copied = await specsOf(dup.id);
  expect(copied.map((s) => s.title)).toEqual(SEEDS.map((s) => s.title));
  expect(copied.every((s) => s.version === 1 && s.off_reason === null)).toBe(true);
  const kids = await childrenOf(dup.id);
  expect(kids.map((k) => k.title), "子は元の子と同じ題名").toEqual([r.childTitle]);
  expect(kids[0]!.id).not.toBe(r.child);
  // 元は変わらない：実施事項は済みの行のまま・版 1・子は元の親のまま・テスト仕様も 2 件のまま
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 1, text: "- [x] 見積を作る\n- 先方に送る" });
  expect((await childrenOf(r.t)).map((k) => k.id)).toEqual([r.child]);
  expect((await specsOf(r.t)).map((s) => s.title)).toEqual(SEEDS.map((s) => s.title));
  expect((await ticketRow(r.t)).title).toBe(r.title);
  // 画面：複製の詳細に、写した本文とテスト仕様が出る
  await expect(readSection(page, "実施事項")).toContainText("見積を作る");
  await showSpecs(page);
  await expect(specCaption(page)).toHaveText("項目 2 件（使う 2 件）");
  await editSpecRestore(page, dup.id, "複製の宛先を確かめる");
  // 元は、複製の側を書き直しても変わらない（別のチケット）
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 1, versions: 1 });
});

test("K454-M1-02 複製（作る面から）：作る面の「過去のチケットから複製」で元を選び、子とテスト仕様を外して複製する → 外したものは写らず、元へのつながりと本文は写る", async ({
  page,
}) => {
  const r = await ready(page, "m1-02", { child: true, specs: true });
  const copyTitle = `${r.title}（複製・外して）`;
  await openCreateFromMenu(page);
  const dup = await duplicateFromCreate(page, r.tag, new RegExp(esc(r.title)), copyTitle, ["子チケット（1 件）", "テスト仕様"]);
  expect(dup.status, "複製の口（作る口）が受ける").toBe(201);
  expect(await linksOf(dup.id), "元へのつながりは写す物に関わらず残る").toEqual([
    { from_ticket_id: dup.id, to_ticket_id: r.t, kind: "derived_from" },
  ]);
  expect(await sectionNow(dup.id, "purpose")).toMatchObject({ text: SECTIONS.purpose });
  expect(await childrenOf(dup.id), "外した子は写らない").toHaveLength(0);
  const titles = (await specsOf(dup.id)).map((s) => s.title);
  for (const s of SEEDS) expect(titles, "外したテスト仕様は写らない").not.toContain(s.title);
  expect((await ticketRow(dup.id)).assignee_member_id).toBe(r.me.memberId);
  // 元は変わらない
  expect((await childrenOf(r.t)).map((k) => k.id)).toEqual([r.child]);
  expect((await specsOf(r.t)).map((s) => s.title)).toEqual(SEEDS.map((s) => s.title));
  // 画面：複製の詳細は開き直しても同じ題名で開く
  await openTicket(page, dup.id, copyTitle);
  await expect(readSection(page, "目的")).toContainText(SECTIONS.purpose);
});

test("K454-M1-03 型を選んで作る：候補 2 件の小窓で 2 つ目を選んで作る → 詳細に「選んだ型 v1」→ 書き直す → テスト仕様を足す → 版を戻す", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m1-03");
  const tag = tagOf("m1-03");
  const a = await addWorkType(`請求書 標準 ${tag}`);
  const b = await addWorkType(`請求書 簡易 ${tag}`);
  const title = `型で作る 中間5 ${tag}`;
  const id = await createOnScreen(page, me, title, {
    extra: async (p) => {
      await chooseType(p, b.name);
      await expect(p.locator(".k-field").filter({ hasText: "業務の型" }).first()).toContainText(`${b.name} v1`);
      await expect(p.getByRole("button", { name: MSG.again, exact: true })).toBeVisible();
    },
  });
  // 選んだ型と版（DB と詳細）
  expect(await ticketRow(id)).toMatchObject({ work_type_id: b.id, work_type_version: 1 });
  expect(a.id).not.toBe(b.id);
  await expect(page.getByText(MSG.typeV1, { exact: true })).toBeVisible();
  // 作った直後の詳細からそのまま、書き直す → テスト仕様 → 版を戻す（テスト仕様の元の項目を 1 件置いてから開き直す）
  await seedSpecs(id, me.memberId, [{ check_kind: "human", title: "宛名を目で見る" }]);
  await openTicket(page, id, title);
  await editSpecRestore(page, id, "型で作った後の確認");
  expect((await ticketRow(id)).work_type_id, "本文を直しても戻しても選んだ型は変わらない").toBe(b.id);
});

test("K454-M1-04 型の選び：候補 0 件でも作れる → 候補が出た後に詳細から選べる → 新しい版が出ても「選んだ型 v1」のまま", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m1-04");
  const tag = tagOf("m1-04");
  await noWorkTypes();
  const title = `型を後で選ぶ 中間5 ${tag}`;
  const id = await createOnScreen(page, me, title, {
    extra: async (p) => {
      await typeButton(p).click();
      await expect(p.getByText(MSG.noTypes, { exact: true })).toBeVisible();
      await expect(typeDialog(p), "候補が 0 件なら小窓は開かない").toHaveCount(0);
    },
  });
  expect((await ticketRow(id)).work_type_id, "選ばないまま作れる").toBeNull();
  await expect(typeButton(page), "詳細には選ぶ入口が出る").toBeVisible();
  // 候補が出た後、詳細から選ぶ（承認までは選び直せる・D-150.11）
  const a = await addWorkType(`請求書 標準 ${tag}`);
  const picked = answered(page, "PATCH", UPDATE_TICKET_RE);
  await chooseType(page, a.name);
  expect((await picked).status(), "選ぶ口（updateTicket）が受ける").toBe(200);
  await expect(page.getByText(MSG.typeV1, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: MSG.again, exact: true })).toBeVisible();
  expect(await ticketRow(id)).toMatchObject({ work_type_id: a.id, work_type_version: 1 });
  // 型に新しい版が出ても、選んだ版のまま
  await releaseNext(a.id, 2);
  await openTicket(page, id, title);
  await expect(page.getByText(MSG.typeV1, { exact: true })).toBeVisible();
  expect((await ticketRow(id)).work_type_version).toBe(1);
});

test("K454-M1-05 同時に直す：A は読む形のまま置き、B が先に書き終える → A が書き始めて書き終えると 409 の帯・書いた中身は残る → 比べる（版と差分）→ 開き直すと書きかけが戻り、帯は名前なしの文になる（先の版は消えない）", async ({
  page,
}) => {
  const r = await ready(page, "m1-05");
  const base = SECTIONS.todo;
  // タブ A：詳細を開いて読む形のまま置く（書き始めない。2 つのタブは同じブラウザの写し（localStorage）を共有するので、A が先に書き始めると B も書く形で開いてしまう）
  await openTicket(page, r.t, r.title);
  await expect(startBtn(page, "実施事項")).toBeVisible();
  // タブ B：同じ区画を先に書き終える（版 2）
  const tabB = await page.context().newPage();
  await openTicket(tabB, r.t, r.title);
  expect(await appendAndFinish(tabB, "実施事項", "B の項目", itemCount(base))).toBe(200);
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 2, text: `${base}\n- B の項目` });
  await tabB.close();
  // タブ A（読み直さない）：書き始めて 1 件足す（自動保存まで）→ 書き終える → 口は 409。帯が出て、書いた中身（A の項目）は欄に残る。DB は B のまま
  const n = await startAndAppend(page, "実施事項", "A の項目", itemCount(base));
  await expect(statusOf(page, "実施事項")).toContainText(MSG.autosaved);
  const res = answered(page, "PATCH", SECTION_RE);
  await finishBtn(page, "実施事項").click();
  const rejected = await res;
  expect(rejected.status(), "先に直されたので止まる").toBe(409);
  const body = (await rejected.json()) as { code?: string; message?: string };
  expect(body.code).toBe(MSG.conflictCode);
  expect(body.message ?? "").toContain(MSG.conflictWords);
  await expect(conflictBand(page, "実施事項")).toBeVisible();
  await expect(frameOf(page, "実施事項").getByRole("textbox", { name: `${n} 件目`, exact: true })).toHaveValue("A の項目");
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 2, text: `${base}\n- B の項目` });
  // 帯の「比べる」→ 版と差分の小窓が、その区画の最新の版（版 2）を選んで開く（K-447 → K-449 のつなぎ目）
  await conflictBand(page, "実施事項").getByRole("button", { name: "比べる", exact: true }).click();
  const d = vdialog(page);
  await expect(d).toBeVisible();
  await expect(verItem(d, "実施事項", 2)).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(vdialog(page)).toHaveCount(0);
  // 開き直す：書きかけ（この PC の写し）が戻り、先に直された帯も出る（名前なしの同じ題）。口は書かれない（DB は B のまま・版 2）
  await page.reload();
  await expect(frameOf(page, "実施事項")).toBeVisible();
  await expect(frameOf(page, "実施事項").getByRole("textbox", { name: `${n} 件目`, exact: true })).toHaveValue("A の項目");
  await expect(conflictBand(page, "実施事項")).toContainText(MSG.reopenedBand);
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 2, text: `${base}\n- B の項目`, versions: 2 });
  expect(await sectionAt(r.t, "todo", 1), "先の版は消えない（追記だけ）").toBe(base);
});

test("K454-M1-06 F4 → F5：完了の小窓を開いた後に実施事項を書き直す → 古い小窓の「確かめて完了にする」は 409 で止まる → 開き直すと新しい項目が出て完了できる", async ({
  page,
}) => {
  const r = await ready(page, "m1-06");
  await setDoing(r.t);
  const completeBtn = page.getByRole("button", { name: "完了にする", exact: true });
  await openTicket(page, r.t, r.title);
  await completeBtn.click();
  const d = page.getByRole("dialog");
  await expect(d.getByRole("checkbox", { name: "見積を作る", exact: true })).toBeVisible();
  await expect(d.getByRole("checkbox", { name: EXTRA, exact: true }), "開いた時点の項目は 2 つ").toHaveCount(0);
  // 別のタブで実施事項を書き直す（K-447）
  const tabB = await page.context().newPage();
  await openTicket(tabB, r.t, r.title);
  expect(await appendAndFinish(tabB, "実施事項", EXTRA, itemCount(SECTIONS.todo))).toBe(200);
  // 古い小窓で全部確かめて完了にする → 口は 409（E-CONF-017）・画面は読み直しを頼む・チケットは完了にならない
  await d.getByRole("checkbox", { name: "見積を作る", exact: true }).check();
  await d.getByRole("checkbox", { name: "先方に送る", exact: true }).check();
  await d.getByRole("checkbox", { name: MSG.confirmed, exact: true }).check();
  const stale = answered(page, "POST", COMPLETE_RE);
  await d.getByRole("button", { name: "確かめて完了にする", exact: true }).click();
  expect((await stale).status(), "実施事項が変わったので止まる").toBe(409);
  await expect(d.getByRole("alert")).toContainText(MSG.todoChanged);
  expect((await ticketRow(r.t)).stage).toBe("doing");
  expect(await sectionNow(r.t, "todo")).toMatchObject({ version: 2 });
  // 読み直して開き直す：新しい項目が出る。3 つとも確かめて完了にできる
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await openTicket(page, r.t, r.title);
  await completeBtn.click();
  const d2 = page.getByRole("dialog");
  for (const it of ["見積を作る", "先方に送る", EXTRA]) await d2.getByRole("checkbox", { name: it, exact: true }).check();
  await d2.getByRole("checkbox", { name: MSG.confirmed, exact: true }).check();
  const done = answered(page, "POST", COMPLETE_RE);
  await d2.getByRole("button", { name: "確かめて完了にする", exact: true }).click();
  expect((await done).status(), "新しい項目で完了できる").toBeLessThan(300);
  await expect(page.getByRole("region", { name: "承認と実行" })).toContainText("完了しました");
  expect((await ticketRow(r.t)).stage).toBe("done");
  expect((await sectionNow(r.t, "todo")).text, "実施事項は全部済みの印の版になる").toBe("- [x] 見積を作る\n- [x] 先方に送る\n- [x] 控えを残す");
  // 版は追記だけ：書き直した版 2 と、完了で済みの印を付けた版 3
  expect((await sectionNow(r.t, "todo")).versions).toBe(3);
  const d3 = await openVersions(page);
  await expect(verItem(d3, "実施事項", 3)).toBeVisible();
  await tabB.close();
});
