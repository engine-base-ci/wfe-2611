// K-1522 カード「実行の進み」の記録の面（主が fullscreen にした時・run-records）。
//   region「実行の記録」の中に、Kaname に残った記録を古い順に（時刻・種類・字・新しい 50 件まで）。多ければ残りは Kaname で見られると書く。
//   面の止める・Kaname で開くはカードと同じ Acts（run-card.tsx）が下に出す。この面だけ中を巻き取ってよい
import type { RecordsShow } from "./run-view";

export function RunRecords({ records }: { records: RecordsShow }) {
  return (
    <section className="run-records" aria-label="実行の記録">
      <ol className="run-log" aria-label="Kaname に残った記録">
        {records.lines.map((l, i) => (
          <li key={i}>
            <span className="run-tm">{l.tm}</span>
            <span className="run-kind">{l.kind}</span>
            <span className="run-log-text">{l.text}</span>
          </li>
        ))}
      </ol>
      {records.older > 0 ? <p className="run-older">古い記録 {records.older} 件は Kaname で見られます</p> : null}
    </section>
  );
}
