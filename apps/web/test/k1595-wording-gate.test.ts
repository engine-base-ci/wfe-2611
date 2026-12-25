// K-1595「節目 → マイルストーン、会社が足す項目 → 追加項目」の試験（字を読むだけ・ブラウザなし・DB なし）。
// テストの名前の頭の行 ID（K1595-…）は 11_tickets/K-1595.md の表に 1 対 1 で結ぶ。
// 検査 scripts/ci/wording_gate.py を単体の試験の組（vitest）から流す：前の呼び方が人に出る字の出どころに戻ったら、ここが赤になる。
// テストはチケットと一緒に書き、実装中は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CATALOG } from "@kaname/errors";
import { describe, expect, it } from "vitest";
import { PART_NAME } from "@/features/F12/ops2/template-edit-shape";
import { MILESTONE_GONE } from "@/features/F4/items/prop-reject";
import { ROOT } from "./_lib/wait-class";

const GATE = join(ROOT, "scripts", "ci", "wording_gate.py");

/** 検査を流す（答えの番号と出した字）。python3 が起こせない・止められたときは、黙って赤・緑を決めずにその訳で落とす */
function gate(args: readonly string[]): { status: number | null; out: string } {
  const r = spawnSync("python3", [GATE, ...args], { cwd: ROOT, encoding: "utf8" });
  if (r.error) throw new Error(`wording_gate.py を流せない：${r.error.message}`);
  if (r.status === null) throw new Error(`wording_gate.py が合図で止まった：${r.signal ?? "?"}`);
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** 作りものの木に 1 ファイルだけ置いて検査を流す */
function gateOn(rel: string, text: string): { status: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "k1595-"));
  try {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text, "utf8");
    return gate(["--root", dir]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("K-1595 言葉の検査（wording_gate.py）", () => {
  it("K1595-WG-001 木の全部：人に出る字の出どころに「節目」と、会社が足す項目の前の呼び方が 1 つも無い（緑・0 で終わる）", () => {
    const r = gate([]);
    expect(r.out).toContain("wording_gate：緑");
    expect(r.status).toBe(0);
  });

  it("K1595-WG-002 検査の自己試験：作りものの木で、赤を 1 つずつ起こし、通す物を通す（緑・0 で終わる）", () => {
    const r = gate(["--selftest"]);
    expect(r.out).toContain("wording_gate --selftest：緑");
    expect(r.out).not.toMatch(/^NG /m);
    expect(r.status).toBe(0);
  });

  it.each([
    ["K1595-WG-003", "W1", "apps/web/features/F7/x.tsx", 'export const A = "節目はまだありません";\n'],
    ["K1595-WG-004", "W2", "apps/api/src/mcp/tools/x.ts", 'export const A = "会社の項目を読む";\n'],
    ["K1595-WG-005", "W3", "apps/web/features/F9/x.tsx", 'export const A = "項目を足す";\n'],
    [
      "K1595-WG-006",
      "W4",
      "apps/web/features/F9/settings/fields-container.tsx",
      'export const A = "値が入っている項目は、型を変えられません";\n',
    ],
    ["K1595-WG-009", "W1", "04_design/canvas/X.dc.html", "<span>節目</span>\n"],
    ["K1595-WG-010", "W1", "packages/db/migrations/20270101000000_x.sql", "select '節目';\n"],
    ["K1595-WG-011", "W2", "apps/web/features/F4/y.tsx", "// 会社で足す項目・ユーザー定義の項目\n"],
    ["K1595-WG-012", "W4", "apps/web/features/F4/items/custom-rows.tsx", 'export const A = "この項目は必須です";\n'],
  ])("%s 前の呼び方を 1 つ置くと赤（%s・1 で終わり、ファイルと行と直し方を出す）", (_id, rule, rel, text) => {
    const r = gateOn(rel, text);
    expect(r.status).toBe(1);
    expect(r.out).toContain(`${rule} ${rel}:1`);
    expect(r.out).toContain("直し方：");
    expect(r.out).toContain("wording_gate：赤 1");
  });

  it("K1595-WG-007 新しい呼び方と、ほかの意味の「項目」は通す（マイルストーン・追加項目・確認項目を足す・項目の変更・別の会社の項目）", () => {
    const r = gateOn(
      "apps/web/features/F4/x.tsx",
      [
        'export const A = "マイルストーン";',
        'export const B = "追加項目を足す";',
        'export const C = "確認項目を足す";',
        'export const D = "項目の変更";',
        "// 別の会社の項目は 404",
        'export const E = "台帳に項目を足す";',
        "export const F = (n: string): string => `戻せなかった項目「${n}」`;",
        "",
      ].join("\n"),
    );
    expect(r.out).toContain("wording_gate：緑");
    expect(r.status).toBe(0);
  });

  it("K1595-WG-008 見るファイルが 1 つも無い木は赤（黙って緑にしない・1 で終わる）", () => {
    const r = gateOn("11_tickets/K-1.md", "節目\n");
    expect(r.status).toBe(1);
    expect(r.out).toContain("見るファイルが 1 つも無い");
  });
});

describe("K-1595 字の出どころ（新しい呼び方）", () => {
  it("K1595-UN-001 エラーの正本：マイルストーンの文（E-MIL-001〜005）は「マイルストーン」、追加項目の文（E-FLD-001・003・004／E-FMS-001・002・003・005）は「追加項目」と書く", () => {
    const text = (id: string): string => `${CATALOG[id]?.message ?? ""}／${CATALOG[id]?.action ?? ""}`;
    for (const id of ["E-MIL-001", "E-MIL-002", "E-MIL-003", "E-MIL-004", "E-MIL-005"]) {
      expect(text(id), id).toContain("マイルストーン");
      expect(text(id), id).not.toContain("節目");
    }
    for (const id of ["E-FLD-001", "E-FLD-003", "E-FLD-004", "E-FMS-001", "E-FMS-002", "E-FMS-003", "E-FMS-005"]) {
      expect(CATALOG[id]?.message, id).toContain("追加項目");
      expect(text(id).replaceAll("追加項目", ""), id).not.toContain("項目");
    }
    expect(CATALOG["E-FMS-001"]?.message).toBe("同じ名前の追加項目がすでにあります");
    expect(CATALOG["E-MIL-002"]?.message).toBe("マイルストーンは 200 までです");
  });

  it("K1595-UN-002 画面の定数：運営のひな形の配るもの field は「追加項目」・選べないマイルストーンの文は「マイルストーンを選び直してください」", () => {
    expect(PART_NAME).toEqual({ kind: "種別", state: "状態", field: "追加項目" });
    expect(MILESTONE_GONE).toBe("マイルストーンを選び直してください");
  });
});
