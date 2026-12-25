// K-1790「似たページ探し（app.kn_similar）を索引で先に絞る」の試験（本物の Postgres・行 ID は 11_tickets/K-1790.md の表と 1 対 1）。
//   答えは、直す前の式（全部のページで点を計算して並べる・下の BEFORE_SQL）を同じ人の行の守りで流した物と、丸ごと比べる。
//   計画は auto_explain で、関数の中で本当に流れた文の計画を読む（文を試験に写さない）。時間は見ない（台の混み方で揺れるため）。
import pg from "pg";
import { describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import { bodyOf, setupKnowledge, type Person } from "./knowledge.harness.js";

const h = setupKnowledge();
const HEAD_INDEX = "knowledge_pages_head_trgm_idx";
const BODY_INDEX = "knowledge_page_versions_head_trgm_idx";

const NOW_SQL = "select id, title, summary, shelf_name, folders, score from app.kn_similar($1, $2, $3::uuid, $4::real)";
/** 直す前の app.kn_similar（packages/db/migrations/20261125012600_knowledge_similar.sql）の本体の写し */
const BEFORE_SQL = `
  select top.id, top.title, top.summary, app.kn_shelf_name(top.scope_id, top.is_personal) as shelf_name,
         case when top.folder_id is null then '{}'::text[] else app.kn_folder_names(top.folder_id) end as folders, top.score
    from (
      select p.id, p.title, p.summary, p.scope_id, p.is_personal, p.folder_id, s.score
        from knowledge_pages p
        left join lateral (
          select v.body from knowledge_page_versions v
           where v.page_id = p.id and v.kind = 'published' and v.deleted_at is null
           order by v.version desc limit 1) v on true
        cross join lateral (
          select greatest(
                   similarity(lower(coalesce($1::text, '')), lower(p.title || ' ' || p.summary)),
                   case when coalesce($2::text, '') <> ''
                        then similarity(lower(left($2::text, 500)), lower(left(coalesce(v.body->>'text', ''), 500)))
                        else 0 end)::real as score) s
       where p.tenant_id = app.tenant_id() and p.state = 'published' and p.deleted_at is null
         and ($3::uuid is null or p.id <> $3::uuid)
         and s.score >= $4::real
       order by s.score desc, p.id
       limit 3) top
   order by top.score desc, top.id`;

interface Hit {
  id: string;
  title: string;
  score: number;
}
type Args = [head: string | null, body: string | null, exclude: string | null, min: number];
const run = (p: Person, sql: string, args: Args): Promise<Hit[]> =>
  withTenant(h.pool, p.ctx, async (cl) => (await cl.query<Hit>(sql, args)).rows);

const addPublished = async (p: Person, page: string, version: number, text: string): Promise<void> => {
  await h.admin.query(
    "insert into knowledge_page_versions (tenant_id, page_id, version, kind, body, author_member_id, published_at, published_by) values ($1, $2, $3, 'published', $4::jsonb, $5, now(), $5)",
    [p.tenantId, page, version, JSON.stringify(bodyOf(text)), p.id],
  );
  await h.admin.query("update knowledge_pages set current_version = $2 where id = $1", [page, version]);
};

/** 棚 3 つ・共有・下書き・消した物・古い版・別の会社を混ぜた会社 */
const seed = async (label: string) => {
  const co = await h.company(label);
  const other = await h.company(`${label}（別の会社）`);
  const g1 = await h.group(co.tenantId, co.rootScope, "営業");
  const g2 = await h.group(co.tenantId, co.rootScope, "受託開発");
  const boss = await h.person(co.tenantId, co.rootScope, { name: "管理者", role: "admin" });
  const mgr1 = await h.person(co.tenantId, g1, { name: "営業マネージャー", role: "manager" });
  const mgr2 = await h.person(co.tenantId, g2, { name: "開発マネージャー", role: "manager" });
  const none = await h.person(co.tenantId, co.rootScope, { name: "どこにも入っていない人", role: "member" });
  const stranger = await h.person(other.tenantId, other.rootScope, { name: "別の会社の管理者", role: "admin" });

  const heads = [
    ["請求書の送り方", "月末締めの請求書を送る手順"],
    ["請求書の送り方の手順", ""],
    ["請求書の直し方", "まちがえた請求書を直す"],
    ["経費の精算", "交通費と経費の精算の手順"],
    ["ABC Setup Guide", "How to set up the ABC tool"],
  ] as const;
  const texts = [
    "請求書は月末締めで翌月五日までに送る。送る前に金額を確かめる",
    "経費は領収書を付けて月末までに出す。交通費は経路も書く",
    "Install the ABC tool and sign in with your account",
  ];
  const shelves: { scope: string; owner: Person; personal?: boolean }[] = [
    { scope: co.rootScope, owner: boss },
    { scope: g1, owner: mgr1 },
    { scope: g2, owner: mgr2 },
    { scope: mgr1.scopeId, owner: mgr1, personal: true },
  ];
  const folder = await h.folder({ scope: co.rootScope, owner: boss, name: "経理" });
  const ids: string[] = [];
  let n = 0;
  for (const s of shelves)
    for (const [title, summary] of heads) {
      const inFolder = s.scope === co.rootScope && n % 2 === 0 ? folder : null;
      ids.push(await h.page({ ...s, title, summary, text: texts[n % texts.length]!, folder: inFolder }));
      n += 1;
    }
  // 新しい版で本文が変わったページ（古い版の本文では出ない）
  await addPublished(boss, ids[3]!, 2, texts[0]!);
  await addPublished(boss, ids[0]!, 2, "まったく別の話に書き直した");
  // 題名も本文も同じ下書き・消したページ・別の会社のページ
  await h.page({ scope: co.rootScope, owner: boss, state: "draft", title: heads[0][0], summary: heads[0][1] });
  const gone = await h.page({ scope: co.rootScope, owner: boss, title: heads[0][0], text: texts[0]! });
  await h.admin.query("update knowledge_pages set deleted_at = now() where id = $1", [gone]);
  await h.page({ scope: other.rootScope, owner: stranger, title: heads[0][0], summary: heads[0][1], text: texts[0]! });
  // 受託開発のページ 1 つを営業に見せる
  const shared = ids[10]!;
  await h.admin.query(
    "insert into knowledge_shares (tenant_id, page_id, group_id, shared_by) values ($1, $2, $3, $4)",
    [co.tenantId, shared, g1, mgr2.id],
  );
  return { co, g1, g2, boss, mgr1, mgr2, none, stranger, heads, texts, ids, shared, gone };
};

describe("K-1790 似たページ探しを索引で先に絞る", () => {
  it("K1790-DB-001 答えが直す前と同じ：見える範囲の違う 5 人 × 題名・本文・自分自身を外す・下限の組で、id・題名・説明・棚・フォルダ・点・並びが、直す前の式と丸ごと同じ", async () => {
    const w = await seed("K1790 同じ答え");
    const heads = ["請求書の送り方", "請求書の送り方 月末締めの請求書を送る手順", "abc setup", "無関係 ZZZ", "", null];
    const bodies = [null, "", w.texts[0]!, `${w.texts[1]!}${"あいう".repeat(300)}`, w.texts[2]!.toUpperCase()];
    let seen = 0;
    for (const p of [w.boss, w.mgr1, w.mgr2, w.none, w.stranger])
      for (const head of heads)
        for (const body of bodies)
          for (const exclude of [null, w.ids[0]!])
            for (const min of [0.3, 0.05, 0.6, 0]) {
              const args: Args = [head, body, exclude, min];
              const before = await run(p, BEFORE_SQL, args);
              expect(await run(p, NOW_SQL, args), JSON.stringify([p.id, ...args])).toEqual(before);
              seen += before.length;
            }
    expect(seen, "比べた答えが空ばかりでない").toBeGreaterThan(100);
  }, 120_000);

  it("K1790-DB-002 1 万ページで計画が索引を使う：関数の中で流れた文の計画に、題名＋説明の索引と本文の頭の索引の両方が出る。答えも直す前と同じ", async () => {
    const w = await seed("K1790 計画");
    const args: Args = ["請求書の送り方", w.texts[0]!, null, 0.3];
    // 直す前の答えは 1 万ページを足す前に取る（足すページは似ていないので答えは変わらない。直す前の式を 1 万ページで流すと時間切れになりうる）
    const before = await run(w.mgr1, BEFORE_SQL, args);
    await h.admin.query(
      `with ins as (
         insert into knowledge_pages (tenant_id, scope_id, is_personal, owner_member_id, state, is_must, title, summary, current_version)
         select $1, $2, false, $3, 'published', false, '雑多な題名 ' || g, '', 1 from generate_series(1, 10000) g
         returning id)
       insert into knowledge_page_versions (tenant_id, page_id, version, kind, body, author_member_id, published_at, published_by)
       select $1, id, 1, 'published', app.kn_body_from_text(repeat('本文の中身', 60)), $3, now(), $3 from ins`,
      [w.co.tenantId, w.co.rootScope, w.boss.id],
    );
    // まとめて足した直後は表の統計が古く、計画が揺れる。本番では自動の統計取りがすぐ追いつくので、その後の計画を見る
    await h.admin.query("analyze knowledge_pages, knowledge_page_versions");
    // auto_explain は接続ごとに読み込む（ほかの試験の接続に効かせない）。計画は notice で届く
    const c = new pg.Client({ connectionString: process.env["DATABASE_URL"]! });
    const plans: string[] = [];
    c.on("notice", (n) => plans.push(n.message ?? ""));
    await c.connect();
    try {
      await c.query("load 'auto_explain'");
      await c.query("set auto_explain.log_level = 'notice'");
      await c.query("set auto_explain.log_nested_statements = on");
      await c.query("begin");
      await c.query(
        "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)",
        [w.co.tenantId, w.mgr1.id],
      );
      await c.query("set local auto_explain.log_min_duration = 0");
      await c.query("set local role kaname_app");
      const now = (await c.query<Hit>(NOW_SQL, args)).rows;
      await c.query("rollback");
      expect(now.length).toBe(3);
      expect(now).toEqual(before);
    } finally {
      await c.end();
    }
    const plan = plans.filter((x) => x.includes(`Index Scan on ${HEAD_INDEX}`));
    expect(plan.length, `題名＋説明の索引を使った文（読めた計画 ${plans.length} 個）`).toBe(1);
    expect(plan[0]).toContain(`Index Scan on ${BODY_INDEX}`);
  }, 120_000);

  it("K1790-DB-003 守りが前と同じ：kn_similar は呼ぶ人の権限のまま・中の関数は PUBLIC に開かない・点の関数はアプリの接続にも渡さない。中の関数を直に呼んでも見えないページは出ない・% のしきい値は呼ぶ前に戻る", async () => {
    const w = await seed("K1790 守り");
    const fns = await h.admin.query<{ name: string; definer: boolean; cfg: string[]; pub: boolean; app: boolean }>(
      `select p.proname as name, p.prosecdef as definer, p.proconfig as cfg,
              has_function_privilege('public', p.oid, 'execute') as pub, has_function_privilege('kaname_app', p.oid, 'execute') as app
         from pg_proc p where p.pronamespace = 'app'::regnamespace
          and p.proname in ('kn_similar', 'kn_similar_hits', 'kn_text_similarity') order by 1`,
    );
    const cfg = ["search_path=public, app, pg_temp"];
    expect(fns.rows).toEqual([
      { name: "kn_similar", definer: false, cfg, pub: false, app: true },
      { name: "kn_similar_hits", definer: true, cfg, pub: false, app: true },
      { name: "kn_text_similarity", definer: true, cfg, pub: false, app: false },
    ]);

    const hits = (p: Person) =>
      withTenant(h.pool, p.ctx, async (cl) => {
        const limit = "select current_setting('pg_trgm.similarity_threshold') as v";
        await cl.query("select similarity('', '')"); // 拡張を読み込んでから設定を読む
        const before = (await cl.query<{ v: string }>(limit)).rows[0]!.v;
        const ids = (
          await cl.query<{ id: string }>("select id from app.kn_similar_hits($1, $2, null, 0.6)", [
            w.heads[0][0] + " " + w.heads[0][1],
            null,
          ])
        ).rows.map((r) => r.id);
        expect((await cl.query<{ v: string }>(limit)).rows[0]!.v).toBe(before);
        return ids.sort();
      });
    // 同じ題名のページは会社 0・営業 5・受託開発 10（営業に共有）・営業マネージャーの自分の棚 15
    const page = (i: number) => w.ids[i]!;
    expect(await hits(w.none)).toEqual([page(0)]);
    expect(await hits(w.mgr2)).toEqual([page(0), page(10)].sort());
    expect((await hits(w.mgr1)).every((id) => [page(0), page(5), page(10), page(15)].includes(id))).toBe(true);
    expect(await hits(w.stranger)).not.toContain(page(0));
  });
});
