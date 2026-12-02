// K-1483「前からの試験の替え（段の札と実績）」の形の試験（ブラウザを使わない・ファイルを読んで数える）。
//   K-1454・K-1455（v1.0.4・R15）で段の札は頭の行（.k-detail-meta）から属性の「状態」の行の選ぶ欄（combobox「状態」）へ、実績は属性の行へ移り、
//   前の段の札のメニュー（button「状態：<段>（変える）」・訳の字「確かめて完了にする…」）とタブ「項目」は無くなった。
//   この葉が替えた試験と道具に前の当て所が残っていれば K-1454・K-1455 の後に赤になるので、替えた時点で 0 件を確かめる。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILES = [
  "k396-thread-post-stage.spec.ts",
  "../skeleton/k399-own-ticket-talk-decide.spec.ts",
  "k1100-stage-locked.spec.ts",
  "../_lib/fidelity-states.ts",
];
/** 前の当て所：頭の行・段の札のメニューの button・訳の字で引く項目・タブ「項目」 */
const OLD = [/\.k-detail-meta/, /name: \/\^状態：\//, /hasText: "確かめて完了にする"/, /\/\^項目\//];

test("K1483-MK-001 替えた試験のファイル（k396・skeleton/k399・k1100・fidelity-states）に前の当て所（.k-detail-meta・button「状態：…」・訳の字の項目・タブ「項目」）が 0 件", () => {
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
