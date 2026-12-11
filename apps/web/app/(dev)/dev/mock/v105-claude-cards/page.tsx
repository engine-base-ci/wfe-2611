"use client";
import Link from "next/link";
import { CARD_GROUPS } from "./mocks";

// v1.0.5 の下絵の索引：Claude の会話の中の Kaname のカード（MCP Apps・範囲 T10〜T14）。1 行 ＝ 1 つの状態。
//   各状態は 幅 約 700 と 375 を並べる（全画面の形は広い器）。暗い見た目は頁の見た目（data-theme）か ?theme=dark
export default function MockV105ClaudeCardsIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v105cc-title">
      <header className="k-page-head">
        <h1 id="mock-v105cc-title">v1.0.5 の下絵：Claude の会話の中の Kaname のカード</h1>
        <p className="k-desc">
          本番の部品で組み、色・字・角は Claude の CSS 変数だけで描いたカード。外側の灰色の枠は Claude
          の会話の代わり（下絵だけ）。口は呼ばない
        </p>
      </header>
      {CARD_GROUPS.map((g) => (
        <section key={g.card} aria-labelledby={`cc-${g.card}`}>
          <h2 id={`cc-${g.card}`}>
            {g.card}
            {g.hasView ? "" : "（部品がまだありません）"}
          </h2>
          <ul>
            {g.rows.map((m) => (
              <li key={m.id} data-mock-id={m.id}>
                <Link href={`/dev/mock/v105-claude-cards/${m.id}`}>
                  {m.ticket} {m.label}
                </Link>{" "}
                <Link href={`/dev/mock/v105-claude-cards/${m.id}?theme=dark`}>（暗い）</Link>
                <br />
                <small>{m.note}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
