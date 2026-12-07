// K-1480「前からの試験の替え（担当者・帯・ゲストに見せる）」の形の試験（ブラウザを使わない・ファイルを読んで数える）。
//   K-1454（v1.0.4・R15）で、担当者は右のパネルの区から題名の下の属性の並びへ、白いカード（article.k-detail-card）は article.k-nticket へ、
//   区「日付と時間」は無くなった。この葉が替えた試験と道具に前の当て所が残っていれば K-1454 の後に赤になるので、替えた時点で 0 件を確かめる。
//   注の行は数えない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const TESTS = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "k/k414-offer.spec.ts",
  "k/k415-distribute.spec.ts",
  "k/k905-ticket-guest-share.spec.ts",
  "k/k227-band-approval.spec.ts",
  "k/k228-bands.spec.ts",
  "k/k620-band-busy.spec.ts",
  "skeleton/k455-check-complete-links.spec.ts",
  "_lib/f8-flow.ts",
  "k/handover-mock.ts",
];
/** 前の当て所：右のパネルの担当者・項目の欄、白いカード、区「日付と時間」 */
const OLD = [
  /aside\[aria-label="チケットのパネル"\] \.k-(hnd-assignee|detail-field)/,
  /article\.k-detail-card/,
  /name: "日付と時間"/,
];

test("K1480-MK-001 替えた試験と道具（k414・k415・k905・k227・k228・k620・skeleton/k455・f8-flow・handover-mock）に前の当て所（右のパネルの担当者と項目の欄・article.k-detail-card・区「日付と時間」）が 0 件", () => {
  const hits: string[] = [];
  for (const f of FILES) {
    const lines = readFileSync(join(TESTS, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.trim().startsWith("//") || line.trim().startsWith("*")) return;
      for (const re of OLD) if (re.test(line)) hits.push(`${f}:${i + 1} ${line.trim()}`);
    });
  }
  expect(FILES.length, "読んだファイルの数").toBe(9);
  expect(hits, hits.join("\n")).toEqual([]);
});
