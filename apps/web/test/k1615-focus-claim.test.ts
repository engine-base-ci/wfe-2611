// K-1615「本文の部品が遅れて出てきた時に、人が打っている欄から焦点を奪わない」の単体の試験（node）。
//   起きていたこと：書いている画面を開くと「本文に焦点」を置くが、本文の部品は遅れて読まれる。出てくるまでの間に人が題名へ焦点を置いて
//   打ち始めると、出てきた時に焦点が本文へ移り、続きの字が本文に入った（K683-UI-026 がときどき赤：題名が元の 5 字のまま）。
//   直し：焦点を移す前に、今の焦点の在りかを見る（lib/focus-claim.ts）。
//   行 ID は 11_tickets/K-1615.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { isTypingTarget, mayTakeFocus, type FocusHolder } from "../lib/focus-claim";

const EDIT = 'article[aria-label="ページを書いている"]';
/** 入れ物 inside の中に在る要素（closest がその選び方にだけ当たる） */
const el = (tagName: string, o: { editable?: boolean; inside?: string } = {}): FocusHolder => ({
  tagName,
  isContentEditable: o.editable === true,
  closest: (sel: string) => (o.inside === sel ? {} : null),
});

describe("K-1615 人が字を打つ所に焦点が在るか（isTypingTarget）", () => {
  it("K1615-UN-001 input・textarea・select・書ける本文（contenteditable）は打つ所（タグ名は大文字・小文字を問わない）", () => {
    expect(isTypingTarget(el("INPUT"))).toBe(true);
    expect(isTypingTarget(el("TEXTAREA"))).toBe(true);
    expect(isTypingTarget(el("SELECT"))).toBe(true);
    expect(isTypingTarget(el("input"))).toBe(true);
    expect(isTypingTarget(el("DIV", { editable: true }))).toBe(true);
  });

  it("K1615-UN-002 body・ボタン・リンク・ただの箱・焦点無し（null・undefined）は打つ所ではない", () => {
    expect(isTypingTarget(el("BODY"))).toBe(false);
    expect(isTypingTarget(el("BUTTON"))).toBe(false);
    expect(isTypingTarget(el("A"))).toBe(false);
    expect(isTypingTarget(el("DIV"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
  });

  it("K1615-UN-003 isContentEditable・closest を持たない値（タグ名だけ）でも落ちない", () => {
    expect(isTypingTarget({ tagName: "DIV" })).toBe(false);
    expect(mayTakeFocus({ tagName: "DIV" }, EDIT)).toBe(true);
  });
});

describe("K-1615 遅れて出てきた部品へ焦点を移してよいか（mayTakeFocus）", () => {
  it("K1615-UN-004 焦点がどこにも無い（null・body）：移してよい（「直す」を押した直後・Enter で開いた直後）", () => {
    expect(mayTakeFocus(null)).toBe(true);
    expect(mayTakeFocus(el("BODY"))).toBe(true);
    expect(mayTakeFocus(el("BODY"), EDIT)).toBe(true);
  });

  it("K1615-UN-005 人が題名・説明の欄（input）に焦点を置いている：移さない（入れ物の指定が有っても無くても）", () => {
    expect(mayTakeFocus(el("INPUT", { inside: EDIT }), EDIT)).toBe(false);
    expect(mayTakeFocus(el("INPUT", { inside: EDIT }))).toBe(false);
    expect(mayTakeFocus(el("TEXTAREA"))).toBe(false);
    expect(mayTakeFocus(el("DIV", { editable: true }))).toBe(false);
  });

  it("K1615-UN-006 入れ物の外のボタン・リンクに焦点（木の行・押したボタンのまま）：移してよい", () => {
    expect(mayTakeFocus(el("BUTTON"), EDIT)).toBe(true);
    expect(mayTakeFocus(el("A"), EDIT)).toBe(true);
    expect(mayTakeFocus(el("BUTTON"))).toBe(true);
  });

  it("K1615-UN-007 入れ物を渡したとき、その中のボタン（Tab で「やめる」へ進んだ）に焦点：移さない。入れ物を渡さなければ移してよい", () => {
    expect(mayTakeFocus(el("BUTTON", { inside: EDIT }), EDIT)).toBe(false);
    expect(mayTakeFocus(el("BUTTON", { inside: EDIT }))).toBe(true);
  });

  it("K1615-UN-008 別の入れ物の中のボタンは、渡した入れ物の中ではない：移してよい", () => {
    expect(mayTakeFocus(el("BUTTON", { inside: "aside" }), EDIT)).toBe(true);
  });
});
