# K-913 ゲストの「初めて」の印はホームを開いたときだけ（代表の決め answer=b187f0c59dec・PM の決め：口に印を付けるかの入力を足す）
#   getPortalHome（K-906）に問い合わせ visit を 1 つ足す。ホーム以外の画面の外枠は visit=elsewhere で読み、初めての記録（portal.first_visit）を書かない。
#   visit なし（ホームの読み）は K-906 のまま。値は elsewhere だけ（ほかは入口の 422・欄 visit）
QUERIES = {
    "getPortalHome": ["visit"],
}
QUERY_RANGES = {
    "getPortalHome": {"visit": {"enum": ["elsewhere"]}},
}
