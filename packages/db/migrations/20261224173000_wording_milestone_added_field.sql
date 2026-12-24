-- 20261224173000 DB が返す画面の言葉を呼び替える：節目 → マイルストーン、（会社が足す）項目 → 追加項目（K-1595・2026-12-24 本人の決定・D-192.11）
--   画面と文の言葉を変えたので、DB の関数が作って画面に出る字も同じ言葉にする。変えるのは字だけ（表・列・関数の名前・引数・権限・中身の決まりは変えない）。
--   ① app.ticket_item_name：欄 milestone の名前「節目」→「マイルストーン」（版の一覧・差分・更新の行に出る）。
--      中身は K-1490 の版（20261202130000_ticket_milestones.sql の ④）のまま、その 1 行の字だけ。
--   ② app.template_part_name：ひな形の配るもの field の名前「項目」→「追加項目」（ひな形の更新の画面の「追加項目「…」」）。
--   ③ app.template_diffs_full：足す差の文「項目を足す（必須です／必須ではありません）」→「追加項目を足す（…）」。
--      ②③の中身は 20261128013300_kind_template_updates.sql のまま、その字だけ。
--   前に書いて残っている文（更新の行 ticket_messages の本文・証跡）は直さない（その時の言葉のまま残る）。
--   守りの引き金の断りの文（「節目が無い」「節目の行は消せない」）は画面に出ない内の合図なので変えない（口が errcode と文で見分けている）。

-- ① 欄の名前
create or replace function app.ticket_item_name(p_field text) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case p_field
    when 'due_on' then '期限'
    when 'start_on' then '開始日'
    when 'priority' then '優先度'
    when 'assignee' then '担当者'
    when 'stage' then '状態'
    when 'parent' then '親'
    when 'estimate_minutes' then '予定時間'
    when 'actual_minutes' then '実績時間'
    when 'hold_reason' then '保留の理由'
    when 'resume_condition' then '再開の条件'
    when 'scope' then 'グループ'
    when 'title' then '題名'
    when 'kind' then '種別'
    when 'created' then '作成'
    when 'deleted' then '削除'
    when 'link' then 'リンク'
    when 'guest_share' then 'ゲストへの共有'
    when 'delegated_to_clone' then 'AI に任せる印'
    when 'no_spec_reason' then '仕様を書かない訳'
    when 'milestone' then 'マイルストーン'
    else coalesce(
      case when p_field ~* '^field:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (select c.name from custom_fields c where c.id = substr(p_field, 7)::uuid and c.tenant_id = app.tenant_id())
      end, p_field)
  end
$$;
revoke all on function app.ticket_item_name(text) from public;
grant execute on function app.ticket_item_name(text) to kaname_app;

-- ② ひな形の配るものの名前
create or replace function app.template_part_name(p_part text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_part when 'kind' then '種別' when 'state' then '状態' when 'field' then '追加項目' end
$$;
revoke all on function app.template_part_name(text) from public;

-- ③ ひな形の更新の差（足す差の文）
create or replace function app.template_diffs_full(p_td uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  td tenant_distributions;
  v_part text;
  v_tbl text;
  v_new jsonb;
  v_prev jsonb;
  it jsonb;
  v_key text;
  v_rid uuid;
  v_rdel timestamptz;
  v_rhash text;
  v_now jsonb;
  v_out jsonb := '[]'::jsonb;
  v_taken boolean;
begin
  select * into td from tenant_distributions where id = p_td and deleted_at is null;
  if td.id is null or td.offered_version is null then return '[]'::jsonb; end if;
  select d.key into v_part from distributions d where d.id = td.distribution_id;
  v_tbl := app.template_part_table(v_part);
  if v_tbl is null then return '[]'::jsonb; end if;
  v_new := app.template_items(td.distribution_id, td.offered_version);
  v_prev := app.template_items(td.distribution_id, td.version_in_use);

  for it in select e.x from jsonb_array_elements(v_new) with ordinality e(x, o) order by e.o loop
    v_key := it->>'key';
    if v_key is null then continue; end if;
    -- 会社のその key の行（消した行も入れる・状態は key の列でも引く）
    v_rid := null; v_rdel := null; v_rhash := null;
    execute format($q$
      select r.id, r.deleted_at, r.template_hash
        from %1$I r
       where r.tenant_id = $1 and (r.template_key = $2 %2$s)
       order by (r.deleted_at is null) desc, (r.template_key is not null) desc
       limit 1
    $q$, v_tbl, case when v_part = 'state' then 'or r.key = $2' else '' end)
      into v_rid, v_rdel, v_rhash using td.tenant_id, v_key;
    if v_rid is not null then
      if v_rdel is not null then continue; end if;                       -- 消した＝手を付けた
      v_now := app.template_item_of(v_part, v_rid);
      if v_rhash is distinct from app.template_item_hash(v_part, v_now) then continue; end if;   -- 手を付けた
      if app.template_item_hash(v_part, v_now) = app.template_item_hash(v_part, it) then continue; end if;  -- 同じ中身
      -- 名前が変わり、その新しい名前の消していない行がほかに会社に在れば外す（会社が自分で作った・名前を変えた。名前の一意に当てない）
      if (it->>'name') is distinct from (v_now->>'name') then
        execute format('select exists (select 1 from %1$I r where r.tenant_id = $1 and r.deleted_at is null and r.name = $2 and r.id <> $3)', v_tbl)
          into v_taken using td.tenant_id, it->>'name', v_rid;
        if v_taken then continue; end if;
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'key', v_key, 'change', 'change',
        'target_label', app.template_part_name(v_part) || '「' || coalesce(v_now->>'name', '') || '」',
        'detail_label', app.template_change_label(v_part, v_now, it),
        '_row', v_rid, '_item', it));
    else
      -- 前の版にも在った key（会社が行ごと無くした）は足し直さない
      if exists (select 1 from jsonb_array_elements(v_prev) p(x) where p.x->>'key' = v_key) then continue; end if;
      -- 同じ名前の消していない行が会社に在れば外す（名前の一意に当てない）
      execute format('select exists (select 1 from %1$I r where r.tenant_id = $1 and r.deleted_at is null and r.name = $2)', v_tbl)
        into v_taken using td.tenant_id, it->>'name';
      if v_taken then continue; end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'key', v_key, 'change', 'add',
        'target_label', app.template_part_name(v_part) || '「' || coalesce(it->>'name', '') || '」',
        'detail_label', case v_part
          when 'kind' then '種別を足す'
          when 'state' then '状態を足す'
          else '追加項目を足す（' || case when coalesce((it->>'required')::boolean, false) then '必須です' else '必須ではありません' end || '）'
        end,
        '_row', null, '_item', it));
    end if;
  end loop;
  return v_out;
end $$;
revoke all on function app.template_diffs_full(uuid) from public;
