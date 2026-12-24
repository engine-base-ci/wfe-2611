-- 20261224130100 色の鍵を、状態・グループ・マイルストーンを指す答えに足す（K-1621・D-192.12）
--   口が SQL の関数で作っている答えの中の参照に color_key を足す（ほかの口は口のコードで足す）。関数の中身は、足した鍵のほかは前と同じ：
--   ① app.ticket_link_json（20261122094100）：other.stage に color_key・other.scope に color_key（グループの色・無ければ null）
--   ② app.ticket_links_list（20261122094100）：children の stage・scope に同じ鍵
--   ③ app.ticket_milestone_json（20261202130100）：マイルストーンの答えの 1 つに color_key（鍵 7）
-- 1 つの取引の中で流れる（begin／commit は書かない）。もう一度流しても同じ

create or replace function app.ticket_link_json(p_link uuid, p_ticket uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', l.id,
    'kind', l.kind,
    'side', case when l.kind = 'derived_from' then (case when l.from_ticket_id = p_ticket then 'derived' else 'source' end) else null end,
    'other', case
      when app.ticket_visible(o.id) then jsonb_build_object(
        'id', o.id, 'number', o.number, 'title', o.title,
        'stage', jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name, 'color_key', s.color_key),
        'scope', jsonb_build_object('id', g.id, 'name', g.name, 'color_key', g.color),
        'visible', true)
      else jsonb_build_object('id', null, 'number', o.number, 'title', null, 'stage', null, 'scope', null, 'visible', false)
    end,
    'can_remove', (app.ticket_visible(l.from_ticket_id) and app.ticket_writable(l.from_ticket_id))
               or (app.ticket_visible(l.to_ticket_id) and app.ticket_writable(l.to_ticket_id)),
    'created_at', l.created_at)
    from ticket_links l
    join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
    left join ticket_stages s on s.id = o.stage_id
    left join scopes g on g.id = o.scope_id
   where l.id = p_link
$$;
revoke all on function app.ticket_link_json(uuid, uuid) from public;

create or replace function app.ticket_links_list(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_items jsonb; v_children jsonb;
begin
  if v_tenant is null or not app.ticket_visible(p_ticket) then return null; end if;
  select coalesce(jsonb_agg(app.ticket_link_json(x.id, p_ticket) order by x.is_derived desc, x.created_at, x.id), '[]'::jsonb) into v_items
    from (select l.id, l.created_at, (l.kind = 'derived_from') as is_derived
            from ticket_links l
            join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
           where l.tenant_id = v_tenant and l.deleted_at is null
             and (l.from_ticket_id = p_ticket or l.to_ticket_id = p_ticket)
             and o.tenant_id = v_tenant and o.deleted_at is null
           order by (l.kind = 'derived_from') desc, l.created_at, l.id
           limit 200) x;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'number', c.number, 'title', c.title,
           'stage', jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name, 'color_key', s.color_key),
           'scope', jsonb_build_object('id', g.id, 'name', g.name, 'color_key', g.color)) order by c.created_at, c.id), '[]'::jsonb) into v_children
    from (select t.* from tickets t
           where t.parent_ticket_id = p_ticket and t.tenant_id = v_tenant and t.deleted_at is null and app.ticket_visible(t.id)
           order by t.created_at, t.id
           limit 200) c
    left join ticket_stages s on s.id = c.stage_id
    left join scopes g on g.id = c.scope_id;
  return jsonb_build_object('items', v_items, 'children', v_children);
end $$;
revoke all on function app.ticket_links_list(uuid) from public;
grant execute on function app.ticket_links_list(uuid) to kaname_app;

create or replace function app.ticket_milestone_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', m.id, 'name', m.name, 'due_on', to_char(m.due_on, 'YYYY-MM-DD'), 'description', m.description,
    'position', m.position, 'color_key', m.color_key,
    'ticket_count', (select count(*)::int from tickets t where t.milestone_id = m.id and t.deleted_at is null))
  from ticket_milestones m where m.id = p_id
$$;
revoke all on function app.ticket_milestone_json(uuid) from public;
