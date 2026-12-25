// K-1916・K-1917 届いた招待の小窓・新しいワークスペースの小窓の値（口の答え → 行と文）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { acceptRefusal, inviteRows, untilOf, workspaceNameOk } from "../features/F10/account/workspace-dialogs-shape";

describe("K-1916 届いた招待の行", () => {
  it("K1916-UT-001 口の答えを行にする（id の無い行は捨てる）", () => {
    const rows = inviteRows({
      invitations: [
        { id: "i1", workspace_name: "A 社", inviter_name: "田中", expires_at: "2026-12-31T00:00:00Z" },
        { workspace_name: "id なし" },
      ],
      total: 2,
    });
    expect(rows).toEqual([{ id: "i1", workspace: "A 社", inviter: "田中", until: "12/31 まで" }]);
  });
  it("K1916-UT-002 形が違う答えは 0 行", () => {
    expect(inviteRows(null)).toEqual([]);
    expect(inviteRows({ invitations: "x" })).toEqual([]);
  });
  it("K1916-UT-003 期限の字：日付で読めなければ空", () => {
    expect(untilOf("2027-01-05T10:00:00Z")).toBe("1/5 まで");
    expect(untilOf("")).toBe("");
    expect(untilOf(undefined)).toBe("");
  });
  it("K1916-UT-004 404 は「この招待はもう使えません」", () => {
    expect(acceptRefusal("not_found", "NOT_FOUND")).toBe("この招待はもう使えません");
  });
});

describe("K-1917 新しいワークスペースの名前", () => {
  it("K1917-UT-001 前後の空白を落として 1〜120 字だけ作れる", () => {
    expect(workspaceNameOk("")).toBe(false);
    expect(workspaceNameOk("   ")).toBe(false);
    expect(workspaceNameOk(" A ")).toBe(true);
    expect(workspaceNameOk("あ".repeat(120))).toBe(true);
    expect(workspaceNameOk("あ".repeat(121))).toBe(false);
  });
});
