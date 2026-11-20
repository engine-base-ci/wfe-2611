# K-488 チケットを消す口（deleteTicket）
#   体を受けない DELETE なので、6 つの表に足す行は無い（登録先の決まりがチケットごとの住所を求めるので、空の表を置く）
#   問い合わせ（children・parent_id・reason）の値域は contract_shape ではなく、05_flow/screen_api.d/K-488.py の QUERY_RANGES に書く（K-468 の仕組み）
REQUIRED_INPUTS = {}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
