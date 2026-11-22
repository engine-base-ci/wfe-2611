"use client";
// MOCKS は "use client" の mocks.tsx の値なので、索引も client で読む
import Link from "next/link";
import { MOCKS } from "./mocks";

// 段 10b（チケットの整理）の下絵のモックの索引（部品先行・枝 c/段10b）。1 行 ＝ 1 つの状態（製品の時点つき）
export default function MockF9bIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-f9b-title">
      <header className="k-page-head">
        <h1 id="mock-f9b-title">段 10b のモック（チケットの整理）</h1>
        <p className="k-desc">本番と同じ部品で並べた会話・チケット一覧・作る面。幅を変えて見る（375・768・1440）</p>
      </header>
      <section aria-label="states">
        <h2>states</h2>
        <ul>
          {MOCKS.map((m) => (
            <li key={m.id}>
              <Link href={`/dev/mock/f9b/${m.id}`}>
                {m.no} {m.label}
              </Link>
              （{m.ps}）
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
