"use client";
// チケットを押したときの 3 段の窓（v1.0.4 の下絵・R6・R11・Backlog の見本）。
//   ① side：一覧（自分に関わるもの・一覧・カレンダー・ガント）の上に重なり、画面の右端にきっちり出る窓。頭は 左に「↗ 中央で開く」、右に「…」「×」。
//   ② center：画面の真ん中に大きく重なる窓。頭の右に「このチケットに移動する」（③ 全画面の頁 /tickets/<id>）と「×」。
//   どちらも中だけがスクロールする（頭は止まったまま）。
//   ① side は modal でない（answer=202d095f085f）：背の一覧は読み上げからも隠さず押せる（押した行に中身を替えるのは呼び手）。
//     窓の外を押しても・焦点が外へ移っても閉じない（disablePointerDismissal）。閉じるのは × と Esc。被せは見た目だけで押しを通す。
//   ② center は modal：背は押せない・読み上げから隠れる。閉じるのは × と Esc と窓の外を押す（Base UI が持つ）。閉じると押した行に戻る。
//   「…」は呼び手が more に渡す（詳細の頁の「…」と同じ並び・answer=202d095f085f）。渡さなければ押せない形。
//   窓の中の箱・窓の上の小窓での Esc はそちらだけを閉じ、窓は開いたまま
//   動きは部品の中に 1 つだけ（design-system §10）：呼び手は「次の段へ」「閉じる」の行き先だけを渡す
import { Dialog as D } from "@base-ui/react/dialog";
import { Ellipsis, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import "./ticket-peek.css";

export type PeekPlace = "side" | "center";

export interface TicketPeekProps {
  place: PeekPlace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 読み上げの窓の名前（番号と題名） */
  label: string;
  /** side の「中央で開く」（② へ） */
  onExpand?: () => void;
  /** center の「このチケットに移動する」の道（③ /tickets/<id>）。まだ分からない・見つからないときは渡さない（リンクを出さない） */
  pageHref?: string;
  /** ほかの操作（「…」の中身ごと）。無ければ押せない「…」 */
  more?: ReactNode;
  children: ReactNode;
}

function MoreOff() {
  return (
    <button
      type="button"
      className="k-peek-icon"
      aria-label="ほかの操作"
      title="ほかの操作"
      aria-disabled="true"
      tabIndex={-1}
    >
      <Ellipsis size={16} aria-hidden="true" />
    </button>
  );
}

function CloseButton() {
  return (
    <D.Close className="k-peek-icon" aria-label="閉じる" title="閉じる（Esc）">
      <X size={16} aria-hidden="true" />
    </D.Close>
  );
}

export function TicketPeek({ place, open, onOpenChange, label, onExpand, pageHref, more, children }: TicketPeekProps) {
  // 開いたときの焦点は窓そのもの（頭のボタンに乗せない：Enter で次の段へ進まないように・Dialog と同じ考え）
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <D.Root
      open={open}
      onOpenChange={(o, d) => {
        // 窓の中で開いたメニュー・選ぶ欄（.k-popup-layer）や、窓の上の小窓（.k-dialog）での Esc はそちらだけを閉じる。
        //   Next は React の根を document に置くので、箱の中で止めても窓の Esc の聞き手まで届く（窓ごと閉じない）
        const at = (d.event?.target as Element | null | undefined)?.closest?.(".k-popup-layer, .k-dialog");
        if (!o && d.reason === "escape-key" && at) {
          d.cancel();
          return;
        }
        onOpenChange(o);
      }}
      modal={place === "center"}
      disablePointerDismissal={place === "side"}
    >
      <D.Portal>
        <D.Backdrop className="k-peek-backdrop" data-place={place} />
        <D.Popup ref={popupRef} initialFocus={popupRef} className="k-root k-peek" data-place={place} aria-label={label}>
          <div className="k-peek-head">
            {place === "side" ? (
              <button type="button" className="k-peek-act" onClick={onExpand} title="中央で開く">
                <Maximize2 size={14} aria-hidden="true" />
                中央で開く
              </button>
            ) : null}
            <span className="k-peek-head-end">
              {place === "center" && pageHref ? (
                <Link className="k-peek-act" href={pageHref as never}>
                  このチケットに移動する
                </Link>
              ) : null}
              {place === "side" ? (more ?? <MoreOff />) : null}
              <CloseButton />
            </span>
          </div>
          <div className="k-peek-body">{children}</div>
        </D.Popup>
      </D.Portal>
    </D.Root>
  );
}
