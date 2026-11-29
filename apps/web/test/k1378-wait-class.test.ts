// K-1378「画面の試験が、poll せずにその場で作り物の口の数を数えて 1 回以上を期待する（類 ①）・移った先が一瞬しか無い道を URL で待つ（類 ⑥）」を止める試験（字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1378-WT-…）は 11_tickets/K-1378.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（.ticket-flow/out/flaky/root.md の ① と ⑥・K-1375 の申し送り・K-1376 の K1008-UI-008）:
//   ① 押した後・開いた後に、作り物の口の数（mk.count("…") など）を poll せずに 1 回で数え、1 回以上を期待する。
//      頼みが口に着く前に数えると 0 で落ちる（速い回は緑・遅い回だけ赤）。数えてよい形は expect.poll で着くのを待つ形だけ
//      （0 回を見る形 toBe(0) は「来ないこと」を見るので poll にできない。この試験の外）
//   ⑥ 移った先の頁が、作り物の無い口で弾かれてすぐ別の道（運営のログイン）へ移すのに、移った先を URL だけで待つ。
//      移った先にいるのは一瞬なので toHaveURL / waitForURL が取りこぼす。移った先が自分で別の道へ移す頁の家族ごとに、
//      その頁が読む口を作り物で返す印（下の FAMILIES）を試験のファイルが持つ
// 限り：① は 1 文の字の形だけを見る（数を変数に入れてから比べる形・関数で包んだ数えは見ない）。⑥ はファイルの単位で印を見る
//   （同じファイルの別の試験が印を持てば通る）。家族は画面のコードの router.replace / location.replace の行き先「/<家族>/login」から拾い、
//   表に無い家族が出たら赤（今は ops だけ。/login へ移すのは入っていない・切れた時だけで、作り物の口で答える試験では起きない）
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TESTS = join(ROOT, "apps", "web", "tests");
const APP_DIRS = ["features", "app", "components", "lib"].map((d) => join(ROOT, "apps", "web", d));

/** 下の名前で終わるファイルを全部（node_modules は見ない） */
function walk(dir: string, ends: RegExp, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, ends, out);
    else if (ends.test(n)) out.push(p);
  }
  return out;
}

/** 行を文にまとめる（; { } で終わるまで・空の行と // の行は落とす）。文の字は空白を詰め、始まりの行の番号を持つ */
export function statements(text: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let buf: string[] = [];
  let at = 0;
  text.split("\n").forEach((raw, i) => {
    const t = raw.trim();
    if (!t || t.startsWith("//")) return;
    if (!buf.length) at = i + 1;
    buf.push(t);
    if (/[;{}]$/.test(t)) {
      out.push({ text: buf.join(" ").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")"), line: at });
      buf = [];
    }
  });
  return out;
}

/** ① の形：poll せずに口の数を数え、1 回以上を期待する文（toBe・toEqual・toBeGreaterThanOrEqual の 1 以上・toBeGreaterThan） */
export const COUNT_NOW =
  /^expect\(\w+(?:\.\w+)*\.count\([^)]*\)(?:,\s*(?:"[^"]*"|'[^']*'|`[^`]*`))?,?\s*\)\.(?:(?:toBe|toEqual|toBeGreaterThanOrEqual)\(\s*[1-9]|toBeGreaterThan\(\s*\d)/;
/** ① を直した形：着くのを poll で待ってから数える */
export const COUNT_POLL = /^await expect\.poll\(\(\) => \w+(?:\.\w+)*\.count\([^)]*\)\)\./;

export function countNow(text: string): number[] {
  return statements(text)
    .filter((s) => COUNT_NOW.test(s.text))
    .map((s) => s.line);
}
export function countPoll(text: string): number {
  return statements(text).filter((s) => COUNT_POLL.test(s.text)).length;
}

/** ⑥ 移った先が自分で別の道へ移す頁の家族：家族の道で URL を待つファイルが持つ印（その頁が読む口を作り物で返す） */
export const FAMILIES: Record<string, RegExp> = {
  // 運営の外枠（features/F12/ops/ops-frame.tsx ほか）は外枠の口 GET /api/v1/ops/shell が 403 なら /ops/login へ移す（K-1376）
  ops: /\b(?:mockOps|signInOps)\(|ops\\\/\(?shell|\/api\/v1\/ops\/shell/,
};
const URL_WAIT = /(?:toHaveURL|waitForURL)\(/;

/** ⑥：ファイルの中で家族の道（/<家族>/login 以外）を URL で待つ行のうち、印を持たないファイルの物 */
export function familyWaits(text: string): { family: string; lines: number[]; marked: boolean }[] {
  const lines = text.split("\n");
  return Object.entries(FAMILIES).map(([family, mark]) => {
    const at = new RegExp(`\\\\?/${family}\\b`);
    const login = new RegExp(`${family}\\\\?/login`);
    const hit = lines.flatMap((l, i) =>
      URL_WAIT.test(l) && !/\.not\./.test(l) && at.test(l) && !login.test(l) ? [i + 1] : [],
    );
    return { family, lines: hit, marked: mark.test(text) };
  });
}

/** 画面のコードが自分で移す先「/<家族>/login」の家族（router.replace・router.push・location.replace・location.assign の行き先） */
export function familiesInApp(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:router\.(?:replace|push)|location\.(?:replace|assign))\(\s*[`"']\/(\w+)\/login\b/g))
    out.add(m[1]!);
  return [...out];
}

const specs = walk(TESTS, /\.spec\.ts$/);
const rel = (p: string) => relative(ROOT, p);

describe("K-1378 画面の試験の待ち方（類 ① と ⑥）", () => {
  it("K1378-WT-001 本物の木：apps/web/tests の spec に、poll せずに口の数を数えて 1 回以上を期待する文が 0（直した poll の数え 400 以上・読んだ spec 300 本以上）", () => {
    const bad = specs.flatMap((p) => countNow(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    const polls = specs.reduce((n, p) => n + countPoll(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(polls, "poll で待ってから数える文の数（直した 433 か所を含む）").toBeGreaterThanOrEqual(400);
    expect(bad, "poll せずに口の数を数えて 1 回以上を期待する所").toEqual([]);
  });

  it("K1378-WT-002 作りもの：① の赤の形は 1 文ずつ数え、緑の形は数えない", () => {
    const red = [
      'expect(mk.count("publish")).toBe(1);',
      'expect(x.mk.count("save")).toEqual(2);',
      'expect(mk.count("save")).toBeGreaterThan(0);',
      'expect(mk.count("layers")).toBeGreaterThanOrEqual(2);',
      'expect(mk.count("a"), "押した後に 1 回").toBe(1);',
      'expect(\n    mk.count("longName"),\n  ).toBe(3);',
    ];
    const green = [
      'await expect.poll(() => mk.count("publish")).toBe(1);',
      'await expect.poll(() => x.mk.count("save")).toBeGreaterThanOrEqual(2);',
      'expect(mk.count("publish")).toBe(0);',
      'expect(await page.getByRole("row").count()).toBe(3);',
      "expect(mk.calls).toHaveLength(1);",
      '// expect(mk.count("publish")).toBe(1);',
    ];
    for (const s of red) expect(countNow(`test("x", async () => {\n  ${s}\n});`), s).toHaveLength(1);
    for (const s of green) expect(countNow(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    expect(countPoll(green.slice(0, 2).join("\n"))).toBe(2);
  });

  it("K1378-WT-003 本物の木：/ops の下（/ops/login 以外）へ移るのを URL で待つ spec は、運営の外枠の口を作り物で返す印を持つ（待つファイル 8 本以上）", () => {
    const waiting = specs
      .map((p) => ({ p, f: familyWaits(readFileSync(p, "utf8")) }))
      .flatMap(({ p, f }) => f.filter((x) => x.lines.length > 0).map((x) => ({ p, ...x })));
    const bad = waiting.filter((x) => !x.marked).map((x) => `${rel(x.p)}:${x.lines.join(",")}（${x.family}）`);
    expect(new Set(waiting.map((x) => x.p)).size, "家族の道を URL で待つ spec の数").toBeGreaterThanOrEqual(8);
    expect(bad, "移った先の口を作り物で返さずに、自分で移す頁を URL で待つ所").toEqual([]);
  });

  it("K1378-WT-004 作りもの：⑥ は印の無いファイルの家族の道の待ちだけを数え、ログインの道・not・印のあるファイルは数えない", () => {
    const wait = "await expect(page).toHaveURL(/\\/ops$/);";
    const none = familyWaits(`test("x", async () => {\n  ${wait}\n});`)[0]!;
    expect(none).toMatchObject({ family: "ops", lines: [2], marked: false });
    for (const mark of [
      "await mockOps(page);",
      "await page.route(/\\/api\\/v1\\/ops\\/(shell|workspaces)(\\?|$)/, (r) => r.fulfill({ json: {} }));",
      "await signInOps(page, base);",
    ])
      expect(familyWaits(`${mark}\n${wait}`)[0]!.marked, mark).toBe(true);
    for (const other of [
      "await expect(page).toHaveURL(/\\/ops\\/login/);",
      'await page.waitForURL((u) => u.pathname === "/ops/login");',
      "await expect(page).not.toHaveURL(/\\/ops$/);",
      "await expect(page).toHaveURL(/\\/tickets$/);",
    ])
      expect(familyWaits(other)[0]!.lines, other).toEqual([]);
    expect(familyWaits('await page.waitForURL((u) => u.pathname === "/ops/billing");')[0]!.lines).toEqual([1]);
  });

  it("K1378-WT-005 本物の木：画面のコードが自分で移す先「/<家族>/login」の家族が全部 FAMILIES にある（読んだ画面のファイル 300 本以上・ops を 1 本以上で見つける）", () => {
    const files = APP_DIRS.flatMap((d) => walk(d, /\.(ts|tsx)$/));
    const found = new Map<string, string[]>();
    for (const p of files)
      for (const f of familiesInApp(readFileSync(p, "utf8"))) found.set(f, [...(found.get(f) ?? []), rel(p)]);
    expect(files.length, "読んだ画面のファイルの数").toBeGreaterThanOrEqual(300);
    expect(found.get("ops")?.length ?? 0, "運営のログインへ移す画面").toBeGreaterThanOrEqual(1);
    const missing = [...found.keys()].filter((f) => !(f in FAMILIES));
    expect(missing, "自分で移す頁の家族のうち、URL で待つ試験の印が表に無い物").toEqual([]);
    expect(familiesInApp("router.replace(`/ops/login?next=${x}`);\nwindow.location.replace(`/login?next=1`);")).toEqual(
      ["ops"],
    );
  });
});
