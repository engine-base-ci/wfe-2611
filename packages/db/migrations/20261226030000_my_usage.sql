-- 20261226030000 自分の AI の使った量を読む（K-1960・契約の口 getMyUsage・D-104.16・D-128.55）
--
-- app.my_usage() returns jsonb：今のログインの人（アカウント全体・D-128.55）の、窓ごとのいちばん新しい値。
--   答えは { "five_hour": { utilization, resets_at, observed_at }, "week": { … } }。値がまだ無い窓は鍵ごと無い（空なら {}）。
--   窓は Bridge が届ける 2 つだけ（five_hour・week。app.bridge_job_event の limit が agent_usage_snapshots に書く）。
--   使った量はサブスクのアカウントの物なので、同じログインの人のどのワークスペースのメンバーの行でも同じ枠を指す。
--   窓ごとに、同じアカウントのメンバー（app.account_members）の行のうち observed_at がいちばん新しい 1 行を取る。
--   ログインしていない（app.user_id() が無い）ときは {}。ほかの人の行は読まない。
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.my_usage() returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(
           jsonb_object_agg(w.window_id,
             jsonb_build_object('utilization', w.utilization, 'resets_at', w.resets_at, 'observed_at', w.observed_at)),
           '{}'::jsonb)
    from (
      select distinct on (u.window_id) u.window_id, u.utilization, u.resets_at, u.observed_at
        from agent_usage_snapshots u
       where app.user_id() is not null
         and u.member_id in (select app.account_members(app.user_id()))
         and u.deleted_at is null
         and u.window_id in ('five_hour', 'week')
         and u.utilization is not null
         and u.observed_at is not null
       order by u.window_id, u.observed_at desc, u.id
    ) w
$$;
revoke all on function app.my_usage() from public;
grant execute on function app.my_usage() to kaname_app;
