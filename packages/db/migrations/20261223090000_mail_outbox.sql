-- 20261223090000 送らなかったメールの箱（D-140.1 を改めた 2026-12-23 の持ち主の決め・関門 C6）
--   staging では試験の宛先（MAIL_SUPPRESS_PREFIX に当たる delivered+…@resend.dev）へのメールを送らず、送るはずだった中身をここに 1 行残す。
--   試験は読むだけの役でこの箱を読む（Resend の無料の枠 1 日 100 通を試験で食わないため）。本番は抑止の設定が空なので、ここに書かない。
--   持つのは差出人・返信先・宛先・件名・本文（text）・作った時刻だけ。添付（請求書の PDF など）は残さない。
-- ① 表 app.mail_outbox：app スキーマ（public ではないので行の守り〔RLS〕の検査 G4 の外・前例 app.login_attempts）
-- ② アプリの役 kaname_app には insert だけ（読まない・直さない・消さない）。public には何も渡さない
-- ③ 手で作った読むだけの役 kaname_ci_read（infra/STAGING.md「読むだけの役を作る」・staging の DB にだけ在る）には select だけを、役が在るときだけ渡す
-- 中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形

create table if not exists app.mail_outbox (
  id uuid primary key default gen_random_uuid(),
  sender text not null,
  reply_to text,
  recipient text not null,
  subject text not null,
  body_text text not null,
  created_at timestamptz not null default now()
);
create index if not exists mail_outbox_recipient_idx on app.mail_outbox (recipient, created_at desc);

revoke all on app.mail_outbox from public;
revoke all on app.mail_outbox from kaname_app;
grant insert on app.mail_outbox to kaname_app;

do $$
begin
  if exists (select from pg_roles where rolname = 'kaname_ci_read') then
    revoke all on app.mail_outbox from kaname_ci_read;
    grant select on app.mail_outbox to kaname_ci_read;
  end if;
end $$;
