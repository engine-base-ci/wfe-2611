// K-1407「探す字のそろえを 1 つに：apps/web/lib/fold-for-search.ts（foldForSearch・matchesSearch）をサーバーの app.search_norm と同じ規則で置く」の形の試験（ブラウザなし）。
//   行 ID（K1407-FS-…）は 11_tickets/K-1407.md の表と 1 対 1。
//   サーバーの規則は packages/db/migrations の *.sql のうち `create or replace function app.search_norm` を持つ最後のファイル（名前の順）を読む
//   （FS-007。サーバーの定義が替わったら、この行が赤になり、foldForSearch とこの試験を一緒に直す）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const MIGRATIONS = join(ROOT, "packages", "db", "migrations");
/** サーバーの translate の 1 つ目の並び（0062 の時点）：U+2010 U+2011 U+2012 U+2013 U+2014 U+2015 U+2212 */
const DASHES = ["‐", "‑", "‒", "–", "—", "―", "−"];

/** app.search_norm を定める最後の migration の、$$ と $$ の間（関数の本体） */
function serverBody(): { file: string; body: string } {
  const files = readdirSync(MIGRATIONS)
    .filter((n) => n.endsWith(".sql"))
    .sort()
    .filter((n) =>
      /create\s+or\s+replace\s+function\s+app\.search_norm\s*\(/i.test(readFileSync(join(MIGRATIONS, n), "utf8")),
    );
  const file = files.at(-1);
  if (!file) throw new Error("app.search_norm を定める migration が無い");
  const src = readFileSync(join(MIGRATIONS, file), "utf8");
  const at = src.search(/create\s+or\s+replace\s+function\s+app\.search_norm\s*\(/i);
  const m = /\$\$([\s\S]*?)\$\$/.exec(src.slice(at));
  if (!m) throw new Error(`${file} の app.search_norm に $$ の本体が無い`);
  return { file, body: m[1]! };
}

describe("K-1407 探す字のそろえ（foldForSearch）", () => {
  it("K1407-FS-001 全角・半角：全角の英数字は半角に、半角のカナは全角に、全角の「＠」「－」（U+FF0D）は「@」「-」になる", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("ＡＢＣ１２３")).toBe("abc123");
    expect(foldForSearch("ｽｽﾞｷ ﾊﾅｺ")).toBe("スズキ ハナコ");
    expect(foldForSearch("ｓｕｚｕｋｉ＠ｅｎｇｉｎｅ－ｂａｓｅ")).toBe("suzuki@engine-base");
  });

  it("K1407-FS-002 大小：大文字は小文字に（全角の大文字も）", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("Suzuki ICHIRO")).toBe("suzuki ichiro");
    expect(foldForSearch("ＳＵＺＵＫＩ")).toBe("suzuki");
  });

  it("K1407-FS-003 空白：全角の空白・タブ・改行・続く空白は半角の空白 1 つに。前後の空白は落とさない（サーバーと同じ。落とすのは探す側の matchesSearch）", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("鈴木　一郎")).toBe("鈴木 一郎");
    expect(foldForSearch("鈴木 \t 一郎")).toBe("鈴木 一郎");
    expect(foldForSearch("鈴木\n一郎")).toBe("鈴木 一郎");
    expect(foldForSearch("　鈴木　")).toBe(" 鈴木 ");
  });

  it("K1407-FS-004 ハイフンの種類：‐ ‑ ‒ – — ― −（7 字）と全角の「－」は「-」。波線「〜」・中黒「・」・カナの間の長音「ー」は替えない", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    for (const d of [...DASHES, "－"])
      expect(foldForSearch(`a${d}b`), `U+${d.codePointAt(0)!.toString(16)}`).toBe("a-b");
    expect(foldForSearch("1〜3")).toBe("1〜3");
    expect(foldForSearch("営業・経理")).toBe("営業・経理");
    expect(foldForSearch("データ")).toBe("データ");
  });

  it("K1407-FS-005 長音：英数字にはさまれた「ー」（半角の「ｰ」・全角の英数字の間も）は「-」", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("ABCー123")).toBe("abc-123");
    expect(foldForSearch("ABCｰ123")).toBe("abc-123");
    expect(foldForSearch("ＡＢＣー１２３")).toBe("abc-123");
    expect(foldForSearch("1ー2ー3")).toBe("1-2-3");
  });

  it("K1407-FS-012 長音：端の「ー」・カナの隣の「ー」は替えない", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("ーA")).toBe("ーa");
    expect(foldForSearch("Aー")).toBe("aー");
    expect(foldForSearch("アーA")).toBe("アーa");
  });

  it("K1407-FS-006 NFC と NFD：NFD の字（濁点・半濁点が離れた形）は NFC と同じ字に。半角の「ﾎﾟｰﾙ」も「ポール」", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    expect(foldForSearch("ポール".normalize("NFD"))).toBe("ポール");
    expect(foldForSearch("ワタナベ".normalize("NFD"))).toBe("ワタナベ");
    expect(foldForSearch("ﾎﾟｰﾙ")).toBe("ポール");
  });

  it("K1407-FS-007 サーバーと同じ規則：app.search_norm の最後の定義の本体が、この試験の知っている手順（NFKC → ハイフン 7 字 → 英数字の間の長音 → 空白 → 小文字）と字で同じ。translate の並びの各字は foldForSearch でも「-」", async () => {
    const { foldForSearch } = await import("@/lib/fold-for-search");
    const { file, body } = serverBody();
    // 続く空白（改行・字下げ）を空白 1 つにそろえ、前後を落として比べる。全部は消さない（字の値の中の空白 ' ' も見張るため）
    const flat = body.replace(/\s+/g, " ").trim();
    expect(flat, `${file} の app.search_norm が替わった（foldForSearch とこの試験を一緒に直す）`).toBe(
      "select lower(regexp_replace( regexp_replace(translate(normalize(coalesce(p, ''), NFKC), '‐‑‒–—―−', '-------'), '([0-9A-Za-z])ー(?=[0-9A-Za-z])', '\\1-', 'g'), '\\s+', ' ', 'g'))",
    );
    const from = /translate\(normalize\(coalesce\(p, ''\), NFKC\), '([^']+)'/.exec(body)?.[1] ?? "";
    expect([...from]).toEqual(DASHES);
    for (const d of from) expect(foldForSearch(`x${d}y`)).toBe("x-y");
  });
});

describe("K-1407 画面の中で絞る当たり（matchesSearch）", () => {
  const SUZUKI = ["鈴木 一郎", "suzuki@engine-base.example"];

  it("K1407-FS-008 探す字が空・空白だけ（半角・全角・タブ）なら全部に当たる（texts が空の並びでも）", async () => {
    const { matchesSearch } = await import("@/lib/fold-for-search");
    for (const q of ["", " ", "　", "\t", " 　 "]) {
      expect(matchesSearch(SUZUKI, q), JSON.stringify(q)).toBe(true);
      expect(matchesSearch([], q), JSON.stringify(q)).toBe(true);
    }
  });

  it("K1407-FS-009 表記ゆらぎ：全角・大小・前後と途中の空白（空白なしでも）・ハイフンの種類・英数字の間の長音・NFD のどれでも当たる。合わない字は当たらない", async () => {
    const { matchesSearch } = await import("@/lib/fold-for-search");
    for (const q of [
      "ＳＵＺＵＫＩ",
      "Suzuki",
      "鈴木一郎",
      "鈴木　一郎",
      "鈴木  一郎",
      " 鈴木 ",
      "suzuki@engine‐base",
    ]) {
      expect(matchesSearch(SUZUKI, q), q).toBe(true);
    }
    for (const q of ["anne−marie", "AnneーMarie", "ＡＮＮＥ", "anne-marie"]) {
      expect(matchesSearch(["Anne-Marie 佐々木"], q), q).toBe(true);
    }
    for (const q of ["ﾜﾀﾅﾍﾞ", "ワタナベ".normalize("NFD"), "ワタナベケン"]) {
      expect(matchesSearch(["ワタナベ ケン"], q), q).toBe(true);
    }
    expect(matchesSearch(SUZUKI, "山田")).toBe(false);
    expect(matchesSearch(SUZUKI, "鈴木健")).toBe(false);
  });

  it("K1407-FS-010 探す字は字として比べる（正規表現にしない）：「.」「.*」「(」「[a]」で投げず、字のとおりにだけ当たる", async () => {
    const { matchesSearch } = await import("@/lib/fold-for-search");
    expect(matchesSearch(["a.b"], ".")).toBe(true);
    expect(matchesSearch(["axb"], ".")).toBe(false);
    expect(matchesSearch(["鈴木"], ".*")).toBe(false);
    expect(() => matchesSearch(["鈴木"], "(")).not.toThrow();
    expect(matchesSearch(["鈴木"], "(")).toBe(false);
    expect(matchesSearch(["[a]"], "[a]")).toBe(true);
  });

  it("K1407-FS-011 texts のどれか 1 つに当たれば真（空の字が混ざってもよい）。並びが空なら、空でない探す字には当たらない", async () => {
    const { matchesSearch } = await import("@/lib/fold-for-search");
    expect(matchesSearch(["", "鈴木"], "鈴")).toBe(true);
    expect(matchesSearch(["佐藤 花子", "sato@engine-base.example"], "SATO@")).toBe(true);
    expect(matchesSearch([], "鈴")).toBe(false);
    expect(matchesSearch([""], "鈴")).toBe(false);
  });
});
