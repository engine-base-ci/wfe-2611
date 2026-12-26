"use client";
// 運営の 1 社の画面：中を見ている間の箱と、見るだけの小窓 2 つをつなぐ（K-1934・D-192.17）。
//   箱の［開く（見るだけ）］で一覧（listOpsPeekItems）→ 行の［開く］で 1 件（getOpsPeekItem・本文まで）→［一覧へ戻る］。
//   口は小窓を開いたときだけ呼ぶ（読むたびに運営の記録と顧客の記録に残る）。一覧へ戻るときは読み直さない
import { useState } from "react";
import { PeekItemDialog, PeekListDialog, PeekPanel, type PeekReadState } from "./peek-views";
import { peekItemView, peekRowView, type PeekKind } from "./peek-shape";
import { usePeekItem, usePeekItems, type PeekRead } from "./use-ops-peek-items";

const stateOf = (q: { isPending: boolean; data?: PeekRead<unknown> | undefined }): PeekReadState =>
  q.isPending || !q.data ? "loading" : q.data.kind;

export function WsPeek({ id, name }: { id: string; name: string }) {
  const [kind, setKind] = useState<PeekKind | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const list = usePeekItems(id, kind);
  const item = usePeekItem(itemId);
  const close = () => {
    setItemId(null);
    setKind(null);
  };
  const rows = list.data?.kind === "ok" ? list.data.data.map(peekRowView) : [];
  const one = item.data?.kind === "ok" ? peekItemView(item.data.data) : null;
  return (
    <>
      <PeekPanel onOpen={setKind} />
      {kind !== null && itemId === null ? (
        <PeekListDialog
          kind={kind}
          target={name}
          state={stateOf(list)}
          rows={rows}
          onPick={setItemId}
          onClose={close}
        />
      ) : null}
      {kind !== null && itemId !== null ? (
        <PeekItemDialog
          kind={kind}
          target={name}
          state={stateOf(item)}
          title={one?.title ?? ""}
          sub={one?.sub ?? ""}
          body={one?.body ?? null}
          onBack={() => setItemId(null)}
          onClose={close}
        />
      ) : null}
    </>
  );
}
