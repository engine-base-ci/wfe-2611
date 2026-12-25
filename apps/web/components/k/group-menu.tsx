"use client";
// グループの行の「…」（K-1914）：概要を開く・このグループにチケットを作る・リンクを写す
import { Menu as M } from "@base-ui/react/menu";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { groupMenuItems, type GroupMenuInput } from "./group-menu-items";
import { useNotify } from "./notice";
import { routeOf } from "./route-of";

const COPIED = "リンクを写しました";
const COPY_FAILED = "リンクを写せませんでした";

export function GroupMenu({ name, group }: { name: string; group: GroupMenuInput }) {
  const notify = useNotify();
  const copy = async (href: string) => {
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
      void notify(COPIED);
    } catch {
      void notify(COPY_FAILED, { type: "error" });
    }
  };
  return (
    <M.Root>
      <M.Trigger className="k-nav-more" aria-label={`${name}のメニュー`} title={`${name}のメニュー`}>
        <Ellipsis size={14} aria-hidden="true" />
      </M.Trigger>
      <M.Portal>
        <M.Positioner className="k-popup-layer" sideOffset={4} align="start">
          <M.Popup className="k-select-popup k-menu">
            {groupMenuItems(group).map((it) =>
              it.key === "copy" ? (
                <M.Item key={it.key} className="k-select-item" onClick={() => void copy(it.href)}>
                  {it.label}
                </M.Item>
              ) : (
                <M.Item key={it.key} className="k-select-item" render={<Link href={routeOf(it.href)} />}>
                  {it.label}
                </M.Item>
              ),
            )}
          </M.Popup>
        </M.Positioner>
      </M.Portal>
    </M.Root>
  );
}
