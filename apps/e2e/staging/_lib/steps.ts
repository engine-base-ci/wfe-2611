// 統合テスト（staging）の画面の 1 歩（K-65）：登録・PC をつなぐの画面・画面でチケットを作る・帯とボタン・選ぶ欄と日付の欄（どの段の統合テストも読む）。
//   操作と選び方は中間テスト（apps/web/tests/skeleton の m1・m2・m3 と _lib/newcomer.ts・prep.ts）と同じ。写しを置いた訳：
//   あちらの道具は _lib/api.ts を読み、手元の DB の管理者の接続（pg）・手元の受け箱・届く頭 x-forwarded-for の付け替えを前提にする。
//   staging では DB を読まず（PM の決め 2）、受け箱も頭の付け替えも使えない。口は網の手前で差し替えない（page.route を使わない）。
//   入り方（メールのリンクで入る・2 段階を付ける・ログイン）は auth-steps.ts の 1 か所（K-1551：前の enterByLink は付けるまで進めないの画面を通らず、
//   loginByForm は今のログインの画面に無い「ログイン」のボタンを押していたので消した）。
//   ここは進むための 1 歩だけを持つ。行の期待結果の確かめは試験（k65-walking-skeleton.spec.ts）に書く
//   K-1571：押した後に口の答えを待つのは answerOf・pressFor の 1 か所（上限 ANSWER_MS。押しても口が呼ばれなければ試験の上限まで待たずに
//   「押したが <口> が呼ばれない」で落とす）。確認項目 0 件の小窓（K-573）を越えて任せるのは delegateWithReason の 1 か所
import { randomBytes } from "node:crypto";
import { errors, expect, type Locator, type Page, type Response } from "@playwright/test";
import { API } from "./site";

export interface Person {
  email: string;
  name: string;
  company: string;
  password: string;
}
/** 初めての人（毎回別の物）。宛先は Resend の試験用の宛先（届いたことになる・D-140.1）。名前と会社に「統合テスト」の印（staging に残す）。
 *  パスワードは回ごとに作る（staging は漏れたパスワードの照合が本物なので、決まった文字を使わない）。どこにも書き出さない。
 *  尻に決まった印（-k65pw-aA1）を付ける：落ちた文（fill の Call log）に乗っても、伏せる台本（scrub.mjs の SHAPES）が形で伏せる。
 *  作るのは試験の子の側・記録を伏せ直すのは親の側なので、値そのものは渡せない（書き出さない）。だから形で伏せる */
export function person(tag: string): Person {
  const mark = `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
  return {
    email: `delivered+k65-${mark}@resend.dev`,
    name: `統合テスト ${tag}`,
    company: `統合テストの会社 ${tag} ${mark}`,
    password: `${randomBytes(18).toString("base64url")}-k65pw-aA1`,
  };
}
export const aiOf = (p: Person): string => `${p.name}のAI`;
/** いま開いている画面の道（住所は返さない：落ちた文に staging の住所を出さない） */
export const pathOf = (page: Page): string => new URL(page.url()).pathname;
export const h1 = (page: Page, name: string): Locator => page.getByRole("heading", { level: 1, name });
const apiPath = (url: string): string => new URL(url).pathname;

/** 押した後に口の答えを待つ上限（K-1571）。staging の口は遅い回でも数秒で答える。押しても口が呼ばれない時は、
 *  試験の上限（240〜480 秒）まで待たずにこの上限で落とす（staging の回 49721846176 の「時間切れ」3 本はこれが無かった） */
export const ANSWER_MS = 30_000;
/** method と道 re（/api/v1/… の道）に合う口の答えを、上限 ANSWER_MS で待つ（押す前に呼ぶ）。上限までに来なければ
 *  「押したが <what> が呼ばれない」の Error で投げる（住所は出さない：what は呼ぶ側の名前か、method と道の形） */
export function answerOf(page: Page, method: string, re: RegExp, what = `${method} ${re.source}`): Promise<Response> {
  return page
    .waitForResponse((r) => r.request().method() === method && re.test(apiPath(r.url())), { timeout: ANSWER_MS })
    .then(
      (r) => r,
      (e: unknown) => {
        if (e instanceof errors.TimeoutError)
          throw new Error(`押したが ${what} の口が ${ANSWER_MS / 1000} 秒のうちに呼ばれない`);
        throw e;
      },
    );
}
const ignore = (): void => undefined;
/** button を押し、その口（method・道が re に合う）の答えを返す（上限 ANSWER_MS）。押すのが投げたら待ちを捨てて同じ Error で投げる */
export async function pressFor(
  page: Page,
  button: Locator,
  method: string,
  re: RegExp,
  what?: string,
): Promise<Response> {
  const answered = answerOf(page, method, re, what);
  try {
    await button.click();
  } catch (e) {
    answered.then(ignore, ignore);
    throw e;
  }
  return answered;
}

/** 登録の画面に書いて「次へ」を押す。登録の口（POST /api/v1/auth/sign-up）の答えの番号を返す */
export async function submitSignup(page: Page, p: Person): Promise<number> {
  await page.goto("/signup");
  await page.getByLabel("メール", { exact: true }).fill(p.email);
  await page.getByLabel("名前", { exact: true }).fill(p.name);
  await page.getByLabel("会社・チームの名前", { exact: true }).fill(p.company);
  await page.getByLabel("パスワード", { exact: true }).fill(p.password);
  const button = page.getByRole("button", { name: "次へ（メールを確かめる）" });
  return (await pressFor(page, button, "POST", /^\/api\/v1\/auth\/sign-up$/, "登録")).status();
}
/** ブラウザが持つログインの印（kaname.token）があるか。印そのものは返さない */
export const hasLoginMark = (page: Page): Promise<boolean> =>
  page.evaluate(() => Boolean(window.localStorage.getItem("kaname.token")));

/** その人の画面と同じブラウザから、本人のログインの印で契約の口を読む（GET だけ）。別の GET で読み直す確かめに使う
 *  （試験の側から直に呼ぶと端末の印が変わり、ログインの印が通らない・D-128.120。K-58 の devicesFor と同じ呼び方） */
export async function readAs(
  page: Page,
  path: string,
): Promise<{ status: number; data: unknown; code: string | null }> {
  return page.evaluate(
    async ([url]) => {
      const token = window.localStorage.getItem("kaname.token") ?? "";
      const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
      const json = (await res.json().catch(() => ({}))) as { data?: unknown; code?: string };
      return { status: res.status, data: json.data ?? null, code: json.code ?? null };
    },
    [`${API}/api/v1${path}`] as const,
  );
}

/** PC をつなぐの画面を開く。開いた先の番号を返す */
export async function openConnect(page: Page, from = "/tickets"): Promise<number | null> {
  const res = await page.goto(`/setup/bridge?from=${encodeURIComponent(from)}`);
  // 本文の h1 はキャンバスの字「PC と使った量」（K-220・pc-frame.tsx）。つなぐ小窓（connect-dialog.tsx・titleLevel 1）が開いている間は小窓の題「PC をつなぐ」。
  //   小窓が開いた直後は 2 つとも読める時があるので、どちらか 1 つが見えるのを待つ
  await expect(page.getByRole("heading", { level: 1, name: /^(PC と使った量|PC をつなぐ)$/ }).first()).toBeVisible();
  return res?.status() ?? null;
}
const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;
/** 画面に出ている接続コード（人が読んで Bridge の窓に入れるもの・小窓の 2 段目 data-testid="pairing-code"） */
export async function codeOnScreen(page: Page): Promise<string> {
  const c = page.getByTestId("pairing-code");
  await expect(c).toHaveText(CODE_RE);
  return (await c.innerText()).trim();
}
/** つないでいる PC の一覧（pc-cards.tsx の section「つないでいる PC」）の中の、名前 label の PC の行（.k-pc-row・data-state は live／asleep／waiting）。
 *  PC をつないだ後の確かめはこの 1 歩で見る（PM の決め 2026-12-14・K-1551）。小窓は新しい PC が使えるになると自分で閉じる（use-connect-pc.ts の freshDone）ので、
 *  行は小窓の外に見える */
export const pcRow = (page: Page, label: string): Locator =>
  page.locator('section[aria-labelledby="pc-list-title"] .k-pc-row').filter({ hasText: label });
/** 行の札（「いつも使う」の押せない札 .k-pc-pill-off を除く 1 つ）。v1.0.5 の作り替え（K-1510・K-1512）からは、知らせが届いただけでは
 *  「確かめています」で、Bridge が 1 往復の確かめ（probe）に答えて ready になってから「使える」（usable.ts の PILL）。usable の無い古い口は「つながっている」 */
export const pcPill = (row: Locator): Locator => row.locator(".k-pc-pill:not(.k-pc-pill-off)");
/** 【前の名前・新しく使わない】一覧の読み上げの 1 行「使えます：<PC の名前>・Bridge <版>」（pc-cards.tsx の usable が ready の行だけ）。
 *  前の「つながっています」は usable の無い古い口だけの字なので、今の口では当たらない。ほかの葉の試験が pcRow・pcPill に寄せるまで名前を残す */
export const liveOn = (page: Page): Locator =>
  page
    .getByRole("status")
    .filter({ hasText: /^使えます：/ })
    .first();

export interface TicketBody {
  purpose: string;
  done: string;
  /** 実施事項（`- ` の行が項目。「- 」は bulletList で taskItem でないので、完了の小窓の未チェックには数えない） */
  todo: string;
}
/** 日本の暦で今日から days 日後（YYYY-MM-DD） */
export const jst = (days: number): string =>
  new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
/** 共通の日付の欄（components/k/date-field.tsx・K-1436）で日を選ぶ：名前 name の欄（#<name>-label を持つ .k-datefield）の引き金を押す →
 *  重なる暦（名前「<見出し>を選ぶ」）の月の見出し「YYYY年 M月」との差の数だけ「次の月」「前の月」を押す → 日（名前「12月17日（水）」）を押す → 暦が閉じる。
 *  apps/web/tests/k/create-mock.ts の pickDate の写し（e2e は web の試験の道具を読まない・K-65 の形の試験 FM-001） */
export async function pickDate(page: Page, name: string, ymd: string): Promise<void> {
  const field = page.locator(".k-datefield").filter({ has: page.locator(`#${name}-label`) });
  await field.locator(".k-datefield-trigger").click();
  const pop = page.locator(".k-datefield-pop");
  await expect(pop, "日付の欄の暦が開く").toBeVisible();
  const [yy, mm, dd] = ymd.split("-").map(Number) as [number, number, number];
  const head = pop.locator(".k-datefield-month [aria-live]");
  const [cy, cm] = ((await head.textContent()) ?? "").match(/\d+/g)?.map(Number) ?? [yy, mm];
  const diff = yy * 12 + mm - ((cy ?? yy) * 12 + (cm ?? mm));
  const step = pop.getByRole("button", { name: diff > 0 ? "次の月" : "前の月", exact: true });
  for (let i = 0; i < Math.abs(diff); i += 1) await step.click();
  await expect(head, "選ぶ日の月まで送れている").toHaveText(`${yy}年 ${mm}月`);
  const week = "日月火水木金土"[new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()];
  await pop.getByRole("button", { name: `${mm}月${dd}日（${week}）`, exact: true }).click();
  await expect(pop, "日を押すと暦が閉じる").toBeHidden();
}
/** 作る面の期限（create-ticket.tsx の DateField label「期限」・name due_on）を入れる。空（""）は何も入れない。
 *  今日より前は暦で選べない（min）ので投げる。前の形（textbox の期限の欄）は今の画面に無い（K-1551） */
export async function fillDue(page: Page, ymd: string): Promise<void> {
  if (ymd === "") return;
  if (ymd < jst(0)) throw new Error(`期限の欄は今日より前（${ymd}）を選べない`);
  await pickDate(page, "due_on", ymd);
  const dow = "日月火水木金土"[new Date(`${ymd}T00:00:00Z`).getUTCDay()];
  await expect(
    page
      .locator(".k-datefield")
      .filter({ has: page.locator("#due_on-label") })
      .locator(".k-datefield-trigger"),
    "期限の欄に選んだ日が出る",
  ).toContainText(`${ymd.slice(5, 7)}/${ymd.slice(8, 10)}（${dow}）`);
}
/** 本文（見たまま編集・K-442）に字を書く。text の行ごとに改行して打つ（変換は通さない）。
 *  本文の欄は入力の規則が生きている（F4/doc/editor/extensions.ts の StarterKit）：行頭の「- 」で箇条書きになり、Enter で次の項目に移る。
 *  続く「- 」の行で「- 」をまた打つと項目の中に入れ子の箇条書きができる（素の文字が「- - 」になる）ので、前の行も「- 」なら頭の「- 」を落として後ろの字だけを打つ（K-1551）。
 *  薄い説明の節（ひな形）があれば最初のそこへ、無ければ本文の先頭へ打つ */
export async function writeBody(page: Page, text: string): Promise<void> {
  const box = page.getByRole("textbox", { name: "本文", exact: true });
  await expect(box).toBeVisible();
  const ghost = box.locator('p[data-ghost="true"]').first();
  if ((await ghost.count()) > 0) await ghost.click();
  else await box.click();
  let prev: string | null = null;
  for (const line of text.split("\n")) {
    if (prev !== null) await page.keyboard.press("Enter");
    const inList = prev !== null && prev.startsWith("- ") && line.startsWith("- ");
    await page.keyboard.type(inList ? line.slice(2) : line);
    prev = line;
  }
}
/** 共通の選ぶ欄 KSelect（components/k/kselect.tsx・Base UI の引き金 button role=combobox・一覧 listbox は body の下の .k-kselect-popup）で項目を選ぶ
 *  （開く → 押す → 一覧が閉じる）。素の <select> の selectOption は当たらない（「Element is not a <select>」・K-1551 の元 C）。
 *  閉じた欄の一覧は hidden のまま DOM に残るので、見えている一覧（:visible）だけに当てる。apps/web/tests/_lib/kselect.ts の kPick の写し（e2e は web の試験の道具を読まない）。
 *  by "name"（既定）は項目の名前がちょうど label の物（役割「メンバー」など）。by "text" は字に label を含む物（人の行：丸の字と名前と、本人の行は後ろに「自分」が付く・K-1442）。
 *  当たる項目が 2 つ以上なら赤（どれかを黙って押さない） */
export async function kPick(page: Page, box: Locator, label: string, by: "name" | "text" = "name"): Promise<void> {
  await box.click();
  const list = page.locator(".k-kselect-popup:visible");
  await expect(list, "選ぶ欄の一覧が開く").toBeVisible();
  const item =
    by === "name"
      ? list.getByRole("option", { name: label, exact: true })
      : list.getByRole("option").filter({ hasText: label });
  await item.click();
  await expect(list, "選ぶと一覧が閉じる").toBeHidden();
}
/** 左のメニューの「チケットを作る」から作る → 詳細へ。できたチケットの id を返す */
export async function createTicket(page: Page, me: Person, title: string, body: TicketBody): Promise<string> {
  await page.goto("/tickets");
  // 作る入口は左のメニューの「チケットを作る」（見出しの帯には主ボタンを置かない・K-138）
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expect(page.getByRole("region", { name: "チケットを作る" })).toBeVisible();
  await page.getByRole("textbox", { name: "題名", exact: true }).fill(title);
  await kPick(page, page.getByRole("combobox", { name: "担当者", exact: true }), me.name, "text");
  await fillDue(page, jst(3));
  await writeBody(page, [body.purpose, body.done, body.todo].join("\n"));
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => pathOf(page), "作ったら詳細へ移る").toMatch(/^\/tickets\/[0-9a-f-]{36}$/);
  await expect(h1(page, title)).toBeVisible();
  return pathOf(page).split("/").pop()!;
}

/** K-62 の帯（作る段の間） */
export const aiBand = (page: Page): Locator => page.getByRole("region", { name: "AI に任せる" });
/** K-63 の帯（承認待ち・実行待ち・実行中・止まった・完了の案内・完了のどの状態でも同じ名前） */
export const execBand = (page: Page): Locator => page.getByRole("region", { name: "承認と実行" });
export const delegateBtn = (page: Page): Locator => page.getByRole("button", { name: "AI に任せる", exact: true });
export const approveBtn = (page: Page): Locator =>
  execBand(page).getByRole("button", { name: "承認して送る", exact: true });
export const completeBtn = (page: Page): Locator => page.getByRole("button", { name: "完了にする", exact: true });

/** ボタンを押し、その口（POST・道が re に合う）の答えの番号を返す（上限 ANSWER_MS・pressFor）。押した結果を口の答えで確かめる */
export async function clickAndAnswer(page: Page, button: Locator, re: RegExp): Promise<number> {
  return (await pressFor(page, button, "POST", re)).status();
}
export const DELEGATE_RE = /^\/api\/v1\/tickets\/[^/]+\/delegate$/;
/** 確認項目 0 件で「AI に任せる」を押すと出る小窓（K-573・no-specs-dialog.tsx の題「AI に任せる」） */
export const noSpecsDialog = (page: Page): Locator => page.getByRole("dialog", { name: "AI に任せる", exact: true });
export interface Delegated {
  /** 任せる口の答えの番号 */
  status: number;
  /** 確認項目 0 件の小窓が先に出て、理由を書いて越えたか */
  noSpecs: boolean;
}
/** 題の行の「AI に任せる」を押して任せる（K-65 の任せる手順を共通にした物・K-1571）。押した後、任せる口が答えるか、
 *  確認項目 0 件の小窓（K-573：確認項目がちょうど 0 件なら口を呼ばずに小窓を開く・use-delegate.ts の start）が出るのを上限 ANSWER_MS で待つ。
 *  小窓が先なら「確認項目を使わない理由」に reason を書いて「理由を書いて任せる」を押し、任せる口の答えを上限 ANSWER_MS で待つ。
 *  どちらも来なければ「押したが…」で落ちる（試験の上限まで待たない）。小窓が出たかを返すので、呼ぶ側は確認項目の数から出るはずかを確かめる */
export async function delegateWithReason(page: Page, reason: string): Promise<Delegated> {
  const seen = { status: null as number | null };
  const on = (r: Response): void => {
    if (r.request().method() === "POST" && DELEGATE_RE.test(apiPath(r.url()))) seen.status = r.status();
  };
  const got = (): number | null => seen.status;
  page.on("response", on);
  try {
    await delegateBtn(page).click();
    const dialog = noSpecsDialog(page);
    await expect
      .poll(async () => got() !== null || (await dialog.isVisible()), {
        message: "押したが 任せる口が呼ばれず、確認項目 0 件の小窓も出ない",
        timeout: ANSWER_MS,
      })
      .toBe(true);
    const noSpecs = got() === null;
    if (noSpecs) {
      await dialog.getByRole("textbox", { name: "確認項目を使わない理由" }).fill(reason);
      await dialog.getByRole("button", { name: "理由を書いて任せる", exact: true }).click();
      await expect
        .poll(got, { message: "小窓の「理由を書いて任せる」を押したが 任せる口が呼ばれない", timeout: ANSWER_MS })
        .not.toBeNull();
    }
    return { status: got() ?? 0, noSpecs };
  } finally {
    page.off("response", on);
  }
}
export const APPROVE_RE = /^\/api\/v1\/approvals\/[^/]+\/approve$/;
export const COMPLETE_RE = /^\/api\/v1\/tickets\/[^/]+\/complete$/;
