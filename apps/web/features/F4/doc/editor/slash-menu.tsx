"use client";
// 行の頭の「/」の小窓の描き（K-1452）。動き（絞る・↑↓ Enter・押せない形・入れる命令）は slash.ts の置き場を読むだけ。
//   DOM は下絵の SlashMenu（notion-parts.tsx・K-1450）と同じ形：.k-slash（listbox）の直の子は p.k-slash-head と .k-slash-item（option）の並び。
//   0 件のときは頭の次に p.k-slash-empty。見た目は notion.css の k-slash-*（editor.css で浮く置き方に戻す）。
//   置き方：@base-ui/react の Popover（Portal・Positioner・Popup）。打っている行の箱を仮の anchor にして下・左揃え（行の上へは回さない）・
//   左右は画面に収める・高さは行の下の画面の残り（Positioner の --available-height を editor.css が使う・.k-slash 自身を縦に送る）。
//   置き場所の style は Positioner が書き、この部品は DOM の style を書かない。開く・閉じるは slash.ts の状態だけで決める。
//   項目を押しても焦点は本文に残す（押す前に焦点を動かさない）。本文と小窓の外を押すと閉じる
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/react";
import { Popover } from "@base-ui/react/popover";
import { SLASH_QUERY_CLASS, closeSlash, pickSlash, slashStore, type SlashSnapshot } from "./slash";

const HEAD = "部品";
const NO_HIT = "当てはまる部品はありません";
const OFF_TITLE = "まだ使えません";
const EDITOR_BOX = ".k-f4d-editor";

const noop = () => () => {};
const none = (): SlashSnapshot | null => null;
/** 行の上へは回さない（K1452-UI-013）・左右は画面に収める */
const AVOID = { side: "none", align: "shift", fallbackAxisSide: "none" } as const;

/** 打っている行の箱（横は「/」の左・縦は段の 1 行目の行の箱。「/」は段の字の始まりにしか無いので、打っている行は段の 1 行目） */
function lineRect(editor: Editor): DOMRect {
  const deco = editor.view.dom.querySelector<HTMLElement>(`.${SLASH_QUERY_CLASS}`);
  if (!deco) return new DOMRect();
  const r = deco.getBoundingClientRect();
  const block = deco.parentElement;
  if (!block) return r;
  const cs = getComputedStyle(block);
  const lh = Number.parseFloat(cs.lineHeight);
  if (!Number.isFinite(lh)) return r;
  const top =
    block.getBoundingClientRect().top + Number.parseFloat(cs.borderTopWidth) + Number.parseFloat(cs.paddingTop);
  return new DOMRect(r.left, top, r.width, Math.max(lh, r.bottom - top));
}

export interface SlashMenuProps {
  editor: Editor | null;
}

export function SlashMenu({ editor }: SlashMenuProps) {
  const store = editor ? slashStore(editor) : null;
  const snap = useSyncExternalStore(store?.subscribe ?? noop, store?.get ?? none, none);
  const ref = useRef<HTMLDivElement>(null);
  const open = !!editor && !!snap;

  // 仮の anchor：打っている行の箱（Suggestion の clientRect は字の高さしか無いので使わない）
  const anchor = useMemo(
    () => (editor ? { getBoundingClientRect: () => lineRect(editor), contextElement: editor.view.dom } : null),
    [editor],
  );

  // ↑↓ で選んだ項目を見える所へ送る
  useEffect(() => {
    if (!open || !ref.current || !snap || snap.selected < 0) return;
    ref.current
      .querySelector<HTMLElement>(`[role="option"]:nth-of-type(${snap.selected + 1})`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, snap]);

  // 本文と小窓の外を押すと閉じる
  useEffect(() => {
    if (!open || !editor) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (ref.current?.contains(target) || editor.view.dom.contains(target)) return;
      closeSlash(editor);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, editor]);

  if (!open || !editor || !snap || !anchor) return null;
  return (
    // 開く・閉じるは slash.ts の状態だけ（Root の閉じる知らせでは閉じない＝本文の中を押しても閉じない）
    <Popover.Root open modal={false}>
      <Popover.Portal container={editor.view.dom.closest<HTMLElement>(EDITOR_BOX)}>
        <Popover.Positioner
          className="k-popup-layer k-slash-layer"
          anchor={anchor}
          side="bottom"
          align="start"
          collisionAvoidance={AVOID}
        >
          <Popover.Popup
            ref={ref}
            className="k-slash"
            role="listbox"
            aria-label="部品を入れる"
            initialFocus={false}
            finalFocus={false}
          >
            <p className="k-slash-head">{HEAD}</p>
            {snap.entries.length === 0 ? <p className="k-slash-empty">{NO_HIT}</p> : null}
            {snap.entries.map(({ item, off }, i) => (
              // 焦点は本文に置いたまま（キーは本文が受けて slash.ts が動かす）。押すのはマウス・指だけ
              <div
                key={item.kind}
                className="k-slash-item"
                role="option"
                aria-label={item.name}
                aria-selected={i === snap.selected}
                aria-disabled={off ? true : undefined}
                title={item.off ? OFF_TITLE : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (!off) pickSlash(editor, item.kind);
                }}
              >
                <span className="k-slash-icon">
                  <item.icon size={16} aria-hidden="true" />
                </span>
                <span className="k-slash-text">
                  <b>{item.name}</b>
                  <span>{item.hint}</span>
                </span>
              </div>
            ))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
