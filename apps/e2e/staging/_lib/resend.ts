// 送らなかったメールの箱を読む（K-65・D-140.5：D-140.1 を改めた 2026-12-23 の持ち主の決め）。
//   staging は試験の宛先（delivered+…@resend.dev・MAIL_SUPPRESS_PREFIX）へのメールを Resend から送らず、送るはずだった中身
//   （差出人・返信先・宛先・件名・署名つきの本文）を DB の箱 app.mail_outbox に 1 行残す。試験はその箱を読むだけの役（kaname_ci_read）で読む。
//   読むだけ：読むだけの取引の中で 1 回読んで閉じる（書かない・消さない）。投げる文には決まった字だけ（接続先・宛先・本文・リンクは書かない）。
//   TLS：sslmode=verify-full が無い接続の文字列ではつながない。証明書と名前を確かめる（信頼の根は統合テストの段の NODE_EXTRA_CA_CERTS）。
//   役は同時につなげる数が 3（同時に流れる組は 3）なので、1 回ごとにつないで閉じる。DB の部品は packages/db の pg を借りる（apps/e2e には足さない）。
//   届いたかは見ない（Resend に渡していない）。lastEvent は「箱に残した」= "boxed" を返す（delivered とは書かない）。
import { createRequire } from "node:module";
import { mailboxDbUrl } from "./site";

const WAIT_MS = 15_000;
const BOXED = "boxed";
const UNREADABLE = "メールの箱を読めない（つながらない・断られた・形が違う。中身は出さない）";

export interface MailRecord {
  id: string;
  from: string;
  to: string[];
  replyTo: string[];
  subject: string;
  /** 箱に残したなら "boxed"（staging は送らない・届いたかは見ない） */
  lastEvent: string | null;
  text: string;
  html: string;
}
interface Row {
  id: string;
  sender: string;
  reply_to: string | null;
  recipient: string;
  subject: string;
  body_text: string;
}
interface Client {
  connect(): Promise<void>;
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
  end(): Promise<void>;
  on(event: "error", fn: () => void): void;
}
type PgModule = { Client: new (c: Record<string, unknown>) => Client };

/** 接続の文字列を自分で読む（部品の読み方に任せると sslmode の書き方で TLS の確かめが外れる・staging_db_migrations.mjs と同じ守り） */
function connection(raw: string): Record<string, unknown> {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error(UNREADABLE);
  }
  const params = [...u.searchParams.entries()];
  const ok =
    ["postgres:", "postgresql:"].includes(u.protocol) &&
    !!u.hostname &&
    !u.hash &&
    params.length > 0 &&
    params.every(([k, v]) => k === "sslmode" && v === "verify-full");
  if (!ok) throw new Error(`${UNREADABLE}：sslmode=verify-full だけを付けた postgres の住所で受ける`);
  return {
    host: u.hostname.replace(/^\[|\]$/g, ""),
    port: u.port ? Number(u.port) : 5432,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || undefined,
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: WAIT_MS,
    statement_timeout: WAIT_MS,
    query_timeout: WAIT_MS,
  };
}
const pgModule = (): PgModule =>
  createRequire(new URL("../../../../packages/db/package.json", import.meta.url))("pg") as PgModule;

/** 読むだけの取引で 1 つの文を流して閉じる */
async function readRows(text: string, values: unknown[]): Promise<Row[]> {
  const client = new (pgModule().Client)(connection(mailboxDbUrl()));
  client.on("error", () => {}); // 切れた知らせは、待っている文の失敗として下に届く
  try {
    await client.connect();
    await client.query("begin transaction read only");
    const r = await client.query(text, values);
    await client.query("rollback");
    return r.rows as Row[];
  } catch {
    throw new Error(UNREADABLE);
  } finally {
    await client.end().catch(() => {});
  }
}
const COLS = "id::text as id, sender, reply_to, recipient, subject, body_text";
const toRecord = (r: Row): MailRecord => ({
  id: r.id,
  from: r.sender,
  to: [r.recipient],
  replyTo: r.reply_to ? [r.reply_to] : [],
  subject: r.subject,
  lastEvent: BOXED,
  text: r.body_text,
  html: "",
});

/** その宛先に残した新しいほうの 1 通（id と最後の出来事）。まだ箱に無ければ null */
export async function latestTo(to: string): Promise<{ id: string; lastEvent: string | null } | null> {
  const rows = await readRows(
    `select ${COLS} from app.mail_outbox where lower(recipient) = lower($1) order by created_at desc, id desc limit 1`,
    [to],
  );
  return rows[0] ? { id: rows[0].id, lastEvent: BOXED } : null;
}
/** その宛先に残した通数（二重に送っていないかを見る）。件名を渡すと、その件名の物だけを数える（K-208） */
export async function countTo(to: string, subject?: string): Promise<number> {
  const mine = (await readRows(`select ${COLS} from app.mail_outbox where lower(recipient) = lower($1)`, [to])).map(
    (row) => row as unknown as Record<string, unknown>,
  );
  if (subject === undefined) return mine.length;
  let hits = 0;
  for (const r of mine) {
    const listed = r["subject"];
    const s = typeof listed === "string" ? listed : (await readMail(String(r["id"]))).subject;
    if (s === subject) hits += 1;
  }
  return hits;
}
/** 1 通を読む（差出人・返信先・件名・本文） */
export async function readMail(id: string): Promise<MailRecord> {
  const rows = await readRows(`select ${COLS} from app.mail_outbox where id = $1::uuid`, [id]);
  if (!rows[0]) throw new Error("メールの箱にその 1 通が無い");
  return toRecord(rows[0]);
}

/** 本文の中の確認のリンク（/verify-email?token=…）。無ければ null */
export function verifyLink(m: Pick<MailRecord, "text" | "html">): string | null {
  const hit = /https?:\/\/[^\s"'<>]+\/verify-email\?token=[^\s"'<>&]+/.exec(`${m.text}\n${m.html}`);
  return hit ? hit[0] : null;
}
