// メールの送出の 1 か所（関門 C6・server.ts が組み立てる）。認証（再設定）・保留の申し込み（確認）・運営への知らせが全部これを通る。
//   署名（会社名・代表者名・問い合わせ）と返信先（info@）は signedMail で全部のメールに付ける（D-096）。
//   抑止（MAIL_SUPPRESS_PREFIX）に当たる宛先は送らず、送るはずだった中身（宛先・件名・署名つきの本文）を箱 app.mail_outbox に 1 行残す
//   （D-140.1 を改めた 2026-12-23：staging の試験の宛先 delivered+… で Resend の 1 日の枠を食わない。試験は読むだけの役で箱を読む）。
//   添付は箱に残さない。箱に書けなければ黙らずに投げる（G-15）。抑止が空（本番・既定）なら必ず送り、箱に書かない。
import type pg from "pg";
import { mailTag } from "@kaname/auth/signup";
import { signedMail, type MailLike, type Operator } from "@kaname/notify";
import type { HookMailer } from "./hooks/registry.js";

/** 送らなかった 1 通を箱に書く（差出人・返信先・宛先・件名・本文。送ったなら Resend に渡した形と同じ） */
export type OutboxWrite = (m: {
  from: string;
  replyTo: string | null;
  to: string;
  subject: string;
  text: string;
}) => Promise<void>;

/** 箱 app.mail_outbox に書く（アプリの役は insert だけを持つ・20261223090000_mail_outbox.sql） */
export function outboxWriter(pool: pg.Pool): OutboxWrite {
  return async (m) => {
    await pool.query(
      "insert into app.mail_outbox (sender, reply_to, recipient, subject, body_text) values ($1, $2, $3, $4, $5)",
      [m.from, m.replyTo, m.to, m.subject, m.text],
    );
  };
}

export interface MailerOptions {
  /** 送出先（Resend か試験の偽物）。署名と返信先はここで付ける */
  inner: MailLike;
  operator: Operator;
  replyTo: string;
  from: string;
  /** この接頭辞で始まる宛先は送らずに箱へ。空なら全部送る */
  suppressPrefix: string;
  outbox: OutboxWrite;
}

export function createMailer(o: MailerOptions): HookMailer {
  const mail = signedMail(o.inner, o.operator, o.replyTo);
  // 抑止の道も同じ署名を通す（箱の本文は、送ったなら届いた本文と同じ）
  const boxed = signedMail(
    {
      send: async (m) => {
        await o.outbox({ from: m.from, replyTo: m.replyTo ?? null, to: m.to, subject: m.subject, text: m.text });
        return { error: null };
      },
    },
    o.operator,
    o.replyTo,
  );
  return async (m) => {
    // 送れたか／送れなかったかを必ず残す（黙って落ちると「メールが来ない」を誰も再現できない・G-15）
    try {
      if (o.suppressPrefix && m.to.startsWith(o.suppressPrefix)) {
        // 「送った」とは書かない。中身は箱に在る（添付は残さない）
        await boxed.send({ from: o.from, to: m.to, subject: m.subject, text: m.text });
        // 行の形は画面の /dev/mail が読む（送った｜送れなかった｜送らなかった）
        console.log(`[mail] 送らなかった（抑止 ${o.suppressPrefix}・箱に残した）→ ${mailTag(m.to)}（${m.subject}）`);
        return;
      }
      // send は投げずに { error } を返す。見ないと拒否されても「送った」になる（G-15）
      const r = await mail.send({
        from: o.from,
        to: m.to,
        subject: m.subject,
        text: m.text,
        ...(m.attachments?.length ? { attachments: m.attachments } : {}),
      });
      if (r.error) throw new Error(r.error.message);
      console.log(`[mail] 送った → ${mailTag(m.to)}（${m.subject}）`);
    } catch (e) {
      console.error(`[mail] 送れなかった → ${mailTag(m.to)}（${m.subject}）: ${(e as Error).message}`);
      throw e;
    }
  };
}
