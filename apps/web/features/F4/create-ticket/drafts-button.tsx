"use client";
// 作る画面の頭の［下書き N］と下書きの一覧の小窓（K-1472・D-128.183・answer=f0f11d744245）。正の絵は下絵 v104-controls の create-drafts-open。
//   頭のボタン：一覧の口の答えの前は「下書き」で押せない形。N 件なら「下書き N」（0 件は押せない形で出す・隠さない）。読めなかったら「下書き」で押せる
//   小窓「下書き」：本人の下書きを口の答えの並び（新しい順）に。題名（空なら「題名なし」）・書いた日時（日本時間の MM/DD HH:MM）・［開く］［消す］
//   ［開く］は呼び手に任せる（書きかけなら K-1471 の確かめを通して /tickets?new=1&draft=<id> へ）。いま開いている下書きの行の［開く］は押せない形
//   ［消す］は確かめてから残す口の discard を 1 回（二度押しで 1 本）。一覧はこの部品が持ち、消せたら行を消して数を減らす。
//     失敗は小窓の中に知らせ（行と数はそのまま）・401 は入り直し。消した下書きが今の作る面の物なら呼び手に知らせる（id を替える）
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Callout, Confirm, Dialog, Loading } from "@/components/k";
import { discardDraft, readDraftList, type DraftList } from "./draft";
import { readDraftBody } from "./draft-shape";

interface DraftRow {
  id: string;
  title: string;
  at: string;
}
/** 一覧の状態：答えの前（null）・読めなかった・行 */
type Rows = null | "failed" | DraftRow[];

const UNTITLED = "題名なし";
const DELETE_FAILED = "下書きを消せませんでした。もう一度押してください";

/** 書いた日時（ISO）を日本時間の MM/DD HH:MM に。読めなければ空 */
export function jstStamp(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(t)) return "";
  const s = new Date(t + 9 * 3600_000).toISOString();
  return `${s.slice(5, 7)}/${s.slice(8, 10)} ${s.slice(11, 16)}`;
}

/** 一覧の口の答えを行に（口の断り・通信の失敗は読めなかった） */
function rowsOf(r: DraftList): Rows {
  if (!r?.ok) return "failed";
  const data = r.data as unknown as { draft_id: string; body: unknown; saved_at?: string | null }[];
  return data.map((d) => {
    const title = (d.body ? (readDraftBody(d.body).title ?? "") : "").trim();
    return { id: d.draft_id, title: title || UNTITLED, at: jstStamp(d.saved_at) };
  });
}

export interface DraftsButtonProps {
  /** 一覧の口の答え（最初は先読みの答え・作り直したときは読み直した答え） */
  list: Promise<DraftList>;
  /** いま作る面で開いている下書きの id */
  currentId: string;
  /** ［開く］：その下書きを開く（呼び手が確かめと移りを持つ） */
  onOpen: (id: string) => void;
  /** いま開いている下書きを消した */
  onDeletedCurrent: () => void;
  /** 消す口でログインが切れていた */
  onExpired: () => void;
}

export function DraftsButton({ list, currentId, onOpen, onDeletedCurrent, onExpired }: DraftsButtonProps) {
  const [rows, setRows] = useState<Rows>(null);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [delFailed, setDelFailed] = useState(false);
  /** 消す口を呼んでいる間（二度押しを、描き直しを待たずに止める） */
  const sending = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const take = useCallback((p: Promise<DraftList>) => {
    const settle = async () => {
      let got: Rows;
      try {
        got = rowsOf(await p);
      } catch {
        // 一覧の口が投げた（通信の失敗）：読めなかったとして小窓に知らせと［もう一度］を出す（K1472-UI-011）
        got = "failed";
      }
      if (alive.current) setRows(got);
    };
    void settle();
  }, []);
  useEffect(() => {
    setRows(null);
    take(list);
  }, [list, take]);

  const retry = () => {
    setRows(null);
    take(readDraftList());
  };

  const discard = async () => {
    const id = target;
    if (!id || sending.current) return;
    sending.current = true;
    setBusy(true);
    setDelFailed(false);
    const got = await discardDraft(id);
    sending.current = false;
    if (!alive.current) return;
    setBusy(false);
    setTarget(null);
    if (got === "expired") return onExpired();
    if (got === "failed") return setDelFailed(true);
    setRows((cur) => (Array.isArray(cur) ? cur.filter((r) => r.id !== id) : cur));
    if (id === currentId) onDeletedCurrent();
  };

  const count = Array.isArray(rows) ? rows.length : null;
  const usable = rows === "failed" || (count !== null && count > 0);
  return (
    <>
      <Button
        variant="outlined"
        size="sm"
        type="button"
        data-part="drafts-open"
        aria-haspopup="dialog"
        disabled={!usable}
        aria-disabled={!usable || undefined}
        onClick={() => {
          if (usable) setOpen(true);
        }}
      >
        {count === null ? "下書き" : `下書き ${count}`}
      </Button>
      {open ? (
        <Dialog
          title="下書き"
          open
          onOpenChange={(o) => {
            if (!o) {
              setOpen(false);
              setDelFailed(false);
            }
          }}
        >
          {rows === "failed" ? (
            <>
              <Callout tone="danger">下書きを読み込めませんでした</Callout>
              <Button variant="outlined" size="sm" type="button" onClick={retry}>
                もう一度
              </Button>
            </>
          ) : rows === null ? (
            <Loading delayMs={0} />
          ) : (
            <>
              {delFailed ? <Callout tone="danger">{DELETE_FAILED}</Callout> : null}
              <ul className="k-create-drafts" aria-label="下書きの一覧">
                {rows.map((r) => {
                  const own = r.id === currentId;
                  return (
                    <li key={r.id} className="k-create-draft">
                      <span className="k-create-draft-title">{r.title}</span>
                      <span className="k-create-draft-at">{r.at}</span>
                      <span className="k-create-draft-acts">
                        <Button
                          variant="outlined"
                          size="sm"
                          type="button"
                          disabled={own}
                          aria-disabled={own || undefined}
                          onClick={() => {
                            if (own) return;
                            setOpen(false);
                            onOpen(r.id);
                          }}
                        >
                          開く
                        </Button>
                        <Button variant="ghost" size="sm" type="button" onClick={() => setTarget(r.id)}>
                          消す
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <Confirm
            open={target !== null}
            onOpenChange={(o) => {
              if (!o) setTarget(null);
            }}
            onConfirm={() => void discard()}
            busy={busy}
            tone="danger"
            title="この下書きを消しますか"
            description="消した下書きは元に戻せません"
            confirmLabel="消す"
          />
        </Dialog>
      ) : null}
    </>
  );
}
