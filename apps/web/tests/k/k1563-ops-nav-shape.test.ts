// K-1563「運営の左のメニューを、その人のできることに無い項目は出さない形にする（D-192.1）」の形の試験（ブラウザを使わない・Playwright の組で流れる）。
//   見る物：features/F12/ops/ops-nav-shape.ts の opsNavShow（できること caps → 左のメニューに出す key の並び）と OPS_NAV_CAP（項目 → できること）。
//   項目とできること（D-192.1）：home＝運営の人なら誰でも・support＝inquiry・notices＝notice・billing＝money・skills＝distribute・team＝ops_people。
//   並びは OPS_NAV の順（home・support・notices・billing・skills・team）。caps が分からない（null・undefined）ときは home だけ。
//   行 ID は 11_tickets/K-1563.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { OPS_NAV_CAP, opsNavShow } from "../../features/F12/ops/ops-nav-shape";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
/** staging で確かめた運営の人のできること（2026-12-15・6 つ） */
const SIX = ["inquiry", "peek", "stop", "notice", "distribute", "plan_propose"] as const;
/** できることの全部（ops-team-mock.ts の CAPS と同じ 9 つ） */
const ALL = [
  "inquiry",
  "peek",
  "money",
  "stop",
  "notice",
  "distribute",
  "plan_propose",
  "plan_decide",
  "ops_people",
] as const;

test.describe("K-1563 できること → 左のメニューに出す key", () => {
  test("K1563-UT-001 できること 6 つ（inquiry・peek・stop・notice・distribute・plan_propose）：home・support・notices・skills（billing と team は無い）", () => {
    expect(opsNavShow([...SIX])).toEqual(["home", "support", "notices", "skills"]);
  });

  test("K1563-UT-002 できることが inquiry だけ：home・support", () => {
    expect(opsNavShow(["inquiry"])).toEqual(["home", "support"]);
  });

  test("K1563-UT-003 できることが 0（空の並び）：home だけ", () => {
    expect(opsNavShow([])).toEqual(["home"]);
  });

  test("K1563-UT-004 できることが分からない（null・undefined＝外枠の答えが読めない・形が違う）：home だけ", () => {
    expect(opsNavShow(null)).toEqual(["home"]);
    expect(opsNavShow(undefined)).toEqual(["home"]);
  });

  test("K1563-UT-005 できることの全部（9 つ）：6 つの key が OPS_NAV の順（home・support・notices・billing・skills・team）", () => {
    expect(opsNavShow([...ALL])).toEqual(["home", "support", "notices", "billing", "skills", "team"]);
  });

  test("K1563-UT-006 項目とできることの対応は D-192.1 のとおり。1 つだけ持つ人は home とその項目の 2 つ", () => {
    expect(OPS_NAV_CAP).toEqual({
      support: "inquiry",
      notices: "notice",
      billing: "money",
      skills: "distribute",
      team: "ops_people",
    });
    const one: [string, string[]][] = [
      ["inquiry", ["home", "support"]],
      ["notice", ["home", "notices"]],
      ["money", ["home", "billing"]],
      ["distribute", ["home", "skills"]],
      ["ops_people", ["home", "team"]],
      ["peek", ["home"]],
      ["stop", ["home"]],
      ["plan_propose", ["home"]],
      ["plan_decide", ["home"]],
    ];
    for (const [cap, keys] of one) expect(opsNavShow([cap]), cap).toEqual(keys);
  });

  test("K1563-UT-007 できることの並びが違う・同じ物が 2 回：並びは OPS_NAV の順で、key は 1 回ずつ", () => {
    expect(opsNavShow(["ops_people", "money", "money", "inquiry"])).toEqual(["home", "support", "billing", "team"]);
    expect(opsNavShow(["distribute", "notice", "inquiry"])).toEqual(["home", "support", "notices", "skills"]);
  });

  test("K1563-UT-008 できることの名前の揺れ（大文字・前後の空き・- と _・key の名前・空の字）は持たない物として数えない：home だけ", () => {
    expect(
      opsNavShow(["Money", "MONEY", " money", "money ", "ops-people", "OPS_PEOPLE", "notices", "billing", "home", ""]),
    ).toEqual(["home"]);
  });

  test("K1563-UT-009 渡した並びを書き換えない（凍らせた並びでも投げない）。呼ぶたびに別の並びを返し、返した並びを書き換えても次の答えは変わらない", () => {
    const caps = Object.freeze(["money", "inquiry"]) as readonly string[];
    const a = opsNavShow(caps);
    expect(caps).toEqual(["money", "inquiry"]);
    const b = opsNavShow(caps);
    expect(b).not.toBe(a);
    a.push("team");
    expect(opsNavShow(caps)).toEqual(["home", "support", "billing"]);
  });

  test("K1563-UT-010 下絵 f12-ops の op-nav-six・op-nav-inquiry・op-nav-none が渡す並び（render.tsx の NAV_SIX・NAV_INQUIRY・NAV_NONE）は、同じできることでの opsNavShow の答えと同じ", () => {
    const render = readFileSync(join(WEB, "app/(dev)/dev/mock/f12-ops/render.tsx"), "utf8");
    const listOf = (name: string): string[] => {
      const m = new RegExp(`const ${name}: readonly OpsNavItem\\["key"\\]\\[\\] = \\[([^\\]]*)\\];`).exec(render);
      expect(m, `${name} が render.tsx に在る`).not.toBeNull();
      return [...(m?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((x) => x[1]!);
    };
    expect(listOf("NAV_SIX")).toEqual(opsNavShow([...SIX]));
    expect(listOf("NAV_INQUIRY")).toEqual(opsNavShow(["inquiry"]));
    expect(listOf("NAV_NONE")).toEqual(opsNavShow([]));
  });
});
