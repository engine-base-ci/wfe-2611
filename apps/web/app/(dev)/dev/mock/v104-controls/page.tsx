"use client";
// v1.0.4 の選ぶ欄・日付・知らせる人・検索条件の下絵の索引（D2・K-1434 が運ぶ）
import Link from "next/link";
import { HOW, MOCKS } from "./mocks";

export default function MockV104ControlsIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104c-title">
      <header className="k-page-head">
        <h1 id="mock-v104c-title">v1.0.4 の下絵：選ぶ欄・日付・知らせる人・検索条件</h1>
        <p className="k-desc">
          本番と同じ部品（components/k の KSelect・DateField・Chip・useLiveQuery と、検索条件の帯
          FilterBar）で並べた画面。 幅 1440 と 375、明るい・暗いで見る。各頁の中の欄は押すと動く（口は呼ばない）
        </p>
      </header>
      <section aria-label="states">
        <h2>状態</h2>
        <ul>
          {MOCKS.map((m) => (
            <li key={m.id}>
              <Link href={`/dev/mock/v104-controls/${m.id}`}>{m.label}</Link>
              <span className="k-desc">（{m.ticket}）</span>
              {HOW[m.id] ? <p className="k-desc">見方：{HOW[m.id]}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
