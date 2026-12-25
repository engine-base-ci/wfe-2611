-- 20261224130000 選べる色 16 の鍵の表と、色の列の外部キー・前の色の移し（K-1620・D-192.13・下絵 ticket-colors・関門 C2）
--   ① 表 app.color_keys（鍵・名前・並び）に 16 行。一覧は正本 04_design/DESIGN-kaname.md の palette: と同じ（単体の試験 k1620-color-keys が見る）。
--      app スキーマ（public ではないので行の守り〔RLS〕の検査 G4 の外・前例 app.mail_outbox）。会社ごとの行ではない（製品の決まった一覧）。読むだけを kaname_app に渡す
--   ② 色の列の check（8 つ・10 個・6 つの字を直に並べた物）を外し、鍵の表への外部キーに替える：
--      ticket_kinds.color_key・ticket_stages.color_key・ticket_priorities.color_key・scopes.color（グループ）
--   ③ 新しい色の列 ticket_milestones.color_key（マイルストーン・既定は藍＝今の旗の色）。追加項目の選択肢の色は custom_fields.options の 1 つずつの color_key（無ければ灰・列は足さない）
--   ④ 鍵の確かめ app.color_key_ok と、字を直に並べていた関数の作り直し（種別を足す・直す／状態・優先度の色の確かめ／初めの色／16 進／ひな形の色の名前）
--   ⑤ 前の値の移し：優先度の danger → red・neutral → gray（全部の行）。
--      人が変えていない既定の状態・種別だけ、今ほとんどの画面で見えている色へ（下絵 7 章の表）。「変えていない」は証跡（audit_events）で決める：
--        ・状態：色が初めの色のままで、その行に ticket_stage.update の証跡が 1 つも無い（状態の証跡は何を変えたかを持たないので、
--          更新の証跡が在る行は名前だけ変えたのか色を変えて戻したのかを見分けられない → 当てずに残し、件数を notice に出す）
--        ・種別：色が初めの色のままで、ticket_kind.update の証跡の color_key（変えた後の値）が全部初めの色（証跡に color_key が無ければ残す）
--      運営のひな形（distribution_versions.snapshot の種別・状態）は、製品の既定の色のままの所に同じ移しを当てる。
--      移した会社の行のうち、配ったままだった行（中身の印が今の中身と同じ）は印も新しい中身で作り直す（手を付けた扱いにしない）
--      移しの関数（app.color_defaults_move と助けの 3 つ）は、この移しの中で 1 回だけ呼び、終わりで落とす（後から呼べる形で残さない：
--      種別は証跡の色が今の色と同じなら「変えていない」と読むので、出した後に客が前の色を選び直した行をもう一度呼ぶと上書きしてしまう）
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。鍵の表・列・外部キー・関数は if not exists・on conflict・create or replace で書く

-- 表の定義を変える文（check を外す・外部キーを足す・列を足す）が、ほかの取引の錠を長く待たないようにする。
--   5 秒で取れなければこの移しは落ちる（取引ごと戻るので半端に残らない）。落ちたら、混んでいない時にそのまま流し直す
set local lock_timeout = '5s';

-- ---------------------------------------------------------------- ① 鍵の表
create table if not exists app.color_keys (
  key text primary key check (key ~ '^[a-z][a-z0-9-]{0,39}$'),
  name text not null,
  position int not null unique
);
insert into app.color_keys (key, name, position) values
  ('gray', '灰', 10), ('brown', '茶', 20), ('red', '赤', 30), ('coral', '珊瑚', 40),
  ('orange', '橙', 50), ('amber', '黄土', 60), ('sage', '若草', 70), ('green', '緑', 80),
  ('teal', '青緑', 90), ('teal-light', '浅葱', 100), ('blue', '青', 110), ('indigo', '藍', 120),
  ('violet', '紫', 130), ('lavender', '藤', 140), ('plum', '葡萄', 150), ('pink', '桃', 160)
on conflict (key) do update set name = excluded.name, position = excluded.position;
revoke all on app.color_keys from public;
revoke all on app.color_keys from kaname_app;
grant select on app.color_keys to kaname_app;

-- 色の鍵か（口と関数の確かめはここ 1 つ）
create or replace function app.color_key_ok(p_key text) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select p_key is not null and exists (select 1 from app.color_keys c where c.key = p_key)
$$;
revoke all on function app.color_key_ok(text) from public;
grant execute on function app.color_key_ok(text) to kaname_app;

-- ---------------------------------------------------------------- ④ 字を直に並べていた関数（先に作り直す。下の移しの update が引き金でこれを呼ぶ）
-- 鍵 → 16 進（正本の palette: の明るいテーマの濃い値）。画面は 16 進でなく鍵を読む（K-1621 から）。列 ticket_kinds.color は前の口のために残す
create or replace function app.tone_hex(p_key text) returns text language sql immutable set search_path = public, app as $$
  select case p_key
    when 'gray' then '#888E97' when 'brown' then '#A38A73' when 'red' then '#EF5E61' when 'coral' then '#D17563'
    when 'orange' then '#D27908' when 'amber' then '#B0890E' when 'sage' then '#84954C' when 'green' then '#3AA167'
    when 'teal' then '#329E8D' when 'teal-light' then '#3A99BA' when 'blue' then '#0B94E7' when 'indigo' then '#7D8ACC'
    when 'violet' then '#997FDE' when 'lavender' then '#9A86B4' when 'plum' then '#C276A2' when 'pink' then '#DB6890'
  end
$$;

-- 16 進 → 鍵（今の 16 の値と、前から受けていた値。合わなければ indigo）。
--   前の値は前と同じ鍵に引く（前の 8 色は同じ名前の鍵：#6B5B99 は lavender・#B45309 は amber・#6D4AA6 は lavender のまま。20261125014400 と同じ組）。
--   16 進の読みで色を寄せない：既定の種別を新しい既定の色にするのは、鍵の側でやる（新しい会社は下の app.ticket_kind_first_color・今ある行は ⑤-2 の移し）
create or replace function app.ticket_kind_color_key_from_hex(p_hex text) returns text language sql immutable set search_path = public, app as $$
  select case upper(coalesce(p_hex, ''))
    when '#888E97' then 'gray' when '#A38A73' then 'brown' when '#EF5E61' then 'red' when '#D17563' then 'coral'
    when '#D27908' then 'orange' when '#B0890E' then 'amber' when '#84954C' then 'sage' when '#3AA167' then 'green'
    when '#329E8D' then 'teal' when '#3A99BA' then 'teal-light' when '#0B94E7' then 'blue' when '#7D8ACC' then 'indigo'
    when '#997FDE' then 'violet' when '#9A86B4' then 'lavender' when '#C276A2' then 'plum' when '#DB6890' then 'pink'
    when '#2F4B7C' then 'indigo' when '#186F69' then 'teal' when '#7E570D' then 'amber' when '#A34A3E' then 'coral'
    when '#516F46' then 'sage' when '#6B3F5E' then 'plum' when '#6B5B99' then 'lavender' when '#537E7B' then 'teal-light'
    when '#B45309' then 'amber' when '#6D4AA6' then 'lavender'
    else 'indigo'
  end
$$;

-- 既定の種別の初めの色（新しい会社・下絵 7 章の「推しの移り先」）。既定の 4 つの名前でなければ null
create or replace function app.ticket_kind_first_color(p_name text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_name when 'タスク' then 'teal' when '課題' then 'orange' when 'QA' then 'red' when '会議' then 'violet' end
$$;
revoke all on function app.ticket_kind_first_color(text) from public;
grant execute on function app.ticket_kind_first_color(text) to kaname_app;

-- 引き金 ticket_kinds_color_sync（20261125014400）の本体：鍵が入っていれば color は鍵の色。
--   鍵が無いとき、足す行が既定の種別（is_builtin・既定の 4 つの名前）なら初めの色の鍵を付ける（0071 の app.ticket_basics は 16 進だけを入れる）。
--   それ以外で color だけなら、color から鍵を付ける（前と同じ）
create or replace function app.ticket_kinds_color_sync() returns trigger language plpgsql set search_path = public, app as $$
begin
  if new.color_key is null and tg_op = 'INSERT' and new.is_builtin and app.ticket_kind_first_color(new.name) is not null then
    new.color_key := app.ticket_kind_first_color(new.name);
  end if;
  if new.color_key is not null then
    new.color := app.tone_hex(new.color_key);
  elsif new.color is not null then
    new.color_key := app.ticket_kind_color_key_from_hex(new.color);
  end if;
  return new;
end $$;

-- 状態の初めの色（新しい会社の初めの段・下絵 7 章の「推しの移り先」）
create or replace function app.ticket_stage_first_color(p_key text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_key
    when 'todo' then 'gray' when 'doing' then 'indigo' when 'hold' then 'brown' when 'checking' then 'violet'
    when 'awaiting_approval' then 'orange' when 'running' then 'blue' when 'done' then 'green'
    else 'indigo' end
$$;

create or replace function app.ticket_stage_valid_color(p jsonb) returns boolean
language sql stable set search_path = public, app, pg_temp as $$
  select jsonb_typeof(p) = 'string' and app.color_key_ok(p #>> '{}')
$$;

create or replace function app.ticket_priority_valid_color(p jsonb) returns boolean
language sql stable set search_path = public, app, pg_temp as $$
  select jsonb_typeof(p) = 'string' and app.color_key_ok(p #>> '{}')
$$;

-- ひな形の差の字に出す色の名前（鍵の表の名前）
create or replace function app.template_color_name(p_key text) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce((select c.name from app.color_keys c where c.key = p_key), p_key, '')
$$;
revoke all on function app.template_color_name(text) from public;

-- 中で app.template_color_name（鍵の表を読むので stable）を呼ぶ。前は immutable だったので stable に作り直す（本体は 20261128013300 と同じ）
create or replace function app.template_change_label(p_part text, p_now jsonb, p_new jsonb) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(string_agg(x.t, '・' order by x.n), '中身を変える')
    from (
      select 1 as n, '名前を「' || coalesce(p_new->>'name', '') || '」に' as t
       where (p_now->'name') is distinct from (p_new->'name')
      union all
      select 2, '色を「' || app.template_color_name(p_new->>'color_key') || '」に'
       where p_part in ('kind', 'state') and (p_now->'color_key') is distinct from (p_new->'color_key')
      union all
      select 3, '本文のひな形を変える'
       where p_part = 'kind' and nullif(p_now->'body_template', 'null'::jsonb) is distinct from nullif(p_new->'body_template', 'null'::jsonb)
      union all
      select 4, '種類を変える'
       where p_part = 'field' and (p_now->'field_type') is distinct from (p_new->'field_type')
      union all
      select 5, case when coalesce((p_new->>'required')::boolean, false) then '必須にする' else '必須をやめる' end
       where p_part = 'field' and coalesce((p_now->>'required')::boolean, false) is distinct from coalesce((p_new->>'required')::boolean, false)
      union all
      select 6, '説明を変える'
       where p_part = 'field' and nullif(btrim(coalesce(p_now->>'description', '')), '') is distinct from nullif(btrim(coalesce(p_new->>'description', '')), '')
      union all
      select 7, '選ぶ物を変える'
       where p_part = 'field' and app.template_item_norm('field', p_now)->4 is distinct from app.template_item_norm('field', p_new)->4
      union all
      select 8, '出す種別を変える'
       where p_part = 'field' and app.template_item_norm('field', p_now)->5 is distinct from app.template_item_norm('field', p_new)->5
    ) x
$$;
revoke all on function app.template_change_label(text, jsonb, jsonb) from public;

-- 優先度の既定の 3 段（新しい会社・何度流しても増えない）
create or replace function app.ticket_priority_basics(t uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position)
  values (t, 'high', '高', 'red', 'up', true, 10),
         (t, 'mid', '中', 'amber', 'flat', false, 20),
         (t, 'low', '低', 'gray', 'down', false, 30)
  on conflict (tenant_id, key) do nothing;
end
$$;
revoke all on function app.ticket_priority_basics(uuid) from public;

-- 種別を足す・直す（本体は 20261125014400 と同じ。色の確かめだけ鍵の表に替える）
create or replace function app.ticket_kind_create(p_name text, p_color_key text, p_body_template jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text := app.ticket_kind_trim(p_name);
  v_k ticket_kinds%rowtype;
begin
  if not app.ticket_kind_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  if length(v_name) not between 1 and 40 then return jsonb_build_object('error', 'invalid'); end if;
  if not app.color_key_ok(p_color_key) then
    return jsonb_build_object('error', 'invalid');
  end if;
  if p_body_template is not null and jsonb_typeof(p_body_template) <> 'null' and not app.ticket_kind_template_ok(p_body_template) then
    return jsonb_build_object('error', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ticket_kinds:' || v_tenant::text, 0));
  if exists (select 1 from ticket_kinds where tenant_id = v_tenant and deleted_at is null and name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  if (select count(*) from ticket_kinds where tenant_id = v_tenant and deleted_at is null) >= 10 then
    return jsonb_build_object('error', 'limit');
  end if;
  insert into ticket_kinds (tenant_id, name, color_key, body_template, position, is_builtin, created_by, updated_by)
  values (v_tenant, v_name, p_color_key, nullif(p_body_template, 'null'::jsonb),
          coalesce((select max(position) from ticket_kinds where tenant_id = v_tenant and deleted_at is null), -10) + 10,
          false, app.user_id(), app.user_id())
  returning * into v_k;
  perform app.record_audit('ticket_kind.create', 'ticket_kinds', v_k.id::text, 'C2',
    jsonb_build_object('name', v_k.name, 'color_key', v_k.color_key));
  return jsonb_build_object('data', app.ticket_kind_setting(v_k));
end $$;

create or replace function app.ticket_kind_update(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_k ticket_kinds%rowtype;
  v_name text;
  v_key text;
  v_tpl jsonb;
begin
  if not app.ticket_kind_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into v_k from ticket_kinds where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  v_name := case when p_patch ? 'name' then app.ticket_kind_trim(p_patch->>'name') else v_k.name end;
  v_key := case when p_patch ? 'color_key' then p_patch->>'color_key' else v_k.color_key end;
  v_tpl := case when p_patch ? 'body_template' then nullif(p_patch->'body_template', 'null'::jsonb) else v_k.body_template end;
  if length(v_name) not between 1 and 40 then return jsonb_build_object('error', 'invalid'); end if;
  if p_patch ? 'color_key' and not app.color_key_ok(v_key) then
    return jsonb_build_object('error', 'invalid');
  end if;
  if v_tpl is not null and not app.ticket_kind_template_ok(v_tpl) then return jsonb_build_object('error', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtextextended('ticket_kinds:' || v_tenant::text, 0));
  if exists (select 1 from ticket_kinds where tenant_id = v_tenant and deleted_at is null and name = v_name and id <> p_id) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  update ticket_kinds set name = v_name, color_key = v_key, body_template = v_tpl, updated_by = app.user_id(), updated_at = now()
   where id = p_id returning * into v_k;
  perform app.record_audit('ticket_kind.update', 'ticket_kinds', v_k.id::text, 'C2',
    jsonb_build_object('name', v_k.name, 'color_key', v_k.color_key));
  return jsonb_build_object('data', app.ticket_kind_setting(v_k));
end $$;

-- ---------------------------------------------------------------- ② 前の check を外す（値を移す前に外す：新しい鍵は前の check に通らない）
--   グループ（scopes）の check はここで外さない：⑤ は scopes.color を書かないので先に外す要りが無く、外すと scopes の排他の錠を⑤の移しの間ずっと持つ
--   （ほとんどの口がグループを読む）。外部キーを足す直前（②③の終わり）で外す
--   守りは無くならない：同じ移しの終わり（②③）で、鍵の表への外部キーに付け替える（16 の外は 23503）。間は同じ取引の中なので外からは見えない
-- squawk-ignore ban-drop-constraint
alter table ticket_kinds drop constraint if exists ticket_kinds_color_key_check;
-- squawk-ignore ban-drop-constraint
alter table ticket_stages drop constraint if exists ticket_stages_color_key_check;
-- squawk-ignore ban-drop-constraint
alter table ticket_priorities drop constraint if exists ticket_priorities_color_key_check;

-- ---------------------------------------------------------------- ⑤ 前の値の移し
-- ⑤-1 優先度：鍵の名前が変わる 2 つ（全部の行・消した行も）
update ticket_priorities set color_key = 'red' where color_key = 'danger';
update ticket_priorities set color_key = 'gray' where color_key = 'neutral';

-- ⑤-2 人が変えていない既定の状態・種別（証跡で決める）と、運営のひな形
--   ここから「移しの関数 ここまで」の行までの 4 つの関数は、下で 1 回呼んだ後に落とす（試験 k1620-color-migration はこの間の字を写して自分の接続だけの関数にして確かめる）
-- >>> 移しの関数 ここから
--   既定の物の移し先（部・鍵・前の色 → 今の色。下絵 7 章の表）。既定の物でない・前の色でないなら null
create or replace function app.color_default_next(p_part text, p_key text, p_color text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_part
    when 'state' then case p_key || '/' || p_color
      when 'todo/teal-light' then 'gray' when 'checking/teal' then 'violet' when 'awaiting_approval/amber' then 'orange'
      when 'running/coral' then 'blue' when 'done/sage' then 'green' when 'hold/plum' then 'brown' end
    when 'kind' then case p_key || '/' || p_color
      when 'issue/amber' then 'orange' when 'qa/lavender' then 'red' when 'meeting/indigo' then 'violet' end
  end
$$;
revoke all on function app.color_default_next(text, text, text) from public;

--   ひな形の中身の 1 つ（{ key, name, color_key, … }）に同じ移しを当てた物（当たらなければそのまま）
--   中で app.color_default_next（kaname_app に渡さない）を呼ぶので security definer（呼び手の権限で動く関数の本文が呼ぶ関数は kaname_app が実行できる・K-426・前例 20261128013300）
create or replace function app.color_default_item(p_part text, p_item jsonb) returns jsonb
language sql immutable security definer set search_path = public, app, pg_temp as $$
  select case when app.color_default_next(p_part, p_item->>'key', p_item->>'color_key') is null then p_item
              else jsonb_set(p_item, '{color_key}', to_jsonb(app.color_default_next(p_part, p_item->>'key', p_item->>'color_key'))) end
$$;
revoke all on function app.color_default_item(text, jsonb) from public;

--   会社の種別の行が、どの既定の種別か（ひな形の鍵。印の無い前からの行は既定の名前で引く）
create or replace function app.color_default_kind_key(k ticket_kinds) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case when k.template_key is not null then k.template_key
              when k.is_builtin then case k.name when 'タスク' then 'task' when '課題' then 'issue' when 'QA' then 'qa' when '会議' then 'meeting' end
         end
$$;
revoke all on function app.color_default_kind_key(ticket_kinds) from public;

--   移す（p_tenant が null なら全部の会社と運営のひな形・在ればその会社の行だけ）。答えは移した数と、見分けられずに残した数。
--   続けてもう一度呼んでも 0 行（移した行は前の色でなくなる）。ただし出した後に呼ぶ物ではない（頭の注）ので、下で 1 回呼んで落とす
create or replace function app.color_defaults_move(p_tenant uuid default null) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_stage_moved int := 0;
  v_stage_left int := 0;
  v_kind_moved int := 0;
  v_kind_left int := 0;
  v_snap int := 0;
begin
  -- 状態：初めの色のまま・更新の証跡が無い行だけ
  with hit as (
    select s.id, app.color_default_next('state', s.key, s.color_key) as new_key,
           s.template_hash is not null
             and s.template_hash = app.template_item_hash('state', jsonb_build_object('name', s.name, 'color_key', s.color_key)) as as_given
      from ticket_stages s
     where (p_tenant is null or s.tenant_id = p_tenant)
       and app.color_default_next('state', s.key, s.color_key) is not null
       and not exists (
         select 1 from audit_events a
          where a.tenant_id = s.tenant_id and a.target_type = 'ticket_stages'
            and a.action = 'ticket_stage.update' and a.target_id = s.id::text)
  ),
  done as (
    update ticket_stages s
       set color_key = hit.new_key,
           template_hash = case when hit.as_given
                                then app.template_item_hash('state', jsonb_build_object('name', s.name, 'color_key', hit.new_key))
                                else s.template_hash end
      from hit where hit.id = s.id
    returning 1
  )
  select count(*) into v_stage_moved from done;

  -- 見分けられずに残した状態（初めの色のままだが、更新の証跡が在る）
  select count(*) into v_stage_left
    from ticket_stages s
   where (p_tenant is null or s.tenant_id = p_tenant) and s.deleted_at is null
     and app.color_default_next('state', s.key, s.color_key) is not null;

  -- 種別：初めの色のまま・更新の証跡の色（変えた後の値）が全部初めの色
  with hit as (
    select k.id, app.color_default_next('kind', app.color_default_kind_key(k), k.color_key) as new_key,
           k.template_hash is not null
             and k.template_hash = app.template_item_hash('kind', jsonb_build_object(
                   'name', k.name, 'color_key', k.color_key, 'body_template', k.body_template)) as as_given
      from ticket_kinds k
     where (p_tenant is null or k.tenant_id = p_tenant)
       and app.color_default_next('kind', app.color_default_kind_key(k), k.color_key) is not null
       and not exists (
         select 1 from audit_events a
          where a.tenant_id = k.tenant_id and a.target_type = 'ticket_kinds'
            and a.action = 'ticket_kind.update' and a.target_id = k.id::text
            and (a.payload->>'color_key') is distinct from k.color_key)
  ),
  done as (
    update ticket_kinds k
       set color_key = hit.new_key,
           template_hash = case when hit.as_given
                                then app.template_item_hash('kind', jsonb_build_object(
                                       'name', k.name, 'color_key', hit.new_key, 'body_template', k.body_template))
                                else k.template_hash end
      from hit where hit.id = k.id
    returning 1
  )
  select count(*) into v_kind_moved from done;

  select count(*) into v_kind_left
    from ticket_kinds k
   where (p_tenant is null or k.tenant_id = p_tenant) and k.deleted_at is null
     and app.color_default_next('kind', app.color_default_kind_key(k), k.color_key) is not null;

  -- 運営のひな形（出した版の中身）：製品の既定の色のままの所に同じ移しを当てる（会社を指したときは触らない）
  if p_tenant is null then
    with nxt as (
      select v.id,
             jsonb_set(v.snapshot, '{items}', (
               select jsonb_agg(app.color_default_item(d.key, e.x) order by e.o)
                 from jsonb_array_elements(v.snapshot->'items') with ordinality as e(x, o))) as snapshot
        from distribution_versions v
        join distributions d on d.id = v.distribution_id
       where d.tenant_id = app.ops_tenant_id() and d.key in ('state', 'kind')
         and jsonb_typeof(v.snapshot->'items') = 'array' and jsonb_array_length(v.snapshot->'items') > 0
    ),
    done as (
      update distribution_versions v set snapshot = nxt.snapshot
        from nxt where nxt.id = v.id and nxt.snapshot is distinct from v.snapshot
      returning 1
    )
    select count(*) into v_snap from done;
  end if;

  return jsonb_build_object('stage_moved', v_stage_moved, 'stage_left', v_stage_left,
                            'kind_moved', v_kind_moved, 'kind_left', v_kind_left, 'versions', v_snap);
end $$;
revoke all on function app.color_defaults_move(uuid) from public;
-- <<< 移しの関数 ここまで

do $$
declare r jsonb;
begin
  r := app.color_defaults_move();
  raise notice 'K-1620 色の移し：状態 % 行を移した・% 行は見分けられず残した／種別 % 行を移した・% 行は残した／ひな形の版 % つを直した',
    r->>'stage_moved', r->>'stage_left', r->>'kind_moved', r->>'kind_left', r->>'versions';
end $$;

-- ⑤-3 種別の 16 進の列を鍵の今の値に合わせる（引き金 ticket_kinds_color_sync が app.tone_hex で入れ直す）
update ticket_kinds set color_key = color_key where color_key is not null;

-- ---------------------------------------------------------------- ②③ 外部キーと新しい列
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ticket_kinds_color_key_fk' and conrelid = 'public.ticket_kinds'::regclass) then
    alter table ticket_kinds add constraint ticket_kinds_color_key_fk foreign key (color_key) references app.color_keys (key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ticket_stages_color_key_fk' and conrelid = 'public.ticket_stages'::regclass) then
    alter table ticket_stages add constraint ticket_stages_color_key_fk foreign key (color_key) references app.color_keys (key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ticket_priorities_color_key_fk' and conrelid = 'public.ticket_priorities'::regclass) then
    alter table ticket_priorities add constraint ticket_priorities_color_key_fk foreign key (color_key) references app.color_keys (key);
  end if;
end $$;

-- マイルストーンの色（既定は藍＝今の旗の色。選ぶ欄と書く口は K-1626）。小さな表（会社ごとに数行）なので既定つきの not null を 1 度で足す
alter table ticket_milestones add column if not exists color_key text not null default 'indigo';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ticket_milestones_color_key_fk' and conrelid = 'public.ticket_milestones'::regclass) then
    alter table ticket_milestones add constraint ticket_milestones_color_key_fk foreign key (color_key) references app.color_keys (key);
  end if;
end $$;

-- グループ：check を外して、続けて外部キーを足す（錠を持つ間を短くするため、いちばん後ろに置く）。
--   前の check が通していた値（と null）は全部 16 の鍵の中なので、値の移しは要らない
-- squawk-ignore ban-drop-constraint
alter table scopes drop constraint if exists scopes_color_check;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'scopes_color_fk' and conrelid = 'public.scopes'::regclass) then
    alter table scopes add constraint scopes_color_fk foreign key (color) references app.color_keys (key);
  end if;
end $$;

-- ---------------------------------------------------------------- ⑤ の後始末：移しの関数を落とす（上で 1 回呼んだ。後から呼べる形で残さない）
--   呼ぶ側から先に落とす。この移しの中で作った物で、ほかの関数・引き金・口はこの 4 つを呼ばない（落として困る呼び手が無い）
-- squawk-ignore ban-drop-function
drop function if exists app.color_defaults_move(uuid);
-- squawk-ignore ban-drop-function
drop function if exists app.color_default_kind_key(ticket_kinds);
-- squawk-ignore ban-drop-function
drop function if exists app.color_default_item(text, jsonb);
-- squawk-ignore ban-drop-function
drop function if exists app.color_default_next(text, text, text);

-- 作り直した関数の渡し方（grant・revoke）は前のまま（create or replace は権限を変えない）
