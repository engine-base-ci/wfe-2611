// ガントの行（K-1678・listTickets の gantt=true）。DB に触らない純粋な関数だけ。
//   入る物（GanttBone）：絞り込みに合う期限のある行と、その親（4 つ上まで・見える物だけ）。hooks.ts の BONES の文が読む。
//     行の位置（k0）を持つのは絞り込みに合う期限のある行だけ。期限の無い親と絞り込みの外の親は、出ている子孫の中で一番先に来る行の位置に並ぶ（tree.ts）。
//   棒の範囲（span）と期間（period）は、今の画面（apps/web/features/F7/gantt/gantt-period.ts の treeOf・gantt-view.tsx の spansOf・K-1592）と同じ答え：
//     期限のある行は 開始（無ければ期限）〜期限。子に合わせて伸ばさない。期限の無い親は、木の上の直の子の範囲を全部合わせた物
//     （期限の無い子はその子の範囲へ下りる・期限のある子はその子の日付だけで、その下の孫は見ない）。
//   日付は YYYY-MM-DD の字のまま比べる（契約の日付は年 4 けた）
import { buildTree, type Bone, type Tree } from "./tree.js";

export interface GanttBone extends Bone {
  /** 開始と期限（YYYY-MM-DD・無ければ null） */
  start: string | null;
  due: string | null;
}
export interface Span {
  start: string;
  end: string;
}
export interface Period {
  from: string;
  to: string;
}
export interface Gantt {
  tree: Tree;
  /** 行の id → 棒の範囲（木の行には必ず在る） */
  spans: ReadonlyMap<string, Span>;
  /** 絞り込みに合う期限のある行の全部の、一番早い日〜一番遅い日（1 件も無ければ null） */
  period: Period | null;
}

const min = (a: string, b: string): string => (a < b ? a : b);
const max = (a: string, b: string): string => (a > b ? a : b);
/** 自分の日付の範囲（期限が無ければ null） */
const ownSpan = (b: GanttBone): Span | null => (b.due === null ? null : { start: b.start ?? b.due, end: b.due });

/** 木の行の範囲。木の行は親が先に並ぶので、後ろから見れば子の範囲が先に決まる */
function spansOf(tree: Tree, bones: ReadonlyMap<string, GanttBone>): Map<string, Span> {
  const spans = new Map<string, Span>();
  for (let i = tree.rows.length - 1; i >= 0; i -= 1) {
    const { id, parentId } = tree.rows[i]!;
    const span = ownSpan(bones.get(id)!) ?? spans.get(id);
    if (!span) continue;
    spans.set(id, span);
    if (parentId === null || bones.get(parentId)!.due !== null) continue;
    const had = spans.get(parentId);
    spans.set(parentId, had ? { start: min(had.start, span.start), end: max(had.end, span.end) } : span);
  }
  return spans;
}

function periodOf(bones: readonly GanttBone[]): Period | null {
  let out: Period | null = null;
  for (const b of bones) {
    const s = b.context ? null : ownSpan(b);
    if (!s) continue;
    const [from, to] = [min(s.start, s.end), max(s.start, s.end)];
    out = out ? { from: min(out.from, from), to: max(out.to, to) } : { from, to };
  }
  return out;
}

export function buildGantt(bones: readonly GanttBone[]): Gantt {
  const all = buildTree(bones, "asc");
  const spans = spansOf(all, new Map(bones.map((b) => [b.id, b])));
  // 輪を切ったせいで期限のある子孫を失った親は、出す範囲が無い：行にも件数にも入れない（輪が無ければ起きない）
  const tree =
    spans.size === all.rows.length
      ? all
      : buildTree(
          bones.filter((b) => spans.has(b.id)),
          "asc",
        );
  return { tree, spans, period: periodOf(bones) };
}
