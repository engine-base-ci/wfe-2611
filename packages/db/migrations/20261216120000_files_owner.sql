-- 20261216120000 署名つきの置き場（/files/:ref）を開くときの持ち主に、顔・ロゴ・請求書の PDF を足す（K-1567・関門 C4・読むだけ）
--   app.attachment_owner（0045_artifacts.sql）は資料（attachments）と成果物の版（artifact_versions）しか引かず、
--   顔（members.avatar_ref）・ロゴ（tenants.logo_ref）・請求書の PDF（invoices.pdf_ref）の url は受け口で 404 FILE_NOT_FOUND になっていた。
--   引く順：① 資料 ② 成果物の版（どちらも前のまま）③ 顔 ④ ロゴ ⑤ 出した請求書の PDF。
--   ③〜⑤は参照の中の会社（tenants/<tenant_id>/…）が行の会社と同じことを条件にし、他社の名前空間の参照が自社の行に載っても引かない。
--   ③〜⑤の主はその参照のその会社の最後の object.sign の主（その参照の url を最後に受け取った人・開いた人と違うことがある・D-192.9）で、
--   答えに actor_from: 'last_sign' の印を付ける。主が無ければ null（受け口は 404）。列・表は足さない。もう 1 度当てても壊れない（create or replace）。
create or replace function app.attachment_owner(p_ref text) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with hit as (
    select x.tenant_id
      from (
        select m.tenant_id from members m
         where m.avatar_ref = p_ref and m.deleted_at is null and p_ref like 'tenants/' || m.tenant_id || '/%'
        union all
        select t.id from tenants t
         where t.logo_ref = p_ref and t.deleted_at is null and p_ref like 'tenants/' || t.id || '/%'
        union all
        select i.tenant_id from invoices i
         where i.pdf_ref = p_ref and i.deleted_at is null and i.issued_at is not null
           and p_ref like 'tenants/' || i.tenant_id || '/%'
      ) x
     limit 1
  )
  select coalesce(
    (select jsonb_build_object('tenant_id', a.tenant_id, 'member_id', a.uploaded_by)
       from attachments a where a.storage_ref = p_ref and a.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', v.tenant_id, 'member_id', v.owner_member_id)
       from artifact_versions v where v.storage_ref = p_ref and v.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', e.tenant_id, 'member_id', e.actor_member_id, 'actor_from', 'last_sign')
       from hit h join audit_events e
         on e.tenant_id = h.tenant_id and e.action = 'object.sign' and e.target_id = p_ref
        and e.actor_member_id is not null
      order by e.created_at desc, e.occurred_at desc
      limit 1))
$$;
grant execute on function app.attachment_owner(text) to kaname_app;
