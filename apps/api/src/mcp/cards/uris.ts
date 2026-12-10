// MCP のカード（D-191.10・K-1516）：5 枚の名前と ui:// の住所。中身（HTML）はカードの葉（K-1519〜K-1523）が作り、
// K-1519 の作り手が CARD_HTML（@kaname/mcp-ui/cards）に束ねる。住所は字で書かず CARD_URIS を使う。
export const CARD_NAMES = ["list", "ticket", "confirm", "run", "log"] as const;
export type CardName = (typeof CARD_NAMES)[number];

export const CARD_URIS: Readonly<Record<CardName, string>> = {
  list: "ui://kaname/card/list",
  ticket: "ui://kaname/card/ticket",
  confirm: "ui://kaname/card/confirm",
  run: "ui://kaname/card/run",
  log: "ui://kaname/card/log",
};

export const CARD_TITLES: Readonly<Record<CardName, string>> = {
  list: "チケットの一覧",
  ticket: "チケット 1 本",
  confirm: "確かめ",
  run: "実行の進み",
  log: "記録",
};

/** MCP Apps のカードの資源の型 */
export const CARD_MIME = "text/html;profile=mcp-app";

export const CARD_FILES: Readonly<Record<CardName, string>> = {
  list: "list.html",
  ticket: "ticket.html",
  confirm: "confirm.html",
  run: "run.html",
  log: "log.html",
};

export const isCardName = (x: unknown): x is CardName =>
  typeof x === "string" && (CARD_NAMES as readonly string[]).includes(x);

/** ui:// の住所 → カードの名前（知らない住所は null） */
export function cardOfUri(uri: string): CardName | null {
  return CARD_NAMES.find((n) => CARD_URIS[n] === uri) ?? null;
}
