// v1.0.5 で f10 に足した下絵：つないだ AI の一覧と取り消し（T15）の見本の値（前の v105-connect-ai の data.ts から移した）。
//   口はまだ無い（T5 OAuth を出す側）。値は下絵のための見本で、本番は口の答えを使う

/** つないだ AI の 1 件（T5 が出した許しの 1 つ） */
export interface Grant {
  id: string;
  memberId: string;
  member: string;
  /** AI の名前（つなぐときに AI が名乗った名前） */
  client: string;
  /** 戻り先の出どころ（偽物を見分ける手がかり） */
  host: string;
  ws: string;
  connected: string;
  lastUsed: string;
  /** 今 Claude が仕事をしている（取り消すと止まる） */
  working?: boolean;
}
export const MY_GRANTS: readonly Grant[] = [
  {
    id: "g1",
    memberId: "taka",
    member: "高本 聖斗",
    client: "Claude",
    host: "claude.ai",
    ws: "ENGINE BASE",
    connected: "12/06",
    lastUsed: "2 時間前",
    working: true,
  },
  {
    id: "g2",
    memberId: "taka",
    member: "高本 聖斗",
    client: "Claude Desktop",
    host: "claude.ai",
    ws: "ENGINE BASE",
    connected: "11/30",
    lastUsed: "11/30",
  },
];
export const ALL_GRANTS: readonly Grant[] = [
  ...MY_GRANTS,
  {
    id: "g3",
    memberId: "sato",
    member: "佐藤 花子",
    client: "Claude",
    host: "claude.ai",
    ws: "ENGINE BASE",
    connected: "12/02",
    lastUsed: "昨日",
  },
  {
    id: "g4",
    memberId: "suzuki",
    member: "鈴木 一郎",
    client: "Claude",
    host: "claude.ai",
    ws: "ENGINE BASE",
    connected: "12/01",
    lastUsed: "まだ使っていない",
  },
  {
    id: "g5",
    memberId: "tanaka",
    member: "田中 美咲",
    client: "Claude Desktop",
    host: "claude.ai",
    ws: "ENGINE BASE",
    connected: "11/28",
    lastUsed: "11/29",
  },
];

/** Claude に足す Kaname の口の URL（T7 の /mcp・本番はワークスペースの出どころ） */
export const MCP_URL = "https://app.kaname.example/mcp";
