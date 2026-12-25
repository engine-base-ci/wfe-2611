// K-1690「外枠の口 getShell が会社のロゴの url を返す」の試験（本物の DB・本物のローカルの置き場。土台 me.harness.ts）。
//   行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { describe, expect, it } from "vitest";
import { image, setupMe, type P } from "./me.harness.js";

const h = setupMe("me-avatar.ts", { extraHooks: ["shell.ts", "workspace-logo.ts"] });
for (const op of ["getShell", "uploadWorkspaceLogo"]) h.limits[op] = 10_000;

type Row = Record<string, unknown>;
async function data(r: Response): Promise<Row> {
  expect(r.status, await r.clone().text()).toBeLessThan(300);
  return (await h.json(r)).data as Row;
}
const workspace = async (p: P) => (await data(await h.call(p, "GET", "/shell")))["workspace"] as Row;

describe("K-1690 外枠の口のロゴ", () => {
  it("K1690-API-001 ロゴが無い会社は workspace に logo_url の欄が無い（id と name だけ）。ロゴを置くと、管理者にもメンバーにも同じ参照の url が付く", async () => {
    await h.ready();
    const w = await h.world();
    expect(Object.keys(await workspace(w.admin)).sort()).toEqual(["id", "name"]);
    const form = new FormData();
    form.set("file", new File([image("png", 2048)], "logo.png", { type: "image/png" }));
    const put = (await data(await h.call(w.admin, "POST", "/workspace/logo", { form })))["logo"] as Row;
    const path = new URL(String(put["url"])).pathname;
    for (const p of [w.admin, w.member]) {
      const url = new URL(String((await workspace(p))["logo_url"]));
      expect(url.pathname).toBe(path);
      expect(url.searchParams.get("sig")).toBeTruthy();
    }
  });
});
