-- 20261206100000 Bridge の 1 往復の確かめ（K-1510・D-191.1・D-191.2・関門 C2・代表の答え A7 answer=736fd53b74d9・PM の決め P40）
--   「使える」は自分の AI が PC で動いて 1 往復した後だけ言う。確かめは PC ごとに 1 つ（sessions の列・表は足さない）。
--   確かめを作る時：知らせ（protocol 6 以上）で一度も確かめていない／前の知らせから 75 秒より空いた（つなぎ直し）／本人が押した／仕事を渡す前（最後に通ったのが 10 分より前）。
--   challenge は PC にだけ渡す（一覧には出さない）。足す関数は 4 つ（①〜③・⑤）、作り直す関数は 1 つ（④ app.bridge_devices・20261119120100 の形のまま 4 つの鍵を足す）。
--   どの関数も security definer・search_path に pg_temp・public から外し kaname_app に渡す。中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）

alter table sessions add column if not exists probe_id uuid;              -- 今の確かめの id（PC ごとに 1 つ・新しい確かめが前を置き換える）
alter table sessions add column if not exists probe_challenge text;       -- PC に返させる英数字 8 けた（PC にだけ渡す・一覧とログに出さない）
alter table sessions add column if not exists probe_state text;           -- pending（答えを待つ）／ok（通った）／failed（通らなかった）
alter table sessions add column if not exists probe_asked_at timestamptz; -- 確かめを頼んだ時刻（180 秒で切れる）
alter table sessions add column if not exists probe_done_at timestamptz;  -- 答えが来た時刻
alter table sessions add column if not exists probe_code text;            -- 通らなかった訳の番号（E-CONN-…）
alter table sessions add column if not exists probe_detail text;          -- 通らなかった訳の文（制御文字を消して 500 字まで）
alter table sessions add column if not exists verified_at timestamptz;    -- 最後に通った時刻（つなぎ直しても残す）
alter table sessions add column if not exists bridge_protocol int;        -- 知らせが運ぶ Bridge の版（整数でなければ null）
do $$ begin
  alter table sessions add constraint sessions_probe_state_chk check (probe_state in ('pending', 'ok', 'failed'));
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------- ① 知らせで確かめを作る・渡す
--   protocol を書き、protocol 6 以上で「まだ確かめていない」か「前の知らせから 75 秒より空いた」なら新しい確かめを作る。
--   答えを待っていて 180 秒の内なら { id, challenge }、ほかは null。last_seen_at は書かない（後の app.bridge_beat が書く）
create or replace function app.bridge_beat_probe(p_session uuid, p_protocol int, p_challenge text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype;
begin
  select * into s from sessions
   where id = p_session and kind_id = 'bridge' and revoked_at is null and deleted_at is null for update;
  if not found then return null; end if;
  if coalesce(p_protocol, 0) >= 6
     and (s.probe_id is null or coalesce(s.last_seen_at <= now() - interval '75 seconds', false)) then
    update sessions set bridge_protocol = p_protocol, probe_id = gen_random_uuid(), probe_challenge = p_challenge,
           probe_state = 'pending', probe_asked_at = now(), probe_done_at = null, probe_code = null, probe_detail = null
     where id = p_session
     returning * into s;
  else
    update sessions set bridge_protocol = p_protocol where id = p_session returning * into s;
  end if;
  if coalesce(p_protocol, 0) >= 6 and s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then
    return jsonb_build_object('id', s.probe_id, 'challenge', s.probe_challenge);
  end if;
  return null;
end $$;
revoke all on function app.bridge_beat_probe(uuid, int, text) from public;
grant execute on function app.bridge_beat_probe(uuid, int, text) to kaname_app;

-- ---------------------------------------------------------------- ② 本人が押して確かめ直す
--   自分のアカウントの、外していない・消していない Bridge の行だけ（無ければ null）。眠っている → asleep・古い → old・
--   答えを待っていて 180 秒の内 → same（同じ確かめ）・ほか → new（新しい確かめ）
create or replace function app.bridge_probe_ask(p_member uuid, p_session uuid, p_challenge text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype;
begin
  select * into s from sessions
   where id = p_session and kind_id = 'bridge' and revoked_at is null and deleted_at is null
     and member_id in (select app.account_members(p_member))
   for update;
  if not found then return null; end if;
  if s.alive_at is null or s.last_seen_at is null or s.last_seen_at <= now() - interval '75 seconds' then
    return jsonb_build_object('result', 'asleep');
  end if;
  if coalesce(s.bridge_protocol, 0) < 6 then return jsonb_build_object('result', 'old'); end if;
  if s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then
    return jsonb_build_object('result', 'same', 'probe_id', s.probe_id, 'asked_at', s.probe_asked_at);
  end if;
  update sessions set probe_id = gen_random_uuid(), probe_challenge = p_challenge, probe_state = 'pending',
         probe_asked_at = now(), probe_done_at = null, probe_code = null, probe_detail = null
   where id = p_session
   returning * into s;
  return jsonb_build_object('result', 'new', 'probe_id', s.probe_id, 'asked_at', s.probe_asked_at);
end $$;
revoke all on function app.bridge_probe_ask(uuid, uuid, text) from public;
grant execute on function app.bridge_probe_ask(uuid, uuid, text) to kaname_app;

-- ---------------------------------------------------------------- ③ PC が確かめの答えを返す
--   その PC の今の確かめ（id が同じ・答えを待っている・頼んでから 180 秒の内）だけ。無ければ null。
--   ok で answer が challenge と同じ → ready（verified_at を付ける）・ほか → failed（code・detail は口が決めた物）。答えも生きている知らせ
create or replace function app.bridge_probe_result(p_session uuid, p_probe uuid, p_ok boolean, p_answer text, p_code text, p_detail text)
returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype; v_ready boolean;
begin
  select * into s from sessions
   where id = p_session and kind_id = 'bridge' and revoked_at is null and deleted_at is null
     and probe_id = p_probe and probe_state = 'pending' and probe_asked_at > now() - interval '180 seconds'
   for update;
  if not found then return null; end if;
  v_ready := p_ok is true and p_answer is not null and p_answer = s.probe_challenge;
  update sessions set probe_state = case when v_ready then 'ok' else 'failed' end,
         probe_code = case when v_ready then null else p_code end,
         probe_detail = case when v_ready then null else p_detail end,
         verified_at = case when v_ready then now() else verified_at end,
         probe_done_at = now(), last_seen_at = now()
   where id = p_session;
  return case when v_ready then 'ready' else 'failed' end;
end $$;
revoke all on function app.bridge_probe_result(uuid, uuid, boolean, text, text, text) from public;
grant execute on function app.bridge_probe_result(uuid, uuid, boolean, text, text, text) to kaname_app;

-- ---------------------------------------------------------------- ④ 一覧：20261119120100 の形のまま usable・verified_at・protocol・probe を足す
--   引数・並び（最後に見えた順）・絞り方（自分のアカウントの PC だけ・外した PC と消した PC は出さない・PC の印・challenge は返さない）は変えない。
--   usable は上から先に当たった物：waiting／lost（75 秒）／old（protocol 6 より小さいか空）／checking（180 秒の内）／failed（過ぎた・通らなかった）／ready
create or replace function app.bridge_devices(p_member uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'device_label', s.device_label,
      'state', case when s.alive_at is null then 'waiting' when s.last_seen_at > now() - interval '75 seconds' then 'live' else 'asleep' end,
      'last_seen_at', case when s.alive_at is null then null else s.last_seen_at end,
      'connected_at', s.issued_at, 'version', s.bridge_version,
      'health', coalesce(s.health, '[]'::jsonb), 'health_at', s.health_at, 'browser', s.browser, 'revoke_reason', null,
      'usable', case
        when s.alive_at is null then 'waiting'
        when not coalesce(s.last_seen_at > now() - interval '75 seconds', false) then 'lost'
        when coalesce(s.bridge_protocol, 0) < 6 then 'old'
        when s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then 'checking'
        when s.probe_state in ('pending', 'failed') then 'failed'
        when s.probe_state = 'ok' then 'ready'
        else 'checking' end,
      'verified_at', s.verified_at,
      'protocol', s.bridge_protocol,
      'probe', case when s.probe_id is null then null else jsonb_build_object(
        'state', case
          when s.probe_state = 'ok' then 'ready'
          when s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then 'checking'
          else 'failed' end,
        'asked_at', s.probe_asked_at,
        'done_at', s.probe_done_at,
        'code', case
          when s.probe_state = 'pending' and s.probe_asked_at <= now() - interval '180 seconds' then 'E-CONN-022'
          when s.probe_state = 'failed' then s.probe_code
          else null end,
        'detail', case when s.probe_state = 'failed' then s.probe_detail else null end) end
    ) order by s.last_seen_at desc), '[]'::jsonb)
  from sessions s
  where s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
    and s.member_id in (select app.account_members(p_member))
$$;
revoke all on function app.bridge_devices(uuid) from public;
grant execute on function app.bridge_devices(uuid) to kaname_app;

-- ---------------------------------------------------------------- ⑤ 仕事を渡す前の 1 往復（A7・P40）
--   上から先に当たった物：1 確かめに答えられない PC（行が無い・protocol 6 より小さいか空）→ null（渡す）／
--   2 答えて通らなかった → held（渡さない・確かめを作らない）／3 最後に通ったのが 10 分の内 → null（渡す。ちょうど 10 分は内に入れない）／
--   4 その人の待っている仕事が無い → null（確かめを作らない）／5 答えを待っていて 180 秒の内 → 同じ確かめ／
--   6 ほか → 新しい確かめ（前の id は使えなくなる）。last_seen_at・verified_at は書かない
create or replace function app.bridge_take_gate(p_session uuid, p_challenge text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype;
begin
  select * into s from sessions
   where id = p_session and kind_id = 'bridge' and revoked_at is null and deleted_at is null for update;
  if not found or coalesce(s.bridge_protocol, 0) < 6 then return null; end if;
  if s.probe_state = 'failed' then return jsonb_build_object('result', 'held'); end if;
  if s.verified_at > now() - interval '10 minutes' then return null; end if;
  if not exists (select 1 from bridge_jobs j
                  where j.member_id in (select app.account_members(s.member_id))
                    and j.state_id = 'queued' and j.deleted_at is null) then
    return null;
  end if;
  if s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then
    return jsonb_build_object('result', 'probe', 'id', s.probe_id, 'challenge', s.probe_challenge);
  end if;
  update sessions set probe_id = gen_random_uuid(), probe_challenge = p_challenge, probe_state = 'pending',
         probe_asked_at = now(), probe_done_at = null, probe_code = null, probe_detail = null
   where id = p_session
   returning * into s;
  return jsonb_build_object('result', 'probe', 'id', s.probe_id, 'challenge', s.probe_challenge);
end $$;
revoke all on function app.bridge_take_gate(uuid, text) from public;
grant execute on function app.bridge_take_gate(uuid, text) to kaname_app;
