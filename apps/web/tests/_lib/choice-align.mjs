/* global document, getComputedStyle, NodeFilter -- measureChoiceAlign はブラウザの中で動く（page.evaluate に渡す） */
// 丸い選択・四角い選択（radio・checkbox・switch）の印と、つながる字の 1 行目の、縦の真ん中のずれを測る（K-642）。
//   測る関数はここ 1 か所だけ。画面の試験（apps/web/tests/k/k642-choice.spec.ts）も、切る段の下絵の頁の作り手（各段の mock-shots など）も、
//   ここから import して同じ数を出す（作り手は Node の ESM からそのまま読める・依存なし）。
//   使い方：
//     import { choiceAlignOf, choiceAlignLines, CHOICE_ALIGN_LIMIT_PX } from ".../apps/web/tests/_lib/choice-align.mjs";
//     const r = await choiceAlignOf(page);          // Playwright の page。字体が読み終わってから測る
//     r.bad.length === 0 なら、どの印も字の 1 行目の真ん中から 1px 以内
//     choiceAlignLines(r) で人が読む行（頁の注・報告に載せる）
//   測り方（ブラウザの中で動く・外の変数を使わない）：
//     ・印：見えている input[type=checkbox|radio] と [role=checkbox|radio|switch]。見えない物（幅か高さが 1px 以下・display:none・visibility:hidden・
//       自分か先祖の不透明度が 0）は数えない（視覚から隠した印の上に札を描く形など）
//     ・字：印を包む label（無ければ input.labels・aria-labelledby の先）の中の、印の外の最初の見えている字。
//       その字の範囲（Range）の最初の行の箱の縦の真ん中を「1 行目の真ん中」とする（字が 2 行以上でも 1 行目だけ）
//     ・ずれ＝印の箱の縦の真ん中 − 1 行目の真ん中（下が正）。|ずれ| が上限（既定 1px）を超えたら bad
//     ・字の無い印（表の行の頭の印など・aria-label だけ）は bare に数え、ずれは測らない
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）

/** 印と字の 1 行目の縦の真ん中のずれの上限（px）。超えたら赤 */
export const CHOICE_ALIGN_LIMIT_PX = 1;

/**
 * ブラウザの中で測る（page.evaluate に渡す・自分の中で全部を完結させる）。
 * @param {number} limit 上限（px）
 */
export function measureChoiceAlign(limit) {
  const SEL = 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]';
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  const hostOf = (el) => {
    const byWrap = el.closest("label");
    if (byWrap) return byWrap;
    if (el.labels && el.labels.length) return el.labels[0];
    const ids = (el.getAttribute("aria-labelledby") || "").trim().split(/\s+/).filter(Boolean);
    for (const id of ids) {
      const t = document.getElementById(id);
      if (t) return t;
    }
    return null;
  };
  const firstLine = (host, el) => {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent || !n.textContent.trim()) continue;
      if (el.contains(n)) continue;
      const parent = n.parentElement;
      if (!parent || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
      if (!rects.length) continue;
      // lines：この字の行の数（同じ高さの箱は 1 行）。blockMid：この字の全部の行の縦の真ん中（2 行以上の確かめに使う）
      const tops = rects.map((x) => x.top);
      const bottoms = rects.map((x) => x.bottom);
      return {
        rect: rects[0],
        text: n.textContent.trim().slice(0, 40),
        lines: new Set(tops.map((t) => Math.round(t))).size,
        blockMid: (Math.min(...tops) + Math.max(...bottoms)) / 2,
      };
    }
    return null;
  };
  const label = (el, text) => {
    const kind = el.getAttribute("type") || el.getAttribute("role") || el.tagName.toLowerCase();
    const name = el.getAttribute("name");
    const value = el.getAttribute("value");
    return `${kind}${name ? `[name=${name}]` : ""}${value ? `[value=${value}]` : ""}「${text}」`;
  };
  const rows = [];
  let hidden = 0;
  const bare = [];
  const seen = new Set();
  for (const el of document.querySelectorAll(SEL)) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (!shown(el)) {
      hidden += 1;
      continue;
    }
    const host = hostOf(el);
    const line = host ? firstLine(host, el) : null;
    if (!line) {
      bare.push(label(el, el.getAttribute("aria-label") || ""));
      continue;
    }
    const box = el.getBoundingClientRect();
    const boxMid = box.top + box.height / 2;
    const textMid = line.rect.top + line.rect.height / 2;
    const diff = Math.round((boxMid - textMid) * 100) / 100;
    rows.push({ where: label(el, line.text), diff, boxMid, textMid, lines: line.lines, blockMid: line.blockMid });
  }
  const bad = rows.filter((r) => Math.abs(r.diff) > limit);
  return { limit, measured: rows.length, hidden, bare, rows, bad };
}

/**
 * Playwright の page で測る（字体が読み終わってから）。
 * @param {import("@playwright/test").Page} page
 * @param {number} [limit]
 */
export async function choiceAlignOf(page, limit = CHOICE_ALIGN_LIMIT_PX) {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(measureChoiceAlign, limit);
}

/**
 * 人が読む行（頁の注・試験の失敗の文に載せる）。
 * @param {{limit:number, measured:number, hidden:number, bare:string[], bad:{where:string, diff:number}[]}} r
 * @param {string} [where] 測った所（道や状態の名前）
 */
export function choiceAlignLines(r, where = "") {
  const head = `${where ? `${where}：` : ""}選択の印 ${r.measured} 個を測った（字の無い印 ${r.bare.length}・見えない印 ${r.hidden}）・ずれ ${r.limit}px 超え ${r.bad.length} 個`;
  return [
    head,
    ...r.bad.map(
      (b) => `  ${b.where}：印が字の 1 行目の真ん中から ${b.diff > 0 ? "下へ" : "上へ"} ${Math.abs(b.diff)}px`,
    ),
  ];
}
