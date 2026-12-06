// K-395 の画面の試験 k395-progress.spec.ts・k395-progress-more.spec.ts の共通の取り出し（K-1507 で 800 行の上限で分けた・中身は前のまま）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page, type Route } from "@playwright/test";
import { TICKET, mockApi, ticketOf, withBand, type Band, type Mock } from "../features/F5/approve-complete.harness";
import { kList, kPick } from "../_lib/kselect";

// ---------------------------------------------------------------- 文（代表の答え ㉒・正本 errors.json・モックから。実装から書かない）
export const LOCKED = "AI が動いている間と承認待ちの間は、状態を変えられません"; // ㉒・E-CONF-030（K-387）
export const MSG = {
  reasonReq: "保留の理由を書いてください", // E-VAL-041（口の葉 K-387 が正本に足す・モック prog-hold-dialog の欄の下の文と同じ字）
  resumeReq: "再開の条件を書いてください", // E-VAL-047（同じ・欄ごとに番号を分けた）
  timeBad: "時間と分は 0 以上の整数で入れてください（分は 0〜59）", // E-VAL-046（仮の番号・この葉の errors.d/K-395.json・切る段の仮の文）
  holdNote: "保留の間も、やり取りと決定は書けます", // ㉒
  aiAuto: "AI が動いた時間（12 分）は自動で足されます", // ㉒ 実績の欄の補足
  onlyDoing: "完了にできるのは作業中のチケットだけです", // E-CONF-019
  tooLong: "100000 分までで入れてください", // 試験の差し替えの口の文（欄の断りの文は口が返す・画面は欄の下にそのまま出す）
  forbidden:
    "この画面を見る権限がありません。見る必要があれば、マネージャーに頼めます。頼んだことは相手に知らせ、記録に残ります", // E-PAGE-002
  gone: "見つかりませんでした。消されたか、見る権限が無いかもしれません", // E-PAGE-001
  maintenance: "いまメンテナンス中です。終わると自動でこの画面が切り替わります。書きかけはこの PC に残っています", // E-PAGE-004
  loadFailed:
    "読み込めませんでした。ネットにつながっていないか、Kaname が混み合っています。書きかけのものはこの PC に残っています", // E-PAGE-007
} as const;
export const NAME: Record<string, string> = {
  todo: "未着手",
  doing: "作業中",
  hold: "保留",
  checking: "確認中",
  awaiting_approval: "承認待ち",
  running: "実行中",
  done: "完了",
};

// ---------------------------------------------------------------- 詳細の答え（K-387 が足す欄つき）
export interface Hold {
  reason: string;
  resume: string;
  at: string;
  by: string | null;
}
export interface Time {
  estimate_minutes: number | null;
  human_minutes: number;
  ai_minutes: number;
}
export interface S {
  stage: string;
  /** 段の鍵（null は会社が足した段）。省くと stage と同じ */
  key?: string | null;
  name?: string;
  /** can.progress（書ける人か・仕組みの段の間は口が false を返す） */
  can?: boolean;
  /** can.actual（実績を書けるか・省くと can と同じ。仕組みの段の間でも書ける人なら true・K-387） */
  actual?: boolean;
  hold?: Hold | null;
  time?: Time;
  run?: Record<string, unknown> | null;
  completed?: { at: string; by: string } | null;
  /** モックと同じ題名・番号にする（見比べ） */
  asMock?: boolean;
}
export const HOLD: Hold = {
  reason: "先方の検収が終わるまで請求できないため",
  resume: "検収の完了の連絡が来たら",
  at: "2026-11-01T01:41:00Z", // 日本時間 11/01 10:41
  by: "佐藤",
};
export const TIME: Time = { estimate_minutes: 30, human_minutes: 60, ai_minutes: 12 };
export const DONE = { at: "2026-11-02T06:30:00Z", by: "高本 聖斗" };

export function detailOf(s: S): object {
  const b: Band = {
    stage: s.stage,
    can_complete: s.stage === "doing",
    completed: s.stage === "done" ? (s.completed ?? DONE) : null,
    ...(s.run ? { run: s.run } : {}),
  };
  const base = ticketOf(b) as unknown as Record<string, Record<string, unknown>>;
  return withBand(b, {
    ...base,
    ticket: {
      ...base["ticket"],
      start_on: "2026-10-30",
      created_at: "2026-10-30T08:44:00Z",
      ...(s.asMock ? { number: "EG-128", title: "セイコー様へ 11 月分の請求書を送る" } : {}),
    },
    kind: { name: "タスク", color: "#22345C" },
    stage: { key: s.key === undefined ? s.stage : s.key, name: s.name ?? NAME[s.stage] ?? s.stage },
    can: { ...base["can"], progress: s.can ?? true, actual: s.actual ?? s.can ?? true },
    hold: s.stage === "hold" ? (s.hold === undefined ? HOLD : s.hold) : null,
    time: s.time ?? TIME,
  });
}

export interface Reply {
  status: number;
  body: unknown;
}
export interface Prog {
  m: Mock;
  s: S;
  patches: Record<string, unknown>[];
  /** getTicket を読んだ回数 */
  reads: () => number;
  /** 次の PATCH の答え（順に使う）。"abort" は網の切れ */
  fail: (Reply | "abort")[];
  /** PATCH の答えを止める。返した関数を呼ぶと答える（時間で待たない） */
  hold: () => () => void;
}

/** 詳細を差し替え、updateTicket を受ける。成功した PATCH は答えの状態に写す */
export async function progressApi(page: Page, init: S): Promise<Prog> {
  const m = await mockApi(page, { stage: init.stage });
  let reads = 0;
  let gate: Promise<void> = Promise.resolve();
  const p: Prog = {
    m,
    s: { ...init },
    patches: [],
    reads: () => reads,
    fail: [],
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  m.on.ticket = () => {
    reads++;
    return { status: 200, body: { data: detailOf(p.s) } };
  };
  const complete = m.on.complete;
  m.on.complete = async (req) => {
    const r = await complete(req);
    p.s = { ...p.s, stage: "done", completed: { at: new Date().toISOString(), by: "高本" } };
    return r;
  };
  await page.route(`**/api/v1/tickets/${TICKET}`, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const body = req.postDataJSON() as Record<string, unknown>;
    p.patches.push(body);
    await gate;
    const f = p.fail.shift();
    if (f === "abort") return route.abort("failed");
    if (f) return route.fulfill({ status: f.status, contentType: "application/json", body: JSON.stringify(f.body) });
    const key = body["stage_key"];
    if (typeof key === "string")
      p.s = {
        ...p.s,
        stage: key,
        key,
        name: NAME[key]!,
        hold:
          key === "hold"
            ? {
                reason: String(body["hold_reason"]),
                resume: String(body["resume_condition"]),
                at: new Date().toISOString(),
                by: "高本",
              }
            : null,
        completed: null,
      };
    if (typeof body["actual_minutes"] === "number")
      p.s = { ...p.s, time: { ...(p.s.time ?? TIME), human_minutes: body["actual_minutes"] } };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: detailOf(p.s) }),
    });
  });
  return p;
}

export const openDetail = async (page: Page, width = 1440) => {
  await page.setViewportSize({ width, height: 1000 });
  const res = await page.goto(`/tickets/${TICKET}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
};
// K-1454（v1.0.4）：段の札は頭の行（.k-detail-meta）から題名の下の属性の「状態」の行へ移った。
//   K-1455（v1.0.4・下絵 v104-notion-prop-stage）：書ける人の段は選ぶ欄 KSelect（combobox「状態」）。鍵の札と字の札は前のまま [data-part="stage"]
export const meta = (page: Page) => page.locator('section.k-props .k-prop-row[data-prop="stage"]');
export const stageBtn = (page: Page) => meta(page).getByRole("combobox", { name: "状態", exact: true });
/** 段の字：選ぶ欄の引き金か、鍵の札・字の札 */
export const stagePart = (page: Page) => meta(page).locator('.k-kselect-trigger, [data-part="stage"]');
/** 開いている選ぶ欄の一覧 */
export const menu = (page: Page) => kList(page);
export const STAGE_NAME: Record<string, string> = { todo: "未着手", doing: "作業中", hold: "保留", done: "完了" };
/** 段の鍵で選び肢を引く */
export const stageItem = (page: Page, key: string) =>
  kList(page).getByRole("option", { name: STAGE_NAME[key] ?? key, exact: true });
export const holdDialog = (page: Page) => page.getByRole("dialog", { name: "保留にします" });
export const band = (page: Page) => page.locator(".k-detail-bands .k-band").filter({ hasText: "保留中です" });
// K-1454（v1.0.4）：実績時間を直す欄と知らせは右のパネルから題名の下の属性の並びへ移った。名前は前からの呼び方のまま
export const panel = (page: Page) => page.locator("section.k-props");
// K-1454（v1.0.4）：予定時間・実績時間は右のパネルの「項目」タブから題名の下の属性の並びへ移った
export const actual = (page: Page) => page.locator('section.k-props .k-prop-row[data-prop="actual"] .k-prop-value');
export const estimate = (page: Page) => page.locator('section.k-props .k-prop-row[data-prop="estimate"] .k-prop-value');
export const notice = (page: Page) => page.locator('.k-detail-bands [role="alert"]');
/** 開いた選ぶ欄の選び肢の名前（上から） */
export const itemTexts = async (page: Page) =>
  (await kList(page).getByRole("option").allInnerTexts()).map((t) => t.replace(/\s+/g, ""));
/** 属性の並びの実績時間が見えるまで待つ（K-1454：タブを押さずにいつも見える） */
export const openAttr = async (page: Page) => {
  await expect(actual(page)).toBeVisible();
};
/** 段の選ぶ欄を開いて、段の鍵（todo・doing・hold・done）の選び肢を選ぶ */
export const pickStage = async (page: Page, target: string) => {
  await kPick(page, stageBtn(page), STAGE_NAME[target] ?? target);
};
/** 保留の小窓を開く（作業中から） */
export const openHold = async (page: Page) => {
  await pickStage(page, "hold");
  await expect(holdDialog(page)).toBeVisible();
};
export const reason = (page: Page) => holdDialog(page).getByRole("textbox", { name: /保留の理由/ });
export const resume = (page: Page) => holdDialog(page).getByRole("textbox", { name: /再開の条件/ });
