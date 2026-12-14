# Kaname ロゴ一式（積み石）

決めた日：2026-11-29（代表の決め）。大小の丸い石が少し傾きながら支え合い、いちばん上にミントの石。

- 全部を 1 枚で見る：`kaname-logo-kit.html`（画像を埋め込み済み。このファイル 1 つで見られる）
- 色：紺 `#22345C`（デザインの正本 DESIGN-kaname.md の primary）・ミント `#3CC8A8`（正本の brand-mint）
- 字：「Kaname」は Noto Sans JP 600、一言は 400 を線（path）に起こした形（書体の無い環境でも同じ形）
- 一言（アイキャッチ）：「会社の要を、ひとつに」（代表の決め）

| 使う所 | ファイル |
|---|---|
| ようこそ（石が転がってきて積み上がり、名前が出て止まる・1 巡 7.6 秒を繰り返す） | `welcome-animation.svg` |
| ローディング（順に灯る・1.4 秒で 1 巡・繰り返し） | `loading.svg` |
| アイコンだけ | `symbol.svg`・`symbol-reverse.svg`（紺の地）・`symbol-mono-black.svg`・`symbol-mono-white.svg` |
| アプリのアイコン | `app-icon.svg`（紺）・`app-icon-square.svg`（角の無い紺・iOS のホーム画面用）・`app-icon-light.svg`（明るい） |
| ファビコン | `favicon.svg`（ロゴ（symbol.svg）と同じ石の形を正方形の枠に置いた版） |
| Kaname 入り | `lockup-horizontal.svg`・`lockup-horizontal-reverse.svg`・`lockup-vertical.svg` |
| アイキャッチ（SNS の共有画像 1200×630） | `eyecatch-1200x630.svg` |

## 作り直し方
- 一式は `04_design/logo/gen_kit.py` 1 つで作る（どこから流しても同じ：`python3 04_design/logo/gen_kit.py`）。kit の SVG 13 枚・見本の頁 2 枚（`index.html` と画像を埋め込んだ `kaname-logo-kit.html`）・画面が読む形 `apps/web/components/k/brand-shapes.generated.ts`・ようこその動き `apps/web/styles/brand-welcome.generated.css` を同じ入力から書く。手で直さない
- 字は pnpm で入った `@fontsource-variable/noto-sans-jp` 5.3.1 の woff2 から起こす（ネットは読まない）。先に `pnpm install` と `pip install -r scripts/ci/requirements-ci.txt`（fonttools・brotli）が要る。書体の置き場は環境変数 `KANAME_LOGO_FONT_DIR` で替えられる
- ようこその転がりは `roll.py`（楕円が滑らずに転がる運動の式を解いて作る）。読み込み中は `gen_loading.py` の案 1（直に流すと案 1〜4 を比べる頁を書く）。石の形はどれも `gen_kit.py` の STONES
- SVG の中の CSS の名前は、読み込み中が `kl-`・ようこそが `kw-` で始まる（同じ頁に置いても動きが混ざらない）
- 作り手と出来上がりが同じかは `scripts/ci/k1335_logo_kit_test.py` が CI で見る

## 済んだこと（K-1335）
- 「Kaname」の字と共有画像の一言を線に起こした（Noto Sans JP・answer=71c4aa5064c5）
- ミントの色を正本（DESIGN-kaname.md の brand-mint）に足し、ロゴ・読み込み中・ようこそを部品として正本に書いた
- 一式を版（git）に入れた

## アプリに入れるのは
- K-1336（ロゴ）・K-1337（読み込み中）・K-1338（ようこそ）・K-1339（ファビコン・アプリのアイコン・共有画像）
