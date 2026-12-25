// K-1620「選べる色 16 の鍵の表・外部キー・前の値の移し」の単体の試験（DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1620-DB-…）は 11_tickets/K-1620.md の表の行に 1 対 1 で結ぶ。
//
// DB（migration 20261224130000_color_keys.sql）:
//   app.color_keys（鍵 16・名前・並び）。色の列（ticket_kinds.color_key・ticket_stages.color_key・ticket_priorities.color_key・scopes.color・ticket_milestones.color_key）は
//   外部キーでこの表を指す（16 の外は 23503）。ticket_milestones.color_key は新しい列（既定 indigo）。
//   移しの関数（color_defaults_move と助けの 3 つ）：人が変えていない既定の状態・種別だけ、新しい既定の色へ移す。
//   移しの中で 1 回呼んだ後に落とすので、DB には残っていない（K1620-DB-014）。試験は移しの字の「移しの関数 ここから〜ここまで」を写し、
//   名前の app. を pg_temp. に替えて、この試験の 1 本の接続だけの関数にして確かめる（本体は移しと同じ字。ほかの試験の DB には何も足さない）。
//   「変えていない」は証跡で決める：
//     状態＝前の初めの色のまま ＋ 更新の証跡（ticket_stage.update）が 1 つも無い（証跡は id だけで、名前と色のどちらを変えたか見分けられないので、在れば残す）
//     種別＝前の初めの色のまま ＋ 更新の証跡（ticket_kind.update・payload は変えた後の値）の色が全部今の色と同じ（名前だけ変えた行は移す）
//   続けてもう一度呼んでも 0 行。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOR_KEYS, COLOR_NAMES } from "@kaname/contracts";
import { startSettings, type Settings, type World } from "./settings.harness.js";

const MIGRATION = readFileSync(
  fileURLToPath(new URL("../../../../../packages/db/migrations/20261224130000_color_keys.sql", import.meta.url)),
  "utf8",
);
const MOVE_NAMES = [
  "color_default_next",
  "color_default_item",
  "color_default_kind_key",
  "color_defaults_move",
] as const;
/** 移しの字から、移しの関数の所（印の間）を抜く。印が無い・2 つ在るなら落とす */
const moveSql = (): string => {
  const parts = MIGRATION.split("-- >>> 移しの関数 ここから\n");
  if (parts.length !== 2) throw new Error("移しの字に「移しの関数 ここから」の印がちょうど 1 つ無い");
  const body = parts[1]!.split("-- <<< 移しの関数 ここまで\n");
  if (body.length !== 2) throw new Error("移しの字に「移しの関数 ここまで」の印がちょうど 1 つ無い");
  return body[0]!.replaceAll("app.color_default", "pg_temp.color_default");
};

let s: Settings;
/** 移しの関数を持つ 1 本の接続（pg_temp の関数はこの接続だけに在る） */
let mover: PoolClient;
beforeAll(async () => {
  s = await startSettings(["ticket-stages-write"]);
  mover = await s.f.admin.connect();
  await mover.query(moveSql());
});
afterAll(async () => {
  mover?.release(true);
  await s.close();
});
const fresh = (): Promise<World> => s.world("色の鍵 一時");
const q = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []): Promise<T[]> =>
  s.f.admin.query<T>(sql, p).then((r) => r.rows);
const codeOf = async (sql: string, p: unknown[] = []): Promise<string | undefined> => {
  try {
    await s.f.admin.query(sql, p);
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
};
interface Moved {
  stage_moved: number;
  stage_left: number;
  kind_moved: number;
  kind_left: number;
  versions: number;
}
const move = async (w: World): Promise<Moved> =>
  (await mover.query<{ r: Moved }>("select pg_temp.color_defaults_move($1::uuid) as r", [w.tenantId])).rows[0]!.r;
const stageColor = async (w: World, key: string): Promise<string> =>
  (
    await q<{ color_key: string }>(
      "select color_key from ticket_stages where tenant_id = $1 and key = $2 and deleted_at is null",
      [w.tenantId, key],
    )
  )[0]!.color_key;
const kindColor = async (id: string): Promise<string> =>
  (await q<{ color_key: string }>("select color_key from ticket_kinds where id = $1", [id]))[0]!.color_key;
const audit = (w: World, action: string, table: string, id: string, payload: unknown): Promise<unknown> =>
  s.f.admin.query(
    `insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, payload)
     values ($1, $2, 'member', $3, $4, $5, $6::jsonb)`,
    [w.tenantId, w.admin.id, action, table, id, JSON.stringify(payload)],
  );

/** 前の初めの色（20261125014500 の app.ticket_stage_first_color の前の値） */
const OLD_STAGE: Record<string, string> = {
  todo: "teal-light",
  doing: "indigo",
  checking: "teal",
  awaiting_approval: "amber",
  running: "coral",
  done: "sage",
  hold: "plum",
};
const NEW_STAGE: Record<string, string> = {
  todo: "gray",
  doing: "indigo",
  checking: "violet",
  awaiting_approval: "orange",
  running: "blue",
  done: "green",
  hold: "brown",
};
/** 会社の既定の状態を、前の初めの色に戻す（移しの前の姿を作る） */
const toOldStages = async (w: World): Promise<void> => {
  for (const [key, color] of Object.entries(OLD_STAGE))
    await s.f.admin.query(
      "update ticket_stages set color_key = $3 where tenant_id = $1 and key = $2 and deleted_at is null",
      [w.tenantId, key, color],
    );
};

describe("K-1620 鍵の表と外部キー", () => {
  it("K1620-DB-001 app.color_keys は契約の COLOR_KEYS と同じ 16 行・同じ並び・同じ名前", async () => {
    const rows = await q<{ key: string; name: string }>("select key, name from app.color_keys order by position");
    expect(rows.map((r) => r.key)).toEqual([...COLOR_KEYS]);
    for (const r of rows) expect(r.name, r.key).toBe(COLOR_NAMES[r.key as keyof typeof COLOR_NAMES]);
  });

  it("K1620-DB-002 色の列は鍵の表を指す：16 の外（crimson・前の名前 danger・neutral）は 23503、16 の鍵は全部入る", async () => {
    const w = await fresh();
    const stage = await s.stageId(w, "todo");
    const kind = await s.kindId(w, "タスク");
    await s.f.admin.query("select app.ticket_priority_basics($1)", [w.tenantId]);
    const prio = await s.one("select id from ticket_priorities where tenant_id = $1 order by position limit 1", [
      w.tenantId,
    ]);
    const ms = await s.one(
      "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, '色の試し', '2027-01-31', 10) returning id",
      [w.tenantId],
    );
    const targets: readonly [string, string][] = [
      ["update ticket_stages set color_key = $2 where id = $1", stage],
      ["update ticket_kinds set color_key = $2 where id = $1", kind],
      ["update ticket_priorities set color_key = $2 where id = $1", prio],
      ["update ticket_milestones set color_key = $2 where id = $1", ms],
      ["update scopes set color = $2 where id = $1", w.rootScope],
    ];
    for (const [sql, id] of targets) {
      for (const bad of ["crimson", "danger", "neutral", "TEAL"])
        expect(await codeOf(sql, [id, bad]), sql).toBe("23503");
      for (const k of COLOR_KEYS) expect(await codeOf(sql, [id, k]), `${sql} ${k}`).toBeUndefined();
    }
  });

  it("K1620-DB-003 マイルストーンの色の列：入れなければ indigo・null は入らない（23502）", async () => {
    const w = await fresh();
    const rows = await q<{ id: string; color_key: string }>(
      "insert into ticket_milestones (tenant_id, name, due_on, position) values ($1, '既定の色', '2027-02-28', 10) returning id, color_key",
      [w.tenantId],
    );
    expect(rows[0]!.color_key).toBe("indigo");
    expect(await codeOf("update ticket_milestones set color_key = null where id = $1", [rows[0]!.id])).toBe("23502");
  });

  it("K1620-DB-004 新しい会社の既定：状態は gray・indigo・violet・orange・blue・green・brown、優先度は 高 red・中 amber・低 gray", async () => {
    const w = await fresh();
    for (const [key, color] of Object.entries(NEW_STAGE)) {
      const rows = await q<{ color_key: string }>(
        "select color_key from ticket_stages where tenant_id = $1 and key = $2 and deleted_at is null",
        [w.tenantId, key],
      );
      // 木に無い状態（その会社が持たない鍵）は見ない
      if (rows.length > 0) expect(rows[0]!.color_key, key).toBe(color);
    }
    expect(await stageColor(w, "todo")).toBe("gray");
    expect(await stageColor(w, "done")).toBe("green");
    await s.f.admin.query("select app.ticket_priority_basics($1)", [w.tenantId]);
    const pr = await q<{ key: string; color_key: string }>(
      "select key, color_key from ticket_priorities where tenant_id = $1 and deleted_at is null order by position",
      [w.tenantId],
    );
    expect(pr.map((r) => r.color_key)).toEqual(["red", "amber", "gray"]);
  });
});

describe("K-1620 既定の色の移し（移しの字から写した関数）", () => {
  it("K1620-DB-005 移し先の表：状態 6 つ・種別 3 つだけが移る。ほかの組は null（doing・タスクは同じ色のまま）", async () => {
    const next = async (part: string, key: string | null, color: string): Promise<string | null> =>
      (
        await mover.query<{ r: string | null }>("select pg_temp.color_default_next($1, $2, $3) as r", [
          part,
          key,
          color,
        ])
      ).rows[0]!.r;
    for (const [key, old] of Object.entries(OLD_STAGE))
      expect(await next("state", key, old), key).toBe(key === "doing" ? null : NEW_STAGE[key]);
    expect(await next("kind", "issue", "amber")).toBe("orange");
    expect(await next("kind", "qa", "lavender")).toBe("red");
    expect(await next("kind", "meeting", "indigo")).toBe("violet");
    expect(await next("kind", "task", "teal")).toBeNull();
    // 既定の物でも、前の色でなければ移さない／既定でない鍵・鍵の無い行は移さない
    expect(await next("state", "todo", "coral")).toBeNull();
    expect(await next("state", "todo", "gray")).toBeNull();
    expect(await next("state", "my_stage", "teal-light")).toBeNull();
    expect(await next("state", null, "teal-light")).toBeNull();
    expect(await next("kind", "issue", "teal")).toBeNull();
    expect(await next("field", "todo", "teal-light")).toBeNull();
  });

  it("K1620-DB-006 ひな形の中身 1 つ：既定の色のままなら色だけ替わり、ほかの鍵はそのまま。変えてある物は触らない", async () => {
    const item = async (part: string, x: unknown): Promise<unknown> =>
      (
        await mover.query<{ r: unknown }>("select pg_temp.color_default_item($1, $2::jsonb) as r", [
          part,
          JSON.stringify(x),
        ])
      ).rows[0]!.r;
    expect(await item("state", { key: "done", name: "完了", color_key: "sage" })).toEqual({
      key: "done",
      name: "完了",
      color_key: "green",
    });
    expect(await item("kind", { key: "qa", name: "QA", color_key: "lavender", body_template: null })).toEqual({
      key: "qa",
      name: "QA",
      color_key: "red",
      body_template: null,
    });
    const changed = { key: "done", name: "完了", color_key: "plum" };
    expect(await item("state", changed)).toEqual(changed);
    const noColor = { key: "done", name: "完了" };
    expect(await item("state", noColor)).toEqual(noColor);
  });

  it("K1620-DB-007 状態：前の初めの色のまま・更新の証跡が無い行は全部移る。2 回目は 0 行（もう一度呼んでも同じ）", async () => {
    const w = await fresh();
    await toOldStages(w);
    const have = (
      await q<{ key: string }>(
        "select key from ticket_stages where tenant_id = $1 and key = any($2::text[]) and deleted_at is null",
        [w.tenantId, Object.keys(OLD_STAGE)],
      )
    ).map((r) => r.key);
    const moving = have.filter((k) => k !== "doing");
    const r1 = await move(w);
    expect(r1.stage_moved).toBe(moving.length);
    expect(r1.stage_left).toBe(0);
    expect(r1.versions).toBe(0); // 会社を指したときは運営のひな形を触らない
    for (const k of have) expect(await stageColor(w, k), k).toBe(NEW_STAGE[k]);
    const r2 = await move(w);
    expect(r2.stage_moved).toBe(0);
    expect(r2.kind_moved).toBe(0);
  });

  it("K1620-DB-008 状態：更新の証跡が在る行は、前の初めの色のままでも残す（見分けられない）。数は stage_left に出る", async () => {
    const w = await fresh();
    await toOldStages(w);
    const done = await s.stageId(w, "done");
    await audit(w, "ticket_stage.update", "ticket_stages", done, { stage_id: done });
    const r = await move(w);
    expect(await stageColor(w, "done")).toBe("sage");
    expect(r.stage_left).toBe(1);
    expect(await stageColor(w, "todo")).toBe("gray");
    // 作った・並べ替えた・消したの証跡は「変えた」に数えない
    const w2 = await fresh();
    await toOldStages(w2);
    const todo = await s.stageId(w2, "todo");
    await audit(w2, "ticket_stage.create", "ticket_stages", todo, { stage_id: todo });
    await audit(w2, "ticket_stage.reorder", "ticket_stages", todo, {});
    expect((await move(w2)).stage_left).toBe(0);
    expect(await stageColor(w2, "todo")).toBe("gray");
  });

  it("K1620-DB-009 状態：人が変えた色（前の初めの色でない）・既定でない状態・別の会社は触らない", async () => {
    const w = await fresh();
    const other = await fresh();
    await toOldStages(w);
    await toOldStages(other);
    await s.f.admin.query(
      "update ticket_stages set color_key = 'plum' where tenant_id = $1 and key = 'todo' and deleted_at is null",
      [w.tenantId],
    );
    const mine = await s.one(
      "insert into ticket_stages (tenant_id, name, color_key, position) values ($1, '自分の状態', 'teal-light', 990) returning id",
      [w.tenantId],
    );
    await move(w);
    expect(await stageColor(w, "todo")).toBe("plum");
    expect(
      (await q<{ color_key: string }>("select color_key from ticket_stages where id = $1", [mine]))[0]!.color_key,
    ).toBe("teal-light");
    expect(await stageColor(other, "todo")).toBe("teal-light"); // 別の会社は呼んでいないので前のまま
  });

  it("K1620-DB-010 状態：ひな形のまま（template_hash が中身と同じ）の行は、移した後もひな形のまま（運営の差分に「変えた」と出ない）", async () => {
    const w = await fresh();
    await toOldStages(w);
    await s.f.admin.query(
      `update ticket_stages s set template_key = 'done',
              template_hash = app.template_item_hash('state', jsonb_build_object('name', s.name, 'color_key', s.color_key))
        where tenant_id = $1 and key = 'done' and deleted_at is null`,
      [w.tenantId],
    );
    await s.f.admin.query(
      "update ticket_stages set template_key = 'hold', template_hash = 'someone-touched' where tenant_id = $1 and key = 'hold' and deleted_at is null",
      [w.tenantId],
    );
    await move(w);
    const rows = await q<{ key: string; color_key: string; same: boolean; template_hash: string }>(
      `select key, color_key, template_hash,
              template_hash = app.template_item_hash('state', jsonb_build_object('name', name, 'color_key', color_key)) as same
         from ticket_stages where tenant_id = $1 and key in ('done', 'hold') and deleted_at is null order by key`,
      [w.tenantId],
    );
    expect(rows.map((r) => [r.key, r.color_key, r.same])).toEqual([
      ["done", "green", true],
      ["hold", "brown", false],
    ]);
    expect(rows[1]!.template_hash).toBe("someone-touched"); // 中身と違っていた印は書き替えない
  });

  it("K1620-DB-011 種別：既定の 3 つ（課題・QA・会議）が前の色のままなら移る。タスクは teal のまま。16 進の列も新しい値になる", async () => {
    const w = await fresh();
    const ids = {
      task: await s.kindId(w, "タスク"),
      issue: await s.kindId(w, "課題"),
      qa: await s.kindId(w, "QA"),
      meeting: await s.kindId(w, "会議"),
    };
    const old: Record<keyof typeof ids, string> = { task: "teal", issue: "amber", qa: "lavender", meeting: "indigo" };
    for (const k of Object.keys(ids) as (keyof typeof ids)[])
      await s.f.admin.query("update ticket_kinds set color_key = $2 where id = $1", [ids[k], old[k]]);
    const r = await move(w);
    expect(r.kind_moved).toBe(3);
    expect(r.kind_left).toBe(0);
    expect(await kindColor(ids.task)).toBe("teal");
    expect(await kindColor(ids.issue)).toBe("orange");
    expect(await kindColor(ids.qa)).toBe("red");
    expect(await kindColor(ids.meeting)).toBe("violet");
    const hex = await q<{ color: string; want: string }>(
      "select color, app.tone_hex(color_key) as want from ticket_kinds where id = any($1::uuid[])",
      [Object.values(ids)],
    );
    for (const h of hex) expect(h.color).toBe(h.want);
    expect((await move(w)).kind_moved).toBe(0);
  });

  it("K1620-DB-012 種別：名前だけ変えた証跡（変えた後の色が今と同じ）は移す。色を変えて戻した証跡（違う色が残る）は残す", async () => {
    const w = await fresh();
    const issue = await s.kindId(w, "課題");
    const qa = await s.kindId(w, "QA");
    await s.f.admin.query("update ticket_kinds set color_key = 'amber' where id = $1", [issue]);
    await s.f.admin.query("update ticket_kinds set color_key = 'lavender' where id = $1", [qa]);
    await audit(w, "ticket_kind.update", "ticket_kinds", issue, { name: "課題（社内）", color_key: "amber" });
    await audit(w, "ticket_kind.update", "ticket_kinds", qa, { name: "QA", color_key: "coral" });
    await audit(w, "ticket_kind.update", "ticket_kinds", qa, { name: "QA", color_key: "lavender" });
    const r = await move(w);
    expect(await kindColor(issue)).toBe("orange");
    expect(await kindColor(qa)).toBe("lavender");
    expect(r.kind_left).toBe(1);
  });

  it("K1620-DB-013 種別：人が変えた色・自分で作った種別（同じ名前でない・既定でない）は触らない", async () => {
    const w = await fresh();
    const issue = await s.kindId(w, "課題");
    await s.f.admin.query("update ticket_kinds set color_key = 'sage' where id = $1", [issue]);
    const own = await s.newKind(w, "見積");
    await s.f.admin.query("update ticket_kinds set color_key = 'amber' where id = $1", [own]);
    const r = await move(w);
    expect(await kindColor(issue)).toBe("sage");
    expect(await kindColor(own)).toBe("amber");
    expect(r.kind_left).toBe(0);
  });

  it("K1620-DB-014 移しの関数は DB に残っていない（後から呼べない）。移しの字は 1 回だけ呼び、4 つとも同じ移しの終わりで落とす", async () => {
    const left = await q<{ proname: string }>(
      "select proname from pg_proc where pronamespace = 'app'::regnamespace and proname = any($1::text[])",
      [[...MOVE_NAMES]],
    );
    expect(left).toEqual([]);
    expect(await codeOf("select app.color_defaults_move(null)")).toBe("42883");
    // 呼ぶのは 1 回（do の中）・落とすのは呼んだ後
    const calls = [...MIGRATION.matchAll(/:= app\.color_defaults_move\(\)/g)];
    expect(calls).toHaveLength(1);
    for (const name of MOVE_NAMES) {
      const drops = [...MIGRATION.matchAll(new RegExp(`^drop function if exists app\\.${name}\\(`, "gm"))];
      expect(drops, name).toHaveLength(1);
      expect(drops[0]!.index, name).toBeGreaterThan(calls[0]!.index);
    }
    // 写して確かめている所に、4 つの関数が全部入っている（写しが空・一部だけにならない）
    for (const name of MOVE_NAMES) expect(moveSql(), name).toContain(`function pg_temp.${name}(`);
  });
});
