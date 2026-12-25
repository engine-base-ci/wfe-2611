// 運営の左のメニューに出す項目を、その人のできること（外枠の口 getOpsShell の operator.caps）から決める（K-1563・D-192.1）。
//   ワークスペース（home）は運営の人なら誰でも。ほかは OPS_NAV_CAP の字と完全に同じ字を caps に持つ項目だけ。
//   並びは OPS_NAV の順（home・support・notices・billing・skills・team）。部品（lucide・next/link を読む .tsx）は型だけを読む（Playwright の組から読むため）
import type { OpsNavItem } from "@/components/k/ops-shell";

export type OpsNavKey = OpsNavItem["key"];

/** 項目 → その画面を開けるできること（各画面が最初に読む口の言葉と同じ・05_flow/screen_api.py） */
export const OPS_NAV_CAP: Readonly<Record<Exclude<OpsNavKey, "home">, string>> = Object.freeze({
  support: "inquiry",
  notices: "notice",
  billing: "money",
  skills: "distribute",
  team: "ops_people",
});

/** OPS_NAV の順（home は先頭でいつも出す） */
const ORDER: readonly Exclude<OpsNavKey, "home">[] = ["support", "notices", "billing", "skills", "team"];

/** できること → 出す key の並び。caps が分からない（null・undefined）なら home だけ。渡した並びは書き換えず、呼ぶたびに新しい並びを返す */
export function opsNavShow(caps: readonly string[] | null | undefined): OpsNavKey[] {
  const have = new Set(caps ?? []);
  return ["home", ...ORDER.filter((k) => have.has(OPS_NAV_CAP[k]))];
}

/** 上の帯の探す欄の行き先（K-1915）：ワークスペースの一覧を字で絞る。空なら絞りを外す */
export const opsSearchHref = (q: string): string => (q === "" ? "/ops" : `/ops?q=${encodeURIComponent(q)}`);

/** 上の帯の鈴の行き先（K-1915）：問い合わせを見られる人だけ、問い合わせの一覧。見られない・分からないなら無い（押せない形） */
export const opsBellHref = (show: readonly OpsNavKey[] | undefined): string | undefined =>
  show?.includes("support") ? "/ops/support" : undefined;
