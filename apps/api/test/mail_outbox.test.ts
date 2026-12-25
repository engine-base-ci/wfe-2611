// メールの送出の 1 か所（apps/api/src/mailer.ts・server.ts が組み立てる）の抑止の道（D-140.1 を改めた 2026-12-23）。本物の DB で流す。
//   当たる宛先は送らず箱 app.mail_outbox に 1 行（署名つきの本文・添付は残さない）／当たらない宛先は送って箱に書かない／
//   抑止が空（本番・既定）なら全部送る／箱に書けなければ投げる（G-15）。アプリの役は箱を読めない（insert だけ）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { migrate } from "@kaname/db/migrate";
import { migrateAuth } from "@kaname/auth/migrate";
import { createPool } from "@kaname/db/pool";
import type { MailLike } from "@kaname/notify";
import { createMailer, outboxWriter } from "../src/mailer.js";

const DB_PKG = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "packages", "db");
const ADMIN = process.env["DATABASE_URL"]!;
const APP_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_app:kaname_app@");
const AUTH_URL = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
const OPERATOR = {
  service: "Kaname",
  company: "試験の会社",
  representative: "試験 太郎",
  email: "info@example.com",
  phone: "",
  address: null,
};
const PREFIX = "delivered+";

let admin: pg.Pool;
let appPool: pg.Pool;
let authPool: pg.Pool;

type Sent = Parameters<MailLike["send"]>[0];
function fakeMail(): { mail: MailLike; sent: Sent[] } {
  const sent: Sent[] = [];
  return { sent, mail: { send: async (m) => (sent.push(m), { error: null }) } };
}
const uniq = (head: string) => `${head}outbox-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}@resend.dev`;
async function boxed(
  to: string,
): Promise<{ sender: string; reply_to: string | null; recipient: string; subject: string; body_text: string }[]> {
  const r = await admin.query(
    "select sender, reply_to, recipient, subject, body_text from app.mail_outbox where recipient = $1",
    [to],
  );
  return r.rows;
}
function mailerWith(mail: MailLike, prefix: string, pool: pg.Pool = appPool) {
  return createMailer({
    inner: mail,
    operator: OPERATOR,
    replyTo: "info@example.com",
    from: "Kaname <noreply@example.com>",
    suppressPrefix: prefix,
    outbox: outboxWriter(pool),
  });
}

beforeAll(async () => {
  await migrate(ADMIN, DB_PKG);
  await migrateAuth(ADMIN); // 書けない役の例に kaname_auth の接続を使う（K-644）
  admin = new pg.Pool({ connectionString: ADMIN, max: 2 });
  appPool = createPool({ databaseUrl: APP_URL, max: 2 });
  authPool = new pg.Pool({ connectionString: AUTH_URL, max: 1 });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
}, 60_000);
afterAll(async () => {
  vi.restoreAllMocks();
  await authPool.end();
  await appPool.end();
  await admin.end();
});

describe("メールの抑止の道（送らずに箱へ）", () => {
  it("抑止に当たる宛先は送らず、箱に 1 行（宛先・件名・署名つきの本文）。添付は残さない", async () => {
    const { mail, sent } = fakeMail();
    const to = uniq(PREFIX);
    await mailerWith(
      mail,
      PREFIX,
    )({
      to,
      subject: "メールアドレスの確認",
      text: "確認のリンク https://x.example/verify-email?token=abc",
      attachments: [{ filename: "a.pdf", content: new Uint8Array([1, 2, 3]), contentType: "application/pdf" }],
    });
    expect(sent).toHaveLength(0);
    const rows = await boxed(to);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.subject).toBe("メールアドレスの確認");
    expect(rows[0]!.sender, "差出人は送るときと同じ").toBe("Kaname <noreply@example.com>");
    expect(rows[0]!.reply_to, "返信先は署名が付けるのと同じ").toBe("info@example.com");
    expect(rows[0]!.body_text).toContain("verify-email?token=abc");
    expect(rows[0]!.body_text).toContain("運営：試験の会社（代表 試験 太郎）");
    const cols = await admin.query(
      "select column_name from information_schema.columns where table_schema = 'app' and table_name = 'mail_outbox' order by 1",
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual([
      "body_text",
      "created_at",
      "id",
      "recipient",
      "reply_to",
      "sender",
      "subject",
    ]);
  });

  it("抑止に当たらない宛先は送り（署名・返信先つき・添付もそのまま）、箱に書かない", async () => {
    const { mail, sent } = fakeMail();
    const to = uniq("someone+");
    await mailerWith(
      mail,
      PREFIX,
    )({
      to,
      subject: "請求書",
      text: "本文",
      attachments: [{ filename: "a.pdf", content: new Uint8Array([1]), contentType: "application/pdf" }],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(to);
    expect(sent[0]!.replyTo).toBe("info@example.com");
    expect(sent[0]!.text).toContain("運営：試験の会社");
    expect(sent[0]!.attachments).toHaveLength(1);
    expect(await boxed(to)).toHaveLength(0);
  });

  it("抑止が空（本番・既定）なら、試験の宛先も含めて全部送り、箱に書かない", async () => {
    const { mail, sent } = fakeMail();
    const a = uniq(PREFIX);
    const b = uniq("qa-");
    const send = mailerWith(mail, "");
    await send({ to: a, subject: "s1", text: "t1" });
    await send({ to: b, subject: "s2", text: "t2" });
    expect(sent.map((m) => m.to)).toEqual([a, b]);
    expect(await boxed(a)).toHaveLength(0);
    expect(await boxed(b)).toHaveLength(0);
  });

  it("箱に書けなければ黙らずに投げる（書く権限の無い役の接続）。送りもしない", async () => {
    const { mail, sent } = fakeMail();
    const to = uniq(PREFIX);
    await expect(mailerWith(mail, PREFIX, authPool)({ to, subject: "s", text: "t" })).rejects.toThrow(
      /permission denied/,
    );
    expect(sent).toHaveLength(0);
    expect(await boxed(to)).toHaveLength(0);
  });

  it("送出先が拒否したら投げる（前のまま・G-15）", async () => {
    const mail: MailLike = { send: async () => ({ error: { message: "rejected" } }) };
    await expect(mailerWith(mail, PREFIX)({ to: uniq("x+"), subject: "s", text: "t" })).rejects.toThrow(/rejected/);
  });

  it("アプリの役は箱に insert だけ（読めない・直せない・消せない）", async () => {
    await expect(appPool.query("select count(*) from app.mail_outbox")).rejects.toThrow(/permission denied/);
    await expect(appPool.query("update app.mail_outbox set subject = 'x'")).rejects.toThrow(/permission denied/);
    await expect(appPool.query("delete from app.mail_outbox")).rejects.toThrow(/permission denied/);
    const g = await admin.query(
      "select grantee, privilege_type from information_schema.role_table_grants where table_schema = 'app' and table_name = 'mail_outbox' and grantee not in (select current_user) order by 1, 2",
    );
    expect(g.rows).toEqual([{ grantee: "kaname_app", privilege_type: "INSERT" }]);
  });
});
