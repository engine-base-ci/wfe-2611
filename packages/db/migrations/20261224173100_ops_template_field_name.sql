-- 20261224173100 運営のひな形の配るもの field の名前「項目」→「追加項目」（K-1595・2026-12-24 本人の決定・D-192.12）
--   20261128013200_ops_templates.sql の ③ が入れた 3 行（種別・状態・項目）のうち、field の行の名前が運営の画面（ひな形の一覧・版を出す画面）に
--   そのまま出る。製品が入れた元の行だけを替える：運営の会社の、key が field で、名前が元の「項目」のままの、消していない行。
--   名前を付け替えた行（「項目」でない名前）は触らない。版の中身（distribution_versions）・会社ごとの行（tenant_distributions）・
--   証跡（audit_events）の前の行は変えない。2 回流しても同じ（2 回目は当たる行が無い）。新しい DB では ③ の後にこの移しが流れて同じ形になる。
update distributions
   set name = '追加項目'
 where tenant_id = app.ops_tenant_id()
   and key = 'field'
   and name = '項目'
   and deleted_at is null;
