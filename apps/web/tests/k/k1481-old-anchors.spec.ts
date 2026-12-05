// K-1481「前からの試験の替え（タブ『項目』）」の形の試験（ブラウザを使わない・ファイルを読んで数える）。
//   K-1454（v1.0.4・R15）で右のパネルのタブ「項目」は無くなった。この葉が替えた試験と道具に、前の当て所（タブ「項目」を押す・属性のタブへ替える・
//   下絵 f6 のタブの組 talk-tabs を比べる）が残っていれば、K-1454 の後に赤になるので、替えた時点で 0 件を確かめる。
//   「項目」のタブが無いことを見る行（toHaveCount(0)）は数えない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILES = [
  "k392-thread-read.spec.ts",
  "k703-knowledge-complete-guard.spec.ts",
  "k764-ticket-talk.spec.ts",
  "thread-mock.ts",
];
/** 前の当て所：タブ「項目」を押す・属性のタブへ替える・タブの組 talk-tabs を比べる */
const OLD = [
  /name: "項目"(, exact: true)? \}\)\.click\(/,
  /tab\(page, \/\^項目\//,
  /setTab\("attr"\)/,
  /pair\(\s*"talk-tabs"|toContain\(\s*"talk-tabs"\s*\)/,
];

test("K1481-MK-001 替えた試験のファイル（k392・k703・k764・thread-mock）に前の当て所（タブ「項目」を押す・属性のタブへ替える・タブの組 talk-tabs）が 0 件", () => {
  const hits: string[] = [];
  for (const f of FILES) {
    const lines = readFileSync(join(HERE, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.trim().startsWith("//")) return;
      for (const re of OLD) if (re.test(line)) hits.push(`${f}:${i + 1} ${line.trim()}`);
    });
  }
  expect(FILES.length, "読んだファイルの数").toBe(4);
  expect(hits, hits.join("\n")).toEqual([]);
});
