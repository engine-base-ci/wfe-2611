// 作っている間の進みの 5 段（K-228・キャンバス StRunning の ol[aria-label="進み"]・決める人の答え answer=5cf21973b39f）。
//   now は今の段（0 から数える・既定 1＝「作る」が今）。前からの 3 か所（delegate-band・room の ticket-talk・more の bands）は渡さず、
//   作る段の実行（running・asking）の間は「作る」がいつも今（受け取るは済み・ほかは先）。
//   Claude の中のカード「実行の進み」（K-1522・PM の決め P16）は承認待ちで now 3（「あなたの承認」が今）を渡す
const STEPS = ["受け取る", "作る", "確かめる", "あなたの承認", "実行"] as const;

export function RunSteps({ now = 1 }: { now?: number }) {
  return (
    <ol className="k-run-steps" aria-label="進み">
      {STEPS.map((name, i) => (
        <li key={name} data-state={i < now ? "done" : i === now ? "now" : "next"}>
          {name}
        </li>
      ))}
    </ol>
  );
}
