// K-1521 確かめのカード（ui://kaname/card/confirm）の入口：K-1519 の mountCard で #root に描く。
//   束ねは node apps/mcp-ui/build/build.mjs（束ねた HTML は apps/mcp-ui/lib/cards.generated.ts の CARD_HTML.confirm）。
import type { ReactElement } from "react";
import { mountCard } from "../../lib/mount";
import { ConfirmCardView } from "./confirm-card";
import { useConfirmCard } from "./use-confirm-card";

function ConfirmCard(): ReactElement {
  const { view, on, error, mode } = useConfirmCard();
  return <ConfirmCardView view={view} on={on} error={error} mode={mode} />;
}

mountCard(ConfirmCard);
