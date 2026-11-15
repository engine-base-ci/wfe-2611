// K-216 の試験（比べ方の本体）：キャンバスと画面の見た目の値を比べる関数（scripts/ci/fidelity_compare.mjs・実装の役が作る）。
//   node --test scripts/ci/k216_fidelity_compare.test.mjs      行 ID は K216-VF-NNN（11_tickets/K-216.md の行の表と 1 対 1）
//   ブラウザは使わない（値を読んだ後の比べ方だけ）。値を読む所は apps/web/tests/fidelity/fidelity.spec.ts が実ブラウザで通す
import { test } from "node:test";
import assert from "node:assert/strict";
import { PX_TOLERANCE, compareRows, exitCode, mismatches } from "./fidelity_compare.mjs";

const pairs = [
  { name: "見出し", canvas: "h1", app: "h1", props: ["font-size", "font-weight", "color", "font-family"] },
  { name: "帯", canvas: "header", app: ".k-page-head", props: ["height"] },
];
const canvas = [
  { "font-size": "18px", "font-weight": "700", color: "rgb(19, 27, 39)", "font-family": '"Noto Sans JP", sans-serif' },
  { height: "55px" },
];

test("K216-VF-005 同じ値なら全部の行が ok で、違う数は 0", () => {
  const rows = compareRows(pairs, canvas, structuredClone(canvas));
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.ok));
  assert.equal(mismatches(rows), 0);
});

test("K216-VF-006 px は ±2 まで同じ（3 違えば違う）・色と太さはちょうど同じ・書体は先頭の名前を大小を問わず比べる", () => {
  assert.equal(PX_TOLERANCE, 2);
  const app = structuredClone(canvas);
  app[1].height = "57px";
  app[0]["font-family"] = "noto sans jp, system-ui";
  let rows = compareRows(pairs, canvas, app);
  assert.equal(mismatches(rows), 0, JSON.stringify(rows));
  app[1].height = "58px";
  app[0].color = "rgb(19, 27, 40)";
  app[0]["font-weight"] = "400";
  rows = compareRows(pairs, canvas, app);
  assert.deepEqual(
    rows.filter((r) => !r.ok).map((r) => `${r.part}・${r.prop}`),
    ["見出し・font-weight", "見出し・color", "帯・height"],
  );
});

test("K216-VF-007 画面の側に要素が無ければ、その組の値は全部「（無い）」で違う", () => {
  const rows = compareRows(pairs, canvas, [canvas[0], null]);
  const bad = rows.filter((r) => !r.ok);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].app, "（無い）");
  assert.equal(bad[0].part, "帯");
});

test("K216-VF-008 違う値が 1 つでもあれば、強い形（strict）では終わりの番号が 1、弱い形では 0", () => {
  const app = structuredClone(canvas);
  app[0]["font-size"] = "13px";
  const rows = compareRows(pairs, canvas, app);
  assert.equal(mismatches(rows), 1);
  assert.equal(exitCode(rows, true), 1);
  assert.equal(exitCode(rows, false), 0);
  assert.equal(exitCode(compareRows(pairs, canvas, canvas), true), 0);
});
