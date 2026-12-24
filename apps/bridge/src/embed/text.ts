// 埋め込みを作る前の文の整え方（K-1613）。Ruri v3 は文の頭に役割の言葉を付けて作る（検索語と文書で頭が違う）。
//   長い文は決まった字数ごとに切り、切れ端ごとに 1 つのベクトルを作る（1 つのチケットの切れ端の数は Kaname の口の上限 64 個の内）
/** 検索語の頭（Ruri v3 のモデルの説明のとおり・半角のコロンと空白） */
export const QUERY_PREFIX = "検索クエリ: ";
/** 文書の頭 */
export const DOC_PREFIX = "検索文書: ";
/** 1 つの切れ端の字数 */
export const CHUNK_CHARS = 1000;
/** 1 つの文から作る切れ端の数の上限（これより後ろは作らない） */
export const CHUNKS_MAX = 16;

export const forQuery = (text: string): string => `${QUERY_PREFIX}${text}`;
export const forDocument = (text: string): string => `${DOC_PREFIX}${text}`;

/** 文を size 字ごとに切る（2 つ組の字を割らないように、字の単位で数える）。最大 max 個。空でも 1 つ返す */
export function chunks(text: string, size: number = CHUNK_CHARS, max: number = CHUNKS_MAX): string[] {
  const step = Math.max(1, Math.floor(size));
  const cap = Math.max(1, Math.floor(max));
  const chars = Array.from(text);
  if (chars.length <= step) return [text];
  const count = Math.min(cap, Math.ceil(chars.length / step));
  return Array.from({ length: count }, (_, i) => chars.slice(i * step, (i + 1) * step).join(""));
}
