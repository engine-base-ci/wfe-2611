// K-1625「設定の色の選びを 16 色に・色見本を色のタグに・前の「名前 → 色」の表を消す」の単体の試験（ブラウザなし・口なし）。
//   行 ID（K1625-UT-…）は 11_tickets/K-1625.md の表と 1 対 1。
//   色の選びは部品 ColorPick（components/k/color-pick.tsx）1 つで、並びと名前は契約（COLOR_KEYS・COLOR_NAMES）だけ。見え方は ColorTag。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COLOR_KEYS, COLOR_NAMES, LEGACY_COLOR_KEYS, isColorKey, type ColorKey } from "@kaname/contracts";
import { ColorPick } from "../components/k/color-pick";
import { colorOf } from "../components/k/color-of";
import { kindDraftOf, kindPatch, shapeKinds, type KindAnswer } from "../features/F9/settings/kinds-shape";
import {
  priorityDraftOf,
  priorityPatch,
  shapePriorities,
  type PriorityAnswer,
} from "../features/F9/settings/priorities-shape";
import { PrioritiesPanel } from "../features/F9/settings/priority-panel";
import { shapeStages, stageDraftOf, stagePatch, type StageAnswer } from "../features/F9/settings/stages-shape";
import { REPO_ROOT, checkColors, loadConfig, readFiles } from "./_lib/color-gate";

const read = (p: string): string => readFileSync(join(REPO_ROOT, p), "utf8");
const noNotes = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

interface Drawn {
  /** 色の選びの丸（並びの順） */
  radios: { value: string; name: string; checked: boolean }[];
  /** 丸の色の鍵（並びの順） */
  swatches: string[];
  /** 色のタグ（鍵と字） */
  tags: { color: string; text: string }[];
}
const attr = (tag: string, name: string): string => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
function draw(el: ReactElement): Drawn {
  const html = renderToString(el);
  return {
    radios: [...html.matchAll(/<input [^>]*data-choice="color-pick"[^>]*>/g)].map(([t]) => ({
      value: attr(t, "value"),
      name: attr(t, "aria-label"),
      checked: /\schecked=""/.test(t),
    })),
    swatches: [...html.matchAll(/<span [^>]*class="k-color-swatch"[^>]*>/g)].map(([t]) => attr(t, "data-color")),
    tags: [
      ...html.matchAll(
        /<span class="k-color-tag" data-color="([^"]+)"[\s\S]*?<span class="k-color-tag-text">([^<]*)</g,
      ),
    ].map((m) => ({ color: m[1]!, text: m[2]! })),
  };
}
const pick = (value: ColorKey, name = "確認中"): Drawn =>
  draw(
    createElement(ColorPick, {
      value,
      name: "stage_tone",
      onChange: () => undefined,
      lookOf: (color: ColorKey) => ({ kind: "stage" as const, name, color }),
    }),
  );

/** 色の選びを使う画面（K-1620 の名簿 PICKERS_PENDING に載っていた 5 つ） */
const PICKER_FILES = [
  "apps/web/features/F9/settings/kinds-shape.ts",
  "apps/web/features/F9/settings/views.tsx",
  "apps/web/features/F9/settings/priority-panel.tsx",
  "apps/web/features/F9/settings/priorities-shape.ts",
  "apps/web/features/F12/ops2/template-item-dialog.tsx",
] as const;

describe("K-1625 色の選び", () => {
  it("K1625-UT-001 並びと名前は契約の COLOR_KEYS・COLOR_NAMES（16）。画面のファイルに色の一覧の直書きが無く、K-1620 の名簿 PICKERS_PENDING は空", () => {
    const d = pick("pink");
    expect(d.radios).toHaveLength(16);
    expect(d.radios.map((r) => r.value)).toEqual([...COLOR_KEYS]);
    expect(d.radios.map((r) => r.name)).toEqual(COLOR_KEYS.map((k) => COLOR_NAMES[k]));
    expect(d.swatches).toEqual([...COLOR_KEYS]);
    // 直書き：1 つのファイルに色の鍵か色の名前が 3 つ以上並んでいれば、一覧を別に持っている
    for (const p of [...PICKER_FILES, "apps/web/components/k/color-pick.tsx"]) {
      const code = noNotes(read(p));
      const keys = COLOR_KEYS.filter((k) => code.includes(`"${k}"`));
      const names = COLOR_KEYS.map((k) => COLOR_NAMES[k]).filter((n) => code.includes(`"${n}"`));
      expect(keys.length, `${p}：${keys.join("・")}`).toBeLessThan(3);
      expect(names.length, `${p}：${names.join("・")}`).toBeLessThan(3);
    }
    expect(read("apps/api/test/k1620-color-keys.test.ts")).toMatch(/const PICKERS_PENDING[^=]*= \[\];/);
  });

  const prio = (color_key: string): PriorityAnswer => ({
    id: "p1",
    key: "high",
    name: "高",
    color_key,
    dir: "up",
    reason_required: true,
    is_default: false,
    position: 10,
    ticket_count: 8,
  });
  it("K1625-UT-002 優先度：送る color_key は 16 の鍵だけ（danger・neutral を送らない）。前の名前で届いた行は今の鍵で選ばれて見え、直すときは今の鍵を送る", () => {
    for (const [old, now] of Object.entries(LEGACY_COLOR_KEYS)) {
      const base = prio(old);
      const row = shapePriorities([base])[0]!;
      expect(row.tone, old).toBe(now);
      expect(priorityDraftOf(base).tone, old).toBe(now);
      expect(priorityPatch(base, priorityDraftOf(base)), `${old} は今の鍵で送る`).toEqual({ color_key: now });
      const d = draw(createElement(PrioritiesPanel, { rows: [row], editing: row.id }));
      expect(
        d.radios.filter((r) => r.checked).map((r) => r.value),
        `${old} の印`,
      ).toEqual([now]);
      expect(d.tags[0], `${old} の行のタグ`).toEqual({ color: now, text: "高" });
    }
    // 16 色のどれを選んでも、送るのはその鍵
    const base = prio("amber");
    for (const key of COLOR_KEYS) {
      const body = priorityPatch(base, { ...priorityDraftOf(base), tone: key });
      expect(body, key).toEqual(key === "amber" ? {} : { color_key: key });
    }
    expect(draw(createElement(PrioritiesPanel, { rows: shapePriorities([base]), editing: "p1" })).radios).toHaveLength(
      16,
    );
  });

  it("K1625-UT-003 色見本：選んだ鍵の ColorTag が出る・選び直すと変わる・保存の前後で同じ（状態・種別・優先度）", () => {
    for (const key of COLOR_KEYS) {
      const d = pick(key);
      expect(d.radios.filter((r) => r.checked).map((r) => r.value)).toEqual([key]);
      // 見え方のタグは 1 つだけ（選んだ色・使う物の名前）
      expect(d.tags).toEqual([{ color: key, text: "確認中" }]);
      // 見え方を渡さない・名前がまだ空なら、色の名前のタグ
      const plain = { color: key, text: COLOR_NAMES[key] };
      expect(draw(createElement(ColorPick, { value: key, name: "x", onChange: () => undefined })).tags).toEqual([
        plain,
      ]);
      expect(pick(key, "").tags).toEqual([plain]);
    }
    // 保存の前（直している値）と後（口の答えを読み直した一覧の行）で同じ鍵
    const stage: StageAnswer = { id: "s", key: "doing", name: "作業中", color_key: "indigo", position: 1, lock: null };
    const kind: KindAnswer = { id: "k", name: "請求", color_key: "teal", position: 1, body_template: null };
    const prioBase = prio("red");
    for (const key of COLOR_KEYS.filter((k) => k !== "indigo" && k !== "teal" && k !== "red")) {
      const s = stagePatch(stage, { ...stageDraftOf(stage), tone: key });
      expect(s).toEqual({ color_key: key });
      expect(shapeStages([{ ...stage, ...s }])[0]!.tone).toBe(key);
      const k = kindPatch(kind, { ...kindDraftOf(kind), tone: key });
      expect(k).toEqual({ color_key: key });
      expect(shapeKinds([{ ...kind, color_key: k.color_key }])[0]!.tone).toBe(key);
      const p = priorityPatch(prioBase, { ...priorityDraftOf(prioBase), tone: key });
      expect(p).toEqual({ color_key: key });
      expect(shapePriorities([{ ...prioBase, color_key: key }])[0]!.tone).toBe(key);
    }
    // 16 色のどれから、どれへ替えても送る（同じ色のときだけ送らない）。見えている色でなく、保存されている color_key と比べる
    for (const from of COLOR_KEYS)
      for (const to of COLOR_KEYS) {
        const want = from === to ? {} : { color_key: to };
        const why = `${from} → ${to}`;
        const s = { ...stage, color_key: from };
        expect(stagePatch(s, { ...stageDraftOf(s), tone: to }), `状態 ${why}`).toEqual(want);
        const k = { ...kind, color_key: from };
        expect(kindPatch(k, { ...kindDraftOf(k), tone: to }), `種別 ${why}`).toEqual(want);
        const p = prio(from);
        expect(priorityPatch(p, { ...priorityDraftOf(p), tone: to }), `優先度 ${why}`).toEqual(want);
      }
    // 保存されている値が 16 の外・無し・前の名前なら、見えている色をそのまま選んでも送る（見た目が同じだからと落とさない）
    for (const saved of ["no-such-color", null, "neutral"]) {
      expect(stagePatch({ ...stage, color_key: saved }, { name: stage.name, tone: "gray" })).toEqual({
        color_key: "gray",
      });
      const k = { ...kind, color_key: saved };
      expect(kindPatch(k, { ...kindDraftOf(k), tone: "gray" })).toEqual({ color_key: "gray" });
    }
    for (const saved of ["no-such-color", "neutral"])
      expect(priorityPatch(prio(saved), { ...priorityDraftOf(prio(saved)), tone: "gray" })).toEqual({
        color_key: "gray",
      });
    // 16 の外・無しは、ほかの画面（colorOf）と同じ灰（藍に見せない）
    for (const bad of ["no-such-color", null]) {
      expect(shapeStages([{ ...stage, color_key: bad }])[0]!.tone).toBe(colorOf({ color_key: bad }));
      expect(shapeKinds([{ ...kind, color_key: bad }])[0]!.tone).toBe(colorOf({ color_key: bad }));
    }
    expect(isColorKey(shapePriorities([prio("no-such-color")])[0]!.tone)).toBe(true);
  });
});

describe("K-1625 前の表を消す", () => {
  it("K1625-UT-004 tone.ts に状態・種別・優先度の表と関数が無い・kind-color.ts が無い・人の色（personTone）と役割の色（roleTone）は残る", () => {
    const tone = noNotes(read("apps/web/components/k/tone.ts"));
    for (const gone of [
      "STAGE_TONE",
      "STAGE_KEY_TONE",
      "KIND_TONE",
      "KIND_COLOR_TONE",
      "PRIORITY_LOOK",
      "stageTone",
      "kindTone",
    ])
      expect(tone, gone).not.toMatch(new RegExp(`\\b${gone}\\b`));
    expect(existsSync(join(REPO_ROOT, "apps/web/lib/api/kind-color.ts"))).toBe(false);
    expect(tone).toMatch(/export const personTone\b/);
    expect(tone).toMatch(/export const roleTone\b/);
  });

  it("K1625-UT-005 止める検査：color-gate.json の pending にこのチケットの行が 0・検査が緑", () => {
    const cfg = loadConfig();
    const mine = cfg.rules.flatMap((r) =>
      r.pending.filter((p) => p.ticket === "K-1625").map((p) => `${r.id} ${p.path}`),
    );
    expect(mine).toEqual([]);
    expect(checkColors(cfg, readFiles(REPO_ROOT, cfg)).bad).toEqual([]);
  });
});
