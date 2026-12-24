-- K-1592：一覧の口（listTickets）の並び due_on_desc（期限の新しい順・期限の無いものは最後 → 更新の新しい順 → id）に合う索引。
--   ガントが、読む上限（2,000 件）に届かない分を完了（done=true）で「新しい期限からさかのぼって」埋めるときに使う。
--   上限を超える会社だけが使い、続きの鍵で最大 20 頁つづけて読む。索引が無いと頁ごとに会社のチケットを全部並べ直す。
--   式は並び（apps/api/src/features/F4/ticket-list/query.ts の SORTS.due_on_desc）と同じ coalesce(due_on, '-infinity')：
--   式が違うと並びにも続きの条件にも使えない（0102 の tickets_list_mine_idx と同じ流儀・向きだけ逆）。
--   流し直せる形（if not exists）。行は書き替えない。
create index if not exists tickets_list_due_desc_idx
  on tickets (tenant_id, (coalesce(due_on, '-infinity'::date)) desc, updated_at desc, id)
  where deleted_at is null;
