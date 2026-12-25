#!/usr/bin/env python3
"""正本（DESIGN-*.md）から CSS のトークンを機械生成する。
画面側に生の色・生の寸法を書かせないための唯一の出どころ（規約 design-system.md）。

  python3 04_design/gen_tokens.py [正本] [出力]           … Bridge 用（apps/bridge/src/renderer/tokens.css）
  python3 04_design/gen_tokens.py --web [正本] [出力]     … 新しい画面用（apps/web/styles/k-tokens.css・K-24）
  python3 04_design/gen_tokens.py --web --check           … 生成物が正本どおりか（CI）

--web は、選べる色 16（正本の palette:・K-1620）から packages/contracts/src/colors.ts（COLOR_KEYS・名前・前の鍵の読み替え）も出す。
  色の鍵の一覧はここが出す 1 つだけ（口・MCP・DB の鍵の表・設定の色の選びは同じ一覧かを単体の試験が見る）。

新しい画面用は、明るいテーマ（正本の colors 他）と暗いテーマ（正本の dark・D-128.55）の両方を出す。
  見た目は「システムに合わせる・明るい・暗い」の 3 つ。<html data-theme="light|dark"> で固定、無ければシステムに合わせる
どちらのテーマも、文字と地の組み合わせを WCAG で確かめ、4.5:1 に届かない組があれば赤（出力しない）。
"""
import re, sys, yaml
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith("--")]
WEB = "--web" in sys.argv
CHECK = "--check" in sys.argv
src = Path(args[0] if args else "04_design/DESIGN-kaname.md")
default_out = "apps/web/styles/k-tokens.css" if WEB else "apps/bridge/src/renderer/tokens.css"
out = Path(args[1] if len(args) > 1 else default_out)
d = yaml.safe_load(re.match(r"^---\n(.*?)\n---\n", src.read_text(encoding="utf-8"), re.S).group(1))


# ---- WCAG のコントラスト（相対輝度） ----
def lum(h: str) -> float:
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a: str, b: str) -> float:
    la, lb = sorted([lum(a), lum(b)], reverse=True)
    return (la + 0.05) / (lb + 0.05)


def pairs(P: dict) -> list[tuple[str, str, str]]:
    """文字と地の組み合わせ（明るい・暗いで同じ組を見る）。コードの色分けはコードの箱の地（surface）の上"""
    c, s, dd, y = P["colors"], P["state"], P["data"], P["syntax"]
    out = [(f"{bg} / {fg}", c[bg], c[fg]) for bg, fg in [
        ("primary", "on-primary"), ("secondary", "on-secondary"), ("tertiary", "on-tertiary"),
        ("surface", "on-surface"), ("surface", "on-surface-variant"), ("surface-variant", "on-surface"),
        ("error", "on-error"), ("card", "on-surface"), ("card", "on-surface-variant"), ("page", "on-surface"),
        ("primary-container", "on-primary-container"), ("secondary-container", "on-secondary-container"),
        ("tertiary-container", "on-tertiary-container"), ("ai-container", "on-surface"), ("mark", "on-surface"),
        ("select", "on-surface"), ("side-bg", "on-surface-variant"), ("card", "primary"),
    ]]
    out.append(("neutral-strong / 白", c["neutral-strong"], "#FFFFFF"))
    for k in ("success", "warning", "danger", "progress"):
        out.append((f"{k}-container / on-{k}-container", s[f"{k}-container"], s[f"on-{k}-container"]))
        out.append((f"card / {k}（文字）", c["card"], s[k]))
    for k, v in dd.items():
        out.append((f"card / データ {k}（文字）", c["card"], v))
    for k, v in y.items():
        out.append((f"コードの地 surface / {k}", c["surface"], v))
    return out


def contrast_fails(P: dict, name: str) -> list[str]:
    return [f"{name}: {n} {a}/{b} = {ratio(a, b):.2f}:1（4.5 に届かない）" for n, a, b in pairs(P) if ratio(a, b) < 4.5]


# ---- 選べる色 16（正本の palette:・K-1620） ----
PAL_PARTS = ("solid", "soft", "ink")
PAL_MIN_INK = 4.5     # 淡い地の上の字（12px の字・AA）
PAL_MIN_SOLID = 3.0   # 濃い色とカードの地（丸・棒の形・AA の非文字）
PAL_MIN_BAR = 4.5     # 濃い面（ガントの棒）の上の字
PAL_MIN_RING = 3.0    # 期限切れの輪（error）とカードの地
COLORS_TS = Path("packages/contracts/src/colors.ts")
HEX = re.compile(r"#[0-9A-Fa-f]{6}")
KEY = re.compile(r"[a-z][a-z0-9-]*")


def palette_of(P: dict, name: str) -> dict:
    pal = P.get("palette") or {}
    if not pal:
        sys.exit(f"正本の{name}に選べる色（palette:）が無い（K-1620）")
    for k, v in pal.items():
        if not KEY.fullmatch(str(k)) or not isinstance(v, dict) or any(not HEX.fullmatch(str(v.get(x, ""))) for x in PAL_PARTS):
            sys.exit(f"選べる色 {k}（{name}）は solid・soft・ink を #RRGGBB で持つ")
    return pal


def palette_fails(P: dict, name: str) -> list[str]:
    """選べる色の決め：字／淡い地・濃い色／カードの地・棒の字／濃い色・期限切れの輪／カードの地"""
    c, out = P["colors"], []
    def need(label: str, a: str, b: str, least: float) -> None:
        if ratio(a, b) < least:
            out.append(f"{name}: 選べる色 {label} {a}/{b} = {ratio(a, b):.2f}:1（{least} に届かない）")
    for k, v in palette_of(P, name).items():
        need(f"{k} 字／淡い地", v["ink"], v["soft"], PAL_MIN_INK)
        need(f"{k} 濃い色／カードの地", v["solid"], c["card"], PAL_MIN_SOLID)
        need(f"{k} 棒の字／濃い色", c["on-palette-solid"], v["solid"], PAL_MIN_BAR)
    need("期限切れの輪／カードの地", c["error"], c["card"], PAL_MIN_RING)
    return out


def palette_vars(P: dict, ind: str) -> list[str]:
    return [f"{ind}--k-pal-{k}-{x}: {v[x]};" for k, v in (P.get("palette") or {}).items() for x in PAL_PARTS]


def palette_blocks() -> list[str]:
    """[data-color="<鍵>"] { --k-tag-solid・--k-tag-soft・--k-tag-ink }。読んでよいのはタグの部品とガントの棒だけ（K-1622 の止め）"""
    L: list[str] = []
    for k in d["palette"]:
        L.append(f'[data-color="{k}"] {{')
        L += [f"  --k-tag-{x}: var(--k-pal-{k}-{x});" for x in PAL_PARTS]
        L.append("}")
    return L


def colors_ts() -> str:
    """契約の色の鍵（packages/contracts/src/colors.ts）。正本の palette: と palette-legacy: の写し"""
    pal, legacy = d["palette"], d.get("palette-legacy") or {}
    for k, v in pal.items():
        if not isinstance(v.get("name"), str) or not v["name"]:
            sys.exit(f"選べる色 {k} に名前（name）が無い")
    for old, new in legacy.items():
        if new not in pal or old in pal:
            sys.exit(f"前の鍵の読み替え {old} → {new} が選べる色と合わない")
    q = lambda x: '"' + str(x) + '"'
    L = [f"// 生成物（{src.name} の palette: から 04_design/gen_tokens.py --web が作る・K-1620）。手で直さない。",
         "//   色の鍵の一覧はこの 1 つだけ。口・MCP・DB の鍵の表（app.color_keys）・画面の色の選びは、ここと同じ一覧かを単体の試験が見る。",
         "",
         "/** 選べる色の鍵 16（並びは色相の順＝設定の色の選びの並び） */",
         "export const COLOR_KEYS = [" + ", ".join(q(k) for k in pal) + "] as const;",
         "export type ColorKey = (typeof COLOR_KEYS)[number];",
         "",
         "/** 鍵 → 日本語の名前 */",
         "export const COLOR_NAMES: Readonly<Record<ColorKey, string>> = {"]
    L += [f"  {q(k) if '-' in k else k}: {q(v['name'])}," for k, v in pal.items()]
    L += ["};",
          "",
          "/** 前の鍵 → 今の鍵（1 版だけ受ける。次の版で外す・D-192.13） */",
          "export const LEGACY_COLOR_KEYS: Readonly<Record<string, ColorKey>> = {"]
    L += [f"  {old}: {q(new)}," for old, new in legacy.items()]
    L += ["};",
          "",
          "/** 色が無い・知らない鍵のときの色（灰） */",
          'export const DEFAULT_COLOR_KEY: ColorKey = "gray";',
          "",
          "export const isColorKey = (v: unknown): v is ColorKey =>",
          '  typeof v === "string" && (COLOR_KEYS as readonly string[]).includes(v);',
          "",
          "/** 受けた字 → 色の鍵（前の鍵は今の鍵に読み替える）。16 の鍵でも前の鍵でもなければ undefined */",
          "export function toColorKey(v: unknown): ColorKey | undefined {",
          "  if (isColorKey(v)) return v;",
          '  if (typeof v === "string" && Object.hasOwn(LEGACY_COLOR_KEYS, v)) return LEGACY_COLOR_KEYS[v];',
          "  return undefined;",
          "}"]
    return "\n".join(L) + "\n"


def bridge() -> list[str]:
    L = [f"/* {src.name} から機械生成。手で書かない（04_design/gen_tokens.py）*/", ":root {"]
    for k, v in (d.get("colors") or {}).items():
        L.append(f"  --{k}: {v};")
    for k, v in (d.get("state") or {}).items():
        L.append(f"  --st-{k}: {v};")
    for k, v in (d.get("data") or {}).items():
        L.append(f"  --d-{k}: {v};")
    for k, v in (d.get("typography") or {}).items():
        if "fontSize" in v:
            L.append(f"  --text-{k}: {v['fontSize']};")
        if "lineHeight" in v:
            L.append(f"  --lh-{k}: {v['lineHeight']};")
    for k, v in (d.get("rounded") or {}).items():
        L.append(f"  --r-{k}: {v};")
    for k, v in (d.get("spacing") or {}).items():
        L.append(f"  --s-{k}: {v};")
    fam = (d.get("typography") or {}).get("body", {}).get("fontFamily", "system-ui")
    # 書体は Bridge に同梱して配る（@fontsource-variable・名前は「<名前> Variable」・K-29）。PC に入っていれば先に使う
    L.append(f'  --font-sans: "{fam}", "{fam} Variable", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", system-ui, sans-serif;')
    L.append("}")
    return L


# ---- 新しい画面用（--k-*） ----
GROUP = {"colors": "", "syntax": "syn-", "state": "st-", "data": "d-"}
COMP_PROP = {"backgroundColor": "bg", "textColor": "fg", "border": "border", "rounded": "radius", "padding": "pad",
             # ページの型（K-217）：部品の高さ・外の余白・行の高さ。行の高さは書体の段より部品の値が勝つ
             "height": "height", "margin": "margin", "lineHeight": "lh",
             # 部品の太さと中の間（K-218）。太さは書体の段より部品の値が勝つ
             "fontWeight": "fw", "gap": "gap",
             # 小窓の頭・足の線、× の大きさ、使えない状態（K-218）
             "borderTop": "border-top", "borderBottom": "border-bottom", "width": "width", "opacity": "opacity",
             # 入口の枠のロゴの字の間（K-255）
             "letterSpacing": "ls",
             # 迫り出す面の影と縁の輪（K-229：小窓。色は colors を参照するので、暗いテーマでは暗い側の値に替わる）
             "shadow": "shadow",
             # 浮く箱の上からの位置・小さな印の縦の位置（K-251：表示設定の箱・炎の印）
             "top": "top", "verticalAlign": "va",
             # 浮く箱の重なりの順（K-381：メニュー・選ぶ欄の開いた箱の置き場）
             "zIndex": "z",
             # 浮く箱の幅の上限（K-844：外枠のメニューの中身が画面の幅を越えない）
             "maxWidth": "max-width",
             # 動きの 1 巡の長さと持ち上がる量（K-1335：ロゴのようこそ・読み込み中。動きの値も画面の CSS に生で書かない）
             "cycle": "cycle", "translateY": "translate-y",
             # 絵の座標の 1 の長さ（K-1335：ようこその動きの長さは 座標の数 × この長さ。生成物の CSS に生の px を書かない）
             "unit": "unit"}


def ref(v: str) -> str:
    """{colors.primary} → var(--k-primary)。{rounded.md} → var(--k-r-md)。{spacing.lg} → var(--k-s-lg)"""
    def sub(m: re.Match) -> str:
        g, k = m.group(1), m.group(2)
        if g in GROUP:
            return f"var(--k-{GROUP[g]}{k})"
        if g == "rounded":
            return f"var(--k-r-{k})"
        if g == "spacing":
            return f"var(--k-s-{k})"
        sys.exit(f"部品の値の参照が読めない: {{{g}.{k}}}")
    return re.sub(r"\{(\w+)\.([\w-]+)\}", sub, str(v))


TONE_PROP = {"tone": "--k-f7-tone", "soft": "--k-f7-tone-soft", "ink": "--k-f7-tone-ink"}
TONES_CSS = Path("apps/web/features/F7/overview/tones.css")


def tone_blocks() -> list[str]:
    """見え方の色の段（正本の tones:・K-1434）→ [data-f7-tone="<段>"] { --k-f7-tone… }。参照先の色が正本に無ければ赤"""
    L: list[str] = []
    for name, spec in (d.get("tones") or {}).items():
        if set(spec) != set(TONE_PROP):
            sys.exit(f"色の段 {name} は tone・soft・ink の 3 つを持つ（今は {sorted(spec)}）")
        L.append(f'[data-f7-tone="{name}"] {{')
        for p, var in TONE_PROP.items():
            m = re.fullmatch(r"\{(\w+)\.([\w-]+)\}", str(spec[p]))
            if not m or m.group(1) not in GROUP or m.group(2) not in (d.get(m.group(1)) or {}):
                sys.exit(f"色の段 {name} の {p} の参照が正本の色に無い: {spec[p]}")
            L.append(f"  {var}: {ref(spec[p])};")
        L.append("}")
    return L


def tones_css_drift(blocks: list[str]) -> list[str]:
    """features/F7/overview/tones.css（段 8 の部品が読む写し）が正本の色の段と同じ宣言か（字の並びでなく 段・変数・値 の組で比べる）"""
    if not TONES_CSS.exists():
        return []
    pat = re.compile(r'\[data-f7-tone="([\w-]+)"\]\s*\{([^}]*)\}')
    decl = lambda s: {(n, k, v.strip()) for n, body in pat.findall(s) for k, v in re.findall(r"(--k-[\w-]+)\s*:\s*([^;]+);", body)}
    want, got = decl("\n".join(blocks)), decl(re.sub(r"/\*[\s\S]*?\*/", "", TONES_CSS.read_text(encoding="utf-8")))
    return [f"{TONES_CSS} に無い・違う: {x}" for x in sorted(want - got)] + [f"{TONES_CSS} に余分: {x}" for x in sorted(got - want)]


def palette(P: dict, ind: str) -> list[str]:
    return [f"{ind}--k-{GROUP[g]}{k}: {v};" for g in GROUP for k, v in (P.get(g) or {}).items()]


def web() -> list[str]:
    dark = d.get("dark")
    if not dark:
        sys.exit("正本に暗いテーマ（dark:）が無い（D-128.55）")
    missing = [f"{g}.{k}" for g in GROUP for k in (d.get(g) or {}) if k not in (dark.get(g) or {})]
    extra = [f"{g}.{k}" for g in GROUP for k in (dark.get(g) or {}) if k not in (d.get(g) or {})]
    if missing or extra:
        sys.exit(f"暗いテーマの色の名前が明るいテーマと合わない（無い {missing}・余り {extra}）")
    if list(palette_of(d, "明るいテーマ")) != list(palette_of(dark, "暗いテーマ")):
        sys.exit("選べる色（palette:）の鍵と並びが、明るいテーマと暗いテーマで合わない")
    fails = contrast_fails(d, "明るい") + contrast_fails(dark, "暗い") + palette_fails(d, "明るい") + palette_fails(dark, "暗い")
    if fails:
        sys.exit("コントラストが足りない（WCAG AA）:\n  " + "\n  ".join(fails))

    T = d.get("typography") or {}
    fam = T.get("body", {}).get("fontFamily", "system-ui")
    L = [f"/* {src.name} から機械生成。手で書かない（04_design/gen_tokens.py --web・K-24）。",
         "   新しい画面の部品は --k-* だけを読む。見た目は <html data-theme> で固定、無ければシステムに合わせる（D-128.55）*/",
         ":root {", "  --k-scheme: light;"]
    L += palette(d, "  ")
    L += palette_vars(d, "  ")
    for k, v in T.items():
        if "fontSize" in v:
            L.append(f"  --k-text-{k}: {v['fontSize']};")
        if "lineHeight" in v:
            L.append(f"  --k-lh-{k}: {v['lineHeight']};")
        if "fontWeight" in v:
            L.append(f"  --k-fw-{k}: {v['fontWeight']};")
    for k, v in (d.get("rounded") or {}).items():
        L.append(f"  --k-r-{k}: {v};")
    for k, v in (d.get("spacing") or {}).items():
        L.append(f"  --k-s-{k}: {v};")
    # 書体は画面と同じ所から配る（@fontsource-variable・OFL。外の宛先を CSP に足さない）。その書体の名前は「<名前> Variable」
    L.append(f'  --k-font: "{fam}", "{fam} Variable", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", system-ui, sans-serif;')
    L.append("  --k-font-code: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;")
    # 部品の値（正本の components）。色は --k-* を参照するので、テーマを替えると部品も替わる
    for name, spec in (d.get("components") or {}).items():
        for p, v in spec.items():
            if p == "typography":
                t = re.fullmatch(r"\{typography\.([\w-]+)\}", str(v))
                if not t or t.group(1) not in T:
                    sys.exit(f"部品 {name} の書体の参照が読めない: {v}")
                tk = t.group(1)
                L.append(f"  --k-c-{name}-text: var(--k-text-{tk});")
                if "lineHeight" in T[tk] and "lineHeight" not in spec:
                    L.append(f"  --k-c-{name}-lh: var(--k-lh-{tk});")
                if "fontWeight" in T[tk] and "fontWeight" not in spec:
                    L.append(f"  --k-c-{name}-fw: var(--k-fw-{tk});")
            elif p in COMP_PROP:
                L.append(f"  --k-c-{name}-{COMP_PROP[p]}: {ref(v)};")
            else:
                sys.exit(f"部品 {name} の {p} を CSS にする決まりが無い（gen_tokens.py の COMP_PROP に足す）")
    L.append("}")
    L.append("@media (prefers-color-scheme: dark) {")
    L.append('  :root:not([data-theme="light"]) {')
    L.append("    --k-scheme: dark;")
    L += palette(dark, "    ")
    L += palette_vars(dark, "    ")
    L.append("  }")
    L.append("}")
    L.append(':root[data-theme="dark"] {')
    L.append("  --k-scheme: dark;")
    L += palette(dark, "  ")
    L += palette_vars(dark, "  ")
    L.append("}")
    # 選べる色（正本の palette:）。色を持つ要素に data-color="<鍵>" を付けると、その中でタグの 3 つの値が決まる（:root には書かない）
    L += palette_blocks()
    # 見え方の色の段（正本の tones:）。:root には書かない（段を付けた要素の中だけで効く・tones.css と同じ形）
    blocks = tone_blocks()
    drift = tones_css_drift(blocks)
    if drift:
        sys.exit("色の段の写し（tones.css）が正本と違う:\n  " + "\n  ".join(drift))
    L += blocks
    # Tailwind の道具（bg-k-card など）も同じ変数を読む
    L.append("@theme inline {")
    for g in GROUP:
        for k in d.get(g) or {}:
            L.append(f"  --color-k-{GROUP[g]}{k}: var(--k-{GROUP[g]}{k});")
    L.append("}")
    return L


L = web() if WEB else bridge()
text = "\n".join(L) + "\n"
ts = colors_ts() if WEB else None
if CHECK:
    if not out.exists() or out.read_text(encoding="utf-8") != text:
        sys.exit(f"{out} が正本と違う。python3 04_design/gen_tokens.py{' --web' if WEB else ''} で作り直す")
    if ts is not None and (not COLORS_TS.exists() or COLORS_TS.read_text(encoding="utf-8") != ts):
        sys.exit(f"{COLORS_TS} が正本と違う。python3 04_design/gen_tokens.py --web で作り直す")
    print(f"{out} は正本どおり（明るい・暗いともコントラスト AA 以上）" if WEB else f"{out} は正本どおり")
    sys.exit(0)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding="utf-8")
if ts is not None:
    COLORS_TS.write_text(ts, encoding="utf-8")
    print(f"{COLORS_TS} に色の鍵 {len(d['palette'])} 個を書いた")
print(f"{out} に {sum(1 for x in L if x.strip().startswith('--'))} 個のトークンを書いた")
