// 読み込み中の置かれ方を実際の画面で測る道具（K-1576）。k1576-loading-placement.spec.ts が全部の道で使う。
//   測るのは目に見える棒（棒の箱 .k-skel-box・箱の無い形は棒そのもの）の外接の四角。包みの div ではなく、人が見る物の位置を見る。
//   ・上との間（above）：棒の上の端から、すぐ上にある物（上の帯・見出し・タブ・道具の帯・枠線のある祖先の内側の上の端）までの間
//   ・左右の間（left・right）：棒の端から、すぐ横にある物（本文の端・枠線のある祖先の内側・横の欄）までの間
//   ・置かれた所の幅（slack）：読み込み中の包み（余白こみ）と親の内側の幅の差。0 なら幅いっぱい
import type { Page } from "@playwright/test";

export interface LoadingBox {
  shape: string;
  inset: boolean;
  above: number;
  left: number;
  right: number;
  slack: number;
  width: number;
  parent: string;
}
export interface LoadingMeasure {
  bodies: LoadingBox[];
  /** 読み込み中の包みの外にある棒の箱（共通の部品を通さずに書いた棒） */
  strayBoxes: number;
  /** 本文の中の積み石（外枠の中の頁では使わない） */
  brand: number;
  /** 本文の中に、目に見える字も棒も無い */
  blank: boolean;
  /** 測ったときの道（外枠の本文 #k-main が無いときは main が false） */
  main: boolean;
  url: string;
  h1: string;
}

export const LOADING_BODY = '#k-main .k-page-loading-body[aria-busy="true"]';

export function measureLoading(page: Page): Promise<LoadingMeasure> {
  return page.evaluate(() => {
    const main = document.querySelector("#k-main");
    const url = `${location.pathname}${location.search}`;
    if (!main) return { bodies: [], strayBoxes: 0, brand: 0, blank: true, h1: "", main: false, url };
    const vis = (e: Element) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : ""}`;
    const px = (v: string) => Number.parseFloat(v) || 0;
    const everything = [...main.querySelectorAll("*")].filter(vis);
    const bodies = [...main.querySelectorAll('.k-page-loading-body[aria-busy="true"]')].filter(vis);
    const out = bodies.map((body) => {
      const boxes = [...body.querySelectorAll(".k-skel-box")].filter(vis);
      const marks = boxes.length ? boxes : [...body.querySelectorAll(".k-skel-bar")].filter(vis);
      const rs = marks.map((m) => m.getBoundingClientRect());
      const ink = {
        top: Math.min(...rs.map((r) => r.top)),
        bottom: Math.max(...rs.map((r) => r.bottom)),
        left: Math.min(...rs.map((r) => r.left)),
        right: Math.max(...rs.map((r) => r.right)),
      };
      // 祖先の内側の端（本文そのものと、枠線のある祖先）
      const tops: number[] = [];
      const lefts: number[] = [];
      const rights: number[] = [];
      for (let a: Element | null = body.parentElement; a; a = a.parentElement) {
        const r = a.getBoundingClientRect();
        const s = getComputedStyle(a);
        if (a === main || px(s.borderTopWidth) > 0) tops.push(r.top + px(s.borderTopWidth));
        if (a === main || px(s.borderLeftWidth) > 0) lefts.push(r.left + px(s.borderLeftWidth));
        if (a === main || px(s.borderRightWidth) > 0) rights.push(r.right - px(s.borderRightWidth));
        if (a === main) break;
      }
      // 祖先でも子孫でもない、目に見える物のうち、すぐ上・すぐ左・すぐ右にある物
      for (const e of everything) {
        if (e.contains(body) || body.contains(e)) continue;
        const r = e.getBoundingClientRect();
        const overX = r.left < ink.right - 0.5 && r.right > ink.left + 0.5;
        const overY = r.top < ink.bottom - 0.5 && r.bottom > ink.top + 0.5;
        if (overX && r.bottom <= ink.top + 0.5) tops.push(r.bottom);
        if (overY && r.right <= ink.left + 0.5) lefts.push(r.right);
        if (overY && r.left >= ink.right - 0.5) rights.push(r.left);
      }
      const parent = body.parentElement!;
      const pr = parent.getBoundingClientRect();
      const ps = getComputedStyle(parent);
      const bs = getComputedStyle(body);
      const br = body.getBoundingClientRect();
      const inner =
        pr.width - px(ps.paddingLeft) - px(ps.paddingRight) - px(ps.borderLeftWidth) - px(ps.borderRightWidth);
      const outer = br.width + px(bs.marginLeft) + px(bs.marginRight);
      const round = (n: number) => Math.round(n * 10) / 10;
      return {
        shape: boxes.length ? `box×${boxes.length}` : "lines",
        inset: body.hasAttribute("data-inset"),
        above: round(ink.top - Math.max(...tops)),
        left: round(ink.left - Math.max(...lefts)),
        right: round(Math.min(...rights) - ink.right),
        slack: round(inner - outer),
        width: round(br.width),
        parent: name(parent),
      };
    });
    const strayBoxes = [...main.querySelectorAll(".k-skel-box")].filter(
      (b) => vis(b) && !bodies.some((x) => x.contains(b)),
    ).length;
    const text = (main.textContent ?? "").replace(/\s+/g, "");
    return {
      bodies: out,
      strayBoxes,
      brand: [...main.querySelectorAll(".k-brand-loading")].filter(vis).length,
      blank:
        bodies.length === 0 && text.length === 0 && [...main.querySelectorAll(".k-skel-bar")].filter(vis).length === 0,
      h1: (main.querySelector("h1")?.textContent ?? "").slice(0, 40),
      main: true,
      url,
    };
  });
}
