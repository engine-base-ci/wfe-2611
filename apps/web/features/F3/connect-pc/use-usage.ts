"use client";
// 「PC と使った量」の使った量を読む（K-1960・口 getMyUsage）。箱を出す間に 1 回読む（enabled が true になった時）。
//   読めなかった時は値を出さず、正本の文の番号だけを返す（箱の中に 1 行で出す）。
//   何も出さない失敗：ログイン切れ（401・外枠が扱う）・口がまだ無い（404・501・画面より古い API）・見られない（403）。箱は空のまま
import { useEffect, useState } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k/error-of";
import { call, type CallErr } from "@/lib/api/call";
import { usageViewOf, type UsageView } from "./usage-text";

export interface UsageState {
  view: UsageView | null;
  /** 読めなかった時の正本の番号（E-PAGE-003 など）。読めた・読み中・ログイン切れは null */
  failed: string | null;
}
const IDLE: UsageState = { view: null, failed: null };
const QUIET: ReadonlySet<CallErr["kind"]> = new Set(["unauthenticated", "not_found", "forbidden", "not_built"]);

/** 失敗の答え → 箱に出す正本の番号（正本に無い番号は「読み込めませんでした」の番号に寄せる）。出さない失敗は null */
export function failedCodeOf(r: Pick<CallErr, "kind" | "code">): string | null {
  if (QUIET.has(r.kind)) return null;
  return CATALOG[r.code] ? r.code : PAGE_ERROR.loadFailed;
}

export function useUsage(enabled: boolean): UsageState {
  const [state, setState] = useState<UsageState>(IDLE);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void (async () => {
      const r = await call("getMyUsage", { screenId: "bridge-setup" });
      if (!alive) return;
      if (r.ok) setState({ view: usageViewOf(r.data), failed: null });
      else setState({ view: null, failed: failedCodeOf(r) });
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}
