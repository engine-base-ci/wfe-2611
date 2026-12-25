-- 20261225160000 似たページ探しを索引で先に絞る（K-1790・K-686 の app.kn_similar・関門 C2・読むだけ）
--   前の app.kn_similar（20261125012600）は、会社の公開済みページの全部で、行の守り（棚が読めるかの関数）・版の守り（もう 1 度同じ関数）・
--   本文の取り出し・似ている度合いを計算してから上位 3 件を選んでいた。1 万ページで 6〜15 秒かかり、文の時間切れ（15 秒）で 503 になる。
--   行の守りの付いた表では、呼ぶ人の権限のままだと % の索引は使えない（% は漏れない演算子ではないので、守りより先に当てられない）。
--   直し方：① 公開の版の本文の頭 500 字にも似ている度合いの索引を足す ② 中の関数 app.kn_similar_hits が、題名＋説明の索引と本文の索引で
--   候補を先に絞り、候補だけ前と同じ式で点を付け直し、点の高い順に見えるかを確かめて 3 件で止める ③ app.kn_similar は呼ぶ人の権限のまま、
--   その 3 件を行の守りを通して読む。答え（中身・並び・件数・点）は前と同じ。
--   前と同じになる理由：点は「題名＋説明」と「本文の頭」の大きい方なので、点が p_min 以上なら、どちらかが必ず p_min 以上＝どちらかの索引に出る。
--   もう 1 度当てても壊れない（create … if not exists・create or replace）。行は書き替えない。

-- ---------------------------------------------------------------- ① 本文の頭の索引（pg_trgm が無い DB では notice を出して通す・G-11・K-695 と同じ形）
--   式は点の式と同じ lower(left(coalesce(body ->> 'text', ''), 500))。違う式だと使えない
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_trgm') then
    raise notice 'pg_trgm が無いので本文の頭の索引は作らない（似たページの探しは呼ぶと断る）';
    return;
  end if;
  execute $i$create index if not exists knowledge_page_versions_head_trgm_idx on knowledge_page_versions
    using gin (lower(left(coalesce(body ->> 'text', ''), 500)) gin_trgm_ops) where kind = 'published' and deleted_at is null$i$;
end $$;

-- ---------------------------------------------------------------- ② 中の関数
-- 似ている度合い（pg_trgm の similarity をそのまま返す）。cost は、長い文どうしの計算が 1 行ごとに重いことを計画に伝えるための物
--   （similarity の既定の見積もりは足し算 1 つと同じなので、全部の行で計算する計画が選ばれる）。plpgsql＝式に開かれて cost が消えるのを防ぐ
create or replace function app.kn_text_similarity(a text, b text) returns real
language plpgsql immutable security definer cost 1000 set search_path = public, app, pg_temp as $$
begin
  return similarity(a, b);
end $$;

-- 似たページの上位 3 件の id と点。返すのは今の人に見えるページだけ（見えないページの id も点も出さない）
create or replace function app.kn_similar_hits(p_head text, p_body text, p_exclude uuid, p_min real)
returns table (id uuid, score real)
language plpgsql stable security definer rows 3 set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare
  v_tenant uuid := app.tenant_id();
  v_ops boolean;
  v_head text := lower(coalesce(p_head, ''));
  v_body text := lower(left(coalesce(p_body, ''), 500));
  v_limit text;
  v_found integer := 0;
  r record;
begin
  if v_tenant is null or p_min is null then return; end if;
  -- 行の守り knowledge_pages_read・knowledge_pages_ops_read_with_grant と同じ入口
  v_ops := app.ops_grant_ok(v_tenant);
  if not (app.member_ok() or v_ops) then return; end if;

  -- % のしきい値を p_min より少しだけ下げて使い（丸めの差で落とさない）、終わりに戻す。similarity を先に 1 度呼ぶのは拡張を読み込むため
  perform similarity('', '');
  v_limit := current_setting('pg_trgm.similarity_threshold');
  perform set_config('pg_trgm.similarity_threshold', least(greatest(p_min - 0.001, 0), 1)::text, true);

  for r in
    with cand as materialized (
      -- 会社の絞りを is not distinct from と書くのは、会社の索引で全部のページを読む計画を選ばせないため（意味は = と同じ）
      select p.id
        from knowledge_pages p
       where p_min > 0 and lower(p.title || ' ' || p.summary) % v_head
         and p.state = 'published' and p.deleted_at is null and p.tenant_id is not distinct from v_tenant
         and app.kn_text_similarity(v_head, lower(p.title || ' ' || p.summary)) >= p_min
      union
      select v.page_id
        from knowledge_page_versions v
       where p_min > 0 and v_body <> '' and lower(left(coalesce(v.body ->> 'text', ''), 500)) % v_body
         and v.kind = 'published' and v.deleted_at is null and v.tenant_id is not distinct from v_tenant
         and app.kn_text_similarity(v_body, lower(left(coalesce(v.body ->> 'text', ''), 500))) >= p_min
      union
      -- 下限が 0 以下なら似ていないページも入る（索引には出ない）ので、全部を候補にする
      select p.id
        from knowledge_pages p
       where p_min <= 0 and p.tenant_id = v_tenant and p.state = 'published' and p.deleted_at is null
    ), page as materialized (
      select p.id, p.title, p.summary
        from cand c join knowledge_pages p on p.id = c.id
       where p.tenant_id = v_tenant and p.state = 'published' and p.deleted_at is null
         and (p_exclude is null or p.id <> p_exclude)
    ), scored as materialized (
      -- 点は前の app.kn_similar と同じ式。本文は公開済みの最新の版（古い版で候補に出たページはここで落ちる）
      select g.id,
             greatest(
               similarity(v_head, lower(g.title || ' ' || g.summary)),
               case when v_body <> ''
                    then similarity(v_body, lower(left(coalesce(l.body ->> 'text', ''), 500)))
                    else 0 end)::real as score
        from page g
        left join lateral (
          select v.body from knowledge_page_versions v
           where v.page_id = g.id and v.tenant_id = v_tenant and v.kind = 'published' and v.deleted_at is null
           order by v.version desc limit 1) l on true
    )
    select s.id, s.score from scored s where s.score >= p_min order by s.score desc, s.id
  loop
    -- 見えるかは点の高い順に 1 件ずつ確かめ、3 件そろったら止める（全部のページでは確かめない）
    if v_ops or app.kpage_visible(r.id) then
      id := r.id;
      score := r.score;
      return next;
      v_found := v_found + 1;
      exit when v_found >= 3;
    end if;
  end loop;

  perform set_config('pg_trgm.similarity_threshold', v_limit, true);
end $$;

-- ---------------------------------------------------------------- ③ 似たページの上位 3 件（引数・返す形・security invoker は前のまま）
--   中の関数が選んだ 3 件を、呼ぶ人の行の守り（knowledge_pages_read）を通して読む。棚の名前とフォルダはこの 3 件だけに付ける
create or replace function app.kn_similar(p_head text, p_body text, p_exclude uuid, p_min real default 0.3)
returns table (id uuid, title text, summary text, shelf_name text, folders text[], score real)
language plpgsql stable security invoker set search_path = public, app, pg_temp as $$
#variable_conflict use_column
begin
  return query
  select p.id, p.title, p.summary,
         app.kn_shelf_name(p.scope_id, p.is_personal),
         case when p.folder_id is null then '{}'::text[] else app.kn_folder_names(p.folder_id) end,
         h.score
    from app.kn_similar_hits(p_head, p_body, p_exclude, p_min) h
    join knowledge_pages p on p.id = h.id
   where p.tenant_id = app.tenant_id() and p.state = 'published' and p.deleted_at is null
   order by h.score desc, p.id
   limit 3;
end $$;

revoke execute on function
  app.kn_text_similarity(text, text), app.kn_similar_hits(text, text, uuid, real), app.kn_similar(text, text, uuid, real)
  from public;
-- kn_text_similarity は中だけで使う（kaname_app に渡さない）。kn_similar_hits は呼ぶ人の権限の kn_similar が呼ぶので渡す
grant execute on function app.kn_similar_hits(text, text, uuid, real), app.kn_similar(text, text, uuid, real) to kaname_app;
