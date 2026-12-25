// K-1622「色のタグの部品 ColorTag・色を決める 1 つの関数 colorOf・色の直書きを止める検査」の単体の試験。
// テストの名前の頭の行 ID（K1622-UT-…）は 11_tickets/K-1622.md の表の行に 1 対 1 で結ぶ。
//
// 見ること：
//   ① colorOf：参照の color_key を 16 の鍵にして返す。無い・16 の外は gray。前の名前（danger・neutral）は今の鍵
//   ② 部品の形：ColorTag は色を data-color の鍵だけで受け、CSS は --k-tag-* と部品のトークンだけを読む（生の色・生の長さ・前の色の段を持たない）。
//      ColorLook は color が要る（型で止める・下の @ts-expect-error が外れたら tsc が落ちる）
//   ③ 止める検査（color-gate.json）：置き場ぜんぶで緑。名簿に無い直書きは赤・替え終えたのに名簿に残っていれば赤（検査そのものを作り物のファイルで確かめる）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR_KEYS } from "@kaname/contracts";
import { colorOf } from "../components/k/color-of";
import type { ColorLook } from "../components/k/color-tag";
import {
  REPO_ROOT,
  checkColors,
  hitsOf,
  loadConfig,
  readFiles,
  runColorGate,
  stripComments,
  type GateConfig,
  type GateRule,
} from "./_lib/color-gate";

const read = (p: string): string => readFileSync(join(REPO_ROOT, p), "utf8");

describe("K-1622 colorOf（色の鍵を決める 1 つの関数）", () => {
  it("K1622-UT-001 参照の color_key が 16 の鍵ならそのまま返す", () => {
    for (const k of COLOR_KEYS) expect(colorOf({ color_key: k })).toBe(k);
  });
  it("K1622-UT-002 参照が無い・color_key が無い・null・16 の外・大文字・空は gray", () => {
    expect(colorOf(null)).toBe("gray");
    expect(colorOf(undefined)).toBe("gray");
    expect(colorOf({})).toBe("gray");
    expect(colorOf({ color_key: null })).toBe("gray");
    for (const bad of ["crimson", "TEAL", "", " teal", "#2F4B7C"])
      expect(colorOf({ color_key: bad }), bad).toBe("gray");
  });
  it("K1622-UT-003 前の名前（danger・neutral）は 1 版だけ今の鍵（red・gray）に直す", () => {
    expect(colorOf({ color_key: "danger" })).toBe("red");
    expect(colorOf({ color_key: "neutral" })).toBe("gray");
  });
  it("K1622-UT-004 名前や key を見ない：同じ color_key なら、ほかの鍵が何でも同じ色", () => {
    const refs = [
      { id: "1", key: "done", name: "完了", color_key: "pink" },
      { id: "2", key: "todo", name: "未着手", color_key: "pink" },
      { id: "3", name: "QA", color_key: "pink" },
    ];
    expect(refs.map(colorOf)).toEqual(["pink", "pink", "pink"]);
  });
});

describe("K-1622 色のタグの部品の形", () => {
  const css = read("apps/web/components/k/color-tag.css");
  const tsx = read("apps/web/components/k/color-tag.tsx");
  const body = stripComments(css, ".css");

  it("K1622-UT-005 CSS：地は --k-tag-soft・字は --k-tag-ink・丸は --k-tag-solid。前の色の段（--k-f7-tone*）と生の色を読まない", () => {
    expect(body).toMatch(/\.k-color-tag \{[^}]*background: var\(--k-tag-soft\);[^}]*color: var\(--k-tag-ink\);/);
    expect(body).toMatch(/\.k-color-tag-dot \{[^}]*background: var\(--k-tag-solid\);/);
    expect(body).not.toMatch(/--k-f7-tone/);
    expect(body).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(body).not.toMatch(/\brgba?\(|\bhsla?\(|color-mix\(/);
  });
  it("K1622-UT-006 CSS：長さは部品のトークン（--k-c-color-tag*）だけ。生の px・rem を書かない。縁を持たない・長い名前は 1 行で切る", () => {
    expect(body).not.toMatch(/\b\d+(?:\.\d+)?(?:px|rem|em)\b/);
    expect(body).not.toMatch(/\bborder(?:-(?:top|right|bottom|left|width|color|style))?:/);
    expect(body).toMatch(/\.k-color-tag-text \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
    expect(body).toMatch(/\.k-color-tag\[data-size="sm"\] \{[^}]*height: var\(--k-c-color-tag-sm-height\);/);
  });
  it("K1622-UT-007 CSS：色の鍵ごとの規則を持たない（鍵 → 色は k-tokens.css の [data-color] だけ）", () => {
    for (const k of COLOR_KEYS) expect(body, k).not.toContain(`"${k}"`);
    expect(body).not.toMatch(/\[data-color/);
  });
  it("K1622-UT-008 部品：色は data-color={color} の 1 か所だけで渡す。style・色の表・名前から色を決める関数を持たない", () => {
    const code = stripComments(tsx, ".tsx");
    expect(code.match(/data-color=/g)).toHaveLength(1);
    expect(code).toMatch(/data-color=\{color\}/);
    expect(code).not.toMatch(/\bstyle=/);
    expect(code).not.toMatch(/stageTone|kindTone|STAGE_TONE|KIND_TONE|data-f7-tone/);
    for (const k of COLOR_KEYS) expect(code, k).not.toContain(`"${k}"`);
  });
  it("K1622-UT-009 k-tokens.css：16 の鍵ぜんぶに [data-color] の規則が在り、3 つのトークンを置く（明るい・暗いは --k-pal-* が切り替える）", () => {
    const tokens = read("apps/web/styles/k-tokens.css");
    for (const k of COLOR_KEYS) {
      const m = new RegExp(`\\[data-color="${k}"\\] \\{([^}]*)\\}`).exec(tokens);
      expect(m, k).not.toBeNull();
      for (const part of ["solid", "soft", "ink"])
        expect(m![1], `${k} ${part}`).toContain(`--k-tag-${part}: var(--k-pal-${k}-${part});`);
    }
  });
  it("K1622-UT-010 型：ColorLook は color が要る（無いと tsc が落ちる）・優先度は向きも要る", () => {
    const ok: ColorLook = { kind: "stage", name: "作業中", color: "indigo" };
    // @ts-expect-error color が無い状態は作れない
    const noColor: ColorLook = { kind: "stage", name: "作業中" };
    // @ts-expect-error 16 の外の字は色にできない
    const badColor: ColorLook = { kind: "kind", name: "課題", color: "crimson" };
    // @ts-expect-error 優先度は向き（dir）が要る
    const noDir: ColorLook = { kind: "priority", name: "高", color: "red" };
    expect([ok, noColor, badColor, noDir]).toHaveLength(4);
  });
});

describe("K-1622 色の直書きを止める検査", () => {
  it("K1622-UT-011 置き場ぜんぶで緑（名簿に無い直書きが無い・替え終えた行が名簿に残っていない）", () => {
    const r = runColorGate();
    expect(r.bad).toEqual([]);
    expect(r.files).toBeGreaterThanOrEqual(loadConfig().min_files);
  });
  it("K1622-UT-012 設定は名簿で黙らせられない：規則は 10・全部の規則の allowed はここに書いた道とちょうど同じ・pending は規則ごとの上限より増えない（減るのは良い）・pending のチケットは K-1623〜K-1626 で 11_tickets に在る", () => {
    const cfg = loadConfig();
    // allowed：ずっと当たってよい所。足すにはこの表も変える（＝レビューに出る）
    const ALLOWED: Record<string, readonly string[]> = {
      "old-names": ["apps/web/features/F12/help/views.tsx"],
      "old-classes": [],
      "tag-vars": ["apps/web/components/k/color-tag.css", "apps/web/features/F7/gantt/gantt.css"],
      "data-color": [
        "apps/web/components/k/color-tag.css",
        "apps/web/components/k/color-tag.tsx",
        "apps/web/features/F7/gantt/gantt-bar.tsx",
        "apps/web/features/F7/gantt/gantt.css",
      ],
      "badge-tone": [
        "apps/web/features/F11/portal/request.tsx",
        "apps/web/features/F11/requests/list.tsx",
        "apps/web/features/F12/help/views.tsx",
        "apps/web/features/F12/ops-plan-mcp/plan-mcp-matrix.tsx",
        "apps/web/features/F9/knowledge/admin-views.tsx",
      ],
      "pal-vars": [],
      "color-table": ["apps/web/components/k/tone.ts"],
      "tone-var": [],
      "tone-attr": [
        "apps/web/features/F10/account/profile.tsx",
        "apps/web/features/F10/members/person-row.tsx",
        "apps/web/components/k/role-chip.tsx",
      ],
      "old-look": [],
    };
    // pending：まだ替えていない所の数の上限（K-1622 を出した時の数）。K-1623〜K-1626 が替えるたびに、この数も下げる
    const PENDING_MAX: Record<string, number> = {
      "old-names": 0,
      "old-classes": 0,
      "tag-vars": 0,
      "data-color": 0,
      "badge-tone": 0,
      "pal-vars": 0,
      "color-table": 0,
      "tone-var": 0,
      "tone-attr": 0,
      "old-look": 0,
    };
    expect(cfg.rules.map((r) => r.id)).toEqual(Object.keys(ALLOWED));
    expect(Object.keys(PENDING_MAX)).toEqual(Object.keys(ALLOWED));
    for (const r of cfg.rules) {
      expect(
        r.allowed.map((a) => a.path),
        `${r.id} の allowed`,
      ).toEqual(ALLOWED[r.id]);
      expect(r.pending.length, `${r.id} の pending は増えない`).toBeLessThanOrEqual(PENDING_MAX[r.id]!);
      expect(new Set(r.pending.map((x) => x.path)).size, `${r.id} の pending に同じ道が 2 つ無い`).toBe(
        r.pending.length,
      );
      for (const x of r.pending) {
        expect(["K-1623", "K-1624", "K-1625", "K-1626"], `${r.id} ${x.path}`).toContain(x.ticket);
        expect(existsSync(join(REPO_ROOT, "11_tickets", `${x.ticket}.md`)), `${x.ticket} のチケットが在る`).toBe(true);
      }
    }
    // 替えるチケットの changes: に、その名簿のファイルが全部載っている（名簿だけ在って、誰も替えない行が無い）
    for (const ticket of ["K-1623", "K-1624", "K-1625", "K-1626"]) {
      const md = read(`11_tickets/${ticket}.md`);
      const changes = /^changes: \[(.*)\]$/m.exec(md)?.[1] ?? "";
      const listed = new Set(changes.split(",").map((x) => x.trim()));
      const mine = new Set(cfg.rules.flatMap((r) => r.pending.filter((x) => x.ticket === ticket).map((x) => x.path)));
      for (const path of mine) expect(listed.has(path), `${ticket} の changes: に ${path}`).toBe(true);
    }
  });
  it("K1622-UT-013 見る置き場：画面（app・components・features・lib）と Claude のカードを読んでいる", () => {
    const cfg = loadConfig();
    const files = readFiles(REPO_ROOT, cfg);
    for (const must of [
      "apps/web/components/k/color-tag.tsx",
      "apps/web/features/F4/ticket-list/list-table.tsx",
      "apps/web/features/F7/gantt/gantt.css",
      "apps/mcp-ui/cards/list/model.ts",
    ])
      expect(files.has(must), must).toBe(true);
  });

  // ---- 検査そのもの（作り物のファイルで）
  const rule = (over: Partial<GateRule> = {}): GateRule => ({
    id: "old-names",
    what: "前の表を読んでいる",
    patterns: ["\\b(?:STAGE_TONE|stageTone)\\b"],
    extensions: [".ts", ".tsx"],
    allowed: [],
    pending: [],
    ...over,
  });
  const cfgOf = (...rules: GateRule[]): GateConfig => ({ roots: [], ignore: [], min_files: 1, rules });
  const filesOf = (o: Record<string, string>): Map<string, string> => new Map(Object.entries(o));

  it("K1622-UT-014 名簿に無いファイルが当たると赤（道と行を出す）・当たらなければ緑", () => {
    const bad = checkColors(cfgOf(rule()), filesOf({ "a/new.tsx": "const x = 1;\nconst t = stageTone(name);\n" }));
    expect(bad.bad).toHaveLength(1);
    expect(bad.bad[0]).toContain("a/new.tsx:2");
    expect(checkColors(cfgOf(rule()), filesOf({ "a/new.tsx": "const t = colorOf(stage);\n" })).bad).toEqual([]);
  });
  it("K1622-UT-015 pending のファイルは当たってよい。もう当たらない・ファイルが無いなら赤（名簿は減るだけ）", () => {
    const r = rule({ pending: [{ path: "a/old.tsx", ticket: "K-1623" }] });
    expect(checkColors(cfgOf(r), filesOf({ "a/old.tsx": "stageTone(n)" })).bad).toEqual([]);
    const done = checkColors(cfgOf(r), filesOf({ "a/old.tsx": "colorOf(s)" }));
    expect(done.bad).toHaveLength(1);
    expect(done.bad[0]).toContain("もう当たらない");
    const gone = checkColors(cfgOf(r), filesOf({ "a/other.tsx": "colorOf(s)" }));
    expect(gone.bad.join("\n")).toContain("ファイルが無い");
  });
  it("K1622-UT-016 allowed は理由が要る・pending は替えるチケットが要る・両方に在ると赤・無い allowed のファイルも赤", () => {
    const files = filesOf({ "a/part.tsx": "stageTone(n)", "a/old.tsx": "stageTone(n)" });
    const noReason = rule({
      allowed: [{ path: "a/part.tsx", reason: " " }],
      pending: [{ path: "a/old.tsx", ticket: "K-1" }],
    });
    expect(checkColors(cfgOf(noReason), files).bad.join("\n")).toContain("理由が無い");
    const noTicket = rule({
      allowed: [{ path: "a/part.tsx", reason: "部品" }],
      pending: [{ path: "a/old.tsx", ticket: "" }],
    });
    expect(checkColors(cfgOf(noTicket), files).bad.join("\n")).toContain("替えるチケット");
    const both = rule({
      allowed: [{ path: "a/old.tsx", reason: "部品" }],
      pending: [{ path: "a/old.tsx", ticket: "K-1623" }],
    });
    expect(checkColors(cfgOf(both), filesOf({ "a/old.tsx": "stageTone(n)" })).bad.join("\n")).toContain("両方に在る");
    const missing = rule({ allowed: [{ path: "a/none.tsx", reason: "部品" }] });
    expect(checkColors(cfgOf(missing), filesOf({ "a/x.tsx": "1" })).bad.join("\n")).toContain("ファイルが無い");
  });
  it("K1622-UT-017 注釈の中の名前では当たらない・文字の中の // は注釈にしない・見る拡張子でなければ当たらない", () => {
    const r = rule();
    expect(hitsOf(r, "a.tsx", "// stageTone は使わない\n/* STAGE_TONE */\nconst a = 1;")).toEqual([]);
    expect(hitsOf(r, "a.tsx", 'const u = "https://x/y"; const t = stageTone(n);')).toEqual([1]);
    expect(hitsOf(r, "a.css", "stageTone")).toEqual([]);
    expect(hitsOf(r, "a.tsx", "const myStageTone = 1; const stageTones = 2;")).toEqual([]);
  });
  it("K1622-UT-018 実の規則：前のクラス・--k-tag-*・data-color・Badge と data-f7-tone の直書きを見つける", () => {
    const cfg = loadConfig();
    const by = (id: string): GateRule => cfg.rules.find((r) => r.id === id)!;
    expect(hitsOf(by("old-names"), "x.tsx", "const t = kindTone(name, color);")).toEqual([1]);
    expect(hitsOf(by("old-classes"), "x.css", ".k-list-tag {\n}\n.k-f9s-pill[data-tone] {}")).toEqual([1, 3]);
    expect(hitsOf(by("old-classes"), "x.css", ".k-list-tags {}")).toEqual([]);
    expect(hitsOf(by("tag-vars"), "x.css", ".a { color: var(--k-tag-ink); }")).toEqual([1]);
    expect(hitsOf(by("data-color"), "x.tsx", "<span data-color={c} />")).toEqual([1]);
    expect(hitsOf(by("data-color"), "x.css", '[data-color="red"] {}')).toEqual([1]);
    expect(hitsOf(by("badge-tone"), "x.tsx", "<Badge tone={stageTone(s.name)}>{s.name}</Badge>")).toEqual([1]);
    expect(hitsOf(by("badge-tone"), "x.tsx", "<span data-f7-tone={toneOfKind(k)} />")).toEqual([1]);
    expect(hitsOf(by("badge-tone"), "x.tsx", '<Badge tone="success">保存しました</Badge>')).toEqual([]);
    expect(hitsOf(by("badge-tone"), "x.tsx", "<span data-f7-tone={personTone(id)} />")).toEqual([]);
  });
  it("K1622-UT-020 実の規則（見逃しを塞いだ形）：--k-pal-* の直読み・新しい「名前 → 色の鍵」の表・Chip に式の tone・data-f7-tone の式と色の鍵の字・組み立てたクラスの字・dataset.color・前の Look・.jsx と .mjs", () => {
    const cfg = loadConfig();
    const by = (id: string): GateRule => cfg.rules.find((r) => r.id === id)!;
    // --k-pal-*
    expect(hitsOf(by("pal-vars"), "x.css", ".a { background: var(--k-pal-teal-light-soft); }")).toEqual([1]);
    expect(hitsOf(by("pal-vars"), "x.tsx", 'const c = "var(--k-pal-red-solid)";')).toEqual([1]);
    expect(hitsOf(by("pal-vars"), "x.css", ".a { color: var(--k-color-text); }")).toEqual([]);
    // 名前 → 色の鍵の表（鍵が色の鍵でない物が 2 つ続く）
    expect(hitsOf(by("color-table"), "x.ts", 'const T = { todo: "gray", doing: "indigo", done: "green" };')).toEqual([
      1,
    ]);
    expect(hitsOf(by("color-table"), "x.ts", "const T = {\n  課題: 'orange',\n  QA: 'red',\n};")).toEqual([2]);
    expect(hitsOf(by("color-table"), "x.mjs", 'export const M = { "high": "red", "low": "gray" };')).toEqual([1]);
    // 色の鍵 → 何か（鍵が色の鍵）・1 つだけの値・データの行（color_key）は表ではない
    expect(hitsOf(by("color-table"), "x.ts", 'const N = { gray: "gray", red: "red" };')).toEqual([]);
    expect(hitsOf(by("color-table"), "x.ts", 'const one = { fallback: "gray" };')).toEqual([]);
    expect(
      hitsOf(
        by("color-table"),
        "x.ts",
        'const rows = [{ id: "1", color_key: "teal" }, { id: "2", color_key: "red" }];',
      ),
    ).toEqual([]);
    // Chip に式の tone（字の決め打ちは当たらない）
    expect(hitsOf(by("tone-var"), "x.tsx", "<Chip tone={t}>{name}</Chip>")).toEqual([1]);
    expect(hitsOf(by("tone-var"), "x.jsx", '<Chip\n  size="sm"\n  tone={pick(x)}\n/>')).toEqual([1]);
    expect(hitsOf(by("tone-var"), "x.tsx", '<Chip tone="indigo">藍</Chip>')).toEqual([]);
    // data-f7-tone：人の色でない式・色の鍵の字
    expect(hitsOf(by("tone-attr"), "x.tsx", "<span data-f7-tone={tone} />")).toEqual([1]);
    expect(hitsOf(by("tone-attr"), "x.tsx", "<span data-f7-tone={row.color} />")).toEqual([1]);
    expect(hitsOf(by("tone-attr"), "x.tsx", '<span data-f7-tone="teal-light" />')).toEqual([1]);
    expect(hitsOf(by("tone-attr"), "x.ts", "el.dataset.f7Tone = t;")).toEqual([1]);
    expect(hitsOf(by("tone-attr"), "x.tsx", "<span data-f7-tone={id ? personTone(id) : undefined} />")).toEqual([]);
    expect(hitsOf(by("tone-attr"), "x.tsx", '<span data-f7-tone="success" />')).toEqual([]);
    // 組み立てた字
    expect(hitsOf(by("old-classes"), "x.tsx", "const c = `k-${where}-tag`;")).toEqual([1]);
    expect(hitsOf(by("old-classes"), "x.tsx", 'const c = "k-list-" + "tag";')).toEqual([1]);
    expect(hitsOf(by("data-color"), "x.ts", "el.dataset.color = key;")).toEqual([1]);
    expect(hitsOf(by("data-color"), "x.ts", 'el.dataset["color"] = key;')).toEqual([1]);
    expect(hitsOf(by("data-color"), "x.mjs", 'el.setAttribute("data-color", key);')).toEqual([1]);
    // 前の Look
    expect(hitsOf(by("old-look"), "x.tsx", 'const look = { kind: "stage", name: s.name, key: s.key };')).toEqual([1]);
    expect(hitsOf(by("old-look"), "x.ts", "return { kind: 'priority', key: p.key, name: p.name };")).toEqual([1]);
    expect(hitsOf(by("old-look"), "x.tsx", 'const look = { kind: "person", id, name };')).toEqual([]);
    // 色の鍵つきの新しい形（ColorLook）は当たらない：colorOf の答え・16 の鍵の字・color の省いた書き方・折った行
    const look = by("old-look");
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "stage", name: s.name, color: colorOf(s) };')).toEqual([]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "kind", name: "請求", color: "brown" };')).toEqual([]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "stage", name: "未着手", color: "teal-light" };')).toEqual([]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "priority", name, color, dir: "up" };')).toEqual([]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "milestone", name: m.name, color };')).toEqual([]);
    expect(hitsOf(look, "x.ts", 'const l = {\n  kind: "stage",\n  name: s.name,\n  color: colorOf(s),\n};')).toEqual(
      [],
    );
    for (const k of COLOR_KEYS)
      expect(hitsOf(look, "x.tsx", `const l = { kind: "stage", name: "n", color: "${k}" };`), k).toEqual([]);
    // 前の形は赤のまま：color が無い（折った行も）・color が 16 の外の字・マスタの生の値を colorOf を通さずに渡す
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "kind", name: k.name };')).toEqual([1]);
    expect(hitsOf(look, "x.ts", 'const l = {\n  kind: "milestone",\n  name: m.name,\n  due,\n};')).toEqual([2]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "priority", key, name, tone: r.color_key as Tone };')).toEqual([1]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "kind", name: k.name, color: "#2F4B7C" };')).toEqual([1]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "stage", name: "n", color: "danger" };')).toEqual([1]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "stage", name: "n", color: "teal-dark" };')).toEqual([1]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "kind", name: k.name, color: k.color ?? null };')).toEqual([1]);
    expect(hitsOf(look, "x.tsx", 'const l = { kind: "option", name: o.name, color: o.color_key };')).toEqual([1]);
    // 次の物の color を借りて黙らない（color は同じ波かっこの中だけを見る）
    expect(
      hitsOf(look, "x.tsx", 'const a = [{ kind: "stage", name: "n" }, { kind: "plain", name: "m", color: "red" }];'),
    ).toEqual([1]);
    // 規則の中の 16 の鍵は契約の COLOR_KEYS と同じ（鍵が増えたら規則も足す）
    const listed = /\(\?!\(\?:([a-z|-]+)\)/.exec(look.patterns.find((x) => x.includes("gray|"))!)![1]!.split("|");
    expect(listed).toEqual([...COLOR_KEYS]);
    // .jsx・.mjs も見る（前の名前の規則）
    expect(hitsOf(by("old-names"), "x.jsx", "const t = stageTone(n);")).toEqual([1]);
    expect(hitsOf(by("old-names"), "x.mjs", "const t = STAGE_TONE[n];")).toEqual([1]);
    for (const r of cfg.rules)
      expect(
        r.extensions.some((e) => e === ".jsx"),
        `${r.id} は .jsx を見る`,
      ).toBe(true);
  });
  it("K1622-UT-019 見たファイルが少なすぎると赤（置き場の道が違って、何も見ずに緑にならない）", () => {
    const cfg = { ...cfgOf(rule()), min_files: 10 };
    expect(checkColors(cfg, filesOf({ "a.tsx": "1" })).bad.join("\n")).toContain("しか無い");
  });
});
