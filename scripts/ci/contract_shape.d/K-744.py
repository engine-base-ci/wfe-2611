# K-744 差し戻しの次は誰が直すか（returnApproval に next_actor）
#   任意の欄を 1 つ足すだけ（必須の欄・値域の例外・契約に書けない 422 は増えない）なので、足す行は無い（登録先の決まりがチケットごとの住所を求めるので、空の表を置く）。
#   next_actor の値（clone・self）は screen_api.d/K-744.py の VALUE_RANGES で契約に書く
REQUIRED_INPUTS = {}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
