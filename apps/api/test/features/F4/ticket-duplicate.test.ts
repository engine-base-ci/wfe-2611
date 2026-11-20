// K-438「複製する口（createTicket の duplicate_of・copy[]・元へのつながり）」の単体の試験（口・本物の DB）。
// 名前の頭の行 ID（K438-API-…）は 11_tickets/K-438.md の表のマスに 1 対 1 で結ぶ。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。
//   複製は別の口でなく createTicket（POST /tickets）に duplicate_of（元のチケットの id）と copy[]（写す物）を足した物（D-150.6・D-150.27）
//   copy の名前：body（本文）・assignee（担当者と承認する人）・test_specs・references（参照するもの）・children（子チケット）。添付は段 5 では作らない（D-150.9）ので 422
//   写すと選んだ物は元から取り、入力の同じ欄は（元に中身がある限り）使わない。元へのつながりは copy に関わらず ticket_links（kind derived_from）に 1 行
//   前提：K-437（種別の既定のテスト仕様を写す）・K-441（元へのつながりを入れる内側の関数 app.ticket_link_derive）が先に入っている。区画の本文は K-432 の決めどおり {text: <1 つの文字>}（自由欄だけ label も持つ）。チェックの区画は「- 」の行と、済みの「- [x] 」の行の文字。チェックの印を外す＝行頭の「- [x] 」「- [X] 」を「- 」にする
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KanameError } from "@kaname/errors";
import {
  closeDup,
  setupDup,
  f,
  T,
  O,
  group,
  writer,
  mate,
  third,
  viewer,
  outsider,
  task,
  issue,
  json,
  jst,
  body,
  sourceBody,
  create,
  createOk,
  q,
  count,
  sectionsOf,
  specsOf,
  linksFrom,
  childrenOf,
  makeSource,
  addChild,
  ALL,
  snapshot,
  failOn,
} from "./ticket-duplicate.harness.js";

beforeAll(setupDup, 60_000);
afterAll(closeDup);

describe("K-438 複製する（口・本物の DB）：写す物・元へのつながり", () => {
  it("K438-API-001 全部写す（本文・担当者・テスト仕様・参照・子）× 作る：201・新しい番号・題名と期限は入力どおり・区画は版 1・テスト仕様と参照が写り・元へのつながりが 1 つ", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    const t = await createOk(writer, body({ duplicate_of: src["id"], copy: ALL }));
    expect(t["number"]).not.toBe(src["number"]);
    expect(String(t["number"])).toMatch(/^EG-\d+$/);
    expect(t).toMatchObject({
      title: "複製した請求書",
      due_on: jst(5),
      assignee_member_id: mate.id,
      parent_ticket_id: null,
    });
    const secs = await sectionsOf(t["id"]);
    expect(Object.keys(secs).sort()).toEqual(["constraints", "done", "free_ab12", "purpose", "todo"].sort());
    expect(Object.values(secs).every((s) => s.version === 1)).toBe(true);
    expect(
      await count("select count(*) as n from ticket_section_versions where ticket_id = $1 and version = 1", [t["id"]]),
    ).toBe(5);
    expect((await specsOf(t["id"])).map((s) => s.title)).toEqual(["文面がていねいか", "請求額が見積と一致する"]);
    expect(await count("select count(*) as n from reference_logs where ticket_id = $1", [t["id"]])).toBe(2);
    expect(await linksFrom(t["id"])).toEqual([{ to_ticket_id: src["id"], kind: "derived_from" }]);
    expect(await childrenOf(t["id"])).toHaveLength(1);
  });
  it("K438-API-002 copy を付けない・空の配列 × 作る：区画は入力どおり・種別の既定のテスト仕様（K-437）が入る・参照と子は 0。元へのつながりだけは残る", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    await f.admin.query(
      "update kind_sections set default_test_specs = $2::jsonb where kind_id = $1 and section_key = 'done'",
      [task.id, JSON.stringify([{ check_kind: "human", title: "種別の既定の項目" }])],
    );
    try {
      for (const extra of [{}, { copy: [] }]) {
        const t = await createOk(
          writer,
          body({
            duplicate_of: src["id"],
            sections: { purpose: "入力の目的", done: "入力の完了", todo: "- 入力の実施" },
            ...extra,
          }),
        );
        expect(Object.keys(await sectionsOf(t["id"])).sort()).toEqual(["done", "purpose", "todo"]);
        expect((await sectionsOf(t["id"]))["purpose"]!.body).toEqual({ text: "入力の目的" });
        expect((await specsOf(t["id"])).map((s) => s.title)).toEqual(["種別の既定の項目"]);
        expect(await count("select count(*) as n from reference_logs where ticket_id = $1", [t["id"]])).toBe(0);
        expect(await childrenOf(t["id"])).toHaveLength(0);
        expect(t["assignee_member_id"]).toBe(writer.id);
        expect(await linksFrom(t["id"])).toEqual([{ to_ticket_id: src["id"], kind: "derived_from" }]);
      }
    } finally {
      await f.admin.query("update kind_sections set default_test_specs = null where kind_id = $1", [task.id]);
    }
  });
  it("K438-API-003 元のチケットは変わらない：元の行・区画・版・テスト仕様・参照・子・元から出るつながりが複製の前と同じ", async () => {
    const src = await makeSource();
    const child = await addChild(src["id"], "子 1");
    const dump = async () =>
      JSON.stringify([
        await q("select * from tickets where id = any($1::uuid[]) order by id", [[src["id"], child["id"]]]),
        await q("select * from ticket_sections where ticket_id = $1 order by section_key", [src["id"]]),
        await q("select * from test_specs where ticket_id = $1 order by title", [src["id"]]),
        await q("select * from reference_logs where ticket_id = $1 order by title", [src["id"]]),
        // 元から出る線と、元への関連の線（複製は元への derived_from を 1 本足すので、それは K438-API-020 が見る）
        await q("select * from ticket_links where from_ticket_id = $1 or (to_ticket_id = $1 and kind = 'related')", [
          src["id"],
        ]),
        await q("select count(*) from tickets where parent_ticket_id = $1", [src["id"]]),
      ]);
    const before = await dump();
    await createOk(writer, body({ duplicate_of: src["id"], copy: ALL }));
    expect(await dump()).toBe(before);
  });
  it("K438-API-004 本文を写す：決定ログ・申し送り・成果物・テスト仕様と確認の結果の区画は写さない・チェックの印は外す・自由欄も写す・中身は元のとおり", async () => {
    const src = await makeSource();
    await f.admin.query(
      "insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by) select $1, $2, 'risks', ks.position, '{\"text\":\"気になること\"}'::jsonb, 1, $3, $3 from kind_sections ks where ks.kind_id = $4 and ks.section_key = 'risks'",
      [T.tenantId, src["id"], writer.id, task.id],
    );
    const t = await createOk(writer, body({ duplicate_of: src["id"], copy: ["body"] }));
    const secs = await sectionsOf(t["id"]);
    expect(Object.keys(secs).sort()).toEqual(["constraints", "done", "free_ab12", "purpose", "risks", "todo"]);
    for (const dropped of ["decisions", "handoff", "artifacts", "tests"])
      expect(secs[dropped], dropped).toBeUndefined();
    expect(secs["purpose"]!.body).toEqual({ text: "月末の請求を出す" });
    expect(secs["risks"]!.body).toEqual({ text: "気になること" });
    expect(secs["todo"]!.body).toEqual({ text: "- 作る\n- 送る\n- 残す" }); // 済みの印（- [x]・- [X]）だけが外れる
    expect(secs["free_ab12"]!.body).toEqual({ text: "調べたこと", label: "調査メモ" }); // 自由欄は名前ごと写る（新しい種別に無い鍵でも）
    expect(secs["done"]!.body).toEqual({ text: "先方が受け取った" });
    expect(Object.values(secs).every((s) => s.version === 1)).toBe(true);
  });
  it("K438-API-005 本文を写す（別の種別へ）：新しい種別にある区画の鍵だけ写る。入力の区画は、元に中身がある区画では使わず、元に無い・空の区画では使う", async () => {
    const src = await makeSource();
    const t = await createOk(
      writer,
      body({
        duplicate_of: src["id"],
        copy: ["body"],
        kind_id: issue.id,
        sections: { happening: "入力の起きていること", impact: "入力の影響", done: "入力の完了の条件", todo: "- 入力" },
      }),
    );
    const secs = await sectionsOf(t["id"]);
    // 課題の区画：happening・impact・done・cause・fix_plan・todo・tests・decisions・handoff。元（タスク）と鍵が重なるのは done・todo だけ
    expect(secs["done"]!.body).toEqual({ text: "先方が受け取った" }); // 元に中身がある → 元
    expect(secs["todo"]!.body).toEqual({ text: "- 作る\n- 送る\n- 残す" });
    expect(secs["happening"]!.body).toEqual({ text: "入力の起きていること" }); // 元に無い区画 → 入力
    expect(secs["impact"]!.body).toEqual({ text: "入力の影響" });
    expect(secs["purpose"]).toBeUndefined(); // 課題に無い鍵は写らない
    expect(secs["constraints"]).toBeUndefined();
  });
  it("K438-API-006 本文を写す：必須の区画が元にも入力にも空 × 作る：422・E-VAL-013（前のまま）・何も作られない", async () => {
    const src = await makeSource();
    await f.admin.query(
      "delete from ticket_section_versions where ticket_id = $1 and section_id in (select id from ticket_sections where ticket_id = $1 and section_key = 'purpose')",
      [src["id"]],
    );
    await f.admin.query("delete from ticket_sections where ticket_id = $1 and section_key = 'purpose'", [src["id"]]);
    const before = await snapshot();
    const r = await create(writer, body({ duplicate_of: src["id"], copy: ["body"] }));
    expect(r.status).toBe(422);
    const j = await json(r);
    expect(j["code"]).toBe("E-VAL-013");
    expect((j["details"] as { field: string }[]).map((d) => d.field)).toEqual(["sections.purpose"]);
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-007 担当者を写す：担当者は元の担当者になる（入力の担当者は使わない）。その人の受け箱に「担当になりました」が 1 つ。担当者を外して複製（copy に assignee なし・入力は自分の id）なら入力の担当者（自分）", async () => {
    const src = await makeSource();
    const t = await createOk(
      writer,
      body({ duplicate_of: src["id"], copy: ["assignee"], assignee_member_id: third.id }),
    );
    expect(t["assignee_member_id"]).toBe(mate.id);
    const n = await q("select member_id, event_kind_id from notifications where payload->>'ticket_id' = $1", [t["id"]]);
    expect(n).toEqual([{ member_id: mate.id, event_kind_id: "ticket.assigned" }]);
    // 担当者のチェックを外して複製する（画面は copy に assignee を入れず、自分＝複製した本人の id を assignee_member_id に送る）：入力の担当者のまま
    const u = await createOk(writer, body({ duplicate_of: src["id"], copy: ["body"], assignee_member_id: writer.id }));
    expect(u["assignee_member_id"]).toBe(writer.id);
    expect(u["assignee_member_id"]).not.toBe(mate.id);
  });
  it("K438-API-008 担当者を写す：元の担当者が抜けた・止められた × 作る：404・E-VAL-014・欄 assignee_member_id・何も作られない。写さない作り方なら 201", async () => {
    const gone = await f.person(T.tenantId, T.rootScope, { name: "抜けた担当者", ticketAbility: "edit" });
    const src = await makeSource({ assignee_member_id: gone.id });
    await f.admin.query("update members set deleted_at = now() where id = $1", [gone.id]);
    const before = await snapshot();
    const r = await create(writer, body({ duplicate_of: src["id"], copy: ["assignee"] }));
    expect(r.status).toBe(404);
    const j = await json(r);
    expect(j["code"]).toBe("E-VAL-014");
    expect(j["field"]).toBe("assignee_member_id");
    expect(await snapshot()).toEqual(before);
    expect((await create(writer, body({ duplicate_of: src["id"], copy: ["body"] }))).status).toBe(201);
  });
  it("K438-API-009 テスト仕様を写す：元の行（OFF の理由つきも）が版 1 で写る・消した行は写さない・種別の既定は重ねて入らない", async () => {
    const src = await makeSource();
    await f.admin.query(
      "update kind_sections set default_test_specs = $2::jsonb where kind_id = $1 and section_key = 'done'",
      [task.id, JSON.stringify([{ check_kind: "human", title: "種別の既定の項目" }])],
    );
    try {
      const t = await createOk(writer, body({ duplicate_of: src["id"], copy: ["test_specs"] }));
      const rows = await specsOf(t["id"]);
      expect(rows.map((s) => s.title)).toEqual(["文面がていねいか", "請求額が見積と一致する"]);
      expect(rows.find((s) => s.check_kind === "ai")).toMatchObject({
        off_reason: "今回は AI を使わない",
        version: 1,
        judge_type: null,
      });
      expect(rows.find((s) => s.check_kind === "machine")).toMatchObject({
        judge_type: "required_field",
        params: { target: "purpose" },
        off_reason: null,
        version: 1,
      });
    } finally {
      await f.admin.query("update kind_sections set default_test_specs = null where kind_id = $1", [task.id]);
    }
  });
  it("K438-API-010 参照するものを写す：添付への参照と消した行は写さない・実行への結びつきは付けない・見た時刻は写した時刻", async () => {
    const src = await makeSource();
    const t0 = new Date(Date.now() - 2000);
    const t = await createOk(writer, body({ duplicate_of: src["id"], copy: ["references"] }));
    const rows = await q<{
      ref_type: string;
      url: string | null;
      title: string;
      action_run_id: string | null;
      seen_at: Date;
    }>(
      "select ref_type, url, title, action_run_id, seen_at from reference_logs where ticket_id = $1 order by ref_type",
      [t["id"]],
    );
    expect(rows.map((r) => [r.ref_type, r.url, r.title])).toEqual([
      ["memory", null, "覚えていること"],
      ["url", "https://example.com/a", "参考のページ"],
    ]);
    expect(rows.every((r) => r.action_run_id === null && r.seen_at >= t0)).toBe(true);
  });
  it("K438-API-015 元が無い（でたらめの id）・消えた × 作る：404・E-DUP-001・欄 duplicate_of・details に欄と文・何も作られない", async () => {
    const src = await makeSource();
    await f.admin.query("update tickets set deleted_at = now(), deleted_by = $2 where id = $1", [src["id"], writer.id]);
    const before = await snapshot();
    for (const id of [randomUUID(), src["id"] as string]) {
      const r = await create(writer, body({ duplicate_of: id, copy: ALL }));
      expect(r.status, id).toBe(404);
      const j = await json(r);
      expect(j["code"], id).toBe("E-DUP-001");
      expect(j["field"], id).toBe("duplicate_of");
      expect(j["details"], id).toEqual([{ field: "duplicate_of", message: j["message"] }]);
    }
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-016 元が別の会社・他の人の取り込みの下書き・見えないグループ × 作る：同じ 404・E-DUP-001。題名も「ある」ことも返さない", async () => {
    const theirs = await createOk(outsider, {
      scope_id: O.rootScope,
      kind_id: (
        await q<{ id: string }>("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [O.tenantId])
      )[0]!.id,
      title: "別の会社の秘密の題名",
      assignee_member_id: outsider.id,
      due_on: jst(3),
      sections: { purpose: "目的", done: "完了", todo: "- やる" },
    });
    const imp = (
      await q<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source, created_by) values ($1, $2, $3, 'generic', $2) returning id",
        [T.tenantId, mate.id, T.rootScope],
      )
    )[0]!;
    const draft = await createOk(mate, sourceBody({ title: "取り込み中の秘密の題名" }));
    await f.admin.query("update tickets set draft_import_id = $2 where id = $1", [draft["id"], imp.id]);
    // 営業のグループだけに見える人（全体のグループは見えない）の元
    const onlySales = await f.person(T.tenantId, group, { name: "営業だけの人", ticketAbility: "edit" });
    const rootOnly = await createOk(writer, sourceBody({ title: "全体のグループの秘密の題名" }));
    const before = await snapshot();
    for (const [who, id] of [
      [writer, theirs["id"]],
      [writer, draft["id"]],
      [onlySales, rootOnly["id"]],
    ] as const) {
      const r = await create(
        who,
        body({ scope_id: who === onlySales ? group : T.rootScope, duplicate_of: id, copy: ALL }),
      );
      expect(r.status).toBe(404);
      const text = await r.text();
      expect(JSON.parse(text)["code"]).toBe("E-DUP-001");
      expect(text).not.toContain("秘密");
    }
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-017 元に書く権限は要らない・読めれば足りる：全体は見るだけ・営業は書ける人が、全体の元を営業へ複製して 201", async () => {
    const src = await makeSource();
    const p = await f.person(T.tenantId, T.rootScope, { name: "全体は見るだけ", ticketAbility: "view" });
    await f.admin.query(
      "insert into permissions (tenant_id, grantee_member_id, target_kind_id, scope_id, ability_id) values ($1, $2, 'tickets', $3, 'edit')",
      [T.tenantId, p.id, group],
    );
    const t = await createOk(
      p,
      body({ scope_id: group, duplicate_of: src["id"], copy: ["body", "test_specs"], assignee_member_id: p.id }),
    );
    expect(String(t["number"])).toMatch(/^SL-\d+$/);
    expect(t["scope_id"]).toBe(group);
    expect(await linksFrom(t["id"])).toEqual([{ to_ticket_id: src["id"], kind: "derived_from" }]);
    expect((await specsOf(t["id"])).length).toBe(2);
  });
  it("K438-API-018 copy の形：知らない名前・添付（attachments）・同じ名前の重複・元の無い copy（空の配列も）× 作る：422・欄 copy・何も作られない", async () => {
    const src = await makeSource();
    const before = await snapshot();
    for (const b of [
      body({ duplicate_of: src["id"], copy: ["body", "ほかの物"] }),
      body({ duplicate_of: src["id"], copy: ["attachments"] }),
      body({ duplicate_of: src["id"], copy: ["body", "body"] }),
      body({ duplicate_of: src["id"], copy: "body" }),
    ]) {
      const r = await create(writer, b);
      expect(r.status, JSON.stringify(b["copy"])).toBe(422);
      expect(JSON.stringify((await json(r))["details"]), JSON.stringify(b["copy"])).toContain("copy");
    }
    // 元の無い copy（空の配列も）は、形全体の決まり（INPUT_RULES）で断る。欄の名前は問わない
    for (const b of [body({ copy: ["body"] }), body({ copy: [] })]) {
      const r = await create(writer, b);
      expect(r.status, JSON.stringify(b["copy"])).toBe(422);
      expect(((await json(r))["details"] as unknown[]).length).toBeGreaterThan(0);
    }
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-019 duplicate_of の形：uuid でない・空・数 × 作る：422・欄 duplicate_of。NUL を含む文字も 422", async () => {
    const before = await snapshot();
    for (const v of ["abc", "", 7, "00000000-0000-4000-8000-00000000000\u0000"]) {
      const r = await create(writer, body({ duplicate_of: v }));
      expect(r.status, String(v)).toBe(422);
      expect(JSON.stringify((await json(r))["details"]), String(v)).toContain("duplicate_of");
    }
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-020 元へのつながり：ticket_links に from＝複製・to＝元・kind derived_from の 1 行。copy が空でも同じ。tickets.derived_from_ticket_id は使わない。同じ元から 2 回なら別の複製と線が 2 つ", async () => {
    const src = await makeSource();
    const a = await createOk(writer, body({ duplicate_of: src["id"] }));
    const b = await createOk(writer, body({ duplicate_of: src["id"], copy: ALL }));
    expect(a["id"]).not.toBe(b["id"]);
    for (const t of [a, b]) {
      expect(await linksFrom(t["id"])).toEqual([{ to_ticket_id: src["id"], kind: "derived_from" }]);
      expect(t["derived_from_ticket_id"]).toBeNull();
    }
    expect(
      await count("select count(*) as n from ticket_links where to_ticket_id = $1 and kind = 'derived_from'", [
        src["id"],
      ]),
    ).toBe(2);
  });
  it("K438-API-021 複製の直後：期限は入力どおり（元の期限を渡せば元のまま）・題名に「（複製）」を付けない。今日より前の期限は前のまま 422・E-VAL-012", async () => {
    const src = await makeSource();
    const t = await createOk(writer, body({ duplicate_of: src["id"], title: src["title"], due_on: src["due_on"] }));
    expect(t["title"]).toBe("元の請求書");
    expect(t["due_on"]).toBe(src["due_on"]);
    const r = await create(writer, body({ duplicate_of: src["id"], due_on: jst(-1) }));
    expect(r.status).toBe(422);
    expect((await json(r))["code"]).toBe("E-VAL-012");
  });
  it("K438-API-022 証跡：audit_events に ticket.duplicate が 1 行（元の id・写した物の並び・写した子の数）。題名と本文は入れない", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    const t = await createOk(
      writer,
      body({ title: "証跡に書かない題名", duplicate_of: src["id"], copy: ["body", "children"] }),
    );
    const rows = await q<{ target_type: string; payload: Row; actor_member_id: string }>(
      "select target_type, payload, actor_member_id from audit_events where action = 'ticket.duplicate' and target_id = $1",
      [t["id"]],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ target_type: "tickets", actor_member_id: writer.id });
    expect(rows[0]!.payload).toEqual({ source_ticket_id: src["id"], copy: ["body", "children"], children: 1 });
    expect(JSON.stringify(rows[0]!.payload)).not.toContain("証跡に書かない題名");
  });
  it("K438-API-025 失敗（手順 S3）：証跡の行を書く所で DB が落ちる × 作る：500・複製も子も線も残らない", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    const restore = await failOn("k438_fail_s3", "audit_events", "new.action = 'ticket.duplicate'");
    const before = await snapshot();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect((await create(writer, body({ duplicate_of: src["id"], copy: ALL }))).status).toBe(500);
    } finally {
      spy.mockRestore();
      await restore();
    }
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-026 二度押し（同じ冪等キー）：2 回とも同じ 201・同じ id・複製 1 つ・子 1 組・線 1 本・証跡 1 行", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    const key = { "idempotency-key": randomUUID() };
    const b = body({ duplicate_of: src["id"], copy: ALL });
    const r1 = await create(writer, b, key);
    const afterFirst = await snapshot();
    const r2 = await create(writer, b, key);
    expect(await snapshot()).toEqual(afterFirst);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    const id = ((await json(r1)).data as Row)["id"];
    expect(((await json(r2)).data as Row)["id"]).toBe(id);
    expect(await childrenOf(id)).toHaveLength(1);
    expect(await linksFrom(id)).toHaveLength(1);
    expect(
      await count("select count(*) as n from audit_events where action = 'ticket.duplicate' and target_id = $1", [id]),
    ).toBe(1);
  });
  it("K438-API-027 同時に 2 本複製（別の冪等キー）：2 つできる・番号が重ならない・子がそれぞれ 1 組ずつ", async () => {
    const src = await makeSource();
    await addChild(src["id"], "子 1");
    const [a, b] = await Promise.all([
      create(writer, body({ title: "同時 1", duplicate_of: src["id"], copy: ["children"] })),
      create(mate, body({ title: "同時 2", duplicate_of: src["id"], copy: ["children"], assignee_member_id: mate.id })),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const ta = (await json(a)).data as Row;
    const tb = (await json(b)).data as Row;
    expect(ta["number"]).not.toBe(tb["number"]);
    const nums = [...(await childrenOf(ta["id"])), ...(await childrenOf(tb["id"]))].map((k) => k.number);
    expect(nums).toHaveLength(2);
    expect(new Set(nums).size).toBe(2);
  });
  it("K438-API-028 守り：置き先のグループに書けない人・見るだけの人は 403・ログインなしは 401・別の会社の人が元の id を直に（別の会社のグループ）403。どれも何も作られない", async () => {
    const src = await makeSource();
    const before = await snapshot();
    expect((await create(viewer, body({ duplicate_of: src["id"], copy: ALL }))).status).toBe(403);
    expect((await create(writer, body({ scope_id: O.rootScope, duplicate_of: src["id"] }))).status).toBe(403);
    expect((await f.req("POST", "/tickets", { body: body({ duplicate_of: src["id"] }) })).status).toBe(401);
    const r = await create(outsider, {
      ...body({ duplicate_of: src["id"], copy: ALL }),
      scope_id: O.rootScope,
      kind_id: (
        await q<{ id: string }>("select id from ticket_kinds where tenant_id = $1 and name = 'タスク'", [O.tenantId])
      )[0]!.id,
      assignee_member_id: outsider.id,
    });
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain("元の請求書");
    expect(await snapshot()).toEqual(before);
  });
  it("K438-API-029 守り：ログインにチケットの題名と本文が出ない（複製の元・複製・子の分）", async () => {
    const src = await makeSource({ title: "ログに出してはいけない元の題名" });
    await addChild(src["id"], "ログに出してはいけない子の題名");
    const logs: string[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))),
    );
    try {
      await createOk(writer, body({ title: "ログに出してはいけない複製の題名", duplicate_of: src["id"], copy: ALL }));
    } finally {
      for (const s of spies) s.mockRestore();
    }
    const all = logs.join("\n");
    for (const w of [
      "ログに出してはいけない元の題名",
      "ログに出してはいけない子の題名",
      "ログに出してはいけない複製の題名",
      "月末の請求を出す",
    ])
      expect(all).not.toContain(w);
  });
  it("K438-API-030 エラーの正本と契約：E-DUP-001 は 404・E-DUP-002 は 409（正本から引いた状態と口の状態が同じ）。契約の createTicket の 4xx に 404 E-DUP-001・409 E-DUP-002 がある", async () => {
    expect(new KanameError("E-DUP-001").status).toBe(404);
    expect(new KanameError("E-DUP-002").status).toBe(409);
    expect(new KanameError("E-DUP-001").entry.message).toBe(
      "複製の元のチケットが見つかりませんでした。消されたか、見る権限が無いかもしれません",
    );
    expect(new KanameError("E-DUP-002").entry.message).toBe(
      "子チケットを写すと、親子が 3 段を超えます。子を写さないか、別の親を選んでください",
    );
    const eps = JSON.parse(
      readFileSync(fileURLToPath(new URL("../../../../../08_api/endpoints.json", import.meta.url)), "utf8"),
    ) as {
      endpoints: { operation_id?: string; outputs_4xx: { status: number; code: string }[] }[];
    };
    const pairs = eps.endpoints
      .find((x) => x.operation_id === "createTicket")!
      .outputs_4xx.map((o) => `${o.status} ${o.code}`);
    expect(pairs).toContain("404 E-DUP-001");
    expect(pairs).toContain("409 E-DUP-002");
  });
});
