"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.4 の下絵（Notion の作法の詳細の帯・K-1485）の索引。1 行 ＝ 1 つの状態
export default function MockV104NotionBandsIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v104nb-title">
      <header className="k-page-head">
        <h1 id="mock-v104nb-title">v1.0.4 チケットの詳細の帯（Notion の作法）</h1>
      </header>
      <p>題名と属性の並びの下に置いた帯の 7 状態。どの状態も幅 1440 と 375 で見ます。帯は本番の部品そのままです。</p>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v104-notion-bands/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
