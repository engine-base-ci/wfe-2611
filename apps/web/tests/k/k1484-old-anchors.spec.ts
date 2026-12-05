// K-1484「前からの試験の替え（段の札の試験 k395）」の形の試験（ブラウザを使わない・ファイルを読んで数える）。
//   K-1454・K-1455（v1.0.4・R15）で段の札は属性の「状態」の行の選ぶ欄（combobox「状態」）になり、前のメニュー（button「状態：<段>（変える）」・menuitem）と
//   右のパネルのタブ「項目」は無くなった。k395 の本番の側の当て所に前の形が残っていれば K-1454・K-1455 の後に赤になるので、替えた時点で 0 件を確かめる。
//   下絵 f6（前の並び）と比べる対の canvas の側（.k-detail-meta・.k-prog-stage-btn・.k-prog-menu）は前の下絵の当て所なので数えない。
//   K-1507（v1.0.4・R-161）：k395-progress は 800 行の上限で 3 本（k395-progress.spec.ts・k395-progress-more.spec.ts・共通の k395-progress-kit.ts）に分けたので、3 本を読む。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILES = ["k395-progress.spec.ts", "k395-progress-more.spec.ts", "k395-progress-kit.ts"];
/** 前の本番の当て所：メニューの項目・段の札の button・タブ「項目」を押す・右のパネルの「日付と時間」の区 */
const OLD = [
  /getByRole\("menuitem"\)/,
  /name: \/\^状態：\//,
  /name: "項目"(, exact: true)? \}\)\.click\(/,
  /getByRole\("region", \{ name: "日付と時間" \}\)/,
];

test("K1484-MK-001 替えた試験のファイル k395-progress に前の本番の当て所（menuitem・button「状態：…」・タブ「項目」を押す・区「日付と時間」）が 0 件", () => {
  const hits: string[] = [];
  for (const file of FILES) {
    const lines = readFileSync(join(HERE, file), "utf8").split("\n");
    expect(lines.length, `${file} の読んだ行の数`).toBeGreaterThan(100);
    lines.forEach((line, i) => {
      if (line.trim().startsWith("//")) return;
      for (const re of OLD) if (re.test(line)) hits.push(`${file}:${i + 1} ${line.trim()}`);
    });
  }
  expect(hits, hits.join("\n")).toEqual([]);
});
