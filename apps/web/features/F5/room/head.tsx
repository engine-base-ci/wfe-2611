"use client";
// 分身の部屋の頭（K-755・キャンバス Room・RoomDone・AiChat）：顔・名前（見出し）・ひとこと・タブ。
//   タブは「ようす・話す・やったこと」の 3 つ。「知っていること」はナレッジ（左のメニュー）へのリンク（聞くこと 12・段 10 でナレッジになった）。
//   下絵では押しても動かない（値を受け取って描くだけ）。画面の名前は「〈名〉のAI」
import { Bot, ExternalLink } from "lucide-react";
import "./room.css";

export type RoomTab = "now" | "talk" | "done";
const TABS: readonly (readonly [RoomTab, string])[] = [
  ["now", "ようす"],
  ["talk", "話す"],
  ["done", "やったこと"],
];

export function RoomHead({ name, initial, sub, active }: { name: string; initial: string; sub: string; active: RoomTab }) {
  return (
    <header className="k-page-head k-room-head">
      <div className="k-room-who">
        <span className="k-room-avatar" aria-hidden="true">
          {initial}
          <span className="k-room-avatar-bot">
            <Bot size={10} />
          </span>
        </span>
        <div>
          <h1 id="room-title">{name}</h1>
          <p className="k-room-sub">{sub}</p>
        </div>
      </div>
      <nav aria-label="部屋のタブ" className="k-room-tabs">
        {TABS.map(([key, label]) => (
          <button type="button" key={key} aria-current={active === key ? "page" : undefined}>
            {label}
          </button>
        ))}
        <button type="button" title="ナレッジへ行きます">
          知っていること
          <ExternalLink size={12} aria-hidden="true" />
        </button>
      </nav>
    </header>
  );
}
