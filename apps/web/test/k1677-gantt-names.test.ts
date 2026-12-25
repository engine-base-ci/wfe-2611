// K-1677「ガントの棒に、親・子・孫ともチケットの名前を出す・左の表の担当を丸いアイコンつきにする」の単体の試験（ブラウザなし）。
//   行 ID（K1677-UN-…）は 11_tickets/K-1677.md の行の表と 1 対 1。
//   名前の置き場（features/F7/gantt/gantt-label.ts）は純な計算。棒（gantt-bar.tsx）と担当（owner-cell.tsx）は本物の部品を字の幅の作り物で描く
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// 棒の字を作る toTasks（gantt-chart.tsx）が読み込む部品は使わないので空の物に差し替える
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/k", () => ({}));

import { personTone } from "@/components/k/tone";
import { GanttBar } from "@/features/F7/gantt/gantt-bar";
import { toTasks, type GanttRow } from "@/features/F7/gantt/gantt-chart";
import { cachedMeasure, cutText, placeLabel, type LabelMetrics, type LabelSpot } from "@/features/F7/gantt/gantt-label";
import { LabelKitContext } from "@/features/F7/gantt/label-kit";
import { OwnerCell } from "@/features/F7/gantt/owner-cell";

// 字は 1 つ 10・余白 8・棒と字の間 8・矢印 16
const M: LabelMetrics = { pad: 8, gap: 8, mark: 16 };
const TEN = (t: string) => Array.from(t).length * 10;
const at = (o: Partial<LabelSpot>): LabelSpot => ({ x: 100, w: 200, clip: "", chart: 1000, ...o });

describe("棒の字（toTasks の label）", () => {
  it("K1677-UN-001 親も子も、棒の字（label）と左の表の件名（text）は同じ「番号 題名」。題名の頭に【親】と書いてあっても外さない", () => {
    const at = new Date(2026, 10, 2);
    const row = (id: string, kind: GanttRow["kind"], title: string): GanttRow => ({
      id,
      kind,
      title,
      owner: "",
      stage: "",
      color: "gray",
      start: at,
      end: at,
    });
    const titles = ["EG-100 新料金プランの公開", "EG-101 【親】と書いた題名", "EG-113 比較表のデザインを作る"];
    const tasks = toTasks([
      row("a", "parent", titles[0]!),
      row("b", "parent", titles[1]!),
      row("c", "task", titles[2]!),
    ]);
    expect(tasks.map((t) => t.text)).toEqual(titles);
    expect(tasks.map((t) => (t as Record<string, unknown>)["label"])).toEqual(titles);
  });
});

describe("名前の置き場（placeLabel）", () => {
  it("K1677-UN-002 全部入る棒は中・入らない棒は右横。境目は 棒の幅 − 左右の余白 − 棒の線", () => {
    // 200 − 8×2 − 4＝180
    expect(placeLabel(at({}), 180, M)).toMatchObject({ side: "in", cut: false });
    expect(placeLabel(at({}), 181, M)).toMatchObject({ side: "end", cut: false });
  });
  it("K1677-UN-003 右横が期間の右の端で切れる棒は左横。どこにも全部は入らなければ一番広い所で、切る印（cut）と使える幅", () => {
    // 右の空き 1000−900−8＝92・左の空き 800−8＝792
    expect(placeLabel(at({ x: 800, w: 100 }), 93, M)).toMatchObject({ side: "start", cut: false });
    expect(placeLabel(at({ x: 800, w: 100 }), 92, M)).toMatchObject({ side: "end", cut: false });
    expect(placeLabel(at({ x: 800, w: 100 }), 900, M)).toEqual({ side: "start", room: 792, cut: true });
    expect(placeLabel(at({ x: 10, w: 900 }), 2000, M)).toEqual({ side: "in", room: 880, cut: true });
  });
  it("K1677-UN-004 切った端（矢印）の側には出さない。帯が内側へ伸びる短い棒でも、入らなければ反対の横", () => {
    expect(placeLabel(at({ x: 968, w: 32, clip: "end" }), 100, M)).toMatchObject({ side: "start", cut: false });
    expect(placeLabel(at({ x: 0, w: 32, clip: "start" }), 100, M)).toMatchObject({ side: "end", cut: false });
    // 両端で切った棒は中だけ（1000 − 矢印 2 つ 32 − 余白 16 − 線 4＝948）
    expect(placeLabel(at({ x: 0, w: 1000, clip: "both" }), 2000, M)).toEqual({ side: "in", room: 948, cut: true });
  });
});

describe("棒の中に「…」で切って出す（placeLabel の minIn・K-1903）", () => {
  const WITH: LabelMetrics = { ...M, minIn: 80 };
  it("K1903-UN-018 全部は入らなくても、棒の中に頭が読める幅（minIn）があれば、横が空いていても棒の中に切って出す。それより狭い棒は前のとおり横に全部。minIn を渡さなければ前のまま", () => {
    // 棒の中の幅：200 − 8×2 − 4＝180。字 300 は入らないが 180 ≥ 80 なので中に切る（右横には 692 空いている）
    expect(placeLabel(at({}), 300, WITH)).toEqual({ side: "in", room: 180, cut: true });
    // 全部入る棒は切らない
    expect(placeLabel(at({}), 180, WITH)).toEqual({ side: "in", room: 180, cut: false });
    // 棒の中の幅が 80 ちょうど（100 − 20）は中・79 は横
    expect(placeLabel(at({ w: 100 }), 300, WITH)).toEqual({ side: "in", room: 80, cut: true });
    expect(placeLabel(at({ w: 99 }), 300, WITH)).toMatchObject({ side: "end", cut: false });
    // minIn なし：前のまま右横に全部
    expect(placeLabel(at({}), 300, M)).toMatchObject({ side: "end", cut: false });
  });
});

describe("字の幅（cachedMeasure・cutText）", () => {
  it("K1677-UN-005 同じ字は 1 回だけ測る：2,000 本を 3 回描き直しても測るのは 2,000 回", () => {
    let n = 0;
    const measure = cachedMeasure((t) => {
      n += 1;
      return TEN(t);
    });
    for (let k = 0; k < 3; k++) for (let i = 0; i < 2000; i++) expect(measure(`EG-${i} 題`)).toBe(TEN(`EG-${i} 題`));
    expect(n).toBe(2000);
  });
  it("K1677-UN-006 切る字は使える幅に収まる一番長い頭＋「…」。入るならそのまま", () => {
    expect(cutText("EG-1 とても長い題名", 80, TEN)).toBe("EG-1 とて…");
    expect(cutText("EG-1", 80, TEN)).toBe("EG-1");
    expect(cutText("EG-1", 0, TEN)).toBe("…");
  });
});

const api = { getState: () => ({ _scales: { width: 1000 } }) };
/** 棒 1 本を、字の幅の作り物で描いた字 */
const barHtml = (data: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(
      LabelKitContext.Provider,
      { value: { ...M, measure: TEN } },
      createElement(GanttBar, { data: { id: 1, $x: 100, $w: 300, ...data }, api } as never),
    ),
  );
const count = (html: string, text: string) => html.split(text).length - 1;

describe("棒（GanttBar）", () => {
  it("K1677-UN-007 親も子も名前は 1 回だけ：長い棒は棒の中（data-side=in）・短い棒は棒の外（data-side=end）で、棒の中には出さない", () => {
    const label = "EG-100 公開";
    const wide = barHtml({ type: "summary", label });
    expect(count(wide, label)).toBe(1);
    expect(wide).toMatch(/data-kind="parent"[^>]*><span[^>]*data-side="in"[^>]*>EG-100 公開/);
    const short = barHtml({ type: "task", label, $w: 32, stage: "作業中", colorKey: "indigo", late: true });
    expect(count(short, label)).toBe(1);
    expect(short).toMatch(
      /data-late="true"[^>]*>.*aria-label="期限切れ".*<\/span><\/div><span[^>]*data-side="end"[^>]*>EG-100 公開/,
    );
  });
  it("K1677-UN-008 title のある棒（絞り込みの外の親・切った名前）は、見える字を読み上げから外す（aria-hidden）。切った名前は title に全部", () => {
    const ctx = barHtml({ type: "summary", ctx: true, clip: "end", label: "EG-201 公開" });
    expect(ctx).toContain("絞り込みの外の親：EG-201 公開");
    expect(ctx).toMatch(/<span[^>]*data-side="in"[^>]*aria-hidden="true"[^>]*>EG-201 公開/);
    const long = `EG-300 ${"長".repeat(200)}`;
    const cut = barHtml({ type: "task", label: long, stage: "", colorKey: "" });
    expect(cut).toContain(`title="${long}"`);
    expect(cut).toMatch(/<span[^>]*aria-hidden="true"[^>]*>EG-300 長+…<\/span>/);
    // 切らない普通の棒は title を持たず、字をそのまま読み上げる
    const plain = barHtml({ type: "task", label: "EG-1 短", stage: "", colorKey: "" });
    expect(plain).not.toMatch(/title=|aria-hidden/);
  });
});

describe("左の表の担当（OwnerCell）", () => {
  const cell = (row: Record<string, unknown>) => renderToStaticMarkup(createElement(OwnerCell, { row }));
  it("K1677-UN-009 丸いアイコン（頭文字・色は担当の id で決まる・読み上げない）＋名前。名前は色のタグに入れない。担当が無い行は空", () => {
    const html = cell({ owner: "佐藤 花", ownerId: "u-2" });
    expect(html).toMatch(
      new RegExp(
        `class="k-person-avatar"[^>]*data-f7-tone="${personTone("u-2")}"[^>]*aria-hidden="true"[^>]*>佐</span>`,
      ),
    );
    expect(html).toContain('<span class="k-face-text">佐藤 花</span>');
    expect(html).not.toMatch(/k-chip|k-person-tag/);
    expect(cell({ owner: "", ownerId: "" })).toBe("");
  });
});
