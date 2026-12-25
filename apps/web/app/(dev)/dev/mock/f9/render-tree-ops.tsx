"use client";
// 段 10 の下絵：木の操作と「…」メニューの 5 状態（K-684・下絵 v2 に無かった物を足した・字は仮）と、
//   ページを足した直後の 1 状態（K-1599・kn-added：親のフォルダが開き、木に新しいページが「下書き」の印で出る）。
//   外枠付きの描き方は render-knowledge.tsx の物を使う。本文は段 5 の DocView（K-670 の INVOICE_DOC）
import type { ReactNode } from "react";
import type { Doc } from "@kaname/contracts";
import { AddDialog, DeleteDialog, MoveDialog, VersionsDialog } from "@/features/F9/knowledge/tree-ops";
import { DocView } from "@/features/F4/doc/editor";
import { PageEdit, PageView } from "@/features/F9/knowledge/page-views";
import { EXPENSE, INVOICE, INVOICE_DOC, PLACE, treeFor } from "@/features/F9/knowledge/samples";
import type { TreeData, TreeNode } from "@/features/F9/knowledge/types";
import type { Theme } from "@/lib/theme";
import { KnowledgeFrame } from "./frame";
import { ADMIN_TAKA, expense } from "./render-knowledge";

const FOLDERS = [
  { value: "root", label: "（会社の棚の直下）" },
  { value: "f-keiri", label: "経理" },
  { value: "f-cs", label: "お客さま対応" },
];

function invoice(theme: Theme, o: { moreOpen?: boolean; dialog?: ReactNode }): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="taka"
      path={["会社", "経理", INVOICE.title]}
      tree={{ data: treeFor("taka"), current: "p-invoice", admin: ADMIN_TAKA }}
      dialog={o.dialog}
    >
      <PageView
        place={PLACE.invoice}
        title={INVOICE.title}
        desc={INVOICE.desc}
        acts={["must-on", "edit"]}
        must
        moreOpen={Boolean(o.moreOpen)}
        foot={INVOICE.foot}
        doc={INVOICE_DOC}
      />
    </KnowledgeFrame>
  );
}

// K-1599：足したばかりのページ（会社 › 経理 の中・まだ書き終えていない＝「下書き」の印・本文は空）
const NEW_PAGE = { id: "p-new", title: "お詫びのメールの決まり" } as const;
const NEW_DOC: Doc = { type: "doc", content: [] };
/** 見本の木の「経理」を開き、その中に足したばかりのページを「下書き」の印で足す（見本の木は書き替えない） */
function withNewPage(data: TreeData): TreeData {
  const add = (n: TreeNode): TreeNode =>
    n.kind === "folder" && n.id === "f-keiri"
      ? { ...n, open: true, children: [...n.children, { kind: "page", ...NEW_PAGE, mark: "draft" }] }
      : n;
  return { ...data, companyNodes: data.companyNodes.map(add) };
}

function added(theme: Theme): ReactNode {
  return (
    <KnowledgeFrame
      theme={theme}
      viewer="taka"
      path={["会社", "経理", NEW_PAGE.title]}
      tree={{ data: withNewPage(treeFor("taka")), current: NEW_PAGE.id, admin: ADMIN_TAKA }}
    >
      <PageEdit
        place={PLACE.invoice}
        title={NEW_PAGE.title}
        desc=""
        saved="自動で保存しました（10:42）"
        doc={NEW_DOC}
      />
    </KnowledgeFrame>
  );
}

/** K-684 が描く 5 つの状態と、K-1599 が描く 1 つの状態。持っていない id は null */
export function renderTreeOps(id: string, theme: Theme): ReactNode | null {
  switch (id) {
    case "kn-added":
      return added(theme);
    case "kn-more":
      return invoice(theme, { moreOpen: true });
    case "kn-add":
      return invoice(theme, {
        dialog: <AddDialog shelf="会社" kind="page" name="" folders={FOLDERS} folder="f-keiri" />,
      });
    case "kn-move":
      return invoice(theme, {
        dialog: <MoveDialog target={`会社 › 経理 › ${INVOICE.title}`} folders={FOLDERS} folder="f-cs" />,
      });
    case "kn-delete":
      return expense(theme, {
        must: false,
        dialog: <DeleteDialog target={`会社 › 経理 › ${EXPENSE.title}`} />,
      });
    case "kn-versions":
      return invoice(theme, {
        dialog: (
          <VersionsDialog
            target={`会社 › 経理 › ${INVOICE.title}`}
            versions={[
              { version: 4, at: "11/18", by: "高本 聖斗" },
              { version: 3, at: "11/02", by: "佐藤 花子" },
              { version: 2, at: "10/20", by: "高本 聖斗" },
              { version: 1, at: "10/05", by: "高本 聖斗" },
            ]}
            selected={3}
          >
            <DocView doc={INVOICE_DOC} />
          </VersionsDialog>
        ),
      });
    default:
      return null;
  }
}
