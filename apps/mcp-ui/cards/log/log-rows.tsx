// K-1523 カード「記録」：行（LogRows）と範囲の切り替え（RangeSeg）。形は下絵 cards/confirm-log-log.tsx のまま。字は React の差し込みだけ（HTML を作らない）
import { Badge } from "@/components/k/badge";
import { Why } from "../../build/parts";
import { LOG_TEXT, type LogRow, type Range, type RangeBar } from "./log-view";

const WHY_RANGE_ID = "ccl-why-range";

interface LogRowsProps {
  rows: readonly LogRow[];
  full: boolean;
  oneTicket: boolean;
  onOpenTicket: ((id: string) => void) | null;
}

function Target({
  row,
  full,
  onOpenTicket,
}: {
  row: LogRow;
  full: boolean;
  onOpenTicket: LogRowsProps["onOpenTicket"];
}) {
  const t = row.target;
  if (!t) return null;
  const pressable = full && t.open && onOpenTicket !== null;
  return (
    <p className="ccl-target">
      {pressable ? (
        <button type="button" className="ccl-target-btn" onClick={() => onOpenTicket(t.id)}>
          {t.label}
        </button>
      ) : (
        t.label
      )}
    </p>
  );
}

function Row({ row, full, oneTicket, onOpenTicket }: { row: LogRow } & Omit<LogRowsProps, "rows">) {
  return (
    <li>
      <time className="ccl-when">{row.when}</time>
      <p className="ccl-what">
        <b>{row.who}</b>
        {row.via ? (
          <>
            {" "}
            <Badge tone="neutral">{LOG_TEXT.via}</Badge>
          </>
        ) : null}{" "}
        が {row.text}
      </p>
      {oneTicket ? null : <Target row={row} full={full} onOpenTicket={onOpenTicket} />}
    </li>
  );
}

export function LogRows({ rows, full, oneTicket, onOpenTicket }: LogRowsProps) {
  return (
    <ol className="ccl-log">
      {rows.map((r) => (
        <Row key={r.id} row={r} full={full} oneTicket={oneTicket} onOpenTicket={onOpenTicket} />
      ))}
    </ol>
  );
}

interface RangeSegProps {
  bar: RangeBar;
  busy: boolean;
  onPick: (range: Range) => void;
}

/** 範囲の切り替え（見える切り替え・メニューなし）。灰は理由へ・読む間は 3 つとも押せない */
export function RangeSeg({ bar, busy, onPick }: RangeSegProps) {
  return (
    <>
      <div className="ccl-seg" role="group" aria-label={LOG_TEXT.rangesLabel}>
        {LOG_TEXT.ranges.map((r) => {
          const off = bar.off === r.key;
          return (
            <button
              key={r.key}
              type="button"
              aria-pressed={r.key === bar.on}
              disabled={off || busy}
              aria-describedby={off ? WHY_RANGE_ID : undefined}
              onClick={() => onPick(r.key)}
            >
              {r.label}
            </button>
          );
        })}
      </div>
      {bar.off ? <Why id={WHY_RANGE_ID}>{LOG_TEXT.whyAll}</Why> : null}
    </>
  );
}
