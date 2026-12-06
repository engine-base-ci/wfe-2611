"use client";
// 本人確認の取り直しを「パスキーで聞くかパスワードで聞くか」決める所（K-1316・D-128.162）。画面ごとに写さず、ここ 1 つで決める。
//   運営の人（/ops の下・StepUpWhoProvider who="ops"）は読まずにいつもパスキー（D-128.70・answer=89257512ae53）。
//   会社の人は安全の設定（getMySecurity）を 1 回読み、has_password が真偽で読めたときだけ形を決める。
//   読めない（403・503・網の切れ・形の違い）は黙ってパスワードにせず unread（E-AUTH-023・［もう一度］・answer=8d027f9f5b17）。401 は expired。
//   自分で安全の設定を読んでいる画面は、読んだ形を StepUp の known で渡す（読み直さない）
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";
import { call } from "@/lib/api/call";

export type StepUpWho = "ops" | "member";
export interface StepUpShape {
  /** 2 段階を付けている（6 けたも打つ） */
  withCode: boolean;
  /** パスワードが無い（パスキーで確かめる） */
  withPasskey: boolean;
}
export type StepUpRead = { kind: "ok"; shape: StepUpShape } | { kind: "expired" } | { kind: "unread" };

/** 運営の人の形（いつもパスキー・6 けたなし） */
export const OPS_SHAPE: StepUpShape = { withCode: false, withPasskey: true };
/** 確かめ方を読めなかったときの文（正本 07_qa/test-specs/errors.d/K-1316.json） */
export const UNREAD_ERROR = "E-AUTH-023";

/** 確かめ方を読む。例外は外に出さない */
export async function readStepUpShape(who: StepUpWho, screenId: string): Promise<StepUpRead> {
  if (who === "ops") return { kind: "ok", shape: OPS_SHAPE };
  try {
    const r = await call("getMySecurity", { screenId, keepOn401: true });
    if (!r.ok) return r.status === 401 ? { kind: "expired" } : { kind: "unread" };
    const data = r.data as unknown as { has_password?: unknown; two_factor?: unknown } | null | undefined;
    if (!data || typeof data.has_password !== "boolean") return { kind: "unread" };
    return { kind: "ok", shape: { withCode: data.two_factor === true, withPasskey: data.has_password === false } };
  } catch {
    return { kind: "unread" };
  }
}

const WhoContext = createContext<StepUpWho>("member");

/** 子の取り直しの小窓が、運営の人か会社の人かを知る文脈（既定は会社の人） */
export function StepUpWhoProvider({ who, children }: { who: StepUpWho; children: ReactNode }) {
  return <WhoContext.Provider value={who}>{children}</WhoContext.Provider>;
}

export type StepUpShapeState =
  { kind: "reading" } | { kind: "ok"; shape: StepUpShape } | { kind: "unread" } | { kind: "expired" };

/** 読めなかったことを鍵に残さない（data にせず失敗として持ち、［もう一度］と開き直しで読み直す） */
class ShapeMiss extends Error {
  constructor(readonly kind: "unread" | "expired") {
    super(kind);
  }
}

/** StepUp の中だけが使う。known があればそれ、運営は OPS_SHAPE、会社の人は開いてから 1 回読む（同じ頁では読み直さない） */
export function useStepUpShape(
  open: boolean,
  screenId: string,
  known?: StepUpShape,
): { state: StepUpShapeState; retry: () => void } {
  const who = useContext(WhoContext);
  const fixed = known ?? (who === "ops" ? OPS_SHAPE : undefined);
  const q = useQuery({
    queryKey: ["step-up-shape"],
    queryFn: async () => {
      const r = await readStepUpShape("member", screenId);
      if (r.kind !== "ok") throw new ShapeMiss(r.kind);
      return r.shape;
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    enabled: open && fixed === undefined,
  });
  const retry = () => void q.refetch();
  if (fixed) return { state: { kind: "ok", shape: fixed }, retry };
  if (q.data && !q.isFetching) return { state: { kind: "ok", shape: q.data }, retry };
  if (q.isError && !q.isFetching) {
    const kind = q.error instanceof ShapeMiss ? q.error.kind : "unread";
    return { state: { kind }, retry };
  }
  return { state: { kind: "reading" }, retry };
}
