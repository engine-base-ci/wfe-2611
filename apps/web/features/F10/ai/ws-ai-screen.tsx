"use client";
// ワークスペースの管理 › つないだ AI（K-1524・画面 members・道 /workspace/ai・D-191.8・P37）。管理者が会社の全員のつなぎを見て取り消す。
//   管理者（R1）でなければ口を呼ばずに「この画面を見る権限がありません」（会社の帯も第 2 ナビも出さない）。口が 403 でも同じ。
//   名前で探す字は URL の ?q=（history.replaceState で置き換え・口は呼び直さない）。読み込み中と読めない時は本人の画面と同じ部品（P34）
import { WS_CRUMB } from "@/components/k/crumb-parents";
import { Bot } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Empty, ErrorState, LoadingBody, NoAccess, PAGE_ERROR, SearchField, type Crumb } from "@/components/k";
import { SettingCard, SettingNote, SettingRow } from "@/components/k/setting-parts";
import { useMyRoles } from "@/lib/auth/role";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { WsSub } from "@/features/F10/invite/views";
import { AdminHead } from "@/features/F10/ws/admin-head";
import { GrantRow, useRevokeFlow } from "./ai-parts";
import { filterByName, rowOf } from "./ai-shape";
import { revokeConnection, useAiConnections } from "./use-ai-connections";

const ADMIN_ROLE = "R1";
const SCREEN = "members";
const CRUMBS: Crumb[] = [WS_CRUMB, { label: "つないだ AI" }];
const SUB_ITEMS = { members: { href: "/members" } };
const LOADING = "つないだ AI を読み込んでいます…";
const NOTE = "取り消すと、その人にお知らせで伝える。その人は Claude からつなぎ直せる";
const CAPPED = "多いので、最後に使った新しい順に 500 件まで出しています";
const noop = () => undefined;

function Denied() {
  return (
    <ShellFrame screen={SCREEN} crumbs={CRUMBS}>
      <section className="k-root k-page k-me-page k-inv-page" aria-label="つないだ AI">
        <NoAccess acts={[noop, "/tickets"]} />
      </section>
    </ShellFrame>
  );
}

function Assembled({ children, dialog }: { children: ReactNode; dialog?: ReactNode }) {
  return (
    <ShellFrame screen={SCREEN} crumbs={CRUMBS}>
      <AdminHead />
      <div className="k-me-wrap">
        <WsSub active="ai" items={SUB_ITEMS} />
        <section className="k-root k-page k-me-page k-inv-page" aria-labelledby="ws-ai-title">
          <header className="k-page-head">
            <h1 id="ws-ai-title">つないだ AI</h1>
            <p className="k-page-sub">メンバーが Kaname を使えるようにした AI。覚えのない物はここで取り消す</p>
          </header>
          {children}
        </section>
      </div>
      {dialog}
    </ShellFrame>
  );
}

export function WsAiScreen() {
  const { roles } = useMyRoles();
  const admin = roles?.includes(ADMIN_ROLE) ?? false;
  const { load, reload } = useAiConnections("all", admin);
  const flow = useRevokeFlow("all", revokeConnection, reload);
  const params = useSearchParams();
  const path = usePathname();
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [now] = useState(() => new Date());
  if (roles !== undefined && !admin) return <Denied />;
  if (load.state === "error" && load.forbidden) return <Denied />;
  if (roles === undefined || load.state === "loading")
    return (
      <Assembled>
        <LoadingBody label={LOADING} shape="list" />
      </Assembled>
    );
  if (load.state === "error")
    return (
      <Assembled>
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => void reload()]} />
      </Assembled>
    );
  const all = load.list.connections.map((c) => rowOf(c, now));
  if (all.length === 0)
    return (
      <Assembled dialog={flow.dialog}>
        {flow.failedBox}
        <Empty icon={<Bot size={20} />} title="まだ誰も AI をつないでいません">
          メンバーが Claude に Kaname をつなぐと、ここに出ます
        </Empty>
      </Assembled>
    );
  const rows = filterByName(all, q);
  const search = (text: string) => {
    setQ(text);
    const p = new URLSearchParams(params.toString());
    if (text === "") p.delete("q");
    else p.set("q", text);
    const s = p.toString();
    // 頁を読み直さずに置き換える（口は呼び直さない）
    window.history.replaceState(null, "", `${path}${s === "" ? "" : `?${s}`}`);
  };
  return (
    <Assembled dialog={flow.dialog}>
      <SearchField label="メンバーの名前で探す" value={q} onChange={(e) => search(e.target.value)} />
      {load.list.capped ? <p className="k-inv-sub">{CAPPED}</p> : null}
      {flow.failedBox}
      <SettingCard title={`会社の全員（${rows.length} 件）`} labelledBy="ai-all">
        {rows.length === 0 ? <SettingRow name="合う物がありません" /> : null}
        {rows.map((r) => (
          <GrantRow key={r.id} row={r} onRevoke={flow.ask} />
        ))}
        <SettingNote>{NOTE}</SettingNote>
      </SettingCard>
    </Assembled>
  );
}
