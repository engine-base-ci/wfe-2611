// K-1519 カード「一覧」の画面の試験の材料と手助け（値と locator だけ・カードのコードを import しない・決め P19）。
//   k1519-claude-card-list.spec.ts と k1519-claude-card-list-more.spec.ts が使う。下絵の顔ぶれ 7 件・今日の年で期限を作る。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator } from "@playwright/test";
import { okResult, openCard, type CardHostHandle, type HostOptions } from "./mcp-card-host";

const Y = new Date().getFullYear();

const STAGES = {
  todo: { name: "未着手", key: "todo" },
  doing: { name: "作業中", key: "doing" },
  checking: { name: "確認中", key: "checking" },
  awaiting: { name: "承認待ち", key: "awaiting_approval" },
} as const;
const SCOPES: Record<string, { id: string; name: string; code: string }> = {
  EG: { id: "s-eg", name: "営業", code: "EG" },
  JD: { id: "s-jd", name: "受託開発", code: "JD" },
  KR: { id: "s-kr", name: "経理", code: "KR" },
};

export function item(
  number: string,
  title: string,
  stage: keyof typeof STAGES,
  who: string | null,
  mmdd: string | null,
  overdue = false,
): Record<string, unknown> {
  const s = STAGES[stage];
  return {
    id: `t-${number}`,
    number,
    title,
    kind: { id: "k-task", name: "タスク" },
    stage: { id: `st-${stage}`, name: s.name, key: s.key },
    assignee: who === null ? null : { id: "m-takamoto", display_name: who },
    due_on: mmdd === null ? null : `${Y}-${mmdd}`,
    overdue,
    updated_at: `${Y}-01-01T00:00:00.000Z`,
    parent_ticket_id: null,
    depth: 0,
    scope: SCOPES[number.slice(0, 2)] ?? null,
  };
}

/** 下絵の 7 件（期限切れ 2・KR-044 は担当なし・JD-205 は期限なし） */
export const SEVEN = [
  item("EG-128", "セイコー様へ 11月分の請求書を送る", "awaiting", "高本", "11-01", true),
  item("JD-198", "京蟻 管理画面の表示崩れ（Safari）", "doing", "高本", "10-31", true),
  item("EG-119", "問い合わせ（山田様）に一次返信する", "doing", "高本", "11-04"),
  item("JD-201", "京蟻 予約の確認メールの文面を直す", "checking", "高本", "11-06"),
  item("KR-044", "10月分の経費を締める", "todo", null, "11-10"),
  item("EG-131", "展示会の出展の申し込み", "todo", "高本", "11-15"),
  item("JD-205", "京蟻 2 月の改修の見積もり", "todo", "高本", null),
];
/** グループ全部に絞った答え（2 件・期限切れなし） */
export const TWO = [
  item("EG-140", "見積もりの送付（佐藤様）", "doing", "佐藤", "12-01"),
  item("JD-210", "京蟻 予約の締め切りを直す", "todo", "佐藤", "12-03"),
];

export const body = (data: unknown, meta: Record<string, unknown> = { next_cursor: null }) => ({ data, meta });
export const SEVEN_OK = okResult(body(SEVEN));
export const MINE = { done: "false" };
export const ERR_TEXT = "チケットを読み込めませんでした";

export const open = (page: Parameters<typeof openCard>[0], o: HostOptions = {}) =>
  openCard(page, "list", { toolInput: MINE, toolResult: SEVEN_OK, ...o });
export const state = (h: CardHostHandle, s: string) => expect(h.card).toHaveAttribute("data-card-state", s);
export const btn = (h: CardHostHandle, name: string): Locator => h.card.getByRole("button", { name, exact: true });
export const rowBtn = (h: CardHostHandle, no: string): Locator =>
  h.card.locator("button.ccc-row-btn").filter({ has: h.frame.locator(".ccc-cap", { hasText: new RegExp(`^${no}$`) }) });
export const acts = (h: CardHostHandle) => h.card.locator("footer.ccc-acts");
export const off = (l: Locator) => expect(l).toHaveJSProperty("disabled", true);
export const on = (l: Locator) => expect(l).toHaveJSProperty("disabled", false);
export const msg = (text: string) => ({ role: "user", content: [{ type: "text", text }] });

export const filtersOf = (h: CardHostHandle) => {
  const g = h.card.locator('div.ccc-filters[role="group"][aria-label="絞り"]');
  return {
    mine: g.getByRole("button", { name: "自分が担当", exact: true }),
    all: g.getByRole("button", { name: "グループ全部", exact: true }),
    late: g.getByRole("button", { name: /^期限切れ/ }),
  };
};
export async function fullscreen(h: CardHostHandle): Promise<void> {
  await state(h, "ready");
  await btn(h, "全画面で見る").click();
  await expect(h.card).toHaveAttribute("data-mode", "fullscreen");
}
