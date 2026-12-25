// 読み込み中の置かれ方を実際の画面で測る道具（K-1576）。k1576-loading-placement.spec.ts が全部の道で使う。
//   箱・窓・小窓の中（K-1630）は k1630-loading-boxes.spec.ts・k1630-loading-more.spec.ts が同じ道具で測る（囲い root を渡す・枠の重なり measureFrames・左右の端 inkEdges・contentEdges）。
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

/** root：測る囲い（既定は外枠の本文 #k-main）。窓のように本文の外（body の下）に出る物は、その根の的を渡す（K-1630） */
export function measureLoading(page: Page, root = "#k-main"): Promise<LoadingMeasure> {
  return page.evaluate((rootSel) => {
    const main = document.querySelector(rootSel);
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
  }, root);
}

/** 読み込み中の表示 1 つの、枠の重なり（K-1630）。framed：中の棒の箱が枠線を持つ・holders：枠線で囲う祖先（置く側の箱）の名前 */
export interface LoadingFrames {
  framed: boolean;
  holders: string[];
}

/** 囲い root の中の読み込み中の表示ごとに、棒の箱の枠線と、置く側の箱（左右とも枠線のある祖先・root まで）の枠線を読む。
 *  枠が二重＝ framed が真で holders が 1 つ以上（箱の中に箱） */
export function measureFrames(page: Page, root = "#k-main"): Promise<LoadingFrames[]> {
  return page.evaluate((rootSel) => {
    const main = document.querySelector(rootSel);
    if (!main) return [];
    const vis = (e: Element) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}${typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : ""}`;
    const px = (v: string) => Number.parseFloat(v) || 0;
    const lined = (e: Element) => {
      const s = getComputedStyle(e);
      return px(s.borderLeftWidth) > 0 && px(s.borderRightWidth) > 0 && s.borderLeftStyle !== "none";
    };
    return [...main.querySelectorAll('.k-page-loading-body[aria-busy="true"]')].filter(vis).map((body) => {
      const holders: string[] = [];
      for (let a: Element | null = body.parentElement; a; a = a.parentElement) {
        if (lined(a)) holders.push(name(a));
        if (a === main) break;
      }
      return { framed: [...body.querySelectorAll(".k-skel-box")].filter(vis).some(lined), holders };
    });
  }, root);
}

/** 左右の端（画面の座標・px） */
export interface Edges {
  left: number;
  right: number;
}

/** 囲い root の中の 1 つ目の読み込み中の表示の、目に見える棒（棒の箱・箱の無い形は棒そのもの）の左右の端（K-1630）。出ていなければ null */
export function inkEdges(page: Page, root = "#k-main"): Promise<Edges | null> {
  return page.evaluate((rootSel) => {
    const vis = (e: Element) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const body = [
      ...(document.querySelector(rootSel)?.querySelectorAll('.k-page-loading-body[aria-busy="true"]') ?? []),
    ]
      .filter(vis)
      .at(0);
    if (!body) return null;
    const boxes = [...body.querySelectorAll(".k-skel-box")].filter(vis);
    const marks = boxes.length ? boxes : [...body.querySelectorAll(".k-skel-bar")].filter(vis);
    if (marks.length === 0) return null;
    const rs = marks.map((m) => m.getBoundingClientRect());
    const round = (n: number) => Math.round(n * 10) / 10;
    return { left: round(Math.min(...rs.map((r) => r.left))), right: round(Math.max(...rs.map((r) => r.right))) };
  }, root);
}

/** 的 sel（1 つ目の見えている物）の中身の箱（枠線と余白の内側）の左右の端（K-1630）。読み終えた中身が並ぶ列の端。無ければ null */
export function contentEdges(page: Page, sel: string): Promise<Edges | null> {
  return page.evaluate((target) => {
    const el = [...document.querySelectorAll(target)]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .at(0);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const px = (v: string) => Number.parseFloat(v) || 0;
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      left: round(r.left + px(s.borderLeftWidth) + px(s.paddingLeft)),
      right: round(r.right - px(s.borderRightWidth) - px(s.paddingRight)),
    };
  }, sel);
}
