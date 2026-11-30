// K-1393「段 v1.0.1 が足した k580-create-links.spec.ts:401 の型の誤り（あるかもしれない links の .length を ? なしで読む）を直し、apps/web の型の誤り 0 を段の全部の CI で見る」の検査（試験だけの葉・ブラウザなし）。
// 行 ID（K1393-TY-001）は 11_tickets/K-1393.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = join(__dirname, "..");
const TSC = createRequire(join(WEB, "package.json")).resolve("typescript/bin/tsc");
/** 読んだ spec の下限（何も読まずに緑にしない）。apps/web/tests の *.spec.ts は 300 本を超える */
const MIN_SPECS = 300;
const K580 = "tests/k/k580-create-links.spec.ts";

describe("K-1393 apps/web の型（spec を含む）", () => {
  it("K1393-TY-001 apps/web の tsc --noEmit（tsconfig のまま・spec を含む）で型の誤りが 0。読んだ spec が 300 本以上で、その中に k580-create-links.spec.ts が在る", () => {
    const r = spawnSync(process.execPath, [TSC, "--noEmit", "--incremental", "false", "-p", WEB, "--listFiles"], {
      cwd: WEB,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    const lines = out.split("\n");
    const errors = lines.filter((l) => /error TS\d+:/.test(l));
    const specs = lines.filter((l) => /\/apps\/web\/tests\/.+\.spec\.ts$/.test(l.trim()));
    expect(errors, errors.join("\n")).toEqual([]);
    expect(r.status, out.slice(-2000)).toBe(0);
    expect(specs.length).toBeGreaterThanOrEqual(MIN_SPECS);
    expect(specs.some((l) => l.trim().endsWith(`/apps/web/${K580}`))).toBe(true);
  }, 180_000);
});
