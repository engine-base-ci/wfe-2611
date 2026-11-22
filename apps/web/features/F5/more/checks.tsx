"use client";
// 確認の表（段 6・束 B・K-740 の下絵）。確認項目は「文とチェックだけ」（D-150.39・.40）：機械・AI・人の種類と判定の型は持たない。
//   要約「AI が確かめた 3 ・ 人が確かめた 1 ・ まだ 1」と、1 行ずつ 文｜だれが（AI／人の名前／—）｜いつ。AI が付けた行は根拠を 1 行（聞くこと 3）。
//   確認項目を使わないチケットは「検査なし」と理由（D-150.45）。値は props で受け取り、描くだけ。
import { Badge } from "@/components/k";
import "./more.css";

/** だれがチェックを付けたか：AI／人（名前）／まだ（null） */
export type CheckWho = "ai" | { human: string } | null;
export interface CheckRow {
  text: string;
  who: CheckWho;
  /** 付けた時刻（「11/01 09:12」）。まだなら無し */
  at?: string;
  /** AI の根拠の 1 行（AI が付けた行だけ） */
  basis?: string;
}

export function checkCounts(rows: readonly CheckRow[]): { ai: number; human: number; none: number } {
  const ai = rows.filter((r) => r.who === "ai").length;
  const none = rows.filter((r) => r.who === null).length;
  return { ai, human: rows.length - ai - none, none };
}

/** 「AI が確かめた 3 ・ 人が確かめた 1 ・ まだ 1」 */
export function checksSummary(rows: readonly CheckRow[]): string {
  const c = checkCounts(rows);
  return `AI が確かめた ${c.ai} ・ 人が確かめた ${c.human} ・ まだ ${c.none}`;
}

function WhoCell({ who }: { who: CheckWho }) {
  if (who === "ai") return <Badge tone="ai">AI</Badge>;
  if (who) return <>{who.human}</>;
  return <span className="k-more-dash">—</span>;
}

const COLUMNS = ["確認項目", "だれが", "いつ"] as const;

interface Props {
  rows: readonly CheckRow[];
  /** 表の上の 1 行（自分で直した後：「成果物は 高本 が直しました（版 3）」） */
  edited?: string;
  /** 確認項目を使わないときの理由（行が 0 のとき表の下に出す） */
  noneReason?: string;
}

export function ChecksTable({ rows, edited, noneReason }: Props) {
  return (
    <section className="k-more-checks" aria-label="確認">
      {edited ? <p className="k-more-edited">{edited}</p> : null}
      <p className="k-more-sum">{rows.length ? `確認 ${checksSummary(rows)}` : "確認 検査なし"}</p>
      <div className="k-check-table">
        <table aria-label="確認の結果">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.text}>
                <td>
                  <span className="k-more-mark" data-on={r.who ? "" : undefined} aria-label={r.who ? "チェック済み" : "まだ"}>
                    {r.who ? "✓" : "□"}
                  </span>
                  {r.text}
                  {r.basis ? <span className="k-more-why">{`根拠：${r.basis}`}</span> : null}
                </td>
                <td>
                  <WhoCell who={r.who} />
                </td>
                <td>{r.at ?? <span className="k-more-dash">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="k-more-reason">{`検査なし${noneReason ? `（${noneReason}）` : ""}`}</p> : null}
      </div>
    </section>
  );
}
