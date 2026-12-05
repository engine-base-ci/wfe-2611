// K-1517「Claude から使える物を閉じた」の鈴の文の単体の試験（画面の外の、決まった形だけ）：お知らせの 1 行（K-461 の答えの形）→ 鈴の行の文（features/F7/notice/notice-text.ts）。
//   種類 mcp.plan_closed は運営がプランの可否を閉じたとき、閉じたまとまりをこの 30 日に使った会社の管理者に出る（D-191.7）。params は通らないので文は決まった字（プランとまとまりの名前は出さない）。
//   ブラウザ・口は使わない。行 ID は 11_tickets/K-1517.md の表。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import { noticeItemOf } from "../features/F7/notice/notice-text";

type Row = Parameters<typeof noticeItemOf>[0];
const NOW = new Date("2026-12-10T03:00:00Z");
const row = (kind: string, href: string | null): Row =>
  ({
    id: "11111111-1111-4111-8111-111111111517",
    kind,
    tag: "setting",
    href,
    ticket_id: null,
    number: null,
    title: null,
    actor: null,
    params: {},
    read: false,
    read_at: null,
    created_at: "2026-12-10T02:00:00Z",
  }) as unknown as Row;

describe("K-1517 鈴の文", () => {
  it("K1517-UN-001 mcp.plan_closed の行の文は決まった字・行き先は /billing（プランを変えると使える）", () => {
    const item = noticeItemOf(row("mcp.plan_closed", "/billing"), NOW);
    expect(item.text).toBe("いまのプランでは、Claude から使える Kaname の操作の一部が使えなくなりました。プランを変えると使えます");
    expect(item.href).toBe("/billing");
  });
});
