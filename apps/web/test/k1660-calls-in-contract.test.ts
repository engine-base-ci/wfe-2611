// K-1660：画面が表の名前で呼ぶ口（api.list／get／create／update／remove）は、全部が契約（registry の ENDPOINTS）に在る（remove は契約では delete）。
//   無い組は呼んだ時に投げるだけなので、型では止まらず「押すと必ず失敗するボタン」が画面に残る（「タスクにする」・D-128.112 で外した口）。
//   読む先が空でも緑にならないよう、在る呼び出し（members の一覧）を拾えている事も見る
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ENDPOINTS } from "@kaname/contracts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CALL = /\bapi\s*\.\s*(list|get|create|update|remove)\s*(?:<[^()]*>)?\(\s*["'`]([a-z_]+)["'`]/g;

/** 画面の src にある「api.<操作>("<表>"」を全部 */
function calls(): { at: string; kind: string; table: string }[] {
  const files = execFileSync("git", ["ls-files", "-z", "--", "apps/web"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((f) => /^apps\/web\/(app|components|features|lib)\/.*\.tsx?$/.test(f));
  return files.flatMap((f) =>
    [...readFileSync(join(ROOT, f), "utf8").matchAll(CALL)].map((m) => ({
      at: f,
      kind: m[1] === "remove" ? "delete" : m[1]!,
      table: m[2]!,
    })),
  );
}

describe("K-1660 画面が呼ぶ口は契約に在る", () => {
  it("K1660-UT-001 契約に無い表と操作の組を画面が呼んでいない", () => {
    const missing = calls().filter((c) => !ENDPOINTS.some((e) => e.table === c.table && e.kind === c.kind));
    expect(missing).toEqual([]);
  });

  it("K1660-UT-002 拾い方が生きている（在る呼び出し members の一覧を拾う）", () => {
    expect(calls()).toContainEqual({ at: "apps/web/components/ai/composer.tsx", kind: "list", table: "members" });
  });

  it("K1660-UT-003 返事の操作に「タスクにする」が無く、コピー・書き出す・手元に落とすは残る", () => {
    const src = readFileSync(join(ROOT, "apps/web/components/ai/conversation.tsx"), "utf8");
    expect(src).not.toMatch(/data-to-task|タスクにする/);
    for (const keep of ["data-export", "data-download", "copyText(m.text)"]) expect(src).toContain(keep);
  });
});
