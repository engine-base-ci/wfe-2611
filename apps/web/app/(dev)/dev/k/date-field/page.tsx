import { DateFieldDemo } from "./demo";

// 日付の欄 DateField の見本（K-1436・D-128.192）。tests/k/k1436-date-field.spec.ts の的。
// 開発用の置き場（(dev)/layout.tsx・本番には出ない）。口は呼ばない。今日は 2026-12-02（水）で止める（試験の値をそろえる）
export default function DateFieldPage() {
  return <DateFieldDemo />;
}
