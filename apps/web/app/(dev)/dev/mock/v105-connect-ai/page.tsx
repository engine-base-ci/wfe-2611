"use client";
// v1.0.5 の Claude を Kaname につなぐ下絵の索引（T6 許可の画面・T15 つないだ AI）
import Link from "next/link";
import { HOW, MOCKS } from "./mocks";

export default function MockV105ConnectAiIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v105ai-title">
      <header className="k-page-head">
        <h1 id="mock-v105ai-title">v1.0.5 の下絵：Claude を Kaname につなぐ・つないだ AI</h1>
        <p className="k-desc">
          本番と同じ部品（入口の枠 AuthFrame・設定のカードと行・Confirm・Empty・ErrorState）で並べた画面。幅 1440 と 375、明るい・暗いで見る（口は呼ばない）
        </p>
      </header>
      <section aria-label="states">
        <h2>状態</h2>
        <ul>
          {MOCKS.map((m) => (
            <li key={m.id}>
              <Link href={`/dev/mock/v105-connect-ai/${m.id}`}>{m.label}</Link>
              <span className="k-desc">（{m.ticket}）</span>
              {HOW[m.id] ? <p className="k-desc">見方：{HOW[m.id]}</p> : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
