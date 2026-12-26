import Link from "next/link";
import { MOCKS } from "./mocks";

// グレー表示の直し（v1.0.7）の下絵の索引。1 行 ＝ 1 つの状態
export default function MockV107GrayIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-gray-title">
      <header className="k-page-head">
        <h1 id="mock-v107-gray-title">v1.0.7 グレー表示の直し</h1>
        <p className="k-desc">本番と同じ部品で並べた画面。「案」は作る前に見てもらう物</p>
      </header>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id}>
            <Link href={`/dev/mock/v107-gray/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
