-- 20261225143100_ops_invoices_totals 運営の請求の件数と合計を、上限で切る前の全部の行から数えて返す（K-1676・契約の口 listOpsInvoices の meta・関門 C2）
--   起きていたこと：画面が、100 件で切った答えの行から札の件数と合計金額を計算していた。101 件目からの請求書が、件数にも金額にも入らなかった。
--   直し：答えに counts（total・unpaid・paid・overdue・month）と amounts（month・overdue・税込の円）を足す。
--     数えるのは data に出す行と同じ集まり（月と状態で絞った後・上限で切る前）。month はその月の請求書だけ、overdue は前の月の分も入る。
--   data の中身・並び・上限と、期限を過ぎた知らせは 20261128012300_ops_invoices_list.sql のまま（引数も同じ）。前の API は data だけを読むので、先に当てても答えは変わらない。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。

create or replace function app.ops_invoices(p_month text, p_state text, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_m1 date;
  v_ym text;
  v_rows jsonb;
  v_counts jsonb;
  v_amounts jsonb;
begin
  perform app.ops_require('money');
  perform app.ops_invoice_overdue_notify();

  if p_month is null then
    v_m1 := (date_trunc('month', v_today) - interval '1 month')::date;
  elsif p_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    v_m1 := to_date(p_month || '-01', 'YYYY-MM-DD');
  else
    raise exception 'month の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  if p_state is not null and p_state not in ('unpaid', 'paid', 'overdue') then
    raise exception 'state の値が違う' using errcode = 'invalid_parameter_value';
  end if;
  v_ym := to_char(v_m1, 'YYYY-MM');

  with picked as (
    select v.id, v.due_on, v.period_start, t.name, app.billing_invoice_row(v.id) as j
      from invoices v
      join tenants t on t.id = v.tenant_id
     where v.tenant_id <> app.ops_tenant_id() and v.issued_at is not null and v.deleted_at is null
       and v.period_start < (v_m1 + interval '1 month')::date
       and (v.period_start >= v_m1 or v.due_on < v_today)
  ), shown as (
    select p.*, (p.j ->> 'state') = 'overdue' as late
      from picked p
     where p.j is not null
  ), matched as (
    -- その月の物は状態を問わず・前の月の物は期限を過ぎた物だけ
    select s.*, s.j ->> 'state' as state, (s.j ->> 'amount_total')::bigint as total, (s.j ->> 'month') = v_ym as in_month
      from shown s
     where (s.period_start >= v_m1 or s.late)
       and (p_state is null or s.j ->> 'state' = p_state)
  ), kept as (
    select m.* from matched m
     order by m.late desc, case when m.late then m.due_on end, m.name, m.id
     limit coalesce(p_limit, 100)
  )
  select (select coalesce(jsonb_agg(k.j order by k.late desc, case when k.late then k.due_on end, k.name, k.id), '[]'::jsonb) from kept k),
         jsonb_build_object('total', count(*),
                            'unpaid', count(*) filter (where m.state = 'unpaid'),
                            'paid', count(*) filter (where m.state = 'paid'),
                            'overdue', count(*) filter (where m.state = 'overdue'),
                            'month', count(*) filter (where m.in_month)),
         jsonb_build_object('month', coalesce(sum(m.total) filter (where m.in_month), 0),
                            'overdue', coalesce(sum(m.total) filter (where m.state = 'overdue'), 0))
    into v_rows, v_counts, v_amounts
    from matched m;

  return jsonb_build_object('data', v_rows, 'counts', v_counts, 'amounts', v_amounts);
end $$;
revoke all on function app.ops_invoices(text, text, integer) from public;
grant execute on function app.ops_invoices(text, text, integer) to kaname_app;
