import Link from "next/link";
import { MOCKS } from "./mocks";

// 色のタグの下絵（v1.0.6.1・K-1620・K-1622）の索引。1 行 ＝ 1 つの状態
export default function MockV1061ColorsIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v1061-colors-title">
      <header className="k-page-head">
        <h1 id="mock-v1061-colors-title">v1.0.6.1 色のタグ</h1>
        <p className="k-desc">本番と同じ部品で並べた画面。幅 1440 と 375、明るい見た目と暗い見た目で見る</p>
      </header>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v1061-colors/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
