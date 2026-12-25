// K-1916・K-1917 一覧から招待を受ける・新しいワークスペースを作る口の、DB を使わない所（答えの言い換え・名前の整え）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。DB を通す試験（K1916-API-001〜・K1917-API-001〜・K1918-API-001〜）は別ファイル
import { describe, expect, it } from "vitest";
import { replyOfAccept } from "../src/features/F10/me/accept-invitation.js";
import { WORKSPACE_NAME_MAX, workspaceNameOf } from "../src/features/F10/me/create-workspace.js";

describe("K-1916 acceptMyInvitation の答え", () => {
  it("K1916-UT-101 受けられた：200 と tenant_id・joined", () => {
    expect(replyOfAccept({ tenant_id: "t1", joined: true })).toEqual({
      status: 200,
      body: { data: { tenant_id: "t1", joined: true } },
    });
  });
  it("K1916-UT-102 無い・自分宛てでない・知らない言葉：同じ 404", () => {
    for (const error of ["not_found", "revoked", "used", "???"]) {
      expect(replyOfAccept({ error })).toEqual({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
    }
  });
  it("K1916-UT-103 期限切れは 410・E-INV-003／もう入っているは 409・E-INV-007／端末が無いは 401", () => {
    expect(replyOfAccept({ error: "expired" })).toMatchObject({ status: 410, body: { code: "E-INV-003" } });
    expect(replyOfAccept({ error: "already_member" })).toMatchObject({ status: 409, body: { code: "E-INV-007" } });
    expect(replyOfAccept({ error: "no_session" }).status).toBe(401);
  });
});

describe("K-1917 createMyWorkspace の名前", () => {
  it("K1917-UT-101 前後の空白を落とす", () => {
    expect(workspaceNameOf({ name: "  新しい会社  " })).toBe("新しい会社");
  });
  it("K1917-UT-102 空・空白だけ・字でない・長すぎは null", () => {
    expect(workspaceNameOf({ name: "" })).toBeNull();
    expect(workspaceNameOf({ name: "　 " })).toBeNull();
    expect(workspaceNameOf({ name: 1 })).toBeNull();
    expect(workspaceNameOf(null)).toBeNull();
    expect(workspaceNameOf({ name: "あ".repeat(WORKSPACE_NAME_MAX + 1) })).toBeNull();
    expect(workspaceNameOf({ name: "あ".repeat(WORKSPACE_NAME_MAX) })).toHaveLength(WORKSPACE_NAME_MAX);
  });
});
