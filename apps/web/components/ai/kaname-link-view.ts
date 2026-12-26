// AI の答えの中の Kaname へのリンク（kaname://<種類>/<id>）を、どの形で出すか（K-1912・2026-12-26 決める人）。
//   行き先の画面がもうある → 押せるリンク（段落に 1 つだけならカード）。
//   まだ無い（v2 で作る画面） → 押せない普通の文字。カードも「準備中」の字も出さない
import { isBuilt } from "@/lib/built-routes";

export type KanameLinkView = "link" | "text";

export function kanameLinkView(to: string, built: (route: string) => boolean = isBuilt): KanameLinkView {
  return built(to) ? "link" : "text";
}
