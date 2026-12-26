// 記録の「消した」の行の「戻す」（K-1943）。消したチケットを口 restoreTicket で戻す（消した本人・そのグループのマネージャー・管理者・30 日以内）。
//   1 回に 1 つ（待つ間はほかの「戻す」も押せない）。戻したら記録を読み直す。断られたら口の文（E-DEL-040〜043）を行に出す
import { useState } from "react";
import type { Ops } from "@kaname/contracts";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR } from "@/components/k";
import { call } from "@/lib/api/call";
import type { LogEntry, RestoreNote } from "./log";
import { SCREEN } from "./use-audit";

export const RESTORED = "戻しました";
const textOf = (code: string): string => CATALOG[code]?.message ?? "";

export function useRestore(reload: () => void): {
  onRestore: (e: LogEntry) => void;
  restoring: string | null;
  note: RestoreNote | null;
} {
  const [restoring, setRestoring] = useState<string | null>(null);
  const [note, setNote] = useState<RestoreNote | null>(null);
  const onRestore = (e: LogEntry): void => {
    if (restoring !== null || !e.restoreId) return;
    setRestoring(e.id);
    setNote(null);
    const fail = (text: string): void => setNote({ id: e.id, text, ok: false });
    void call("restoreTicket", {
      params: { id: e.restoreId },
      body: {} as unknown as Ops["restoreTicket"]["body"],
      screenId: SCREEN,
    })
      .then((r) => {
        if (r.ok) {
          setNote({ id: e.id, text: RESTORED, ok: true });
          reload();
        } else if (r.kind !== "unauthenticated") fail(r.message || textOf(r.code) || textOf(PAGE_ERROR.down));
      })
      .catch(() => fail(textOf(PAGE_ERROR.loadFailed)))
      .finally(() => setRestoring(null));
  };
  return { onRestore, restoring, note };
}
