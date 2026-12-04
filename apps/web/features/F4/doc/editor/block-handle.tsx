"use client";
// 本文の行の左の印（K-1453・D-128.201）。一番上の段ごとに「＋」（下に部品を足す＝「/」の小窓・K-1452）と「⋮⋮」（つかんで動かす・押すとメニュー）。
//   広い幅：@tiptap/extension-drag-handle-react の DragHandle が、マウスを乗せた段の左に＋と⋮⋮を出す（⋮⋮でつかんで動かすのは DragHandle の動き）。
//   狭い幅（767 以下・指）：＋は描かない（決め answer=0101138836de）。⋮⋮はカーソルの在る段の左に出す（指ではホバーが無く、引きずりも動かない）。
//   ⋮⋮を押すとメニュー（上へ動かす・下へ動かす・複製する・本文に戻す・消す）。本文で Ctrl／⌘+/ でもカーソルの段のメニューを開く（マウスを使わない道）。
//   メニューの各項目は 1 つの取引で、取引の前に戻しの段を閉じる（closeHistory）＝⌘Z 1 回でその項目 1 つだけが戻る。
//   ＋と⋮⋮は Tab の順に入れない（本文の外の要素で、段ごとに Tab が増えるのを避ける）。読む形（DocView）には置かない（編集のときだけ）
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, type Node as PmNode, type Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Menu as M } from "@base-ui/react/menu";
import { GripVertical, Plus } from "lucide-react";
import { syncCaretFromDom } from "./extensions";
import { kdbg } from "./kdbg";

const PLUS = "下に部品を足す";
const GRIP = "動かす・ほかの操作";
const NARROW = "(max-width: 767px)";
/** 『本文に戻す』で段落にできる段（段落・表・区切りの線・画像はできない） */
const PLAINABLE = new Set(["heading", "codeBlock", "blockquote", "bulletList", "orderedList", "taskList"]);

type Op = "up" | "down" | "dup" | "plain" | "del";
const OPS: readonly { op: Op; name: string }[] = [
  { op: "up", name: "上へ動かす" },
  { op: "down", name: "下へ動かす" },
  { op: "dup", name: "複製する" },
  { op: "plain", name: "本文に戻す" },
  { op: "del", name: "消す" },
];

interface Top {
  node: PmNode;
  pos: number;
}
/** 一番上の i 番目の段と、その前の位置 */
function topAt(doc: PmNode, index: number): Top | null {
  if (index < 0 || index >= doc.childCount) return null;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return { node: doc.child(index), pos };
}
/** カーソルの在る一番上の段の番号 */
function cursorIndex(state: EditorState): number {
  return Math.min(state.selection.$from.index(0), Math.max(state.doc.childCount - 1, 0));
}

/** 段を段落にした物（字は残す・コードの改行は段落の中の改行 hardBreak・引用と並びは中の段落を順に出す） */
function toParagraphs(node: PmNode, schema: Schema): PmNode[] {
  const para = schema.nodes["paragraph"]!;
  const name = node.type.name;
  if (name === "paragraph" || name === "heading")
    return [para.create({ textAlign: node.attrs["textAlign"] ?? null }, node.content)];
  if (name === "codeBlock") {
    const br = schema.nodes["hardBreak"]!;
    const parts: PmNode[] = [];
    node.textContent.split("\n").forEach((line, i) => {
      if (i > 0) parts.push(br.create());
      if (line.length > 0) parts.push(schema.text(line));
    });
    return [para.create(null, parts)];
  }
  const out: PmNode[] = [];
  node.forEach((child) => {
    if (child.type.name === "paragraph")
      out.push(para.create({ textAlign: child.attrs["textAlign"] ?? null }, child.content));
    else out.push(...toParagraphs(child, schema));
  });
  // 引用・並びの中の段落を順に出す（中が空なら空の段落 1 つ）
  return out.length > 0 ? out : [para.create()];
}

/** 項目ごとの取引（押せない形なら null）。取引の前に戻しの段を閉じる */
function opTransaction(state: EditorState, index: number, op: Op): Transaction | null {
  const doc = state.doc;
  const cur = topAt(doc, index);
  if (!cur) return null;
  const tr = closeHistory(state.tr);
  const end = cur.pos + cur.node.nodeSize;
  switch (op) {
    case "up": {
      const prev = topAt(doc, index - 1);
      if (!prev) return null;
      return tr.delete(cur.pos, end).insert(prev.pos, cur.node);
    }
    case "down": {
      const next = topAt(doc, index + 1);
      if (!next) return null;
      return tr.delete(next.pos, next.pos + next.node.nodeSize).insert(cur.pos, next.node);
    }
    case "dup":
      return tr.insert(end, cur.node);
    case "plain":
      if (!PLAINABLE.has(cur.node.type.name)) return null;
      return tr.replaceWith(cur.pos, end, Fragment.fromArray(toParagraphs(cur.node, state.schema)));
    case "del":
      // 段が 1 つだけなら空の段落に替える（文書は段が 1 つ以上）
      return doc.childCount === 1
        ? tr.replaceWith(cur.pos, end, state.schema.nodes["paragraph"]!.create())
        : tr.delete(cur.pos, end);
  }
}
function opDisabled(doc: PmNode, index: number, op: Op): boolean {
  const cur = topAt(doc, index);
  if (!cur) return true;
  if (op === "up") return index === 0;
  if (op === "down") return index >= doc.childCount - 1;
  if (op === "plain") return !PLAINABLE.has(cur.node.type.name);
  return false;
}

/** 乗せた段の淡い面（飾り。文書には入らない） */
const hoverKey = new PluginKey<number | null>("kBlockHover");
function hoverPlugin(): Plugin<number | null> {
  return new Plugin<number | null>({
    key: hoverKey,
    state: {
      init: () => null,
      apply: (tr, prev) => {
        const meta = tr.getMeta(hoverKey) as number | null | undefined;
        return meta === undefined ? prev : meta;
      },
    },
    props: {
      decorations: (state) => {
        const i = hoverKey.getState(state);
        const top = i == null ? null : topAt(state.doc, i);
        return top
          ? DecorationSet.create(state.doc, [
              Decoration.node(top.pos, top.pos + top.node.nodeSize, { class: "k-f4d-hover" }),
            ])
          : DecorationSet.empty;
      },
    },
  });
}

function subscribeNarrow(cb: () => void): () => void {
  const q = window.matchMedia(NARROW);
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
}
const readNarrow = (): boolean => window.matchMedia(NARROW).matches;

interface Opened {
  index: number;
  anchor: Element;
}

export interface BlockHandleProps {
  editor: Editor | null;
}

export function BlockHandle({ editor }: BlockHandleProps) {
  const narrow = useSyncExternalStore(subscribeNarrow, readNarrow, () => false);
  const hovered = useRef<number | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);

  // 乗せた段の面の飾りを組む
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.registerPlugin(hoverPlugin());
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(hoverKey);
    };
  }, [editor]);

  const setHover = useCallback(
    (index: number | null) => {
      hovered.current = index;
      if (!editor || editor.isDestroyed) return;
      if (hoverKey.getState(editor.state) === index) return;
      // DragHandle の知らせの中で取引を流さない（次の手番で）
      queueMicrotask(() => {
        if (editor.isDestroyed) return;
        const before = editor.state.selection.from;
        syncCaretFromDom(editor.view);
        kdbg({ t: "hov", index, before, after: editor.state.selection.from });
        editor.view.dispatch(editor.state.tr.setMeta(hoverKey, index).setMeta("addToHistory", false));
      });
    },
    [editor],
  );

  const open = useCallback((index: number, anchor: Element) => {
    kdbg({ t: "open", index });
    setOpened({ index, anchor });
  }, []);

  // 本文で Ctrl／⌘+/ ：カーソルの段のメニューを開く
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "/" || e.altKey || e.shiftKey) return;
      const index = cursorIndex(editor.state);
      const ds = document.getSelection();
      let dpos = -1;
      try {
        if (ds?.anchorNode && editor.view.dom.contains(ds.anchorNode))
          dpos = editor.view.posAtDOM(ds.anchorNode, ds.anchorOffset);
      } catch {
        dpos = -2;
      }
      kdbg({ t: "key", index, from: editor.state.selection.from, dpos, def: e.defaultPrevented });
      const top = topAt(editor.state.doc, index);
      const el = top ? editor.view.nodeDOM(top.pos) : null;
      if (!(el instanceof Element)) return;
      e.preventDefault();
      open(index, el);
    };
    dom.addEventListener("keydown", onKey);
    return () => dom.removeEventListener("keydown", onKey);
  }, [editor, open]);

  // 一時の調べ（台の回だけ）
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const v = editor.view;
    const rec = (e: Event) => {
      const de = e as DragEvent;
      const tg =
        e.target instanceof Element ? `${e.target.tagName}.${e.target.className}`.slice(0, 60) : String(e.target);
      let pos: unknown = null;
      try {
        pos = v.posAtCoords({ left: de.clientX, top: de.clientY });
      } catch {
        pos = "err";
      }
      kdbg({
        t: e.type,
        ph: e.eventPhase,
        tg,
        x: de.clientX,
        y: de.clientY,
        dr: !!v.dragging,
        sel: `${v.state.selection.constructor.name}:${v.state.selection.from}-${v.state.selection.to}`,
        dp: e.defaultPrevented,
        pos,
        dt: de.dataTransfer ? Array.from(de.dataTransfer.types).join(",") : null,
      });
    };
    const late = (e: Event) => kdbg({ t: `${e.type}-late`, dp: e.defaultPrevented, dr: !!v.dragging });
    let overs = 0;
    const over = (e: Event) => {
      if (overs++ % 5 === 0) rec(e);
    };
    document.addEventListener("dragstart", rec, true);
    document.addEventListener("drop", rec, true);
    document.addEventListener("dragend", rec, true);
    document.addEventListener("dragover", over, true);
    window.addEventListener("drop", late);
    const onUpd = () => kdbg({ t: "upd", tops: [0, 1].map((i) => editor.state.doc.maybeChild(i)?.textContent ?? "") });
    editor.on("update", onUpd);
    const onTr = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged || transaction.getMeta("uiEvent"))
        kdbg({ t: "tr", dc: transaction.docChanged, ui: transaction.getMeta("uiEvent") ?? null });
    };
    editor.on("transaction", onTr);
    return () => {
      document.removeEventListener("dragstart", rec, true);
      document.removeEventListener("drop", rec, true);
      document.removeEventListener("dragend", rec, true);
      document.removeEventListener("dragover", over, true);
      window.removeEventListener("drop", late);
      editor.off("update", onUpd);
      editor.off("transaction", onTr);
    };
  }, [editor]);

  const close = useCallback(() => {
    kdbg({ t: "close" });
    setOpened(null);
    if (editor && !editor.isDestroyed) window.setTimeout(() => editor.view.focus(), 0);
  }, [editor]);

  const run = useCallback(
    (op: Op) => {
      if (!editor || !opened) return;
      const tr = opTransaction(editor.state, opened.index, op);
      if (tr) editor.view.dispatch(tr.scrollIntoView());
      close();
    },
    [editor, opened, close],
  );

  // ＋：乗せている段が空の段落ならその行で、そうでなければ段の直後に空の段落を足してそこで「/」を打つ（K-1452 の小窓が開く）
  const addBelow = useCallback(() => {
    if (!editor) return;
    const top = hovered.current == null ? null : topAt(editor.state.doc, hovered.current);
    if (!top) return;
    const empty = top.node.type.name === "paragraph" && top.node.content.size === 0;
    if (empty) {
      editor
        .chain()
        .focus()
        .setTextSelection(top.pos + 1)
        .insertContent("/")
        .run();
      return;
    }
    const at = top.pos + top.node.nodeSize;
    editor
      .chain()
      .focus()
      .insertContentAt(at, { type: "paragraph" })
      .setTextSelection(at + 1)
      .insertContent("/")
      .run();
  }, [editor]);

  if (!editor) return null;
  const doc = editor.state.doc;
  const gripButton = (index: () => number | null) => (
    <span
      role="button"
      tabIndex={-1}
      aria-label={GRIP}
      title={GRIP}
      aria-haspopup="menu"
      aria-expanded={opened ? true : undefined}
      className="k-nblock-btn k-f4d-grip"
      onClick={(e) => {
        const i = index();
        if (i != null) open(i, e.currentTarget);
      }}
    >
      <GripVertical aria-hidden="true" />
    </span>
  );

  return (
    <>
      {narrow ? (
        <NarrowGrip editor={editor}>{gripButton(() => cursorIndex(editor.state))}</NarrowGrip>
      ) : (
        <DragHandle
          editor={editor}
          nested={false}
          className="k-f4d-handle"
          onNodeChange={({ node, pos }) => setHover(node && pos >= 0 ? editor.state.doc.resolve(pos).index(0) : null)}
        >
          <span className="k-nblock-handle k-f4d-handle-in">
            <button
              type="button"
              tabIndex={-1}
              aria-label={PLUS}
              title={PLUS}
              className="k-nblock-btn"
              onClick={addBelow}
            >
              <Plus aria-hidden="true" />
            </button>
            {gripButton(() => hovered.current)}
          </span>
        </DragHandle>
      )}
      <M.Root
        open={opened != null}
        modal={false}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        onOpenChangeComplete={(isOpen) => {
          kdbg({ t: "openDone", isOpen, act: document.activeElement?.textContent?.slice(0, 12) ?? null });
          if (!isOpen) return;
          popupRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
        }}
      >
        <M.Portal>
          <M.Positioner className="k-popup-layer" anchor={opened?.anchor ?? null} side="bottom" align="start">
            <M.Popup
              ref={popupRef}
              aria-label={GRIP}
              className="k-f4d-pop k-f4d-menu k-f4d-menu-live"
              finalFocus={false}
            >
              {OPS.map(({ op, name }) => (
                <M.Item
                  key={op}
                  nativeButton
                  render={<button type="button" />}
                  disabled={opened ? opDisabled(doc, opened.index, op) : true}
                  closeOnClick={false}
                  onClick={() => run(op)}
                >
                  {name}
                </M.Item>
              ))}
            </M.Popup>
          </M.Positioner>
        </M.Portal>
      </M.Root>
    </>
  );
}

/** 狭い幅：カーソルの在る一番上の段に飾りの class（k-f4d-cur）を付ける。⋮⋮の縦の位置は CSS がその段に合わせる（文書には入らない） */
const curKey = new PluginKey("kBlockCursor");
function cursorPlugin(): Plugin {
  return new Plugin({
    key: curKey,
    props: {
      decorations: (state) => {
        const top = topAt(state.doc, cursorIndex(state));
        return top
          ? DecorationSet.create(state.doc, [
              Decoration.node(top.pos, top.pos + top.node.nodeSize, { class: "k-f4d-cur" }),
            ])
          : DecorationSet.empty;
      },
    },
  });
}

/** 狭い幅の⋮⋮：カーソルの在る一番上の段の左に置く。
 *  縦の位置は測った値を要素に書かず（JSX の style 属性も DOM の style も使わない・G67・G72 D8）、
 *  段に付けた飾りの class を CSS の anchor で指して合わせる（editor.css） */
function NarrowGrip({ editor, children }: { editor: Editor; children: ReactNode }) {
  useEffect(() => {
    if (editor.isDestroyed) return;
    editor.registerPlugin(cursorPlugin());
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(curKey);
    };
  }, [editor]);
  return <span className="k-f4d-handle-narrow">{children}</span>;
}
