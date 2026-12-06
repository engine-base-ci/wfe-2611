// K-1464 の続き「上から配る（人に・グループに）・グループに来た物を引き取るを、担当の更新の行に残す」の単体の試験（口・本物の DB）。
//   行 ID（K1464-DB-016〜018）は 11_tickets/K-1464.md の行の表に 1 対 1。土台は ./distribute.harness.ts と ../F4/change-log.harness.ts。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupDistribute } from "./distribute.harness.js";
import { entryOf, fieldRows } from "../F4/change-log.harness.js";

const h = setupDistribute("K1464D");
const P = () => h.people;

describe("K-1464 配る・引き取るを更新の行に残す", () => {
  it("K1464-DB-016 入口 × マネージャーが人に配る（合意なし・担当がすぐ替わる）：担当 高本 → 鈴木 の行が 1 つ・書いたのは配ったマネージャー", async () => {
    await h.ready();
    const t = await h.ticket({ assignee: P().boss });
    const r = await h.distribute(P().mgr, t.id, h.createBody({ kind: "distribute", to_member_id: P().suzuki.id }));
    expect(r.status, await r.clone().text()).toBe(201);
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.author_member_id).toBe(P().mgr.id);
    expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_from: P().boss.id, raw_to: P().suzuki.id });
  });

  it("K1464-DB-017 入口 × マネージャーがグループに配る（担当者が決まるまでは配った人が担当・D-148.17）：担当 高本 → 配ったマネージャー の行が 1 つ（書いたのもマネージャー）", async () => {
    await h.ready();
    const t = await h.ticket({ assignee: P().boss });
    const r = await h.distribute(P().mgr, t.id, h.createBody({ kind: "distribute", to_scope_id: h.JD }));
    expect(r.status, await r.clone().text()).toBe(201);
    expect(await h.assigneeOf(t.id)).toBe(P().mgr.id);
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.author_member_id).toBe(P().mgr.id);
    expect(entryOf(rows[0]!, "assignee")).toMatchObject({ raw_from: P().boss.id, raw_to: P().mgr.id });
  });

  it("K1464-DB-018 入口 × グループに来た物を、受託開発のマネージャーが人を決めて引き取る（member_id に田中）：担当の行は 2 つ（配ったときの 高本 → マネージャー と、引き取ったときの マネージャー → 田中）で、後の行は書いたのが引き取ったマネージャー（担当になる人と書く人が分かれる）", async () => {
    await h.ready();
    const t = await h.ticket({ assignee: P().boss });
    expect((await h.distribute(P().mgr, t.id, h.createBody({ kind: "distribute", to_scope_id: h.JD }))).status).toBe(
      201,
    );
    const id = String((await h.handoversOf(t.id)).at(-1)!["id"]);
    const r = await h.claim(P().jdMgr, id, { member_id: P().jdMember.id });
    expect(r.status, await r.clone().text()).toBeLessThan(300);
    expect(await h.assigneeOf(t.id)).toBe(P().jdMember.id);
    const rows = await fieldRows(h.f, t.id, "assignee");
    expect(rows).toHaveLength(2);
    const last = rows[1]!;
    expect(entryOf(last, "assignee")).toMatchObject({ raw_from: P().mgr.id, raw_to: P().jdMember.id });
    expect(last.author_member_id).toBe(P().jdMgr.id);
  });
});
