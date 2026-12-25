// 探す口（K-1614・D-193.3・D-193.4）が検索語のベクトルを受け取る境界（Port）。
//   本物は本人の PC の Bridge の「埋め込み専用の取り口」（K-1613 が後ろをつなぐ）。Bridge が要る文の頭（Ruri v3 の検索語の頭など）を付けるのは後ろの側。
//   ここが渡すのは、送られた字（前後の空白を取っただけ）・会社・人・止める印。受け取るのは「どのモデルで作ったか」と数の並びか、作れない時の null。
//   作れない時（PC がつながっていない・モデルが無い・壊れている・待ちの長さで返らない・落ちた）は null：探す口は言葉の一致だけで答える（エラーにしない）。
//   ログに出すのは場所と訳の名前だけ（探す言葉・落ちた文を出さない）

/** 検索語のベクトルを待つ長さ（ミリ秒）。これで返らなければ言葉の一致だけで答える（持ち主の決め 2026-12-24：1.5〜2 秒） */
export const EMBED_WAIT_MS = 1_800;

export interface EmbedRequest {
  /** 送られた探す言葉（前後の空白を取っただけ・全角半角と大文字小文字はそろえない） */
  text: string;
  tenantId: string;
  /** 探した人（members.id）。その人の PC の Bridge に作らせる */
  memberId: string;
  /** 待ちの長さを過ぎたら立つ。後ろはこれを見て作るのをやめる */
  signal: AbortSignal;
}
export interface QueryEmbedding {
  /** 作ったモデル（embedding_models.key） */
  model: string;
  vector: readonly number[];
}
/** 境界：検索語のベクトルを作る。作れない時は null（投げてもよいが、探す口は null と同じに扱う） */
export type EmbedQuery = (req: EmbedRequest) => Promise<QueryEmbedding | null>;

const PLACE = "[search] 検索語のベクトルを受け取れなかった";
const TIMED_OUT = Symbol("timed out");

/** 境界を待ちの長さつきで呼ぶ。境界が無い・null・時間切れ・落ちた、はどれも null（投げない） */
export async function embedWithin(
  embed: EmbedQuery | undefined,
  req: Omit<EmbedRequest, "signal">,
  waitMs: number,
): Promise<QueryEmbedding | null> {
  if (!embed) return null;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), waitMs);
  });
  try {
    // 同期で投げる境界も同じ道で受ける（Promise の中で呼ぶ）
    const asked = Promise.resolve().then(() => embed({ ...req, signal: stop.signal }));
    const got = await Promise.race([asked, timeout]);
    if (got !== TIMED_OUT) return got;
    // 遅れて落ちた境界の例外を未処理にしない（答えはもう使わない）
    asked.catch(() => undefined);
    stop.abort();
    console.warn(PLACE, "時間切れ");
    return null;
  } catch {
    console.error(PLACE, "境界が落ちた");
    return null;
  } finally {
    clearTimeout(timer);
  }
}
