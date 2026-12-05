"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（チケット詳細の頭）の索引。1 行 ＝ 1 つの状態
export default function MockV104NotionIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104n-title">
      <header className="k-page-head">
        <h1 id="mock-v104n-title">v1.0.4 チケットの詳細（Notion の作法）</h1>
      </header>
      <p>
        チケットの詳細を Notion の頁の作法に寄せた下絵。どの状態も幅 1440 と 375
        で見ます。「/」の小窓・字を選んだ帯・行のホバー・属性を開いた形は、 撮るためにその形を 1
        つ開いた状態にしています。
      </p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-notion/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
