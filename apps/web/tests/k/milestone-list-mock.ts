// 節目のマスタの読む口 listTicketMilestones（GET /api/v1/ticket_milestones・v1.0.4 K-1490）を網の手前で差し替える道具。
//   K-1495（検索条件の帯の節目）・K-1496（ガントの旗）・K-1497（概要の節目のつなぎ先）の画面の試験が読む。
//   答えの形は 11_tickets/K-1490.md の TicketMilestoneSetting（鍵 6：id・name・due_on・description・position・ticket_count）。
//   名前と期日は下絵 /dev/mock/v104-controls/milestones の ROWS（12 月の締め・保守契約の更新・新年度の準備）。
//   ほかの口の差し替え（f7-list-mock.ts の mockMine）より後に付ける（後から付けた道すじが先に当たる）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { Page, Route } from "@playwright/test";

export const MS_DEC = "0193c5a0-0000-7000-8000-00000000e001";
export const MS_JAN = "0193c5a0-0000-7000-8000-00000000e002";
export const MS_MAR = "0193c5a0-0000-7000-8000-00000000e003";
/** マスタに無い（消した・別の会社の）節目の id */
export const MS_GONE = "0193c5a0-0000-7000-8000-00000000e0ff";

export interface MilestoneA {
  id: string;
  name: string;
  due_on: string;
  description: string | null;
  position: number;
  ticket_count: number | null;
}

/** 下絵の 3 つ（並びの順） */
export const milestonesTaka = (): MilestoneA[] => [
  { id: MS_DEC, name: "12 月の締め", due_on: "2026-12-25", description: null, position: 10, ticket_count: 14 },
  { id: MS_JAN, name: "保守契約の更新", due_on: "2027-01-15", description: null, position: 20, ticket_count: 6 },
  { id: MS_MAR, name: "新年度の準備", due_on: "2027-03-31", description: null, position: 30, ticket_count: 0 },
];

export interface MilestoneListMock {
  /** 読んだ数（頼みが届いた数） */
  reads: number;
  /** 答えを返し終えた数（route.fulfill の後で +1・答えが届いて処理された後の形を見る） */
  answered: number;
  /** 次の答えを替える（失敗の回） */
  fail: number | null;
  /** 答えを止める。返した関数を呼ぶと答える（読む前の形を見る・固定の待ちの代わり） */
  hold: () => () => void;
}

/** 節目の読む口を差し替える。rows を渡さなければ下絵の 3 つ */
export async function mockMilestones(page: Page, rows: MilestoneA[] = milestonesTaka()): Promise<MilestoneListMock> {
  let gate: Promise<void> | null = null;
  const m: MilestoneListMock = {
    reads: 0,
    answered: 0,
    fail: null,
    hold: () => {
      let open = (): void => undefined;
      gate = new Promise<void>((r) => {
        open = r;
      });
      return () => open();
    },
  };
  await page.route(/\/api\/v1\/ticket_milestones(\?|$)/, async (route: Route) => {
    m.reads += 1;
    if (gate) await gate;
    if (m.fail !== null) {
      await route.fulfill({
        status: m.fail,
        contentType: "application/json",
        body: JSON.stringify({ error: "unavailable", code: "E-PAGE-003" }),
      });
      m.answered += 1;
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: rows, meta: { limit: 200 } }),
    });
    m.answered += 1;
  });
  return m;
}
