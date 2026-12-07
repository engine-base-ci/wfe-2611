// K-1413「ホバーの面が端や線にくっつかない（R10）」の字の検査（ブラウザ不要・CSS のファイルを読む）。
//   決め：行の形のホバー（表の行の td・容器の端まで届く 1 行）は、面を容器の端・上下の線から正本の hover-face の gap（2px）離し、
//   1 行は角を hover-face の角丸で丸める。面の外側は容器の地の色（決めたトークン）で塗り残す（内側の影・行の高さと幅は変えない）。
//   ボタンの形（自分の角丸を持つ・区切りの札の並び）は今のまま。新しく足すホバーの面は、角を丸めるか、この形にするか、下の SNAPSHOT に訳つきで足す。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(WEB, "../..");
const GAP = "var(--k-c-hover-face-gap)";
const RADIUS = "var(--k-c-hover-face-radius)";

interface Rule {
  file: string;
  sel: string;
  body: string;
}
/** apps/web の全部の CSS の規則（@media の中も・注は消す） */
function rules(): Rule[] {
  const files = execFileSync("git", ["ls-files", "apps/web/*.css"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const out: Rule[] = [];
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g))
      out.push({ file: f, sel: m[1]!.replace(/\s+/g, " ").trim(), body: m[2]! });
  }
  return out;
}
/** 長さのトークン：正本の k-tokens.css（--k-…）と、前の外枠・AI の会話が使う globals.css などの変数（--r-… など）。名前 → 最初の値 */
function tokens(): Map<string, string> {
  const files = execFileSync("git", ["ls-files", "apps/web/*.css"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const out = new Map<string, string>();
  for (const f of ["apps/web/styles/k-tokens.css", ...files])
    for (const m of readFileSync(join(ROOT, f), "utf8").matchAll(/(--[\w-]+):\s*([^;{}]+);/g))
      if (!out.has(m[1]!)) out.set(m[1]!, m[2]!.trim());
  return out;
}
/** 面を塗るか（背の色・背の絵。透明・無し・受け継ぎは塗らない） */
const paints = (body: string): boolean =>
  /background(-color|-image)?\s*:\s*(?!transparent\b|none\b|inherit\b|initial\b|unset\b)[^;]+/.test(body);
/** 内側の影（box-shadow）の値に GAP が在るか */
const gapInShadow = (body: string): boolean => /box-shadow\s*:[^;]*var\(--k-c-hover-face-gap\)/.test(body);
const ruleOf = (all: Rule[], file: string, sel: string): Rule | undefined =>
  all.find(
    (r) =>
      r.file === file &&
      r.sel
        .split(",")
        .map((s) => s.trim())
        .includes(sel),
  );
/** 選び方の最後の要素（塗られる物）。:hover などの状態を外す */
const subjectOf = (sel: string): string => {
  const parts = sel.split(/\s*[>+~]\s*|\s+/).filter(Boolean);
  return (parts.at(-1) ?? "").replace(/:{1,2}[\w-]+(\([^)]*\))?/g, "");
};

/** 行の形の面（この葉で直す）：[ファイル, 選び方, 外の地のトークン] */
const ROWS: readonly [string, string, string][] = [
  ["apps/web/components/k/k.css", ".k-table tbody tr:hover > td", "var(--k-card)"],
  [
    "apps/web/features/F4/ticket-list/ticket-list.css",
    ".k-list-table tbody tr[data-ticket]:hover > td",
    "var(--k-c-list-panel-bg)",
  ],
  [
    "apps/web/features/F4/ticket-list/ticket-list.css",
    ".k-list-table tbody tr[data-open] > td",
    "var(--k-c-list-panel-bg)",
  ],
];
const ITEMS: readonly [string, string, string][] = [
  ["apps/web/features/F4/links/links.css", ".k-f4-links-cand:hover", "var(--k-card)"],
  ["apps/web/features/F7/notice/notice.css", ".k-f7-notice-row:hover", "var(--k-card)"],
  ["apps/web/features/F7/notice/notice.css", ".k-f7-notice-sheet .k-f7-notice-row:hover", "var(--k-card)"],
  ["apps/web/features/F7/search/search.css", ".k-f7-hit:hover", "var(--k-card)"],
  ["apps/web/features/F8/handover/handover.css", ".k-hnd-pick-item:hover", "var(--k-card)"],
  ["apps/web/features/F9/settings/settings.css", ".k-f9s-item:hover", "var(--k-card)"],
];
/** 今あるボタンの形のホバー（直さない・訳つき）。ここに無い面を足すなら、角を丸めるか行の形にする */
const SNAPSHOT: Readonly<Record<string, string>> = {
  ".cdlg-no:hover": "前の確かめの小窓の足のボタン（.cdlg-f button が角丸 r-md）",
  ".kc .mact button:hover": "AI の会話の小さなボタン（素の規則が角丸 r-sm）",
  ".kc .queue .qi button:hover": "同上（角丸 r-sm）",
  ".kc .mtbar button:hover": "同上（角丸 r-sm）",
  ".kc .cchip button:hover": "札の中の × のボタン（角丸 r-full）",
  ".kc .cpop>div:hover": "AI の会話の小さな箱の 1 行（角丸 r-sm・箱の内側 4px の余白で端に付かない）",
  ".kc .cmenu>div[role=option]:hover": "同じ箱（.cpop.cmenu）の 1 行（.cpop>div の角丸 r-sm と箱の内側 4px）",
  ".kc .cmenu>div[role=option].on:hover": "同上",
  "a.k-f10a-pop-btn:hover": "自分のメニューの 1 行（箱の内側 xs の余白で端に付かない）",
  "button.k-f10a-pop-btn:hover": "同上（a と同じ形）",
  ".k-create-options > li:hover": "作る面の選び肢（箱の内側 create-options の余白で端に付かない）",
  ".shell .btn-o:hover": "前の外枠のボタン（ボタンの形・縁の線で囲む）",
  ".shell .btn-g:hover": "前の外枠のボタン（ボタンの形）",
  ".side-sub a:hover": "前の外枠の左のメニューの下の段（素の規則 .side-sub a が角丸 r-md）",
  ".tl-menu button:hover": "前の外枠のメニューの 1 行（素の規則が角丸 r-sm）",
  ".k-create-chip > button:hover": "札の中の × のボタン（札の角の中）",
  ".k-f4d-bar button:hover":
    "本文の道具の帯のボタン（本文は CS-E の受け持ち・K-1450〜。替えるなら CS-E の葉がこの行を直す）",
  '.k-create-how > span[role="button"]:hover': "区切りの札の並び（端まで塗るのが形）",
  ".k-f7-del-more:hover": "「…」のボタン（ボタンの形）",
  ".k-f7-saved-seg-item:hover": "区切りの札の並び（端まで塗るのが形）",
  '.k-f7-hit[aria-disabled="true"]:hover': "押せない行（塗らない・transparent に戻す）",
};

describe("K-1413 ホバーの面", () => {
  const all = rules();
  const tok = tokens();
  /** 長さを px の数にする（var(--k-…) は正本を開く・開けなければ NaN） */
  const px = (v: string): number => {
    const m = /^var\((--[\w-]+)\)$/.exec(v.trim());
    const raw = m ? (tok.get(m[1]!) ?? "") : v.trim();
    if (m && raw !== v.trim() && /^var\(--[\w-]+\)$/.test(raw)) return px(raw);
    return raw === "0" ? 0 : /^-?[\d.]+px$/.test(raw) ? parseFloat(raw) : Number.NaN;
  };
  /** 素の規則（状態の付かない・最後の要素がそのクラス）が 4 つの角とも 0 より大きく丸めるか */
  const rounded = (sel: string): boolean => {
    const subject = subjectOf(sel);
    const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
    if (classes.length === 0) return false;
    return all.some((r) =>
      r.sel.split(",").some((one) => {
        const s = one.trim();
        if (/:(hover|focus|focus-visible|active)/.test(s)) return false;
        const last = subjectOf(s);
        if (!classes.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(last))) return false;
        const m = /border-radius\s*:\s*([^;]+)/.exec(r.body);
        if (!m) return false;
        const corners = m[1]!.trim().split(/\s+/);
        return corners.every((c) => px(c) > 0);
      }),
    );
  };

  it("K1413-HV-001 表の行の面（.k-table と一覧の表・開いている行・下絵の [data-hover]）は td の box-shadow に正本の gap と決めた外の地のトークンを持つ。左端の td は左にも、右端の td は右にも離す", () => {
    const bad: string[] = [];
    for (const [file, sel, bg] of ROWS) {
      const r = ruleOf(all, file, sel);
      if (!r) bad.push(`${file}：${sel} が無い`);
      else {
        if (!gapInShadow(r.body)) bad.push(`${file}：${sel} の box-shadow に ${GAP} が無い`);
        if (!/box-shadow\s*:[^;]*/.exec(r.body)?.[0].includes(bg))
          bad.push(`${file}：${sel} の box-shadow に外の地 ${bg} が無い`);
      }
      for (const edge of ["first-child", "last-child"]) {
        const e = all.find((x) => x.file === file && x.sel.includes(sel.replace(/ > td$/, ` > td:${edge}`)));
        if (!e || !gapInShadow(e.body)) bad.push(`${file}：${sel}:${edge} の端の離しが無い`);
      }
    }
    const list = ruleOf(
      all,
      "apps/web/features/F4/ticket-list/ticket-list.css",
      ".k-list-table tbody tr[data-ticket][data-hover] > td",
    );
    if (!list || !gapInShadow(list.body))
      bad.push("一覧の表の下絵の印 tr[data-ticket][data-hover] > td が同じ規則に無い（下絵にホバーの面が出ない）");
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-002 容器の端まで届く 1 行（つなぐ候補・お知らせ（狭い幅のシートも）・探す結果・渡す相手・設定の項目）は、ホバーで角を hover-face の角丸にし、box-shadow で面を gap 離し、外は決めた地のトークン。候補と渡す相手の箱は自分の地（card）を持つ", () => {
    const bad: string[] = [];
    for (const [file, sel, bg] of ITEMS) {
      const r = ruleOf(all, file, sel);
      if (!r) bad.push(`${file}：${sel} が無い`);
      else {
        if (!gapInShadow(r.body)) bad.push(`${file}：${sel} の box-shadow に ${GAP} が無い`);
        if (!/box-shadow\s*:[^;]*/.exec(r.body)?.[0].includes(bg))
          bad.push(`${file}：${sel} の box-shadow に外の地 ${bg} が無い`);
        if (!new RegExp(`border-radius\\s*:\\s*${RADIUS.replace(/[()]/g, "\\$&")}`).test(r.body))
          bad.push(`${file}：${sel} に border-radius: ${RADIUS} が無い`);
      }
    }
    for (const [file, sel] of [
      ["apps/web/features/F4/links/links.css", ".k-f4-links-cands"],
      ["apps/web/features/F8/handover/handover.css", ".k-hnd-pick"],
    ] as const) {
      const r = ruleOf(all, file, sel);
      if (!r || !/background(-color)?\s*:\s*var\(--k-card\)/.test(r.body))
        bad.push(`${file}：${sel} の地が var(--k-card) でない`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-003 面を塗るホバーは全部、行の形（box-shadow に gap）か、素の規則で 4 つの角とも丸める要素か、SNAPSHOT に訳つきで在る。祖先のホバーで子を塗る形は子（塗られる物）で見る。SNAPSHOT の行で、もう無い物は残さない", () => {
    const known = new Set([...ROWS, ...ITEMS].map(([, s]) => s));
    const seen = new Set<string>();
    const bad: string[] = [];
    for (const r of all) {
      if (!paints(r.body)) continue;
      for (const one of r.sel.split(",").map((s) => s.trim())) {
        if (!one.includes(":hover")) continue;
        seen.add(one);
        if (known.has(one) || gapInShadow(r.body) || SNAPSHOT[one] !== undefined || rounded(one)) continue;
        bad.push(`${r.file}：${one}（角が丸くなく、面も離していない）`);
      }
    }
    for (const [sel, why] of Object.entries(SNAPSHOT)) {
      if (!why.trim()) bad.push(`SNAPSHOT ${sel} に訳が無い`);
      if (!seen.has(sel)) bad.push(`SNAPSHOT ${sel} はもう無い（消す）`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-004 間の値と詳細の頭：生成した --k-c-hover-face-gap はちょうど 2px・--k-c-hover-face-radius は 0 より大きい。ticket-detail.css の .k-detail-card > .k-page-head に margin-top が hover-face の gap", () => {
    expect(tok.get("--k-c-hover-face-gap")).toBeDefined();
    expect(px("var(--k-c-hover-face-gap)")).toBe(2);
    expect(px("var(--k-c-hover-face-radius)")).toBeGreaterThan(0);
    const r = ruleOf(all, "apps/web/features/F4/create-ticket/ticket-detail.css", ".k-detail-card > .k-page-head");
    expect(r?.body ?? "").toMatch(new RegExp(`margin-top\\s*:\\s*${GAP.replace(/[()]/g, "\\$&")}`));
  });
});
