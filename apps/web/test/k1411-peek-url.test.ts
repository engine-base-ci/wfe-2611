// K-1411 の単体の試験：チケットの 3 段の窓の URL の決め（features/F4/ticket-peek/peek-url.ts・純粋な関数・repo のファイルを読まない）。
//   ① 右の窓は今の問い合わせに open=<番号>、② 中央の窓は peek=center を足す。閉じるときは open と peek だけを外し、ほかの問い合わせ（見え方・グループ・絞り・並び）は残す。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, test } from "vitest";
import { centerUrl, closedUrl, openUrl, placeOf } from "../features/F4/ticket-peek/peek-url";

const BASE = "/tickets?view=all&scope=22222222-0000-4000-8000-000000000001&stage_id=st1&sort=-due_on";

describe("K-1411 窓の URL", () => {
  test("K1411-UN-001 開く：open=<番号> を足し、ほかの問い合わせは字も並びもそのまま。前に peek=center があれば外す（① から始める）。番号を替えて開き直すと open だけが替わる", () => {
    expect(openUrl(BASE, "EG-101")).toBe(`${BASE}&open=EG-101`);
    expect(openUrl("/tickets", "EG-101")).toBe("/tickets?open=EG-101");
    expect(openUrl(`${BASE}&open=EG-101&peek=center`, "EG-102")).toBe(`${BASE}&open=EG-102`);
    expect(openUrl("/tickets?view=calendar", "JD-7")).toBe("/tickets?view=calendar&open=JD-7");
  });

  test("K1411-UN-002 中央へ：open がある URL に peek=center を足す（2 回足しても 1 つ）。open が無い URL は変えない", () => {
    expect(centerUrl(`${BASE}&open=EG-101`)).toBe(`${BASE}&open=EG-101&peek=center`);
    expect(centerUrl(`${BASE}&open=EG-101&peek=center`)).toBe(`${BASE}&open=EG-101&peek=center`);
    expect(centerUrl(BASE)).toBe(BASE);
  });

  test("K1411-UN-003 閉じる：open と peek だけを外す。ほかの問い合わせは残り、何も残らなければ ? も付けない", () => {
    expect(closedUrl(`${BASE}&open=EG-101&peek=center`)).toBe(BASE);
    expect(closedUrl(`/tickets?open=EG-101`)).toBe("/tickets");
    expect(closedUrl(`/tickets?open=EG-101&view=gantt`)).toBe("/tickets?view=gantt");
    expect(closedUrl(BASE)).toBe(BASE);
  });

  test("K1411-UN-004 置き場の読み：open が無ければ null・peek=center なら center・それ以外（無い・知らない値・空）は side。open が空の字なら null", () => {
    expect(placeOf(new URLSearchParams("view=all"))).toBeNull();
    expect(placeOf(new URLSearchParams("open=EG-1"))).toBe("side");
    expect(placeOf(new URLSearchParams("open=EG-1&peek=center"))).toBe("center");
    expect(placeOf(new URLSearchParams("open=EG-1&peek=full"))).toBe("side");
    expect(placeOf(new URLSearchParams("open=EG-1&peek="))).toBe("side");
    expect(placeOf(new URLSearchParams("open=&peek=center"))).toBeNull();
    expect(placeOf(new URLSearchParams("peek=center"))).toBeNull();
  });
});
