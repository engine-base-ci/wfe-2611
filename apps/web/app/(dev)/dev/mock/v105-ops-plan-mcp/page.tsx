import Link from "next/link";
import { MOCKS } from "./mocks";

// v1.0.5 T9 の下絵の索引（運営：配るもの › プラン › Claude から使う）。1 行 ＝ 1 つの状態
export default function MockV105OpsPlanMcpIndex() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v105m-title">
      <header className="k-page-head">
        <h1 id="mock-v105m-title">v1.0.5 の下絵：プランごとに Claude から使える物を変える（運営）</h1>
        <p className="k-desc">本番と同じ部品で並べた運営の画面。幅 1440 と 375 で見る（口は呼ばない）</p>
      </header>
      <section aria-label="状態">
        <h2>状態</h2>
        <ul>
          {MOCKS.map((m) => (
            <li key={m.id}>
              <Link href={`/dev/mock/v105-ops-plan-mcp/${m.id}`}>
                {m.no} {m.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
