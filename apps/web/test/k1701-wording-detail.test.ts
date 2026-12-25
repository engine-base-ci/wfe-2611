// K-1701「画面の「くわしく」を漢字の「詳しく」にそろえる」の試験（字を読むだけ・ブラウザなし・DB なし）。
//   木の全部に無いことは検査 scripts/ci/wording_gate.py の W5 が見る（K1595-WG-001 が木の全部に流す）。ここは W5 が赤と緑を出し分けることを見る
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "./_lib/wait-class";

const GATE = join(ROOT, "scripts", "ci", "wording_gate.py");
const FILE = "apps/web/features/F10/x.tsx";

/** 作りものの木に 1 ファイルだけ置いて検査を流す */
function gateOn(text: string): { status: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "k1701-"));
  try {
    const p = join(dir, FILE);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text, "utf8");
    const r = spawnSync("python3", [GATE, "--root", dir], { encoding: "utf8" });
    if (r.error) throw r.error;
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("K-1701 「詳しく」は漢字で書く", () => {
  it.each(["くわしく", "くわしい説明"])(
    "K1701-WG-001 ひらがなの「%s」を置くと赤（W5・ファイルと行と直し方を出す）",
    (word) => {
      const r = gateOn(`export const A = "${word}";\n`);
      expect(r.status).toBe(1);
      expect(r.out).toContain(`W5 ${FILE}:1`);
      expect(r.out).toContain("直し方：「くわしく」→「詳しく」");
    },
  );

  it("K1701-WG-002 漢字の「詳しく」は通す", () => {
    const r = gateOn('export const A = "詳しく";\n');
    expect(r.out).toContain("wording_gate：緑");
    expect(r.status).toBe(0);
  });
});
