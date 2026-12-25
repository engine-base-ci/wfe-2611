-- 20261225210000 見える範囲（visible_scopes）は、グループの木を 1 回だけたどる（K-1901・読むだけ・見える行は変えない）
--   前の形（0075）は、席・兼務・権限の行 1 つごとに app.scope_tree（木を下へたどる文）を呼んでいた。
--   代表は権限の行を対象の種類の数だけ持つ（どれも会社全体）ので、同じ木を何十回もたどり直す。しかも中で呼ぶ関数の文は、呼ぶたびに計画し直される。
--   行の守りの中の app.ticket_visible などは 1 行ごとにこれを呼ぶので、やり取りを数十行読む口（グループの概要）が 4 秒かかっていた
--   （staging・チケット 70 件・2026-12-25 の測り）。
--   直し方：根（席・兼務・権限のグループ）を先に 1 つの集まりにまとめ、その集まりから木を 1 回だけ下へたどる。
--   答えは前と同じ集まり（前も今も重なりを除いて id の順に並べた配列）。消したグループも前と同じくたどる（守りの側で見る）。
--   もう 1 度当てても壊れない（create or replace）。行は書き替えない。権限（execute）は前のまま（関数を作り直さないので変わらない）
create or replace function visible_scopes(uid uuid) returns uuid[] language sql stable security definer set search_path = public, app as $$
  with recursive roots(id) as (
    select m.scope_id from members m where m.id = uid and m.tenant_id = app.tenant_id()
    union
    select sm.scope_id from scope_memberships sm
      where sm.member_id = uid and sm.tenant_id = app.tenant_id() and sm.deleted_at is null
    union
    select coalesce(p.scope_id, (select scope_id from members where id = uid)) from permissions p
      where p.grantee_member_id = uid and p.tenant_id = app.tenant_id() and p.revoked_at is null and p.ability_id in ('view', 'edit')
  ),
  tree(id) as (
    select s.id from scopes s join roots r on r.id = s.id
    union
    select s.id from scopes s join tree t on s.parent_id = t.id
  )
  select coalesce(array_agg(id order by id), '{}'::uuid[]) from tree
$$;
