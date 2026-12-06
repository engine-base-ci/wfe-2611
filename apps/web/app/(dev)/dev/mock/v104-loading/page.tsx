"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（打ちながら絞る・読み込み中もまっさらにしない：要望 R1・R9・R13）の索引。1 行 ＝ 1 つの状態
export default function MockV104LoadingIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104-loading-title">
      <header className="k-page-head">
        <h1 id="mock-v104-loading-title">v1.0.4 打ちながら絞る・読み込み中</h1>
      </header>
      <p>
        どの状態も幅 1440 と
        375、明るい見た目と暗い見た目で見ます。読み込み中の棒は透けの明滅だけで動きます（動きを減らす設定では止まる）。
      </p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-loading/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
