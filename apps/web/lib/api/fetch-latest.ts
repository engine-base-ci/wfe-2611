// K-1542 読み直しの部品：いつも新しく読み、走っている古い読み込みの答えを捨てる。
//   qc.fetchQuery（staleTime 0）は同じ鍵の読み込みが走っていると、その約束に乗って古い答えを返す（query-core の Query.fetch）。
//   ここでは走っている読み込みを黙って取り消してから読み、取り消された前の呼び手も新しい読み込みに乗り直す。
import { isCancelledError, type FetchQueryOptions, type QueryClient, type QueryKey } from "@tanstack/react-query";

export async function fetchLatest<TData, TKey extends QueryKey = QueryKey>(
  qc: QueryClient,
  options: Omit<FetchQueryOptions<TData, Error, TData, TKey>, "staleTime">,
): Promise<TData> {
  const opts = { retry: false as const, ...options, staleTime: 0 };
  // 走っている古い読み込みを黙って取り消す（silent：前の呼び手は CancelledError で起き、下の繰り返しで新しい読み込みに乗る。revert：器は前の値に戻す）
  await qc.cancelQueries({ queryKey: options.queryKey, exact: true }, { silent: true, revert: true });
  for (;;) {
    try {
      return await qc.fetchQuery(opts);
    } catch (e) {
      // 後から来た読み直しに取り消された：その新しい読み込みに乗り直す。器から鍵が消えた（入り直しで client.clear）なら投げる
      if (!isCancelledError(e) || !qc.getQueryCache().find({ queryKey: options.queryKey, exact: true })) throw e;
    }
  }
}
