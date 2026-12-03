// K-1408「画面の中で名前を絞る 4 か所（グループの札・知らせる人・@ で呼ぶ・担当者を選ぶ）と選ぶ欄 KSelect の打ちながら絞るを共通の lib/fold-for-search（K-1407）に寄せ、
//   グループの札の変換中の Enter で先頭の候補を足さない」の画面の試験（実 Chrome）。行 ID は 11_tickets/K-1408.md の表と 1 対 1。
//   正の絵：/dev/mock/v104-fold の v104-fold-group（グループを足す小窓：半角で打っても候補が出る）・v104-fold-pick（担当者を選ぶ小窓：空白なしで打っても 1 行）。
//   口は網の手前で差し替える（f10-kit.ts・thread-mock.ts・handover-mock.ts）。絞りは画面の中だけで、時計も口の数も使わない（候補・行の数は toHaveCount で待つ）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { ID, WS_NAME, mockApi, ok, openAt, person, world, type World } from "./f10-kit";
import { mockHandovers, openDetail, preview } from "./handover-mock";
import { box, mockThread, openThread, panel } from "./thread-mock";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MOCK = "/dev/mock/v104-fold";

// ---------------------------------------------------------------- グループを足す小窓（/members）
const ANNE = "0193c5a0-0000-7000-8000-000000000a21";
const WATA = "0193c5a0-0000-7000-8000-000000000a22";
/** 営業に、英字とハイフンの名前の人と、カナの名前の人を足した並び（ほかは f10-kit の world のまま） */
function foldWorld(): World {
  const w = world();
  const extra = [person({ id: ANNE, name: "Anne-Marie 佐々木" }), person({ id: WATA, name: "ワタナベ ケン" })];
  return { ...w, groups: w.groups.map((g) => (g.id === ID.EG ? { ...g, members: [...g.members, ...extra] } : g)) };
}
const dlg = (page: Page) => page.getByRole("dialog", { name: "グループを足す", exact: true });
const search = (page: Page) => dlg(page).locator("#grp-member-search");
const options = (page: Page) => dlg(page).getByRole("listbox", { name: "メンバーの候補" }).getByRole("option");
const chips = (page: Page) => dlg(page).locator(".k-inv-chip");

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});
async function openGroupAdd(page: Page): Promise<void> {
  const mk = await mockApi(page, { world: foldWorld() });
  mk.set("layers", () => ok([]));
  await openAt(page, owner.token, "/members");
  await expect(page.locator(".k-f10m-group")).toHaveCount(3);
  await page.getByRole("button", { name: "＋ グループ", exact: true }).click();
  await expect(dlg(page)).toBeVisible();
}
/** 打った字で、候補が want の 1 人だけになる */
async function onlyCandidate(page: Page, q: string, want: string): Promise<void> {
  await search(page).fill(q);
  await expect(options(page), q).toHaveText([want]);
}

test("K1408-UI-001 グループの札・全角/半角：全角の「ＡＮＮＥ」で Anne-Marie 佐々木、半角カナの「ﾜﾀﾅﾍﾞ」でワタナベ ケンが、それぞれ候補の 1 人", async ({
  page,
}) => {
  await openGroupAdd(page);
  await onlyCandidate(page, "ＡＮＮＥ", "Anne-Marie 佐々木");
  await onlyCandidate(page, "ﾜﾀﾅﾍﾞ", "ワタナベ ケン");
});

test("K1408-UI-002 グループの札・大小：「ANNE」「anne」のどちらでも Anne-Marie 佐々木が候補の 1 人", async ({
  page,
}) => {
  await openGroupAdd(page);
  await onlyCandidate(page, "ANNE", "Anne-Marie 佐々木");
  await onlyCandidate(page, "anne", "Anne-Marie 佐々木");
});

test("K1408-UI-003 グループの札・ハイフンの種類と長音：「Anne−Marie」（−＝U+2212）「Anne‐Marie」（‐＝U+2010）「AnneーMarie」（英字の間の長音）のどれでも Anne-Marie 佐々木が候補の 1 人", async ({
  page,
}) => {
  await openGroupAdd(page);
  for (const q of ["Anne−Marie", "Anne‐Marie", "AnneーMarie"]) await onlyCandidate(page, q, "Anne-Marie 佐々木");
});

test("K1408-UI-004 グループの札・NFC/NFD：NFD の「ワタナベ」（濁点が離れた形）でワタナベ ケンが候補の 1 人", async ({
  page,
}) => {
  await openGroupAdd(page);
  await onlyCandidate(page, "ワタナベ".normalize("NFD"), "ワタナベ ケン");
});

test("K1408-UI-005 グループの札・変換中の Enter：isComposing の Enter と keyCode 229 の Enter では先頭の候補を足さず既定の動きも止めない（preventDefault しない・札 0・欄の字と候補は残る）。変換していない Enter で足す（札 1・欄は空）", async ({
  page,
}) => {
  await openGroupAdd(page);
  await onlyCandidate(page, "ワタナベ", "ワタナベ ケン");
  // dispatchEvent の返り値：cancelable の出来事を preventDefault されなければ true（変換中は既定の動きを止めない）
  const notPrevented1 = await search(page).evaluate((el) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }),
    ),
  );
  expect(notPrevented1, "isComposing の Enter は preventDefault しない").toBe(true);
  await expect(search(page)).toHaveValue("ワタナベ");
  await expect(chips(page)).toHaveCount(0);
  const notPrevented2 = await search(page).evaluate((el) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, cancelable: true })),
  );
  expect(notPrevented2, "keyCode 229 の Enter は preventDefault しない").toBe(true);
  await expect(search(page)).toHaveValue("ワタナベ");
  await expect(chips(page)).toHaveCount(0);
  await expect(options(page)).toHaveText(["ワタナベ ケン"]);
  await search(page).press("Enter");
  await expect(chips(page)).toHaveText(["ワタナベ ケン"]);
  await expect(search(page)).toHaveValue("");
  await expect(dlg(page)).toBeVisible();
});

// ---------------------------------------------------------------- やり取り：知らせる人・@ で呼ぶ（候補は鈴木 一郎・佐藤 花子・鈴木 健）
test("K1408-UI-006 知らせる人を選ぶ・前後と途中の空白：「鈴木健」（空白なし）・「鈴木  健」（2 つ）・「　鈴木健　」（前後に全角）のどれでも候補は鈴木 健の 1 人・「合う人がいません」は出ない", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page);
  await panel(page).getByRole("list", { name: "知らせる人" }).getByRole("button", { name: "知らせる人を足す" }).click();
  const d = page.getByRole("dialog", { name: "知らせる人を選ぶ" });
  const filter = d.getByRole("textbox", { name: "知らせる人", exact: true });
  const people = d.getByRole("group", { name: "知らせる人の候補" }).getByRole("checkbox");
  await expect(people).toHaveCount(3);
  for (const q of ["鈴木健", "鈴木  健", "　鈴木健　"]) {
    await filter.fill(q);
    await expect(people, q).toHaveCount(1);
    await expect(d.getByRole("checkbox", { name: "鈴木 健" }), q).toBeVisible();
    await expect(d.getByText("合う人がいません"), q).toHaveCount(0);
  }
});

test("K1408-UI-007 @ で呼ぶ・途中の空白：「@鈴木健」（空白なし）で呼べる人の候補は鈴木 健の 1 人（鈴木 一郎は出ない）", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page);
  await box(page).fill("@鈴木健");
  const list = panel(page).getByRole("listbox", { name: "呼べる人（このチケットを見られる人だけ）" });
  await expect(list.getByRole("option")).toHaveText([/鈴木 健/]);
});

// ---------------------------------------------------------------- 担当者を選ぶ小窓（チケットの詳細）
test("K1408-UI-008 担当者を選ぶ・ハイフンの種類と空白：「suzuki@engine‐base」（‐＝U+2010）・「鈴木一郎」（空白なし）のどちらでも鈴木 一郎の 1 行・案内（合う人がいません）は出ない", async ({
  page,
}) => {
  const r = await mockHandovers(page);
  r.h.on.preview = () => ok(preview());
  await openDetail(page);
  await page.getByRole("button", { name: "担当者 高本 聖斗（担当者を変える）" }).click();
  const d = page.getByRole("dialog", { name: "担当者を選ぶ" });
  await expect(d).toBeVisible();
  const s = d.getByRole("searchbox", { name: "名前・メールで探す" });
  for (const q of ["suzuki@engine‐base", "鈴木一郎"]) {
    await s.fill(q);
    await expect(d.locator(".k-hnd-pick-item"), q).toHaveCount(1);
    await expect(d.locator(".k-hnd-pick-item"), q).toContainText("鈴木 一郎");
    await expect(d.getByRole("status"), q).toHaveCount(0);
  }
});

// ---------------------------------------------------------------- 字の検査（ブラウザなし）
test("K1408-SRC-001 そろえは 1 つ：5 つのファイル（AI と話す欄の @ の候補を絞る components/ai/mention-pick.ts を含む）は lib/fold-for-search の matchesSearch を import して呼び、自前の fold（const／function fold）・空白を詰めて比べる形・handover の matchesQuery・自前の normalize／toLowerCase を持たない（use-group-add.ts の normalize は cleanCode の 1 行だけ）。mention.ts は fold を書き出さない", () => {
  const files = [
    "features/F4/create-ticket/notify-picker.tsx",
    "features/F6/thread/mention.ts",
    "features/F8/handover/views.tsx",
    "features/F10/members/use-group-add.ts",
    "components/ai/mention-pick.ts",
  ];
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(join(WEB, f), "utf8");
    if (!/import \{[^}]*\bmatchesSearch\b[^}]*\} from "@\/lib\/fold-for-search"/.test(src))
      bad.push(`${f}：matchesSearch を import していない`);
    if (/\b(const|function)\s+fold\b/.test(src)) bad.push(`${f}：自前の fold がある`);
    if (src.includes('.replace(/\\s+/g, "").includes(')) bad.push(`${f}：空白を詰めて比べる形が残っている`);
    if (/\bmatchesQuery\b/.test(src)) bad.push(`${f}：matchesQuery が残っている`);
    const lines = src.split("\n");
    // 名前を替えた自前のそろえ（例 const norm = (s) => s.normalize("NFKC").toLowerCase()…）も残さない
    const normLines = lines.filter((l) => l.includes(".normalize("));
    if (f.endsWith("use-group-add.ts")) {
      if (normLines.some((l) => !/^export const cleanCode =/.test(l)))
        bad.push(`${f}：.normalize( が cleanCode の行のほかにある`);
      if (src.includes(".toLowerCase(")) bad.push(`${f}：.toLowerCase( がある`);
    } else {
      if (normLines.length > 0) bad.push(`${f}：.normalize( がある`);
      if (src.includes(".toLowerCase(")) bad.push(`${f}：.toLowerCase( がある`);
    }
    // import するだけで使わない形を止める：import の行のほかに matchesSearch( の呼び出しがある
    if (!lines.some((l) => !/^\s*import\b/.test(l) && l.includes("matchesSearch(")))
      bad.push(`${f}：matchesSearch( の呼び出しが無い（import だけ）`);
  }
  // AI と話す欄は自分で比べず mention-pick の mentionCandidates を呼ぶ
  const composer = readFileSync(join(WEB, "components/ai/composer.tsx"), "utf8");
  if (!/import \{[^}]*\bmentionCandidates\b[^}]*\} from "\.\/mention-pick"/.test(composer))
    bad.push("components/ai/composer.tsx：mentionCandidates を import していない");
  if (!composer.split("\n").some((l) => !/^\s*import\b/.test(l) && l.includes("mentionCandidates(")))
    bad.push("components/ai/composer.tsx：mentionCandidates( の呼び出しが無い");
  if (composer.includes(".toLowerCase(") || composer.includes(".normalize("))
    bad.push("components/ai/composer.tsx：.toLowerCase( か .normalize( がある");
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1408-SRC-002 選ぶ欄も 1 つにそろえる：components/k/kselect.tsx（K-1435 の選ぶ欄 KSelect）は lib/fold-for-search の matchesSearch を import して打ちながら絞る filter で呼び、自前の fold（const／function fold）・normalize・toLowerCase を持たない（answer=ba5d8cb827a5）", () => {
  const f = "components/k/kselect.tsx";
  const src = readFileSync(join(WEB, f), "utf8");
  const lines = src.split("\n");
  const bad: string[] = [];
  if (!/import \{[^}]*\bmatchesSearch\b[^}]*\} from "@\/lib\/fold-for-search"/.test(src))
    bad.push(`${f}：matchesSearch を import していない`);
  if (!lines.some((l) => !/^\s*import\b/.test(l) && l.includes("matchesSearch(")))
    bad.push(`${f}：matchesSearch( の呼び出しが無い（import だけ）`);
  if (/\b(const|function)\s+fold\b/.test(src)) bad.push(`${f}：自前の fold がある`);
  if (src.includes(".normalize(")) bad.push(`${f}：.normalize( がある`);
  if (src.includes(".toLowerCase(")) bad.push(`${f}：.toLowerCase( がある`);
  expect(bad, bad.join("\n")).toEqual([]);
});

// ---------------------------------------------------------------- 下絵の置き場
test("K1408-MK-001 下絵 /dev/mock/v104-fold：索引に 2 つの状態への行。どの状態も幅 1440 と 375 で 200・「この状態はまだありません」が出ず横溢れ 0。v104-fold-pick は「鈴木一郎」で鈴木 一郎の 1 行（本番の部品が絞る）・v104-fold-group は欄に「ﾜﾀﾅﾍﾞ」と候補「ワタナベ ケン」", async ({
  page,
}) => {
  const ids = ["v104-fold-group", "v104-fold-pick"];
  await page.goto(MOCK);
  for (const id of ids) await expect(page.locator(`a[href="${MOCK}/${id}"]`), id).toHaveCount(1);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    for (const id of ids) {
      expect((await page.goto(`${MOCK}/${id}`))?.status(), `${id} ${width}`).toBe(200);
      await expect(page.getByText("この状態はまだありません"), `${id} ${width}`).toHaveCount(0);
      await expect(page.getByRole("dialog"), `${id} ${width}`).toBeVisible();
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${id} ${width}`).toBe(0);
    }
  }
  await page.goto(`${MOCK}/v104-fold-pick`);
  const pick = page.getByRole("dialog", { name: "担当者を選ぶ" });
  await expect(pick.getByRole("searchbox", { name: "名前・メールで探す" })).toHaveValue("鈴木一郎");
  await expect(pick.locator(".k-hnd-pick-item")).toHaveCount(1);
  await expect(pick.locator(".k-hnd-pick-item")).toContainText("鈴木 一郎");
  await page.goto(`${MOCK}/v104-fold-group`);
  const g = page.getByRole("dialog", { name: "グループを足す" });
  await expect(g.locator("#grp-member-search")).toHaveValue("ﾜﾀﾅﾍﾞ");
  await expect(g.getByRole("listbox", { name: "メンバーの候補" }).getByRole("option")).toHaveText(["ワタナベ ケン"]);
});
