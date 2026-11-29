// K-1316「本人確認の確かめ方を決める所を 1 つにする」の単体の試験（readStepUpShape・作り物の call）。
// テストの名前の頭の行 ID（K1316-UNIT-…）は 11_tickets/K-1316.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 試験が決める形（K-1316 が決める本体・features/F1/security/step-up-shape.tsx）:
//   ・readStepUpShape(who, screenId) → { kind: "ok", shape: { withCode, withPasskey } } | { kind: "expired" } | { kind: "unread" }
//   ・運営（who "ops"）は口を呼ばずにいつもパスキー（answer=89257512ae53）
//   ・顧客（who "member"）は getMySecurity を 1 回。has_password が真偽で読めたときだけ形を返す。
//     読めない（403・503・網の切れ・形が違う）ときは黙ってパスワードにせず unread（answer=8d027f9f5b17）・401 は expired
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callMock = vi.fn();
vi.mock("@/lib/api/call", () => ({ call: (...a: unknown[]) => callMock(...a) }));

const { readStepUpShape, OPS_SHAPE, UNREAD_ERROR } = await import("../features/F1/security/step-up-shape");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SRC = JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
  errors: { id: string; message?: string }[];
};

const ok = (data: Record<string, unknown>) => ({ ok: true, status: 200, data, meta: {} });
const err = (status: number, code: string, kind: string) => ({
  ok: false,
  status,
  kind,
  code,
  message: null,
  fields: {},
  retryAfterSec: null,
  body: { code },
});
const SEC = { passkeys: [], two_factor_required: false, backup_codes_left: null, mfa_pending: false };

beforeEach(() => callMock.mockReset());

describe("K-1316 本人確認の確かめ方を決める所（readStepUpShape）", () => {
  it("K1316-UNIT-001 運営（ops）：口を 1 回も呼ばず、いつもパスキー（6 けたなし）", async () => {
    const r = await readStepUpShape("ops", "ops-team");
    expect(r).toEqual({ kind: "ok", shape: { withCode: false, withPasskey: true } });
    expect(OPS_SHAPE).toEqual({ withCode: false, withPasskey: true });
    expect(callMock).not.toHaveBeenCalled();
  });

  it("K1316-UNIT-002 顧客・パスワードなし（パスキーだけ）：getMySecurity を画面の印と keepOn401 で 1 回・パスキー", async () => {
    callMock.mockResolvedValueOnce(ok({ ...SEC, has_password: false, two_factor: false }));
    const r = await readStepUpShape("member", "credentials");
    expect(r).toEqual({ kind: "ok", shape: { withCode: false, withPasskey: true } });
    expect(callMock).toHaveBeenCalledTimes(1);
    expect(callMock).toHaveBeenCalledWith("getMySecurity", { screenId: "credentials", keepOn401: true });
  });

  it("K1316-UNIT-003 顧客・パスワードと 2 段階：パスワードと 6 けた", async () => {
    callMock.mockResolvedValueOnce(ok({ ...SEC, has_password: true, two_factor: true }));
    expect(await readStepUpShape("member", "members")).toEqual({
      kind: "ok",
      shape: { withCode: true, withPasskey: false },
    });
  });

  it("K1316-UNIT-004 顧客・パスワードだけ（2 段階なし）：パスワードだけ", async () => {
    callMock.mockResolvedValueOnce(ok({ ...SEC, has_password: true, two_factor: false }));
    expect(await readStepUpShape("member", "members")).toEqual({
      kind: "ok",
      shape: { withCode: false, withPasskey: false },
    });
  });

  it("K1316-UNIT-005 読めない 403（運営のセッションで顧客の口を読んだときと同じ答え）：パスワードに倒さず unread", async () => {
    callMock.mockResolvedValueOnce(err(403, "FORBIDDEN", "forbidden"));
    expect(await readStepUpShape("member", "members")).toEqual({ kind: "unread" });
  });

  it("K1316-UNIT-006 読めない 503：unread", async () => {
    callMock.mockResolvedValueOnce(err(503, "E-PAGE-003", "failed"));
    expect(await readStepUpShape("member", "members")).toEqual({ kind: "unread" });
  });

  it("K1316-UNIT-007 網が切れた（call が投げる）：例外を外に出さず unread", async () => {
    callMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(readStepUpShape("member", "members")).resolves.toEqual({ kind: "unread" });
  });

  it("K1316-UNIT-008 200 でも形が違う（has_password が無い・真偽でない・data が null）：どれも unread", async () => {
    callMock.mockResolvedValueOnce(ok({ ...SEC, two_factor: false }));
    expect(await readStepUpShape("member", "m")).toEqual({ kind: "unread" });
    callMock.mockResolvedValueOnce(ok({ ...SEC, has_password: "false", two_factor: false }));
    expect(await readStepUpShape("member", "m")).toEqual({ kind: "unread" });
    callMock.mockResolvedValueOnce({ ok: true, status: 200, data: null, meta: {} });
    expect(await readStepUpShape("member", "m")).toEqual({ kind: "unread" });
  });

  it("K1316-UNIT-009 ログインが切れた 401：expired（読めないの文ではなく入り直しの文の側）", async () => {
    callMock.mockResolvedValueOnce(err(401, "UNAUTHENTICATED", "unauthenticated"));
    expect(await readStepUpShape("member", "members")).toEqual({ kind: "expired" });
  });

  it("K1316-UNIT-010 読めないときの文は正本の E-AUTH-023 で、「もう一度」を含む", () => {
    expect(UNREAD_ERROR).toBe("E-AUTH-023");
    const src = SRC.errors.find((e) => e.id === "E-AUTH-023");
    expect(src, "正本に E-AUTH-023 が無い").toBeTruthy();
    expect(src!.message).toMatch(/読めませんでした/);
    expect(src!.message).toMatch(/もう一度/);
  });
});
