"use client";
// 日付の欄 DateField の見本の中身（K-1436・D-128.192）。状態を持つので client。部品は components/k/date-field を直に読む（入口 index.ts への足しは作る段）。
//   開始日と期限は 1 つの範囲として互いを other に渡す（作る面と同じ組み方）。選んだ値を [data-value] の出力に出す（試験が onChange の結果を読む）。
//   今日は 2026-12-02（水）で止める（早見の日付・今日の点・選べない日を試験で決め打ちにできる）。口は呼ばない
import { useState } from "react";
import { DateField } from "@/components/k/date-field";

const TODAY = "2026-12-02";

function Out({ name, value }: { name: string; value: string | null }) {
  return (
    <output className="k-desc" data-value={name}>
      {value ?? "（なし）"}
    </output>
  );
}

export function DateFieldDemo() {
  const [start, setStart] = useState<string | null>("2026-12-03");
  const [due, setDue] = useState<string | null>("2026-12-08");
  const [empty, setEmpty] = useState<string | null>(null);
  return (
    <main className="k-root k-page" aria-labelledby="k1436-title">
      <h1 id="k1436-title">日付の欄（K-1436）</h1>
      <section aria-labelledby="k1436-range" data-sample="range">
        <h2 id="k1436-range">開始日と期限（1 つの範囲）</h2>
        <DateField
          label="開始日"
          name="start_on"
          value={start}
          today={TODAY}
          clearable
          other={due ? { ymd: due, role: "due" } : null}
          onChange={setStart}
        />
        <Out name="start_on" value={start} />
        <DateField
          label="期限"
          name="due_on"
          required
          value={due}
          today={TODAY}
          min={TODAY}
          other={start ? { ymd: start, role: "start" } : null}
          onChange={setDue}
        />
        <Out name="due_on" value={due} />
      </section>
      <section aria-labelledby="k1436-error" data-sample="error">
        <h2 id="k1436-error">まだ決めていない・誤り</h2>
        <DateField
          label="支払期日"
          name="pay_on"
          required
          value={empty}
          today={TODAY}
          min={TODAY}
          onChange={setEmpty}
          error={empty ? null : "支払期日を入れてください"}
        />
        <Out name="pay_on" value={empty} />
      </section>
    </main>
  );
}
