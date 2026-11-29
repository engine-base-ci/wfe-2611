# Kaname ロゴ一式（積み石）

決めた日：2026-11-29（代表の決め）。大小の丸い石が少し傾きながら支え合い、いちばん上にミントの石。

- 全部を 1 枚で見る：`kaname-logo-kit.html`（画像を埋め込み済み。このファイル 1 つで見られる）
- 色：紺 `#22345C`（デザインの正本 DESIGN-kaname.md の primary）・ミント `#3CC8A8`（正本にまだ無い。足す）
- 一言（アイキャッチ）：「会社の要を、ひとつに」（代表の決め）

| 使う所 | ファイル |
|---|---|
| ようこそ（開くと石が転がってきて積み上がる・約 5.5 秒・1 回） | `welcome-animation.svg` |
| ローディング（順に灯る・1.4 秒で 1 巡・繰り返し） | `loading.svg` |
| アイコンだけ | `symbol.svg`・`symbol-reverse.svg`（紺の地）・`symbol-mono-black.svg`・`symbol-mono-white.svg` |
| アプリのアイコン | `app-icon.svg`（紺）・`app-icon-light.svg`（明るい） |
| ファビコン | `favicon.svg`（小さいと潰れないよう少し太らせた版） |
| Kaname 入り | `lockup-horizontal.svg`・`lockup-horizontal-reverse.svg`・`lockup-vertical.svg` |
| アイキャッチ（SNS の共有画像 1200×630） | `eyecatch-1200x630.svg` |

## 作り直し方
- 一式は `../gen_kit.py` で作る（`kit/` の中で `python3 ../gen_kit.py`）。ようこその転がりは `../roll.py`（楕円が滑らずに転がる運動の式を解いて作る）
- ローディングの作り手は `../gen_loading.py`（案 1〜4 を作る。決めたのは案 1＝loading.svg）

## まだ残っていること
- 「Kaname」の字は仮に Inter。書体を決めて字を線に起こす（今は書体の無い環境で別の字になる）
- ミントの色を正本（DESIGN-kaname.md）に足す
- アプリ（ファビコン・ようこそ・読み込み）に入れるのはチケットにして進める。まだ版（git）にも入れていない
