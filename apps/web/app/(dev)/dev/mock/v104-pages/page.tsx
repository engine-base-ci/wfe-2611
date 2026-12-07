"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（読み込み中もまっさらにしない：要望 R13 の残りの頁・K-1405・K-1406・K-1409）の索引。1 行 ＝ 1 つの状態
export default function MockV104PagesIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104-pages-title">
      <header className="k-page-head">
        <h1 id="mock-v104-pages-title">v1.0.4 読み込み中（残りの頁と運営の外枠）</h1>
      </header>
      <p>
        どの状態も幅 1440 と 375、明るい見た目と暗い見た目で見ます。見出し・第 2
        ナビ・タブ・道具の帯は読み終わった後と同じで、データの所だけ棒です。
      </p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-pages/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
