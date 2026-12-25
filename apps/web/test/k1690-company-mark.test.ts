// K-1690「会社の印の字は、入力された名前の最初の 1 字」「人の色は人の id から」の単体の試験（純粋な関数・ファイルの突き合わせ）。
//   行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { initialOf } from "../components/k/tone";
import { fallbackOrgRow, whoOf } from "../features/F10/account/me-menu-shape";
import { toLogEntry, type AuditEntryAnswer } from "../features/F10/ws/audit-shape";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

const entry: AuditEntryAnswer = {
  id: "a",
  occurred_at: "2026-12-05T00:00:00Z",
  kind: null,
  action: "workspace.renamed",
  actor: { id: "m1", name: "高本 聖斗" },
  target: null,
  text: "名前を変えた",
  reason: null,
  device: null,
  step_up: false,
  deleted: false,
  via: null,
};

describe("K-1690 会社の印と人の色", () => {
  it("K1690-UT-005 会社の印の字：株式会社エンジンベース＝株・エンジンベース株式会社＝エ・ENGINE BASE＝E・engine＝e（大文字にしない）・前の空白は数えない・空は空。切り替えの一覧も同じ字", () => {
    const names = ["株式会社エンジンベース", "エンジンベース株式会社", "ENGINE BASE", "engine", " 合同会社ミナト", ""];
    expect(names.map(initialOf)).toEqual(["株", "エ", "E", "e", "合", ""]);
    expect(names.map((n) => fallbackOrgRow(n).mark)).toEqual(["株", "エ", "E", "e", "合", ""]);
  });

  it("K1690-UT-006 会社の種類の字（株式会社など）を名前から外す決めが、features・components・lib に 1 つも無い", () => {
    const bad = ["features", "components", "lib"]
      .flatMap((d) => walk(join(WEB, d)))
      .filter((f) => /\/\^?\(\??:?株式会社\|/.test(readFileSync(f, "utf8")))
      .map((f) => relative(WEB, f));
    expect(bad).toEqual([]);
  });

  it("K1690-UT-007 自分のメニューの人：答えの前は外枠から渡した id を持つ（丸の色が外枠と同じ）。渡さなければ id の欄を持たない", () => {
    expect(whoOf(null, "高本", "m1")).toMatchObject({ id: "m1", name: "高本" });
    expect(whoOf(null, "高本")).not.toHaveProperty("id");
  });

  it("K1690-UT-008 記録の行：起こした人が居れば id と名前を持つ（Claude からの操作も同じ・who は名前で始まる）。居ない行（Kaname）・名前が空の行は持たない", () => {
    for (const via of [null, "claude"] as const) {
      const e = toLogEntry({ ...entry, via });
      expect(e.person).toEqual({ id: "m1", name: "高本 聖斗" });
      expect(e.who.startsWith("高本 聖斗")).toBe(true);
    }
    expect(toLogEntry({ ...entry, actor: null })).not.toHaveProperty("person");
    expect(toLogEntry({ ...entry, actor: { id: "m1", name: " " } })).not.toHaveProperty("person");
  });
});
