"use client";
// ワークスペースの管理の会社の帯（K-1405）。会社名は外枠と同じ「自分の情報」の答え（鍵 ["me"]）から use-company-name.ts が読む（二重に読まない）。
//   会社名がまだ無ければ WsHead が棒にする。known=false（役が分からない・管理者と決まっていない）なら「あなたは管理者」を付けない（K-1404）
//   印の字はどのタブも「株式会社」などを除いた頭の 1 字（K-1690：前は設定だけがこの決まりで、ほかのタブは「株」だった）
import { WsHead } from "@/features/F10/invite/views";
import { initialOf } from "./settings-shape";
import { useCompanyName } from "./use-company-name";

export function AdminHead({ known = true, company: given }: { known?: boolean; company?: string }) {
  const mine = useCompanyName();
  const company = given ?? mine;
  return <WsHead name={company} initial={initialOf(company)} known={known} />;
}
