// K-1570「自分で書いた種別のひな形も薄い字＋注」（v1.0.6.1・改修・answer=836ed89fd277）の単体試験。
//   管理者が設定の画面（/workspace/ticket-settings?tab=kinds）で書いたひな形は、DB に attrs.ghost の無い節で残る。
//   作る面の本文に入れる時（apps/web/features/F4/create-ticket/create-body.ts の initialBody・bodyOnKindChange）に、根の段落・見出しを全部薄い節（attrs.ghost が true）にする。
//   製品のひな形（初めから全部 ghost）と同じ見せ方・同じ送り方（何も書き換えずに送ると本文は空）になる。
//   行 ID は 11_tickets/K-1570.md の行の表（K1570-UT-001〜014）。実装はまだ無いので読み込みは試験の中（動的 import）で行う。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";

const BODY = "../features/F4/create-ticket/create-body";

type Json = Record<string, unknown>;
type Doc = { type: "doc"; content: Json[] };
interface BodyState {
  doc: Doc;
  edited: boolean;
  dismissed: boolean;
}
interface Kind {
  body_template?: Doc | null;
}
type BodyLib = {
  ghostTemplate: (d: Doc | null | undefined) => Doc;
  stripGhost: (d: Doc) => Doc;
  initialBody: (k: Kind | undefined) => BodyState;
  onBodyEdit: (s: BodyState, d: Doc) => BodyState;
  dismissTemplate: (s: BodyState) => BodyState;
  bodyOnKindChange: (s: BodyState, next: Kind | undefined) => BodyState;
  hasGhost: (d: Doc) => boolean;
  toCreateBody: (s: BodyState) => { doc: Doc };
};
const body = async (): Promise<BodyLib> => (await import(/* @vite-ignore */ BODY)) as BodyLib;

const txt = (text: string, marks?: Json[]): Json => (marks ? { type: "text", text, marks } : { type: "text", text });
const p = (text: string): Json => ({ type: "paragraph", content: [txt(text)] });
const gp = (text: string): Json => ({ type: "paragraph", attrs: { ghost: true }, content: [txt(text)] });
const h = (text: string, level = 2): Json => ({ type: "heading", attrs: { level }, content: [txt(text)] });
const gh = (text: string, level = 2): Json => ({
  type: "heading",
  attrs: { level, ghost: true },
  content: [txt(text)],
});
const doc = (...content: Json[]): Doc => ({ type: "doc", content });
const EMPTY: Doc = doc();
const li = (text: string): Json => ({ type: "listItem", content: [p(text)] });
const bullet = (...items: string[]): Json => ({ type: "bulletList", content: items.map(li) });

// 製品のひな形（migrations 20261122090100_ticket_body.sql の形・全部 ghost）
const PRODUCT = doc(
  gh("目的"),
  gp("このチケットで何を実現したいかを書きます"),
  gh("完了の条件"),
  gp("どうなれば終わりかを書きます"),
);
// 管理者が設定の画面で書いたひな形（staging K716-STG-03 と同じ字・ghost の無い段落 1 つ）
const MINE = doc(p("宛先と金額を書きます。"));
const MINE_GHOST = doc(gp("宛先と金額を書きます。"));
const TASK: Kind = { body_template: PRODUCT };
const QUOTE: Kind = { body_template: MINE };
const PLAIN: Kind = { body_template: null };

describe("自分で書いたひな形も薄い節で入る（K-1570・answer=836ed89fd277）", () => {
  it("K1570-UT-001 自分で書いたひな形（ghost の無い段落 1 つ）を選んで開く：本文はその段落が attrs.ghost true の薄い節で入り、注を出す条件（hasGhost）が true", async () => {
    const { initialBody, hasGhost } = await body();
    const s = initialBody(QUOTE);
    expect(s).toEqual({ doc: MINE_GHOST, edited: false, dismissed: false });
    expect(hasGhost(s.doc), "注「種別「…」のひな形が入っています」を出す").toBe(true);
  });

  it("K1570-UT-002 見出しと段落の attrs：見出しの level・textAlign、段落の textAlign はそのままで ghost true が足される。字の印（太字・リンク）と字はそのまま", async () => {
    const { ghostTemplate } = await body();
    const bold = [{ type: "bold" }];
    const link = [{ type: "link", attrs: { href: "https://example.com/a" } }];
    const tpl = doc(
      { type: "heading", attrs: { level: 3, textAlign: "center" }, content: [txt("宛先")] },
      { type: "paragraph", attrs: { textAlign: "right" }, content: [txt("金額は", bold), txt("税込", link)] },
      { type: "heading", attrs: { level: 4 }, content: [txt("期日")] },
    );
    expect(ghostTemplate(tpl)).toEqual(
      doc(
        { type: "heading", attrs: { level: 3, textAlign: "center", ghost: true }, content: [txt("宛先")] },
        {
          type: "paragraph",
          attrs: { textAlign: "right", ghost: true },
          content: [txt("金額は", bold), txt("税込", link)],
        },
        { type: "heading", attrs: { level: 4, ghost: true }, content: [txt("期日")] },
      ),
    );
  });

  it("K1570-UT-003 製品のひな形（全部 ghost）：今までと同じ木で入る（K-442 の動きは替わらない）", async () => {
    const { initialBody, ghostTemplate } = await body();
    expect(initialBody(TASK)).toEqual({ doc: PRODUCT, edited: false, dismissed: false });
    expect(ghostTemplate(PRODUCT)).toEqual(PRODUCT);
  });

  it("K1570-UT-004 製品のひな形を設定の画面で一部書き換えて保存した物（ghost の節とふつうの節が混ざる）：根の段落・見出しは全部薄い節で入る", async () => {
    const { initialBody } = await body();
    const edited = doc(gh("目的"), p("見積の宛先を決める"), h("完了の条件"), gp("どうなれば終わりかを書きます"));
    expect(initialBody({ body_template: edited }).doc).toEqual(
      doc(gh("目的"), gp("見積の宛先を決める"), gh("完了の条件"), gp("どうなれば終わりかを書きます")),
    );
  });

  it("K1570-UT-005 段落・見出しでない根の節（箇条書き・番号・チェック・引用・コード・線）：attrs を足さずそのまま入る（中の段落も ghost にしない）。それだけのひな形は注を出さない", async () => {
    const { ghostTemplate, hasGhost, initialBody } = await body();
    const others: Json[] = [
      bullet("宛先", "金額"),
      { type: "orderedList", attrs: { start: 1 }, content: [li("見積を作る")] },
      { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p("送る")] }] },
      { type: "blockquote", content: [p("先方の言葉")] },
      { type: "codeBlock", content: [txt("SK-11")] },
      { type: "horizontalRule" },
    ];
    const tpl = doc(p("前置き"), ...others);
    expect(ghostTemplate(tpl)).toEqual(doc(gp("前置き"), ...others));
    const listOnly = initialBody({ body_template: doc(bullet("宛先", "金額")) });
    expect(listOnly.doc).toEqual(doc(bullet("宛先", "金額")));
    expect(hasGhost(listOnly.doc), "薄い節が無いので注を出さない").toBe(false);
  });

  it("K1570-UT-006 何も書き換えずに作る：自分で書いたひな形だけの本文は、作る口に空の木を送る（製品のひな形と同じ・薄い節は送らない）", async () => {
    const { initialBody, toCreateBody } = await body();
    expect(toCreateBody(initialBody(QUOTE))).toEqual({ doc: EMPTY });
    expect(toCreateBody(initialBody(TASK)), "製品のひな形も同じ").toEqual({ doc: EMPTY });
    expect(JSON.stringify(toCreateBody(initialBody(QUOTE)))).not.toContain("宛先と金額を書きます。");
  });

  it("K1570-UT-007 段落と箇条書きの混ざったひな形を何も書き換えずに作る：段落は落ち、箇条書きだけを送る", async () => {
    const { initialBody, toCreateBody } = await body();
    const tpl = doc(h("宛先"), bullet("会社名", "担当者"), p("金額を書きます"));
    expect(toCreateBody(initialBody({ body_template: tpl }))).toEqual({ doc: doc(bullet("会社名", "担当者")) });
  });

  it("K1570-UT-008 書き換える：薄い節に打つと部品がその節の ghost を外した木を返す（onBodyEdit）。書いた節はふつうの節として送り、残った薄い節は送らない。全部書き換えると注を出す条件が false", async () => {
    const { initialBody, onBodyEdit, hasGhost, toCreateBody } = await body();
    const two = initialBody({ body_template: doc(p("宛先を書きます"), p("金額を書きます")) });
    // 部品（doc-editor-live の typeIntoGhost）は打った節の字を打った字だけにして ghost を外す
    expect(two.doc).toEqual(doc(gp("宛先を書きます"), gp("金額を書きます")));
    const one = onBodyEdit(two, doc(p("鈴木商事 御中"), gp("金額を書きます")));
    expect(one.edited).toBe(true);
    expect(hasGhost(one.doc), "まだ薄い節が残る間は注を出す").toBe(true);
    expect(toCreateBody(one)).toEqual({ doc: doc(p("鈴木商事 御中")) });
    const all = onBodyEdit(one, doc(p("鈴木商事 御中"), p("120,000 円")));
    expect(hasGhost(all.doc), "全部書き換えたら注を出さない").toBe(false);
    expect(toCreateBody(all)).toEqual({ doc: doc(p("鈴木商事 御中"), p("120,000 円")) });
  });

  it("K1570-UT-009 種別を変える（触っていない）：製品のひな形 → 自分で書いたひな形は薄い節で入れ替わる。自分で書いたひな形 → ひな形なしは空。書いた後・消した後は今の本文のまま", async () => {
    const { initialBody, bodyOnKindChange, onBodyEdit, dismissTemplate } = await body();
    const first = initialBody(TASK);
    expect(bodyOnKindChange(first, QUOTE)).toEqual({ doc: MINE_GHOST, edited: false, dismissed: false });
    expect(bodyOnKindChange(initialBody(QUOTE), PLAIN).doc).toEqual(EMPTY);
    expect(bodyOnKindChange(initialBody(QUOTE), TASK).doc).toEqual(PRODUCT);
    const written = onBodyEdit(initialBody(QUOTE), doc(p("書いた")));
    expect(bodyOnKindChange(written, TASK)).toEqual(written);
    const gone = dismissTemplate(initialBody(TASK));
    expect(bodyOnKindChange(gone, QUOTE)).toEqual(gone);
  });

  it("K1570-UT-010 ひな形を消す：自分で書いたひな形の薄い節が全部消えて空の木（dismissed true）。箇条書きはふつうの節なので残る", async () => {
    const { initialBody, dismissTemplate, hasGhost } = await body();
    expect(dismissTemplate(initialBody(QUOTE))).toEqual({ doc: EMPTY, edited: false, dismissed: true });
    const mixed = dismissTemplate(initialBody({ body_template: doc(p("前置き"), bullet("宛先")) }));
    expect(mixed.doc).toEqual(doc(bullet("宛先")));
    expect(hasGhost(mixed.doc)).toBe(false);
  });

  it("K1570-UT-011 守り：渡したひな形（種別の口の答え）を書き換えない。凍らせた木でも投げない。呼ぶたびに新しい木で、答えの節は渡した節と別の物", async () => {
    const { ghostTemplate, initialBody } = await body();
    const tpl = doc(p("宛先と金額を書きます。"), h("期日"), bullet("会社名"));
    const before = JSON.stringify(tpl);
    const deepFreeze = (v: unknown): unknown => {
      if (v && typeof v === "object") {
        Object.values(v as object).forEach(deepFreeze);
        Object.freeze(v);
      }
      return v;
    };
    deepFreeze(tpl);
    const a = ghostTemplate(tpl);
    const b = ghostTemplate(tpl);
    expect(JSON.stringify(tpl), "渡した木は替わらない").toBe(before);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.content).not.toBe(tpl.content);
    expect(a.content[0]).not.toBe(tpl.content[0]);
    const s = initialBody({ body_template: tpl });
    expect(s.doc).not.toBe(tpl);
    expect(JSON.stringify(tpl)).toBe(before);
  });

  it("K1570-UT-012 ひな形が無い・空・形が違う（null・undefined・content の無い木・content が並びでない）：空の木で入り、投げず、注を出す条件が false", async () => {
    const { ghostTemplate, initialBody, hasGhost } = await body();
    for (const v of [null, undefined, EMPTY]) {
      expect(ghostTemplate(v as Doc | null | undefined)).toEqual(EMPTY);
    }
    expect(initialBody(PLAIN).doc).toEqual(EMPTY);
    expect(initialBody(undefined).doc).toEqual(EMPTY);
    expect(initialBody({}).doc).toEqual(EMPTY);
    for (const bad of [{ type: "doc" }, { type: "doc", content: "宛先" }, { type: "doc", content: { a: 1 } }]) {
      const s = initialBody({ body_template: bad as unknown as Doc });
      expect(s.doc, JSON.stringify(bad)).toEqual(EMPTY);
      expect(hasGhost(s.doc)).toBe(false);
    }
  });

  it("K1570-UT-013 空の段落・改行だけの段落・ghost が false の節：どれも ghost true になる（送るときは落ちる）", async () => {
    const { ghostTemplate, initialBody, toCreateBody } = await body();
    const tpl = doc(
      { type: "paragraph" },
      { type: "paragraph", attrs: {}, content: [{ type: "hardBreak" }] },
      { type: "paragraph", attrs: { ghost: false }, content: [txt("宛先")] },
      { type: "heading", attrs: { level: 2, ghost: false }, content: [txt("金額")] },
    );
    expect(ghostTemplate(tpl)).toEqual(
      doc(
        { type: "paragraph", attrs: { ghost: true } },
        { type: "paragraph", attrs: { ghost: true }, content: [{ type: "hardBreak" }] },
        { type: "paragraph", attrs: { ghost: true }, content: [txt("宛先")] },
        { type: "heading", attrs: { level: 2, ghost: true }, content: [txt("金額")] },
      ),
    );
    expect(toCreateBody(initialBody({ body_template: tpl }))).toEqual({ doc: EMPTY });
  });

  it("K1570-UT-014 DB にもう在る自分で書いたひな形（移す手順なし）：保存の形（ghost の無い木）のまま種別の口から来ても、作る面に入れる時に薄い節になる。ひな形の木そのものは替えない", async () => {
    const { initialBody, bodyOnKindChange, hasGhost } = await body();
    const stored = { body_template: doc(h("宛先"), p("会社名と担当者を書きます")) };
    const opened = initialBody(stored);
    expect(opened.doc).toEqual(doc(gh("宛先"), gp("会社名と担当者を書きます")));
    expect(hasGhost(bodyOnKindChange(initialBody(PLAIN), stored).doc)).toBe(true);
    expect(stored.body_template, "種別の口の答え（読んだ物）は ghost の無いまま").toEqual(
      doc(h("宛先"), p("会社名と担当者を書きます")),
    );
  });
});
