-- 20261225170000 ワークスペースの名前（tenants.name）を空にできなくする（K-1690・関門 C2）
--   画面（E の赤い字）と口 updateWorkspace（422・E-WS-001）は前から空を断る。登録で会社名を空にした人は本人の名前で作る（D-125.135）。
--   DB の関数 app.workspace_rename は字数だけを見るので、空白だけの名前は DB では通っていた。どの道から書いても空にならないように、表の決まりにする。
--   空＝0 字か、半角・全角の空白だけ。空の名前の行が在れば、直さずにここで止める（勝手な名前を付けない）。もう 1 度当てても壊れない
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenants_name_not_blank_ck') then
    alter table tenants add constraint tenants_name_not_blank_ck check (name ~ '[^[:space:]　]');
  end if;
end $$;
