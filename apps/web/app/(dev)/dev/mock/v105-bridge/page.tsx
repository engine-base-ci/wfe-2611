"use client";
// MOCKS は "use client" の mocks.tsx の値なので、索引も client で読む
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.5 の下絵「自分の PC をつなぐ」（scope T3）の索引。1 行 ＝ 1 つの状態
export default function MockV105BridgeIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v105-bridge-title">
      <header className="k-page-head">
        <h1 id="mock-v105-bridge-title">v1.0.5 自分の PC をつなぐ（Bridge）</h1>
      </header>
      <p>どの状態も幅 1440 と 375、明るい見た目と暗い見た目で見ます。</p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v105-bridge/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
