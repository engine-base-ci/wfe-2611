"use client";
// v1.0.5 で f10 に足した下絵：つないだ AI の一覧と取り消し（T15）。前の v105-connect-ai の connections.tsx を移し、外枠と頁の包みを f10 の前の下絵に合わせた。
//   本人の分＝自分の設定 › つないだ AI（道の候補 /account/ai）。管理者＝ワークスペースの管理 › つないだ AI（道の候補 /workspace/ai・会社の全員の分）。
//   本番の部品：外枠（f10 の Frame）・設定のカードと行（SettingCard・SettingRow・Pill・RowButton・SettingNote）・確かめ（Confirm）・
//   空（Empty）・失敗（ErrorState）・読み込み中（LoadingBody）・探す欄（SearchField）・人の丸（Avatar）・知らせ（useNotify）。動き（口）は持たない
import { Bot, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  Avatar,
  Callout,
  Confirm,
  Empty,
  ErrorState,
  LoadingBody,
  NoAccess,
  PAGE_ERROR,
  SearchField,
  useNotify,
} from "@/components/k";
import { Pill, RowButton, SettingCard, SettingNote, SettingRow } from "@/components/k/setting-parts";
import { WsHead } from "@/features/F10/invite/views";
import type { Theme } from "@/lib/theme";
import { ALL_GRANTS, MCP_URL, MY_GRANTS, type Grant } from "./data-v105";
import { Frame } from "./frame";
import { MeSubWithAi, WsSubWithAi } from "./sub-nav-v105";
import "./v105.css";

/** 開いたときに 1 回出す小さな知らせ */
function Toast({ title }: { title: string }) {
  const notify = useNotify();
  useEffect(() => {
    notify(title);
  }, [notify, title]);
  return null;
}

const clientName = (g: Grant) => `${g.client}（${g.host}）`;

function MeShell({ theme, children, dialog }: { theme: Theme; children: ReactNode; dialog?: ReactNode }) {
  return (
    <Frame
      theme={theme}
      screen="account"
      crumbs={[{ label: "自分の設定", disabled: true }, { label: "つないだ AI" }]}
      dialog={dialog}
    >
      <div className="k-me-wrap">
        <MeSubWithAi />
        {children}
      </div>
    </Frame>
  );
}

function WsShell({ theme, children, dialog }: { theme: Theme; children: ReactNode; dialog?: ReactNode }) {
  return (
    <Frame
      theme={theme}
      screen="members"
      crumbs={[{ label: "ワークスペースの管理" }, { label: "つないだ AI" }]}
      dialog={dialog}
    >
      <WsHead name="ENGINE BASE" initial="E" />
      <div className="k-me-wrap">
        <WsSubWithAi />
        {children}
      </div>
    </Frame>
  );
}

/** つなぎ方（Claude に Kaname の口の URL を足す）。空のときも一覧の下にも出す */
function HowCard() {
  return (
    <SettingCard title="Claude につなぐには" labelledBy="ai-how">
      <SettingRow
        name={<span className="k-v105-url">{MCP_URL}</span>}
        detail="Claude の 設定 › コネクタ › カスタムコネクタを追加 に、この URL を貼る。Kaname のログインと許可の画面が開く"
        actions={
          <RowButton icon={<Copy size={14} />} aria-label="URL を写す">
            写す
          </RowButton>
        }
      />
    </SettingCard>
  );
}

function GrantRow({ g, withMember, onRevoke }: { g: Grant; withMember: boolean; onRevoke: (g: Grant) => void }) {
  return (
    <SettingRow
      icon={withMember ? <Avatar id={g.memberId} name={g.member} size="sm" /> : <Bot size={16} />}
      name={withMember ? `${g.member} ・ ${clientName(g)}` : clientName(g)}
      detail={`${g.ws} ・ ${g.connected} につないだ ・ 最後に使った ${g.lastUsed}`}
      pill={g.working ? <Pill tone="success">仕事中</Pill> : undefined}
      actions={<RowButton onClick={() => onRevoke(g)}>取り消す</RowButton>}
    />
  );
}

export interface MeAiProps {
  theme: Theme;
  state?: "list" | "empty" | "loading" | "error" | "revoke" | "revoked" | "revoke-failed";
}

/** 自分の設定 › つないだ AI（本人の分） */
export function MeAi({ theme, state = "list" }: MeAiProps) {
  const [target, setTarget] = useState<Grant | null>(state === "revoke" ? MY_GRANTS[0]! : null);
  const rows = state === "revoked" ? MY_GRANTS.slice(1) : MY_GRANTS;
  const body = (() => {
    if (state === "loading") return <LoadingBody label="つないだ AI を読み込んでいます…" shape="list" />;
    if (state === "error") return <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => undefined]} />;
    if (state === "empty")
      return (
        <>
          <Empty icon={<Bot size={20} />} title="まだ AI をつないでいません">
            Claude に Kaname をつなぐと、Claude から Kaname
            でできることを、あなたの役割とプランの範囲で使えます（承認と請求・プランは除く）
          </Empty>
          <HowCard />
        </>
      );
    return (
      <>
        {state === "revoke-failed" ? (
          <Callout tone="danger">
            取り消せませんでした。つなぎはまだ生きています。少し待って、もう一度押してください
          </Callout>
        ) : null}
        <SettingCard title="つないだ AI" labelledBy="ai-mine">
          {rows.map((g) => (
            <GrantRow key={g.id} g={g} withMember={false} onRevoke={setTarget} />
          ))}
          <SettingNote>
            Claude がしたことは、あなたの名前で記録に残る。取り消しても、これまでの記録は消えない
          </SettingNote>
        </SettingCard>
        <HowCard />
      </>
    );
  })();
  return (
    <MeShell
      theme={theme}
      dialog={
        <>
          <RevokeDialog target={target} self onClose={() => setTarget(null)} />
          {state === "revoked" ? <Toast title="Claude（claude.ai）のつなぎを取り消しました" /> : null}
        </>
      }
    >
      <section className="k-page k-me-page" aria-labelledby="ai-title">
        <header className="k-page-head">
          <h1 id="ai-title">つないだ AI</h1>
          <p className="k-desc">Kaname を使えるようにした AI。取り消すと、その AI はすぐに Kaname を使えなくなる</p>
        </header>
        {body}
      </section>
    </MeShell>
  );
}

/** 取り消しの確かめ（本人の分・管理者がほかの人の分）【共通の部品の候補：端末を切る RevokeConfirm と同じ形】 */
function RevokeDialog({ target, self, onClose }: { target: Grant | null; self: boolean; onClose: () => void }) {
  if (!target) return null;
  const who = self ? "" : `${target.member} さんの `;
  return (
    <Confirm
      open
      onOpenChange={(o) => !o && onClose()}
      onConfirm={onClose}
      confirmLabel="取り消す"
      title={`${who}${clientName(target)}のつなぎを取り消します`}
      description={
        self
          ? "取り消すと、この AI は Kaname を見る・書くことができなくなります。また使うときは、Claude からつなぎ直します。これまでの記録は残ります"
          : `取り消すと、${target.member} さんのこの AI は Kaname を使えなくなります。${target.member} さんにお知らせで伝えます。これまでの記録は残ります`
      }
      caution={target.working ? ["この AI が今している仕事は、途中で止まります"] : undefined}
    />
  );
}

export interface WsAiProps {
  theme: Theme;
  state?: "list" | "empty" | "revoke" | "filtered" | "no-access";
}

/** ワークスペースの管理 › つないだ AI（管理者が会社の全員の分を見て取り消す） */
export function WsAi({ theme, state = "list" }: WsAiProps) {
  const [target, setTarget] = useState<Grant | null>(state === "revoke" ? ALL_GRANTS[2]! : null);
  if (state === "no-access")
    return (
      <Frame
        theme={theme}
        viewer="suzu"
        screen="members"
        crumbs={[{ label: "ワークスペースの管理" }, { label: "つないだ AI" }]}
      >
        <section className="k-root k-page k-me-page k-inv-page" aria-label="つないだ AI">
          <NoAccess acts={[() => undefined, "/tickets"]} />
        </section>
      </Frame>
    );
  const rows = state === "filtered" ? ALL_GRANTS.filter((g) => g.member.startsWith("佐藤")) : ALL_GRANTS;
  return (
    <WsShell theme={theme} dialog={<RevokeDialog target={target} self={false} onClose={() => setTarget(null)} />}>
      <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="ws-ai-title">
        <header className="k-page-head">
          <h1 id="ws-ai-title">つないだ AI</h1>
          <p className="k-page-sub">メンバーが Kaname を使えるようにした AI。覚えのない物はここで取り消す</p>
        </header>
        {state === "empty" ? (
          <Empty icon={<Bot size={20} />} title="まだ誰も AI をつないでいません">
            メンバーが Claude に Kaname をつなぐと、ここに出ます
          </Empty>
        ) : (
          <>
            <SearchField label="メンバーの名前で探す" defaultValue={state === "filtered" ? "佐藤" : undefined} />
            <SettingCard title={`会社の全員（${rows.length} 件）`} labelledBy="ai-all">
              {rows.length === 0 ? <SettingRow name="合う物がありません" /> : null}
              {rows.map((g) => (
                <GrantRow key={g.id} g={g} withMember onRevoke={setTarget} />
              ))}
              <SettingNote>取り消すと、その人にお知らせで伝える。その人は Claude からつなぎ直せる</SettingNote>
            </SettingCard>
          </>
        )}
      </section>
    </WsShell>
  );
}

/** f10 の描き手の 1 つ（render.tsx が順に聞く）。持っていない id は null */
export function renderV105Ai(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "ai-me-list":
      return <MeAi theme={theme} />;
    case "ai-me-empty":
      return <MeAi theme={theme} state="empty" />;
    case "ai-me-loading":
      return <MeAi theme={theme} state="loading" />;
    case "ai-me-error":
      return <MeAi theme={theme} state="error" />;
    case "ai-me-revoke":
      return <MeAi theme={theme} state="revoke" />;
    case "ai-me-revoked":
      return <MeAi theme={theme} state="revoked" />;
    case "ai-me-revoke-failed":
      return <MeAi theme={theme} state="revoke-failed" />;
    case "ai-ws-list":
      return <WsAi theme={theme} />;
    case "ai-ws-filtered":
      return <WsAi theme={theme} state="filtered" />;
    case "ai-ws-revoke":
      return <WsAi theme={theme} state="revoke" />;
    case "ai-ws-empty":
      return <WsAi theme={theme} state="empty" />;
    case "ai-ws-no-access":
      return <WsAi theme={theme} state="no-access" />;
    default:
      return null;
  }
}
