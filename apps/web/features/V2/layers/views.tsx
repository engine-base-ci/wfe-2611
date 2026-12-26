// グループ（メンバーの中）の画面（K-2008）。専用の画面は持たず、メンバーの画面の上に小窓が開く（D-128.47）。
//   メンバーの画面と小窓は、もう在る本物の部品（features/F10/members・前の段の下絵 f10 の gr-*）をそのまま使う。ここは並べるだけ。
import { ErrorState, PAGE_ERROR, PageBody } from "@/components/k";
import { WsHead, WsSub } from "@/features/F10/invite/views";
import { GroupDialog } from "@/features/F10/members/group-dialogs";
import { LayersDialog } from "@/features/F10/members/group-dialogs";
import { ReorderDialog } from "@/features/F10/members/group-dialogs";
import { type GroupFormErrors } from "@/features/F10/members/group-dialogs";
import { type GroupFormValues } from "@/features/F10/members/group-dialogs";
import { type LayerRow } from "@/features/F10/members/group-dialogs";
import { type OrderRow } from "@/features/F10/members/group-dialogs";
import { MembersPage, type GroupData } from "@/features/F10/members/views";

const idle = (): void => undefined;

/** 開いている小窓（無ければメンバーの画面だけ） */
export type LayersDialogState =
  | { kind: "add"; values: GroupFormValues; errors?: GroupFormErrors; newLayer?: string }
  | { kind: "edit"; values: GroupFormValues; memberCount: number }
  | { kind: "order"; rows: readonly OrderRow[] }
  | { kind: "layers"; rows: readonly LayerRow[] };

export interface LayersViewProps {
  company: { name: string; initial: string };
  /** 第 2 ナビの「メンバー」の横の数 */
  memberCount: number;
  groups: readonly GroupData[];
  /** 開いているグループの鍵 */
  open: readonly string[];
  dialog?: LayersDialogState;
}

function LayersDialogView({ d }: { d: LayersDialogState }) {
  switch (d.kind) {
    case "add":
      return (
        <GroupDialog
          mode="add"
          open
          values={d.values}
          {...(d.errors ? { errors: d.errors } : {})}
          {...(d.newLayer !== undefined ? { newLayer: d.newLayer } : {})}
        />
      );
    case "edit":
      return <GroupDialog mode="edit" open values={d.values} memberCount={d.memberCount} />;
    case "order":
      return <ReorderDialog open rows={d.rows} />;
    case "layers":
      return <LayersDialog open rows={d.rows} />;
  }
}

export function LayersView({ company, memberCount, groups, open, dialog }: LayersViewProps) {
  return (
    <>
      <WsHead name={company.name} initial={company.initial} />
      <div className="k-me-wrap">
        <WsSub members={memberCount} active="members" enabled={["members", "rules", "log", "ai", "settings"]} />
        <MembersPage groups={groups} open={open} />
      </div>
      {dialog ? <LayersDialogView d={dialog} /> : null}
    </>
  );
}

/** グループを作る・直す権限が無い人（メンバー・閲覧のみ）が道を直に開いたとき */
export function LayersNoAccessView({ onAsk }: { onAsk?: () => void }) {
  return (
    <PageBody>
      <ErrorState code={PAGE_ERROR.forbidden} heading={1} acts={[onAsk ?? idle, "/tickets"]} />
    </PageBody>
  );
}
