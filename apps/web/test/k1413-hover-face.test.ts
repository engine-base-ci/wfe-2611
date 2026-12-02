// K-1413「ホバーの面が端や線にくっつかない（R10）」の字の検査（ブラウザ不要・CSS のファイルを読む）。
//   決め：行の形のホバー（表の行の td・一覧の 1 行・候補の 1 行）は、面を容器の端・上下の線から正本の hover-face の gap（2px）離し、
//   角を hover-face の角丸で丸める。面の外側は容器の地の色で塗り残す（内側の影・行の高さと幅は変えない）。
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
const paints = (body: string): boolean =>
  /background(-color)?\s*:\s*(?!transparent\b|none\b|inherit\b)[^;]+/.test(body);
const ruleOf = (all: Rule[], file: string, sel: string): Rule | undefined =>
  all.find(
    (r) =>
      r.file === file &&
      r.sel
        .split(",")
        .map((s) => s.trim())
        .includes(sel),
  );

/** 行の形の面（この葉で直す・面を離して丸める） */
const ROWS: readonly [string, string][] = [
  ["apps/web/components/k/k.css", ".k-table tbody tr:hover > td"],
  ["apps/web/features/F4/ticket-list/ticket-list.css", ".k-list-table tbody tr[data-ticket]:hover > td"],
  ["apps/web/features/F4/ticket-list/ticket-list.css", ".k-list-table tbody tr[data-open] > td"],
];
const ITEMS: readonly [string, string][] = [
  ["apps/web/features/F4/links/links.css", ".k-f4-links-cand:hover"],
  ["apps/web/features/F7/notice/notice.css", ".k-f7-notice-row:hover"],
  ["apps/web/features/F7/search/search.css", ".k-f7-hit:hover"],
  ["apps/web/features/F8/handover/handover.css", ".k-hnd-pick-item:hover"],
  ["apps/web/features/F9/settings/settings.css", ".k-f9s-item:hover"],
];
/** 今あるボタンの形のホバー（直さない・訳つき）。ここに無い面を足すなら、角を丸めるか行の形にする */
const SNAPSHOT: Readonly<Record<string, string>> = {
  ".cdlg-no:hover": "前の確かめの小窓の足のボタン（.cdlg-f button が角を丸める）",
  ".kc .mact button:hover": "AI の会話の小さなボタン（素の規則が角丸 r-sm）",
  ".kc .queue .qi button:hover": "同上（角丸 r-sm）",
  ".kc .mtbar button:hover": "同上（角丸 r-sm）",
  ".kc .cchip button:hover": "札の中の × のボタン（角丸 r-full）",
  ".kc .cpop>div:hover": "AI の会話の小さな箱の 1 行（角丸 r-sm・箱の内側 4px の余白で端に付かない）",
  ".kc .cmenu>div[role=option]:hover": "同じ箱（.cpop.cmenu）の 1 行（.cpop>div の角丸 r-sm と箱の内側 4px）",
  ".kc .cmenu>div[role=option].on:hover": "同上",
  "a.k-f10a-pop-btn:hover": "自分のメニューの 1 行（箱の内側 xs の余白で端に付かない）",
  ".k-create-options > li:hover": "作る面の選び肢（箱の内側 create-options の余白で端に付かない）",
  ".shell .btn-o:hover": "前の外枠のボタン（ボタンの形・縁の線で囲む）",
  ".shell .btn-g:hover": "同上",
  ".side-sub a:hover": "前の外枠の左のメニューの下の段（素の規則 .side-sub a が角丸 r-md）",
  ".tl-menu button:hover": "前の外枠のメニューの 1 行（素の規則が角丸 r-sm）",
  "button.k-f10a-pop-btn:hover": "自分のメニューの 1 行（a と同じ・箱の内側 xs の余白）",
  ".k-create-chip > button:hover": "札の中の × のボタン（札の角の中）",
  ".k-f4d-bar button:hover": "本文の道具の帯のボタン（本文は CS-E の受け持ち・K-1450〜）",
  '.k-create-how > span[role="button"]:hover': "区切りの札の並び（端まで塗るのが形）",
  ".k-f7-del-more:hover": "「…」のボタン（ボタンの形）",
  ".k-f7-saved-seg-item:hover": "区切りの札の並び（端まで塗るのが形）",
  '.k-f7-hit[aria-disabled="true"]:hover': "押せない行（塗らない・transparent に戻す）",
};

describe("K-1413 ホバーの面", () => {
  const all = rules();

  it("K1413-HV-001 表の行の面（.k-table と一覧の表・開いている行）は td に正本の gap の内側の影を持つ。左端の td は左にも、右端の td は右にも離す", () => {
    const bad: string[] = [];
    for (const [file, sel] of ROWS) {
      const r = ruleOf(all, file, sel);
      if (!r) bad.push(`${file}：${sel} が無い`);
      else if (!r.body.includes(GAP)) bad.push(`${file}：${sel} に ${GAP} が無い`);
      for (const edge of ["first-child", "last-child"]) {
        const e = all.find((x) => x.file === file && x.sel.includes(sel.replace(/ > td$/, ` > td:${edge}`)));
        if (!e || !e.body.includes(GAP)) bad.push(`${file}：${sel}:${edge} の端の離しが無い`);
      }
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-002 容器の端まで届く 1 行（つなぐ候補・お知らせ・探す結果・渡す相手・設定の項目）は、ホバーで角を hover-face の角丸にし、面を gap 離す", () => {
    const bad: string[] = [];
    for (const [file, sel] of ITEMS) {
      const r = ruleOf(all, file, sel);
      if (!r) bad.push(`${file}：${sel} が無い`);
      else {
        if (!r.body.includes(GAP)) bad.push(`${file}：${sel} に ${GAP} が無い`);
        if (!r.body.includes(RADIUS)) bad.push(`${file}：${sel} に ${RADIUS} が無い`);
      }
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-003 面を塗るホバーは全部、行の形（gap を持つ）か、自分の角丸を持つ要素か、SNAPSHOT に訳つきで在る。SNAPSHOT の行で、もう無い物は残さない", () => {
    const known = new Set([...ROWS, ...ITEMS].map(([, s]) => s));
    const rounded = (sel: string): boolean => {
      const last = sel.split(":hover")[0]!.trim().split(/\s|>/).filter(Boolean).pop() ?? "";
      const classes = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
      if (classes.length === 0) return false;
      return all.some(
        (r) =>
          /border-radius\s*:\s*(?!0(px)?\s*(;|$))/.test(r.body) &&
          classes.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(r.sel)),
      );
    };
    const seen = new Set<string>();
    const bad: string[] = [];
    for (const r of all) {
      if (!paints(r.body)) continue;
      for (const one of r.sel.split(",").map((s) => s.trim())) {
        if (!one.includes(":hover")) continue;
        seen.add(one);
        if (known.has(one) || r.body.includes(GAP) || SNAPSHOT[one] !== undefined || rounded(one)) continue;
        bad.push(`${r.file}：${one}（角が丸くなく、面も離していない）`);
      }
    }
    for (const [sel, why] of Object.entries(SNAPSHOT)) {
      if (!why.trim()) bad.push(`SNAPSHOT ${sel} に訳が無い`);
      if (!seen.has(sel)) bad.push(`SNAPSHOT ${sel} はもう無い（消す）`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });

  it("K1413-HV-004 詳細のカードの頭（段の札の行）と題名の行の操作の間を gap 空ける：ticket-detail.css の .k-detail-card > .k-page-head に margin-top が hover-face の gap", () => {
    const r = ruleOf(all, "apps/web/features/F4/create-ticket/ticket-detail.css", ".k-detail-card > .k-page-head");
    expect(r?.body ?? "").toMatch(new RegExp(`margin-top\\s*:\\s*${GAP.replace(/[()]/g, "\\$&")}`));
  });
});
