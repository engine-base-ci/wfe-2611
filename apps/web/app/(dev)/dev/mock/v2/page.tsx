"use client";
import Link from "next/link";
import { MOCKS } from "./mocks";
import { SCREENS } from "./registry";

// まだ無い画面 36 個の下絵の索引（K-2000）。1 行 ＝ 1 つの画面。行の中に、その画面の状態の入口を並べる
export default function MockV2Index() {
  return (
    <main className="k-root k-page" aria-labelledby="mock-v2-title">
      <header className="k-page-head">
        <h1 id="mock-v2-title">まだ無い画面 36 個の下絵（本物と同じ React の画面・中身は仮の値）</h1>
      </header>
      <ul>
        {MOCKS.map((m) => (
          <li key={m.id} data-screen={m.screen}>
            <Link href={`/dev/mock/v2/${m.id}`} data-entry={m.id}>{`${m.label}（${m.route}）`}</Link>
            {(SCREENS[m.screen]?.states ?? []).slice(1).map((s) => (
              <span key={s.key}>
                {" ／ "}
                <Link href={`/dev/mock/v2/${m.id}?state=${s.key}`} data-state-of={m.id}>
                  {s.label}
                </Link>
              </span>
            ))}
            {m.source ? null : <span>{" ［下絵なし・案］"}</span>}
          </li>
        ))}
      </ul>
    </main>
  );
}
