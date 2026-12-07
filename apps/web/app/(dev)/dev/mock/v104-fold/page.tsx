"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（画面の中で名前を絞る字のそろえ：要望 R1・K-1407・K-1408）の索引。1 行 ＝ 1 つの状態
export default function MockV104FoldIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104-fold-title">
      <header className="k-page-head">
        <h1 id="mock-v104-fold-title">v1.0.4 名前で絞る字のそろえ</h1>
      </header>
      <p>どの状態も幅 1440 と 375、明るい見た目と暗い見た目で見ます。</p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-fold/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
