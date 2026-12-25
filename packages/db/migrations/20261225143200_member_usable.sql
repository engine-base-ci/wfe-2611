-- 20261225143200_member_usable 担当に選べる人か（K-1676・契約の口 listMembers の usable=true・読むだけ・関門 C2）
--   起きていたこと：担当者を選ぶ画面が、200 人で切った答えから止めた人・ゲスト・人以外を外していた。外した分だけ選べる人が減り、使える人が 200 人の外に落ちた。
--   直し：切る前に DB で絞るための判定。会社の人（人・ゲストでない）で、消していない・止めていない・抜けていない人だけ true。
--     消した・止めた・抜けたの決めは、チケットを作る時の確かめ app.ticket_member_ok（0090）を呼ぶ（同じ決めを 2 つ書かない）。
--     ゲストは所属の役割（tenant_memberships.role = 'requester'）で見る。members.role_id は招いた時の値で古くなりうるが、どちらかが requester なら外す（D-155.4）。
--   ふつうのメンバーは行の守りでほかの人の tenant_memberships を読めないので、security definer にする。返すのは真偽だけで、別の会社の人の id は false。
--   見える行は広がらない：members の行の守りはそのまま効き、この判定は口の where に足すだけ。
--   search_path に pg_temp・public から外す（D-128.171）。中に begin／commit を書かない。もう一度当てても誤りにならない形にする。

create or replace function app.member_usable(p_member uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.member_ok()
     and app.ticket_member_ok(app.tenant_id(), p_member)
     and exists (select 1 from members m
                  where m.id = p_member and m.tenant_id = app.tenant_id() and m.kind_id = 'human'
                    and m.role_id is distinct from 'requester')
     and not exists (select 1 from tenant_memberships tm
                      where tm.tenant_id = app.tenant_id() and tm.member_id = p_member and tm.role = 'requester')
$$;
revoke all on function app.member_usable(uuid) from public;
grant execute on function app.member_usable(uuid) to kaname_app;
