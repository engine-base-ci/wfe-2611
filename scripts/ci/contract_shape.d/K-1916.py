# K-1916・K-1917・K-1918 一覧から招待を受ける・新しいワークスペースを作る・グループのお気に入りの口の契約の形の表に足す分（K-325 の断片）
#   体を受けるのは 3 つ：acceptMyInvitation・setScopeFavorite は空の形（strict）、createMyWorkspace は名前だけ（必須）
REQUIRED_INPUTS = {"createMyWorkspace": {"name"}}
NO_REQUIRED_INPUTS = {
    "acceptMyInvitation": "体は空の形（K-1916）。受ける招待は道の id、本人と今の端末はログインの印から決める。{} で 200。知らない欄は 422（契約の strict）",
    "setScopeFavorite": "体は空の形（K-1918）。グループは道の id、印を付ける人はログインの本人。{} で 200。知らない欄は 422（契約の strict）",
}
PATH_PATTERNS = {}
VALUE_RANGES = {"createMyWorkspace": {"name": {"pattern": "\\S", "maxLength": 120}}}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
