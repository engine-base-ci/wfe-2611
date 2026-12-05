"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（チケット詳細の頭）の索引。1 行 ＝ 1 つの状態
export default function MockV104DetailIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104-title">
      <header className="k-page-head">
        <h1 id="mock-v104-title">v1.0.4 チケット詳細の頭</h1>
      </header>
      <p>
        どの状態も幅 1440 と 375、明るい見た目と暗い見た目（右上の自分のメニューの見た目）で見ます。①→②→③
        は窓の頭のボタンで順に進めます。 × と Esc と窓の外で閉じます。ホバーの状態は、面の形を撮るために 1
        か所をホバーしている形にしています。
      </p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-detail/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
