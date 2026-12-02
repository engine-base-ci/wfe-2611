// K-1498「前からの試験の替え（期限の入口）」の形の試験（ブラウザを使わない・ファイルを読んで数える）。
//   K-1455（v1.0.4・D-128.206）で、期限の入口は ▾ と値のボタン（button「期限を変える」）から、属性の「期限」の行の日付の欄（DateField）に替わった。
//   この葉が替えた試験と道具に、前の入口を押す・前の入口に焦点を置く行が残っていれば K-1455 の後に赤になるので、替えた時点で 0 件を確かめる。
//   前の入口が「無い」ことを見る行（toHaveCount(0)）と注の行は数えない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const TESTS = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["k/due-mock.ts", "k/k484-due-change.spec.ts", "skeleton/k594-overdue-change-due.spec.ts"];
/** 前の入口：button「期限を変える」を引く行（小窓 dialog「期限を変える」は前のまま在るので数えない） */
const OLD = /getByRole\("button", \{ name: "期限を変える"/;

test("K1498-MK-001 替えた試験と道具（due-mock・k484・skeleton/k594）に前の期限の入口（button「期限を変える」）を引く行が 0 件（無いことを見る行と注は数えない）", () => {
  const hits: string[] = [];
  for (const f of FILES) {
    const lines = readFileSync(join(TESTS, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*")) return;
      if (OLD.test(line) && !/toHaveCount\(0\)/.test(line)) hits.push(`${f}:${i + 1} ${t}`);
    });
  }
  expect(FILES.length, "読んだファイルの数").toBe(3);
  expect(hits, hits.join("\n")).toEqual([]);
});
