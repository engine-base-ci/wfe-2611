// K-1598「試験の土台 setupMe は、無い hooks のファイルの名前を黙って読み飛ばさない」の単体の試験（DB は使わない）。
// テストの名前の頭の行 ID（K1598-…）は 11_tickets/K-1598.md の表の行に 1 対 1 で結ぶ。
//   読み飛ばすと口が 501 のままになり、その土台を使う試験は原因の見えない形で全部落ちる。名前の確かめは setupMe を呼んだ所（beforeAll を足す前）で行う
import { describe, expect, it } from "vitest";
import { setupMe } from "./me.harness.js";

describe("K-1598 setupMe × 無い hooks のファイルの名前", () => {
  it("K1598-UT-001 1 つ目の引数が無い名前：throw（文に apps/api/src/hooks/<名前> が出る）", () => {
    expect(() => setupMe("k1598-no-such-hooks.ts")).toThrow(
      "hooks のファイルが無い：apps/api/src/hooks/k1598-no-such-hooks.ts",
    );
  });

  it("K1598-UT-002 1 つ目は在る名前・extraHooks に無い名前が 1 つ：throw（文に無い方の名前が出る）", () => {
    expect(() => setupMe("me-profile.ts", { extraHooks: ["me-notify.ts", "k1598-no-such-extra.ts"] })).toThrow(
      "hooks のファイルが無い：apps/api/src/hooks/k1598-no-such-extra.ts",
    );
  });
});
