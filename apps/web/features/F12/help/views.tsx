"use client";
// 困ったとき・お知らせ・問い合わせ（段 13・領域 user・下絵）。値を受け取って描くだけ（口は呼ばない・欄は読むだけ・押す関数は props で受けるが下絵では渡さない）。
//   画面：困ったとき・お知らせ（help）／お知らせ 1 件／問い合わせる小窓／問い合わせ 1 件のやり取り。
//   帯・止められた画面・運営が見ている間の帯は status-parts.tsx。キャンバス MeHelp・EdInquiry・MeInquiry を写す。
import { useRef, type ReactNode } from "react";
import {
  Badge,
  Button,
  Callout,
  Checkbox,
  Dialog,
  Empty,
  ErrorState,
  PAGE_ERROR,
  PageBody,
  PageHeader,
  Section,
  Select,
  TextArea,
  TextField,
  TextLink,
  type BadgeTone,
} from "@/components/k";
import "./help.css";

export type NoticeKind = "障害" | "メンテ" | "リリース";
export interface NoticeView {
  id: string;
  kind: NoticeKind;
  title: string;
  /** 一覧に出す 1 行の要約 */
  body: string;
  when: string;
  /** まだ読んでいない（印が付く） */
  unread?: boolean;
  /** 障害の今の様子（原因が分かった など） */
  state?: string;
}
export interface StatusView {
  label: string;
  state: "ふつう" | "遅れている" | "止まっている";
}
export interface InquiryView {
  id: string;
  title: string;
  /** 何について */
  kind: string;
  when: string;
  /** 運営から返事あり */
  replied?: boolean;
  /** 返事を待っている（送ったばかり） */
  waiting?: boolean;
  done?: boolean;
}

const KIND_TONE: Record<NoticeKind, BadgeTone> = { 障害: "danger", メンテ: "warning", リリース: "neutral" };
const STATE_TONE: Record<StatusView["state"], BadgeTone> = {
  ふつう: "success",
  遅れている: "warning",
  止まっている: "danger",
};

/** まだ使えない物（別の段・後のフェーズ）は、押せない形で出す（指を置くと title で読める） */
export function Inert({ children, label = "まだ使えません" }: { children: ReactNode; label?: string }) {
  return (
    <span className="k-uh-inert" aria-disabled="true" tabIndex={-1} title={label}>
      {children}
    </span>
  );
}

/** 行き先の道を作る関数（既定はモックの道。本番の画面は /notices・/inquiry の道を渡す・K-956） */
type HrefOf = (id: string) => string;
const NOTICE_HREF: HrefOf = (id) => `/help/notices/${id}`;
const INQUIRY_HREF: HrefOf = (id) => `/help/inquiries/${id}`;

function NoticeRow({ n, href }: { n: NoticeView; href: HrefOf }) {
  return (
    <li className="k-uh-item" data-unread={n.unread ? "true" : undefined}>
      <Badge tone={KIND_TONE[n.kind]}>{n.kind}</Badge>
      <div className="k-uh-item-main">
        <h3 className="k-uh-item-title">
          {n.unread ? <span className="k-uh-new" role="img" aria-label="まだ読んでいません" /> : null}
          <TextLink href={href(n.id)}>{n.title}</TextLink>
        </h3>
        <p className="k-uh-item-body">
          {n.state ? <strong>{n.state} ・ </strong> : null}
          {n.body}
        </p>
      </div>
      <span className="k-uh-item-when">{n.when}</span>
    </li>
  );
}

function InquiryRow({ q, href }: { q: InquiryView; href: HrefOf }) {
  return (
    <li className="k-uh-item">
      {q.done ? (
        <Badge tone="neutral">済み</Badge>
      ) : q.replied ? (
        <Badge tone="progress">返事あり</Badge>
      ) : (
        <Badge tone="warning">返事を待っている</Badge>
      )}
      <div className="k-uh-item-main">
        <h3 className="k-uh-item-title">
          <TextLink href={href(q.id)}>{q.title}</TextLink>
        </h3>
        <p className="k-uh-item-body">
          {q.kind} ・ {q.when}
          {q.replied && !q.done ? " ・ 運営から返事あり" : ""}
        </p>
      </div>
    </li>
  );
}

export interface HelpHomeProps {
  notices: readonly NoticeView[];
  statuses: readonly StatusView[];
  inquiries: readonly InquiryView[];
  /** 送った直後の知らせ（「運営に届きました」） */
  sent?: string;
  /** 読めなかった */
  failed?: boolean;
  onAsk?: () => void;
  onRetry?: () => void;
  /** お知らせ 1 件の道（既定 /help/notices/<id>） */
  noticeHref?: HrefOf;
  /** 問い合わせ 1 件の道（既定 /help/inquiries/<id>） */
  inquiryHref?: HrefOf;
  /** 「問い合わせる」の行き先。道があればそこへ、null なら押せない形（まだ無い・D-145.9）。渡さなければ今の見た目のまま */
  askHref?: string | null;
}

export function HelpHome({
  notices,
  statuses,
  inquiries,
  sent,
  failed,
  onAsk,
  onRetry,
  noticeHref = NOTICE_HREF,
  inquiryHref = INQUIRY_HREF,
  askHref,
}: HelpHomeProps) {
  // 部品は道の仕組み（router）を持たない：行き先があれば、その道へ移るだけ
  const go = askHref ? () => window.location.assign(askHref) : onAsk;
  const button = (
    <Button variant="primary" {...(go ? { onClick: go } : {})}>
      問い合わせる
    </Button>
  );
  const ask = askHref === null ? <Inert>{button}</Inert> : button;
  if (failed) {
    return (
      <PageBody labelledBy="help-title">
        <PageHeader id="help-title" title="困ったとき・お知らせ" actions={ask} />
        <div className="k-uh-top">
          <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry ?? (() => undefined)]} />
        </div>
      </PageBody>
    );
  }
  const none = notices.length === 0 && inquiries.length === 0;
  return (
    <PageBody labelledBy="help-title">
      <PageHeader
        id="help-title"
        title="困ったとき・お知らせ"
        sub="運営からのお知らせと、運営への問い合わせ"
        actions={ask}
      />
      <div className="k-uh-top">
        {sent ? (
          <Callout tone="info" title={sent}>
            返事はここと画面のお知らせに届きます。
          </Callout>
        ) : null}
        {none ? (
          <Empty title="まだお知らせも問い合わせもありません" action={ask}>
            運営からのお知らせが出ると、ここに並びます。分からないことは、いつでも問い合わせてください。
          </Empty>
        ) : null}
        <Section title="お知らせ">
          {notices.length ? (
            <ul className="k-uh-list">
              {notices.map((n) => (
                <NoticeRow key={n.id} n={n} href={noticeHref} />
              ))}
            </ul>
          ) : (
            <p className="k-uh-lead">お知らせはまだありません。</p>
          )}
        </Section>
        <Section title="いまの稼働状況">
          <ul className="k-uh-status" aria-label="いまの稼働状況">
            {statuses.map((s) => (
              <li key={s.label}>
                <span>{s.label}</span>
                <Badge tone={STATE_TONE[s.state]}>{s.state}</Badge>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="自分の問い合わせ">
          {inquiries.length ? (
            <ul className="k-uh-list">
              {inquiries.map((q) => (
                <InquiryRow key={q.id} q={q} href={inquiryHref} />
              ))}
            </ul>
          ) : (
            <p className="k-uh-lead">問い合わせはまだありません。</p>
          )}
        </Section>
        <aside className="k-uh-tip" aria-label="使い方">
          <b>使い方</b>
          <span>分からないことは、まず高本のAI に聞くと早い</span>
        </aside>
      </div>
    </PageBody>
  );
}

export interface NoticeDetailView extends NoticeView {
  /** メンテの時間・影響 */
  window?: string;
  impact?: string;
  full: string;
}

export interface NoticeDetailProps {
  n: NoticeDetailView;
  /** 戻る道（既定 /help） */
  backHref?: string;
  /** 読んだ印が付いた（false なら「読みました」の行を出さない・既定 true） */
  read?: boolean;
}

export function NoticeDetail({ n, backHref = "/help", read = true }: NoticeDetailProps) {
  return (
    <PageBody labelledBy="notice-title">
      <PageHeader
        id="notice-title"
        title={n.title}
        sub={n.when}
        actions={<Badge tone={KIND_TONE[n.kind]}>{n.kind}</Badge>}
      />
      <div className="k-uh-top">
        <dl className="k-uh-notice-meta">
          {n.window ? (
            <div>
              <dt>時間</dt>
              <dd>{n.window}</dd>
            </div>
          ) : null}
          {n.impact ? (
            <div>
              <dt>影響</dt>
              <dd>{n.impact}</dd>
            </div>
          ) : null}
          <div>
            <dt>内容</dt>
            <dd>{n.full}</dd>
          </div>
        </dl>
        {read ? (
          <p className="k-uh-read" role="status">
            読みました（一覧の印が消えます）
          </p>
        ) : null}
        <div>
          <TextLink href={backHref}>困ったとき・お知らせへ戻る</TextLink>
        </div>
      </div>
    </PageBody>
  );
}

// ---- 問い合わせる小窓 ----
export interface AskFile {
  name: string;
  size: string;
  /** 大きすぎて断られた */
  tooBig?: boolean;
  /** 付けられなかった理由の字（行に出す・送る体に入れない・K-953） */
  error?: string;
  /** 上げている途中（付け終わるまで「送る」を押せない・K-953） */
  pending?: boolean;
}
/** 小窓の上の赤い箱（口が断った・K-953）。code は正本の番号 */
export interface AskNotice {
  code: string;
  text: string;
}
export interface AskDialogProps {
  open?: boolean;
  kind: string;
  title: string;
  body: string;
  files?: readonly AskFile[];
  withScreen?: boolean;
  errors?: { title?: string; body?: string };
  /** 以下は本番の入れ物（K-953）が渡す。渡さなければ下絵の読むだけの形のまま */
  onKind?: (v: string) => void;
  onTitle?: (v: string) => void;
  onBody?: (v: string) => void;
  onWithScreen?: (v: boolean) => void;
  onPickFiles?: (files: File[]) => void;
  onSend?: () => void;
  onCancel?: () => void;
  /** 送る答えを待っている間・上げている間（「送る」を押せない） */
  sending?: boolean;
  notice?: AskNotice | null;
}

const KINDS = ["使い方", "うまく動かない", "お金・プラン", "ほか"].map((v) => ({ value: v, label: v }));
/** 付けられる種類（画像・PDF・zip・D-156.26） */
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp,application/pdf,application/zip";
const TOO_BIG = "大きすぎて付けられません（1 つ 10MB まで・5 つまで）";

/** 何について：下絵と本番で同じ部品の Select（本番は onKind で選んだ値を受け取る） */
function KindField({ kind, onKind }: { kind: string; onKind?: ((v: string) => void) | undefined }) {
  return (
    <Select
      label="何について"
      name="kind"
      options={KINDS}
      value={kind}
      {...(onKind ? { onValueChange: (v: string | null) => v && onKind(v) } : {})}
    />
  );
}

/** ファイルを選ぶボタン（隠した input を開く）。onPickFiles が無ければ押せない形（下絵・読むだけ） */
function FilePick({ label, onPickFiles }: { label: string; onPickFiles?: (files: File[]) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const button = (
    <Button
      variant="outlined"
      size="sm"
      {...(onPickFiles
        ? { onClick: () => picker.current?.click() }
        : { tabIndex: -1, "aria-disabled": "true" as const })}
    >
      {label}
    </Button>
  );
  if (!onPickFiles) return <Inert>{button}</Inert>;
  return (
    <>
      {button}
      <input
        ref={picker}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) onPickFiles(picked);
        }}
      />
    </>
  );
}

function FileList({ files }: { files: readonly AskFile[] }) {
  if (!files.length) return null;
  return (
    <ul className="k-uh-list" aria-label="付けたファイル">
      {files.map((f, i) => (
        <AskFileRow key={`${i}-${f.name}`} f={f} />
      ))}
    </ul>
  );
}

function AskFileRow({ f }: { f: AskFile }) {
  const why = f.error ?? (f.tooBig ? TOO_BIG : null);
  return (
    <li className="k-uh-file" data-bad={why ? "true" : undefined}>
      <span className="k-uh-file-name">
        {f.name}（{f.size}）
      </span>
      {why ? (
        <span role="alert">{why}</span>
      ) : f.pending ? (
        <Badge tone="progress">付けている</Badge>
      ) : (
        <Badge tone="success">付いた</Badge>
      )}
    </li>
  );
}

export function AskDialog({
  open = true,
  kind,
  title,
  body,
  files = [],
  withScreen = true,
  errors,
  onKind,
  onTitle,
  onBody,
  onWithScreen,
  onPickFiles,
  onSend,
  onCancel,
  sending = false,
  notice,
}: AskDialogProps) {
  const live = Boolean(onSend);
  return (
    <Dialog
      open={open}
      {...(onCancel ? { onOpenChange: (o: boolean) => (o ? undefined : onCancel()) } : {})}
      title="問い合わせる"
      subtitle="Kaname の運営に届く。返事はここと画面のお知らせに届く"
      actions={
        <>
          <Button variant="outlined" {...(onCancel ? { onClick: onCancel } : {})}>
            やめる
          </Button>
          <Button variant="primary" disabled={sending} {...(onSend ? { onClick: onSend } : {})}>
            送る
          </Button>
        </>
      }
    >
      <div className="k-uh-form">
        {notice ? (
          <div className="k-band-notice" data-tone="danger" role="alert" data-code={notice.code}>
            {notice.text}
          </div>
        ) : null}
        <KindField kind={kind} onKind={onKind} />
        {live ? (
          <>
            <TextField
              label="題"
              name="title"
              required
              value={title}
              onChange={(e) => onTitle?.(e.target.value)}
              error={errors?.title}
            />
            <TextArea
              label="内容"
              name="body"
              required
              rows={4}
              value={body}
              onChange={(e) => onBody?.(e.target.value)}
              error={errors?.body}
            />
          </>
        ) : (
          <>
            <TextField label="題" name="title" required defaultValue={title} readOnly error={errors?.title} />
            <TextArea label="内容" name="body" required rows={4} defaultValue={body} readOnly error={errors?.body} />
          </>
        )}
        <div className="k-uh-attach">
          <FilePick label="＋ ファイル・画面の写し" {...(onPickFiles ? { onPickFiles } : {})} />
          <FileList files={files} />
        </div>
        <Checkbox
          className="k-uh-check"
          size="sm"
          checked={withScreen}
          onChange={onWithScreen ? (e) => onWithScreen(e.target.checked) : undefined}
          readOnly={!onWithScreen}
          aria-describedby="uh-check-note"
          data-choice="f12-help"
        >
          <span id="uh-check-note">
            <b>いま見ている画面の情報を付ける</b>
            画面の場所・時刻・ブラウザ・PC がつながっているか。チケットの中身や会話は付けない
          </span>
        </Checkbox>
        <p className="k-uh-lead">運営は、支援と障害の対応のためにワークスペースの中を見ることがあります（利用規約）</p>
      </div>
    </Dialog>
  );
}

// ---- 問い合わせ 1 件のやり取り ----
export interface MessageView {
  id: string;
  from: "me" | "ops";
  initial: string;
  name: string;
  when: string;
  text: string;
  attach?: string;
}
export type ThreadStateView = "waiting" | "replied" | "done";
/** 口が断ったときの赤い箱（code は正本の番号） */
export interface ThreadNotice {
  code: string;
  text: string;
}
export interface ThreadProps {
  title: string;
  kind: string;
  sentAt: string;
  messages: readonly MessageView[];
  done?: boolean;
  draft?: string;
  /** 以下は本番の入れ物（K-1007）が渡す。渡さなければ下絵の読むだけの形のまま */
  /** 見出しの札（done が優先。既定は「返事あり」） */
  state?: ThreadStateView;
  onDraft?: (v: string) => void;
  onSend?: () => void;
  onResolve?: () => void;
  /** 返事に付けるファイル（K-1942）。onPickFiles が無ければ「＋ ファイル」は押せない形 */
  files?: readonly AskFile[];
  onPickFiles?: (files: File[]) => void;
  /** 書く答えを待っている間（「送る」「解決したので済みにする」を押せない） */
  sending?: boolean;
  /** 済みにする答えを待っている間（同上） */
  resolving?: boolean;
  /** 欄の下の赤字（空・長すぎる） */
  replyError?: string | null;
  /** 書く欄の上の赤い箱（書けなかった） */
  notice?: ThreadNotice | null;
  /** 見出しの下の赤い箱（済みにできなかった） */
  resolveNotice?: ThreadNotice | null;
}

function NoticeLine({ n }: { n: ThreadNotice }) {
  return (
    <div className="k-band-notice" data-tone="danger" role="alert" data-code={n.code}>
      {n.text}
    </div>
  );
}

function ThreadBadge({ state }: { state: ThreadStateView }) {
  if (state === "done") return <Badge tone="neutral">済み</Badge>;
  if (state === "waiting") return <Badge tone="warning">返事を待っている</Badge>;
  return <Badge tone="progress">返事あり</Badge>;
}

export function Thread({
  title,
  kind,
  sentAt,
  messages,
  done,
  draft = "",
  state,
  onDraft,
  onSend,
  onResolve,
  files = [],
  onPickFiles,
  sending = false,
  resolving = false,
  replyError,
  notice,
  resolveNotice,
}: ThreadProps) {
  const shown: ThreadStateView = done ? "done" : (state ?? "replied");
  const busy = sending || resolving;
  const head =
    shown === "done" ? (
      <ThreadBadge state="done" />
    ) : (
      <>
        <ThreadBadge state={shown} />
        <Button variant="outlined" disabled={busy} {...(onResolve ? { onClick: onResolve } : {})}>
          解決したので済みにする
        </Button>
      </>
    );
  const label = shown === "done" ? "もう一度聞く" : "返事を書く";
  return (
    <PageBody labelledBy="thread-title">
      <PageHeader id="thread-title" title={title} sub={`${kind} ・ ${sentAt} に送った`} actions={head} />
      <div className="k-uh-thread-grid">
        <div className="k-uh-top">
          {resolveNotice ? <NoticeLine n={resolveNotice} /> : null}
          {shown === "done" ? (
            <Callout tone="info" title="済みにしました">
              あとから書き込むと、もう一度開きます。
            </Callout>
          ) : null}
          <ul className="k-uh-msgs" aria-label="やり取り">
            {messages.map((m) => (
              <li key={m.id} className="k-uh-msg" data-from={m.from}>
                <span className="k-uh-avatar" aria-hidden="true">
                  {m.initial}
                </span>
                <div className="k-uh-msg-box">
                  <div className="k-uh-msg-head">
                    <b>{m.name}</b>
                    <span>{m.when}</span>
                  </div>
                  <p className="k-uh-msg-text">{m.text}</p>
                  {m.attach ? <span className="k-uh-msg-attach">付けた情報：{m.attach}</span> : null}
                </div>
              </li>
            ))}
          </ul>
          <div className="k-uh-compose">
            {notice ? <NoticeLine n={notice} /> : null}
            {onDraft ? (
              <TextArea
                label={label}
                name="reply"
                rows={3}
                value={draft}
                onChange={(e) => onDraft(e.target.value)}
                error={replyError}
                description="返事は運営の受信箱に届く"
              />
            ) : (
              <TextArea
                label={label}
                name="reply"
                rows={3}
                defaultValue={draft}
                readOnly
                description="返事は運営の受信箱に届く"
              />
            )}
            <FileList files={files} />
            <div className="k-uh-compose-foot">
              <FilePick label="＋ ファイル" {...(onPickFiles ? { onPickFiles } : {})} />
              <Button variant="primary" disabled={busy} {...(onSend ? { onClick: onSend } : {})}>
                {shown === "done" ? "もう一度聞く" : "送る"}
              </Button>
            </div>
          </div>
        </div>
        <aside className="k-uh-top" aria-label="この問い合わせ">
          <div className="k-uh-tip">
            <b>すぐできること</b>
            <TextLink href="/settings/credentials">預けたログイン情報を開く</TextLink>
          </div>
          <div className="k-uh-tip">
            <b>この問い合わせ</b>
            <span>
              運営は支援のためにワークスペースの中を見ることがあります（利用規約）。見たときは、誰が・いつ・なぜ見たかがワークスペースの記録に残ります。社内メモは運営の中だけで、ここには出ません
            </span>
          </div>
        </aside>
      </div>
    </PageBody>
  );
}

export function ThreadNotFound({ backHref = "/help" }: { backHref?: string }) {
  return (
    <PageBody labelledBy="thread-missing">
      <div className="k-uh-top">
        <ErrorState code={PAGE_ERROR.notFound} acts={[backHref]} heading={1} />
      </div>
    </PageBody>
  );
}
