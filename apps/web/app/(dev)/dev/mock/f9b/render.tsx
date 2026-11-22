"use client";
// 段 10b のモックの描き手（その 1）：外枠・会話の 5 状態・作る面の 2 状態。本番と同じ部品（components/k・features/F9b/organize・features/F4/create-ticket）に
//   決めた値を渡して並べる。口は呼ばない。字は全部仮。
import type { ReactNode } from "react";
import { Button, Shell, Toaster, type Crumb } from "@/components/k";
import { CreateFace } from "@/features/F9b/organize/create-face";
import { DRAFT_POINTS, DRAFT_TITLE, FOUND, FOUND_GONE, FROM_NO, FROM_TITLE, ME } from "@/features/F9b/organize/sample";
import { ChatInput, ChatPage, DraftCard, FoundList, Message, PcNotice } from "@/features/F9b/organize/views";
import { FromBand } from "@/features/F9b/organize/views-2";
import type { Theme } from "@/lib/theme";
import type { ProductState } from "./types";

const noop = () => undefined;

export interface FrameProps {
  theme: Theme;
  ps: ProductState;
  /** flow の screen id（外枠の「いまの場所」） */
  screen: string;
  crumbs: Crumb[];
  children: ReactNode;
  /** 外枠の外に出す小窓・知らせ */
  extra?: ReactNode;
  /** 探す欄を使える形で出す */
  search?: boolean;
}

/** 外枠（役 R1・会社 ENGINE BASE・本人 高本 聖斗）。PC をつないでいない時点（PS0）は bridgeConnected を false にする */
export function Frame({ theme, ps, screen, crumbs, children, extra, search }: FrameProps) {
  return (
    <Toaster>
      <Shell
        role="R1"
        screen={screen}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: ME, initial: "高" }}
        bridgeConnected={ps !== "PS0"}
        theme={theme}
        {...(search ? { onSearch: noop } : {})}
      >
        {children}
      </Shell>
      {extra}
    </Toaster>
  );
}

const CHAT_CRUMBS: Crumb[] = [{ label: "分身", href: "/clone" }, { label: "話す" }];
const ASK = "来月も、セイコー株式会社 の請求書のチケットを切りたいです。前のを探してください。";

function Chat({
  theme,
  ps,
  children,
  disabled,
}: {
  theme: Theme;
  ps: ProductState;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <Frame theme={theme} ps={ps} screen="clone-chat" crumbs={CHAT_CRUMBS}>
      <ChatPage>{children}</ChatPage>
      {disabled ? <PcNotice /> : null}
      <ChatInput {...(disabled ? { disabled: true } : {})} />
    </Frame>
  );
}

/** 会話（clone-chat）の状態 */
export function renderChat(id: string, theme: Theme): ReactNode {
  switch (id) {
    case "cv-found":
      return (
        <Chat theme={theme} ps="PS2">
          <Message me text={ASK} />
          <Message text="前に似たチケットが 3 件ありました。">
            <FoundList items={FOUND} />
          </Message>
        </Chat>
      );
    case "cv-draft":
      return (
        <Chat theme={theme} ps="PS2">
          <Message me text={`${FROM_NO} を元に、11 月分のチケットを作ってください。`} />
          <Message text={`${FROM_NO} を元に、11 月分の案を作りました。元から変えた所に印を付けています。`}>
            <DraftCard title={DRAFT_TITLE} points={DRAFT_POINTS} from={{ number: FROM_NO, title: FROM_TITLE }} />
          </Message>
        </Chat>
      );
    case "cv-none":
      return (
        <Chat theme={theme} ps="PS2">
          <Message me text="年末の棚卸しのチケットを切りたいです。前のを探してください。" />
          <Message text="似たチケットは見つかりませんでした。">
            <p className="k-f9b-note">「年末」「棚卸し」で、見られるチケットを探しました。</p>
            <div className="k-f9b-acts">
              <Button variant="outlined" size="sm">
                新しく書く
              </Button>
            </div>
          </Message>
        </Chat>
      );
    case "cv-gone":
      return (
        <Chat theme={theme} ps="PS2">
          <Message me text={ASK} />
          <Message text={`前に似たチケットが 3 件ありました。${FROM_NO} は消されたか、見られなくなっています。`}>
            <FoundList items={FOUND_GONE} />
          </Message>
        </Chat>
      );
    default:
      // cv-pc：PC をつないでいない時点（PS0）。探せないので、案内と打てない入力欄
      return (
        <Chat theme={theme} ps="PS0" disabled>
          <Message text="PC がつながっていないので、前のチケットはまだ探せません。" />
        </Chat>
      );
  }
}

const CREATE_CRUMBS: Crumb[] = [{ label: "チケット", href: "/tickets" }, { label: "作る" }];

/** 作る面（tickets・?new=1）の状態：元にしたチケットの帯つき／繰り返しの気づきから切った */
export function renderCreate(id: string, theme: Theme): ReactNode {
  const band =
    id === "cr-from" ? (
      <FromBand title={`${FROM_NO}『${FROM_TITLE}』を元にした下書きです`} openLabel="元のチケットを開く" />
    ) : (
      <FromBand title="繰り返しの気づき『毎月月末の請求書』から作った下書きです" />
    );
  return (
    <Frame theme={theme} ps="PS2" screen="tickets" crumbs={CREATE_CRUMBS}>
      <CreateFace band={band} />
    </Frame>
  );
}
