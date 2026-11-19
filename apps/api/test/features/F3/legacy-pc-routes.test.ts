// K-367「前の PC をつなぐ画面 /setup/bridge/legacy と、その画面だけが使う前の道すじを消す」の単体の試験（本番と同じ bootApi）。
// 名前の頭の行 ID（K367-API-…）は 11_tickets/K-367.md の表に 1 対 1 で結ぶ。PC を外すのは契約の口 revokeMyDevice（K-362）へ移った。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupLogin } from "../F1/login.harness.js";

const h = setupLogin("k367");

describe("K-367 前の道すじを消した", () => {
  it("K367-API-001 前の外す道すじ POST /api/auth-ext/agent/bridge-revoke は 404（ログインしていなくても 401 でなく、道そのものが無い）", async () => {
    const r = await h.req("POST", "/api/auth-ext/agent/bridge-revoke", { session_id: randomUUID() });
    expect(r.status).toBe(404);
  });
});
