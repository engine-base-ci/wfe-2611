-- 20261211050000 食い違いの見直しの似ている探しを、会社の中の少ない側から引く（K-676・K-695・関門 C2・読むだけ）
--   app.kn_review_conflicts（20261128041900）の似ている組の探しは、上（会社の棚）の 1 ページごとに題名＋説明の索引
--   （knowledge_pages_head_trgm_idx・会社を問わない索引）を引き、出てきた行を会社・下（グループの棚）で絞っていた。
--   ほかの会社に似た題名のページが多いと、引くたびに他社の行を全部読んで捨てる（会社に 5,000 ページ・他社に 5,001 ページで 22 秒。
--   木を読む口 K-676 の管理の数 app.kn_review_count が呼ぶので、K676-API-011 が文の時間切れ 15 秒で 503・全部の CI の回 48713186788）。
--   上と下のページを先に会社の中で数え、どちらかが 0 なら似ている探しをしない。両方あれば少ない側の 1 ページごとに多い側を索引で引く
--   （引く回数＝少ない側の数）。答え（組・並び・上限）・見える／書けるの絞り・権限は前のまま。本体は 20261128041900 の写しで、
--   変えたのは cand の似ている組の探しだけ。もう 1 度当てても壊れない（create or replace）。
create or replace function app.kn_review_conflicts(p_limit integer default 50)
returns table (upper_id uuid, upper_title text, upper_shelf text, upper_folders text[],
               lower_id uuid, lower_title text, lower_shelf text, lower_folders text[], upper_line text, lower_line text)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare
  v_co uuid;
  v_up integer;
  v_low integer;
begin
  if not app.kn_can_approve() then return; end if;
  v_co := app.kn_company_scope();
  if v_co is null then return; end if;
  select count(*) filter (where p.scope_id = v_co), count(*) filter (where p.scope_id <> v_co)
    into v_up, v_low
    from knowledge_pages p
   where p.tenant_id = app.tenant_id() and p.deleted_at is null and p.state = 'published' and not p.is_personal;
  if v_up = 0 or v_low = 0 then return; end if;
  return query
  with live as (
    select p.id, p.title, p.summary, p.scope_id, p.is_personal, p.folder_id, p.copied_from_page_id,
           lower(p.title || ' ' || p.summary) as head
      from knowledge_pages p
     where p.tenant_id = app.tenant_id() and p.deleted_at is null and p.state = 'published' and not p.is_personal
  ), cand as materialized (
    select u.id as uid, l.id as lid
      from live u join live l on l.copied_from_page_id = u.id
     where u.scope_id = v_co and l.scope_id <> v_co
    union
    -- 上が少ない（同じ数を含む）：上の 1 ページごとに下を索引で引く
    select u.id, x.id
      from live u
     cross join lateral (
       select l.id from knowledge_pages l
        where lower(l.title || ' ' || l.summary) % u.head
          and l.tenant_id = app.tenant_id() and l.deleted_at is null and l.state = 'published'
          and not l.is_personal and l.scope_id <> v_co
          and similarity(u.head, lower(l.title || ' ' || l.summary)) >= app.kn_conflict_min()) x
     where v_up <= v_low and u.scope_id = v_co
    union
    -- 下が少ない：下の 1 ページごとに上を索引で引く
    select x.id, l.id
      from live l
     cross join lateral (
       select u.id from knowledge_pages u
        where lower(u.title || ' ' || u.summary) % l.head
          and u.tenant_id = app.tenant_id() and u.deleted_at is null and u.state = 'published'
          and not u.is_personal and u.scope_id = v_co
          and similarity(lower(u.title || ' ' || u.summary), l.head) >= app.kn_conflict_min()) x
     where v_up > v_low and l.scope_id <> v_co
  ), bodies as materialized (
    select c.uid, c.lid,
           coalesce((select v.body ->> 'text' from knowledge_page_versions v
                      where v.page_id = c.uid and v.kind = 'published' and v.deleted_at is null
                      order by v.version desc limit 1), '') as ut,
           coalesce((select v.body ->> 'text' from knowledge_page_versions v
                      where v.page_id = c.lid and v.kind = 'published' and v.deleted_at is null
                      order by v.version desc limit 1), '') as lt
      from cand c
  ), kept as (
    select b.uid, b.lid, b.ut, b.lt from bodies b
     where btrim(b.ut) <> btrim(b.lt)
       and app.kpage_visible(b.uid) and app.kpage_visible(b.lid)
       and (app.kpage_writable(b.uid) or app.kpage_writable(b.lid))
  )
  select u.id, u.title, app.kn_shelf_name(u.scope_id, u.is_personal),
         case when u.folder_id is null then '{}'::text[] else app.kn_folder_names(u.folder_id) end,
         l.id, l.title, app.kn_shelf_name(l.scope_id, l.is_personal),
         case when l.folder_id is null then '{}'::text[] else app.kn_folder_names(l.folder_id) end,
         d.f[1], d.f[2]
    from kept k
    join knowledge_pages u on u.id = k.uid
    join knowledge_pages l on l.id = k.lid
    cross join lateral (select app.kn_first_diff(k.ut, k.lt) as f) d
   order by u.title collate "C", l.title collate "C", u.id, l.id
   limit greatest(coalesce(p_limit, 50), 0);
end $$;
alter function app.kn_review_conflicts(integer) set plan_cache_mode = force_custom_plan;
