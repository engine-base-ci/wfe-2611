// K-1620「選べる色 16 の正本」の単体の試験（DB を使わない・ファイルの字と生成された物を比べる）。
// テストの名前の頭の行 ID（K1620-UT-…）は 11_tickets/K-1620.md の表の行に 1 対 1 で結ぶ。
//
// 決めること：
//   ① 鍵の一覧が 1 つ：正本（04_design/DESIGN-kaname.md の palette:・明るい／暗い）＝ 契約の COLOR_KEYS ＝ DB の鍵の表（移しの insert）＝ 鍵→16 進の関数
//      ＝ MCP の enum ＝ 口の契約の断片（05_flow/screen_api.d・scripts/ci/contract_shape.d）。並びも同じ
//   ② 設定の色の選び（apps/web）は K-1625 が 16 色に替えるまで前の 8 つ（＋優先度の 2 つ）を直に並べている。
//      その間は「16 の鍵（＋前の名前）の外を持たない」ことだけを見て、名簿（PICKERS_PENDING）に載せる。直に並べなくなった名簿の行は赤（K-1625 が名簿を空にする）
//   ③ コントラスト：16 色 × 明るい／暗いで、字／淡い地 4.5・濃い色／カードの地 3・棒の字／濃い色 4.5・期限切れの輪／カードの地 3 に届く
//   ④ 前の名前（danger・neutral）は 1 版だけ入力で受けて red・gray に直す（toColorKey）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COLOR_KEYS,
  COLOR_NAMES,
  DEFAULT_COLOR_KEY,
  LEGACY_COLOR_KEYS,
  isColorKey,
  toColorKey,
} from "@kaname/contracts";
import { tools as kindTools } from "../src/mcp/tools/ticket_settings_kinds.js";
import { tools as listTools } from "../src/mcp/tools/ticket_settings_lists.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string): string => readFileSync(`${ROOT}${p}`, "utf8");

const KEYS: readonly string[] = COLOR_KEYS;
const LEGACY: readonly string[] = Object.keys(LEGACY_COLOR_KEYS);

// ---- 正本を読む（根に yaml の部品が無いので、決まった形の行だけを読む）
interface Tone {
  solid: string;
  soft: string;
  ink: string;
  name?: string;
}
const DESIGN = read("04_design/DESIGN-kaname.md");
const FRONT = DESIGN.split(/^---$/m)[1] ?? "";
const DARK_AT = FRONT.search(/^dark:$/m);
const LIGHT = FRONT.slice(0, DARK_AT);
const DARK = FRONT.slice(DARK_AT);

/** `<字下げ>palette:` の下に続く `<鍵>: { … }` の行（注釈の行は飛ばし、字下げが戻ったら終わり） */
function paletteOf(src: string, indent: string): Map<string, Tone> {
  const lines = src.split("\n");
  const at = lines.findIndex((l) => l === `${indent}palette:`);
  const out = new Map<string, Tone>();
  if (at < 0) return out;
  for (const l of lines.slice(at + 1)) {
    if (l.trim() === "" || l.trim().startsWith("#")) continue;
    if (!l.startsWith(`${indent}  `)) break;
    const m = /^\s+([a-z][a-z0-9-]*): \{(.*)\}\s*$/.exec(l);
    if (!m) throw new Error(`palette の行が読めない: ${l}`);
    const get = (k: string): string | undefined => new RegExp(`${k}: "([^"]+)"`).exec(m[2]!)?.[1];
    const solid = get("solid");
    const soft = get("soft");
    const ink = get("ink");
    if (!solid || !soft || !ink) throw new Error(`palette の値が足りない: ${l}`);
    const name = get("name");
    out.set(m[1]!, { solid, soft, ink, ...(name ? { name } : {}) });
  }
  return out;
}
/** 色のトークン 1 つ（`<字下げ><名前>: "#RRGGBB"`） */
function tokenOf(src: string, indent: string, name: string): string {
  const m = new RegExp(`^${indent}${name}: "(#[0-9A-Fa-f]{6})"`, "m").exec(src);
  if (!m) throw new Error(`色のトークン ${name} が無い`);
  return m[1]!;
}
const PAL_LIGHT = paletteOf(LIGHT, "");
const PAL_DARK = paletteOf(DARK, "  ");

// ---- コントラスト（WCAG 2.x の相対輝度）
const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function lum(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** 文の中の、引用符つきの小文字の鍵を順に */
const quoted = (s: string): string[] => [...s.matchAll(/["']([a-z][a-z0-9-]*)["']/g)].map((m) => m[1]!);

describe("K-1620 選べる色の鍵は 1 つの一覧", () => {
  it("K1620-UT-001 正本の palette:（明るい・暗い）と契約の COLOR_KEYS は同じ 16 個・同じ並び・名前も同じ", () => {
    expect(KEYS).toHaveLength(16);
    expect(new Set(KEYS).size).toBe(16);
    expect([...PAL_LIGHT.keys()]).toEqual(KEYS);
    expect([...PAL_DARK.keys()]).toEqual(KEYS);
    for (const k of COLOR_KEYS) expect(PAL_LIGHT.get(k)!.name, k).toBe(COLOR_NAMES[k]);
    // 前からの 8 つは鍵の名前を残す
    for (const k of ["indigo", "teal", "amber", "coral", "sage", "plum", "lavender", "teal-light"])
      expect(KEYS, k).toContain(k);
    expect(DEFAULT_COLOR_KEY).toBe("gray");
  });

  it("K1620-UT-002 DB の鍵の表（移しの insert）と、鍵→16 進の関数は同じ 16 個・同じ並び・名前と明るい濃い値も正本と同じ", () => {
    const sql = read("packages/db/migrations/20261224130000_color_keys.sql");
    const ins = /insert into app\.color_keys \(key, name, position\) values([\s\S]*?)on conflict/.exec(sql)?.[1] ?? "";
    const rows = [...ins.matchAll(/\('([a-z0-9-]+)', '([^']+)', (\d+)\)/g)].map((m) => ({
      key: m[1]!,
      name: m[2]!,
      position: Number(m[3]),
    }));
    expect(rows.map((r) => r.key)).toEqual(KEYS);
    for (const r of rows) expect(r.name, r.key).toBe(COLOR_NAMES[r.key as keyof typeof COLOR_NAMES]);
    expect(rows.map((r) => r.position)).toEqual([...rows.map((r) => r.position)].sort((a, b) => a - b));
    const hexFn = /function app\.tone_hex\(p_key text\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)?.[1] ?? "";
    const pairs = [...hexFn.matchAll(/when '([a-z0-9-]+)' then '(#[0-9A-F]{6})'/g)].map((m) => [m[1]!, m[2]!]);
    expect(pairs.map((p) => p[0])).toEqual(KEYS);
    for (const [k, hex] of pairs) expect(hex, k).toBe(PAL_LIGHT.get(k!)!.solid);
  });

  it("K1620-UT-015 移しの順：グループ（scopes）の check を外すのは、前の値の移しの後・自分の外部キーを足す直前（scopes の排他の錠を移しの間持たない）。種別・状態・優先度の check は値の移しの前に外す。移しは scopes を書かない", () => {
    const sql = read("packages/db/migrations/20261224130000_color_keys.sql")
      .replace(/^\s*--.*$/gm, "")
      .replace(/\s+/g, " ");
    const once = (part: string): number => {
      expect(sql.split(part).length - 1, part).toBe(1);
      return sql.indexOf(part);
    };
    const firstMove = once("update ticket_priorities set color_key = 'red'");
    const lastMove = once("update ticket_kinds set color_key = color_key");
    for (const t of ["ticket_kinds_color_key", "ticket_stages_color_key", "ticket_priorities_color_key"])
      expect(once(`drop constraint if exists ${t}_check`), t).toBeLessThan(firstMove);
    const drop = once("alter table scopes drop constraint if exists scopes_color_check;");
    const add = once("alter table scopes add constraint scopes_color_fk");
    expect(drop).toBeGreaterThan(lastMove);
    expect(add).toBeGreaterThan(drop);
    // 外してから足すまでの間に、ほかの表の文を挟まない
    expect(sql.slice(drop, add)).not.toMatch(/(update|insert into|alter table) (?!scopes)/i);
    expect(sql).not.toMatch(/update (public\.)?scopes/i);
  });

  it("K1620-UT-013 16 進 → 鍵の 2 つの表（DB の app.ticket_kind_color_key_from_hex・画面の lib/api/kind-color.ts）：今の 16 の値は正本の明るい濃い値と同じ組・前の 8 色の値は同じ名前の鍵（読みで色を寄せない）", () => {
    const sql = read("packages/db/migrations/20261224130000_color_keys.sql");
    const fn =
      /function app\.ticket_kind_color_key_from_hex\(p_hex text\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)?.[1] ?? "";
    const db = new Map([...fn.matchAll(/when '(#[0-9A-F]{6})' then '([a-z0-9-]+)'/g)].map((m) => [m[1]!, m[2]!]));
    const web = new Map(
      [...read("apps/web/lib/api/kind-color.ts").matchAll(/"(#[0-9A-F]{6})": "([a-z0-9-]+)"/g)].map((m) => [
        m[1]!,
        m[2]!,
      ]),
    );
    // 今の 16：正本の値 → その鍵（DB も画面も）
    for (const k of KEYS) {
      const hex = PAL_LIGHT.get(k)!.solid;
      expect(db.get(hex), `DB ${k} ${hex}`).toBe(k);
      expect(web.get(hex), `画面 ${k} ${hex}`).toBe(k);
    }
    // 前の 8 色（20261125014400 の値）は同じ名前の鍵のまま
    const OLD: Record<string, string> = {
      "#2F4B7C": "indigo",
      "#186F69": "teal",
      "#7E570D": "amber",
      "#A34A3E": "coral",
      "#516F46": "sage",
      "#6B3F5E": "plum",
      "#6B5B99": "lavender",
      "#537E7B": "teal-light",
    };
    for (const [hex, k] of Object.entries(OLD)) {
      expect(db.get(hex), `DB ${hex}`).toBe(k);
      expect(web.get(hex), `画面 ${hex}`).toBe(k);
    }
    // DB の表は、今の 16 ＋ 前から受けていた 10（前の 8 色 ＋ #B45309・#6D4AA6）だけ。新しい既定の色へ寄せる組（orange・red・violet への読み）を持たない
    expect(db.size).toBe(26);
    expect(db.get("#B45309")).toBe("amber");
    expect(db.get("#6D4AA6")).toBe("lavender");
    // 新しい会社の既定の種別は鍵で決める（app.ticket_kind_first_color）
    const first = /function app\.ticket_kind_first_color\(p_name text\)[\s\S]*?\$\$([\s\S]*?)\$\$/.exec(sql)?.[1] ?? "";
    expect([...first.matchAll(/when '([^']+)' then '([a-z0-9-]+)'/g)].map((m) => [m[1], m[2]])).toEqual([
      ["タスク", "teal"],
      ["課題", "orange"],
      ["QA", "red"],
      ["会議", "violet"],
    ]);
  });

  it("K1620-UT-014 契約の参照の形（TicketKindRef・TicketStageRef・TicketPriorityRef・ScopeRef・MilestoneRef）の color_key は、契約の COLOR_KEYS と同じ 16・同じ並び（ScopeRef だけ null 可）", () => {
    const src = read("05_flow/screen_api.py");
    const list = /^COLOR_KEYS = \[([^\]]*)\]$/m.exec(src)?.[1] ?? "";
    expect([...list.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1])).toEqual(KEYS);
    const types = read("packages/contracts/src/types.ts");
    for (const ref of ["TicketKindRef", "TicketStageRef", "TicketPriorityRef", "ScopeRef", "MilestoneRef"]) {
      const line = new RegExp(`^export type ${ref} = \\{(.*)\\};$`, "m").exec(types)?.[1] ?? "";
      const union = /color_key: ([^;}]*)/.exec(line)?.[1]?.trim() ?? "";
      const parts = union.split(" | ");
      expect(
        parts.filter((x) => x !== "null").map((x) => x.replaceAll('"', "")),
        ref,
      ).toEqual(KEYS);
      expect(parts.includes("null"), `${ref} の null`).toBe(ref === "ScopeRef");
      expect(line, `${ref} の鍵は必須（? が無い）`).not.toContain("?:");
    }
  });

  it("K1620-UT-003 MCP の道具の色の enum：状態と種別は 16・優先度は 16 ＋ 前の名前 2 つ（1 版だけ）", () => {
    const enumOf = (all: readonly { name: string; inputSchema: unknown }[], tool: string): unknown => {
      const t = all.find((x) => x.name === tool);
      expect(t, tool).toBeDefined();
      const props = (t!.inputSchema as { properties: Record<string, { enum?: unknown }> }).properties;
      return props["color_key"]!.enum;
    };
    for (const n of ["create_ticket_stage", "update_ticket_stage"]) expect(enumOf(listTools, n), n).toEqual(KEYS);
    for (const n of ["create_ticket_priority", "update_ticket_priority"])
      expect(enumOf(listTools, n), n).toEqual([...KEYS, ...LEGACY]);
    for (const n of ["create_ticket_kind", "update_ticket_kind"]) expect(enumOf(kindTools, n), n).toEqual(KEYS);
  });

  it("K1620-UT-004 口の契約の断片（種別 K-704・状態 K-705・ひな形 K-1010 は 16／優先度 K-1423 は 16 ＋ 前の名前）", () => {
    const want: Record<string, readonly string[]> = {
      "K-704": KEYS,
      "K-705": KEYS,
      "K-1010": KEYS,
      "K-1423": [...KEYS, ...LEGACY],
    };
    for (const [id, keys] of Object.entries(want)) {
      for (const dir of ["05_flow/screen_api.d", "scripts/ci/contract_shape.d"]) {
        const src = read(`${dir}/${id}.py`);
        // 色の並び：gray で始まり pink（優先度は neutral）で終わる、角かっこか丸かっこの中の一覧
        const lists = [...src.matchAll(/[[(]\s*((?:["'][a-z0-9-]+["'],?\s*){8,})[\])]/g)]
          .map((m) => quoted(m[1]!))
          .filter((l) => l.includes("indigo"));
        expect(lists.length, `${dir}/${id}.py に色の一覧が在る`).toBeGreaterThan(0);
        for (const l of lists) expect(l, `${dir}/${id}.py`).toEqual(keys);
      }
    }
  });

  it("K1620-UT-005 前の名前（danger・neutral）は入力だけで受けて今の鍵に直る・16 の外は undefined", () => {
    expect(LEGACY_COLOR_KEYS).toEqual({ danger: "red", neutral: "gray" });
    expect(toColorKey("danger")).toBe("red");
    expect(toColorKey("neutral")).toBe("gray");
    for (const k of COLOR_KEYS) {
      expect(toColorKey(k)).toBe(k);
      expect(isColorKey(k)).toBe(true);
    }
    for (const bad of ["crimson", "Danger", "#2F4B7C", "", " teal", 7, null, undefined, {}]) {
      expect(toColorKey(bad), String(bad)).toBeUndefined();
      expect(isColorKey(bad), String(bad)).toBe(false);
    }
    // 前の名前は鍵そのものではない（DB には入らない）
    for (const k of LEGACY) expect(isColorKey(k), k).toBe(false);
  });
});

/**
 * 設定の色の選びで、まだ 16 色に替えていない所（K-1625 が替えて、この名簿を空にする）。
 * mark：その一覧が始まる所の字／extra：16 の鍵のほかに持ってよい名前（優先度の前の名前）
 */
const PICKERS_PENDING: readonly { file: string; mark: string; extra: readonly string[] }[] = [
  { file: "apps/web/features/F9/settings/kinds-shape.ts", mark: "export const TONE_KEYS = [", extra: [] },
  { file: "apps/web/features/F9/settings/views.tsx", mark: "export const TONES: readonly {", extra: [] },
  { file: "apps/web/features/F9/settings/priority-panel.tsx", mark: "const PRIORITY_TONES: readonly {", extra: LEGACY },
  {
    file: "apps/web/features/F9/settings/priorities-shape.ts",
    mark: "const PRIORITY_TONE_KEYS: readonly string[] = [",
    extra: LEGACY,
  },
  { file: "apps/web/features/F12/ops2/template-item-dialog.tsx", mark: "export const TONES: readonly {", extra: [] },
];
/** 一覧の中身（mark から、行の頭の `]` まで）の、色の鍵らしい字 */
function pickerKeys(src: string, mark: string): string[] | null {
  const at = src.indexOf(mark);
  if (at < 0) return null;
  const rest = src.slice(at + mark.length);
  const end = rest.search(/\]( as const)?;/);
  const body = end < 0 ? rest : rest.slice(0, end);
  // { tone: "x", name: "…" }・{ key: "x", … }・"x" の 3 つの形
  const objs = [...body.matchAll(/(?:tone|key): "([a-z0-9-]+)"/g)].map((m) => m[1]!);
  return objs.length > 0 ? objs : quoted(body);
}

describe("K-1620 設定の色の選び（K-1625 まで前の一覧のまま）", () => {
  it("K1620-UT-006 まだ替えていない設定の色の一覧は、16 の鍵（優先度は ＋ 前の名前）の外を持たない", () => {
    for (const p of PICKERS_PENDING) {
      const keys = pickerKeys(read(p.file), p.mark);
      expect(keys, `${p.file}：一覧が無くなった。名簿（PICKERS_PENDING）から外す（K-1625）`).not.toBeNull();
      expect(keys!.length, `${p.file}：一覧が空`).toBeGreaterThan(0);
      const ok = new Set([...KEYS, ...p.extra]);
      expect(
        keys!.filter((k) => !ok.has(k)),
        `${p.file}：16 の鍵の外`,
      ).toEqual([]);
    }
  });
});

describe("K-1620 選べる色のコントラスト（16 色 × 明るい／暗い）", () => {
  const themes = [
    { name: "明るい", pal: PAL_LIGHT, src: LIGHT, indent: "  " },
    { name: "暗い", pal: PAL_DARK, src: DARK, indent: "    " },
  ] as const;
  for (const t of themes) {
    const card = tokenOf(t.src, t.indent, "card");
    const bar = tokenOf(t.src, t.indent, "on-palette-solid");
    const ring = tokenOf(t.src, t.indent, "error");
    it(`K1620-UT-008 ${t.name}：字／淡い地は 4.5 以上（タグの字・12px）`, () => {
      for (const [k, v] of t.pal) expect(ratio(v.ink, v.soft), `${k} ${v.ink}/${v.soft}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`K1620-UT-009 ${t.name}：濃い色／カードの地は 3 以上（丸・棒の形）`, () => {
      for (const [k, v] of t.pal) expect(ratio(v.solid, card), `${k} ${v.solid}/${card}`).toBeGreaterThanOrEqual(3);
    });
    it(`K1620-UT-010 ${t.name}：棒の字／濃い色は 4.5 以上（ガントの棒の上の字）`, () => {
      for (const [k, v] of t.pal) expect(ratio(bar, v.solid), `${k} ${bar}/${v.solid}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`K1620-UT-011 ${t.name}：期限切れの輪（error）／カードの地は 3 以上`, () => {
      expect(ratio(ring, card), `${ring}/${card}`).toBeGreaterThanOrEqual(3);
    });
  }
  it("K1620-UT-012 測り方そのもの：白と黒は 21・同じ色は 1・届かない組は落ちる", () => {
    expect(ratio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(ratio("#777777", "#777777")).toBe(1);
    // 届かない例（淡い地の上の濃い色そのまま＝字には使えない）
    expect(ratio("#B0890E", "#FAEFD6")).toBeLessThan(4.5);
  });
});
