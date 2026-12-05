-- 20261202120000 人がチケットの題名を直す（K-1456・関門 C2・D-128.200・D-128.203・D-128.208・D-150.34）
--   列は足さない（title は 0071 に在る・check length(title) between 1 and 200）。足す関数は 1 つ：
--     app.ticket_title_set：人が題名を直す。口 updateTicket の組 ticketTitle が呼ぶ（K-387 の表に 1 組足す）
--   題名は app.ticket_title_set だけが人の変更として書く。更新の行と証跡は取引の終わりの引き金 tickets_change_people（K-1464）が
--   app.ticket_change_log（K-1462）で残すので、この関数は列を update するだけ（更新の行・証跡・知らせを書かない・D-128.208）。
--   p_member を受けず、呼んだ人を app.user_id() で引く。security definer・search_path に pg_temp・public から外し、kaname_app に渡す。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする（create or replace）

--   p の鍵：title（字）。前後の空白（半角・全角・タブ・改行）だけ落とし、NFKC で整えない（作るときと同じ・D-150.34）。
--   見る順：今のメンバーか → チケット（無い・消した・見えない）→ 書けるか（ここまでの判定の例外は guard_failed）→ 値（bad_title・title_empty・title_long）
--   段は見ない（完了・承認待ち・実行中でも直せる）。同じ題名は何も書かず changed false
create or replace function app.ticket_title_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
        v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_title text;
        c_max constant integer := 200;           -- 題名の上限（作る口の TITLE_MAX・列の check と同じ）
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  -- 守りの判定（今のメンバーか）の所で例外になったら、外に投げずに guard_failed を返して何も書かない（fail-closed・D-136.1）
  begin
    if not app.approval_member_now() then v_err := 'not_member'; end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  -- 同じチケットの同時の 2 本は 1 本ずつにする（後の 1 本は前の 1 本が書いた後の行を見る）
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant for no key update;
  if t.id is null or t.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  begin
    if not app.ticket_visible(t.id) then v_err := 'not_found';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;

  -- 値（口を通れば起きない 2 層目）：字でない → bad_title／前後の空白を落として空 → title_empty／200 字を超える → title_long
  if jsonb_typeof(v_p -> 'title') is distinct from 'string' then
    return jsonb_build_object('error', 'bad_title', 'field', 'title');
  end if;
  v_title := btrim(v_p ->> 'title', E' \t\r\n　');
  if v_title = '' then return jsonb_build_object('error', 'title_empty', 'field', 'title'); end if;
  if char_length(v_title) > c_max then return jsonb_build_object('error', 'title_long', 'field', 'title'); end if;

  -- 何も変わらない（同じ題名・二度押し）：何も書かない
  if v_title = t.title then
    return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at, 'title', t.title),
                              'changed', false, 'message_id', null);
  end if;

  -- 列だけを書く（更新の行と証跡は取引の終わりの引き金 tickets_change_people・K-1464）
  update tickets set title = v_title, updated_by = v_me where id = t.id returning * into t;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at, 'title', t.title),
                            'changed', true, 'message_id', null);
end $$;
revoke all on function app.ticket_title_set(uuid, jsonb) from public;
grant execute on function app.ticket_title_set(uuid, jsonb) to kaname_app;
