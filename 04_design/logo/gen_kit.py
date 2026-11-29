NAVY="#22345C"; MINT="#3CC8A8"; W="#FFFFFF"
# 積み石（確保した形）。石 3 つ：下・中・上（ミント）
STONES=[(50,78,34,13,-4),(47,55,24,11,6),(53,34,15,10,-8)]
def stones(c,a,fat=0,cls=False):
    out=""
    for i,(cx,cy,rx,ry,r) in enumerate(STONES):
        f=a if i==2 else c
        e=f'<ellipse cx="{cx}" cy="{cy}" rx="{rx+fat}" ry="{ry+fat}" fill="{f}" transform="rotate({r} {cx} {cy})"/>'
        out+=f'<g class="s{i}">{e}</g>' if cls else e
    return out
VB="12 20 76 74"   # 石の外形にぴったり
def sym(c,a,fat=0): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VB}">{stones(c,a,fat)}</svg>'
files={
 "symbol.svg":sym(NAVY,MINT),
 "symbol-reverse.svg":sym(W,MINT),
 "symbol-mono-black.svg":sym("#111","#111"),
 "symbol-mono-white.svg":sym(W,W),
 # ファビコン：小さいと石が潰れるので少し太らせ、正方形に収める
 "favicon.svg":f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 14 80 80">{stones(NAVY,MINT,2.5)}</svg>',
 "app-icon.svg":f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="{NAVY}"/><g transform="translate(60 61) scale(0.95) translate(-50 -57)">{stones(W,MINT)}</g></svg>',
 "app-icon-light.svg":f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="#F4F6FA"/><g transform="translate(60 61) scale(0.95) translate(-50 -57)">{stones(NAVY,MINT)}</g></svg>',
}
WM='font-family="Inter, \'Noto Sans JP\', sans-serif" font-weight="600" letter-spacing="-0.5"'
files["lockup-horizontal.svg"]=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 100"><g transform="translate(-6 -12) scale(1.1)">{stones(NAVY,MINT)}</g><text x="104" y="66" font-size="46" fill="{NAVY}" {WM}>Kaname</text></svg>'
files["lockup-horizontal-reverse.svg"]=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 90"><rect width="330" height="100" fill="{NAVY}"/><g transform="translate(-6 -12) scale(1.1)">{stones(W,MINT)}</g><text x="104" y="66" font-size="46" fill="{W}" {WM}>Kaname</text></svg>'
files["lockup-vertical.svg"]=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g transform="translate(100 70) scale(1.4) translate(-50 -57)">{stones(NAVY,MINT)}</g><text x="100" y="178" font-size="40" fill="{NAVY}" text-anchor="middle" {WM}>Kaname</text></svg>'
# アイキャッチ（OGP 1200x630）
files["eyecatch-1200x630.svg"]=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22345C"/><stop offset="1" stop-color="#16233F"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/>
<g opacity="0.07" transform="translate(760 40) scale(6.4) translate(-12 -14)">{stones(W,W)}</g>
<g transform="translate(150 175) scale(2.6) translate(-12 -14)">{stones(W,MINT)}</g>
<text x="400" y="300" font-size="120" fill="{W}" {WM}>Kaname</text>
<text x="404" y="378" font-size="40" fill="#C7D7F5" font-family="'Noto Sans JP', sans-serif" font-weight="400">会社の要を、ひとつに</text></svg>'''
for n,s in files.items(): open(n,"w").write(s)
# 積み上がるアニメーション（SVG＋CSS・ようこその画面）
from roll import keyframes
ROLL,RD,_w=keyframes()
ANIM_CSS=ROLL+'''
.s0,.s1,.s2{transform-box:fill-box;transform-origin:50% 50%}
.s0{animation:roll '''+str(RD)+'''s linear .2s both}
.s1,.s2{transform-origin:50% 100%;opacity:0;animation:drop .75s cubic-bezier(.3,1.35,.5,1) forwards}
.s1{animation-delay:'''+str(round(RD+0.45,2))+'''s}.s2{animation-delay:'''+str(round(RD+1.1,2))+'''s}
@keyframes drop{0%{opacity:0;transform:translateY(-60px) scale(.92)}55%{opacity:1}78%{transform:translateY(1.5px) scaleY(.9) scaleX(1.05)}100%{opacity:1;transform:none}}
.word{opacity:0;animation:fade .8s ease-out '''+str(round(RD+1.8,2))+'''s forwards}
@keyframes fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.s0,.s1,.s2,.word{animation:none;opacity:1}}'''
anim_svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-330 0 880 230"><style>{ANIM_CSS}</style><g transform="translate(110 92) scale(1.55) translate(-50 -57)">{stones(NAVY,MINT,cls=True)}</g><text class="word" x="110" y="208" font-size="40" fill="{NAVY}" text-anchor="middle" {WM}>Kaname</text></svg>'
open("welcome-animation.svg","w").write(anim_svg)
# 見本の頁
card=lambda t,n,bg="#fff",w=220,note="": f'<figure><div class="pv" style="background:{bg}"><img src="{n}" style="width:{w}px;max-width:100%"></div><figcaption><b>{t}</b><span>{n}</span>{note}</figcaption></figure>'
html=f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaname ロゴ一式</title>
<link rel="icon" href="favicon.svg"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=Inter:wght@600&display=swap">
<style>body{{margin:0;background:#F4F6FA;color:#101C33;font-family:"Noto Sans JP",sans-serif;padding:24px 16px}}h1{{font-size:26px;margin:0 0 4px}}h2{{font-size:18px;margin:28px 0 10px}}.lead{{color:#4A5675;margin:0 0 8px;max-width:72ch}}
.grid{{display:flex;flex-wrap:wrap;gap:14px}}figure{{margin:0;background:#fff;border:1px solid #DCE4F2;border-radius:12px;overflow:hidden;width:280px}}.pv{{height:200px;display:flex;align-items:center;justify-content:center;border-bottom:1px solid #DCE4F2}}
figcaption{{padding:10px 12px;font-size:13px;display:flex;flex-direction:column;gap:2px}}figcaption span{{color:#7A86A5;font-size:12px}}figure.wide{{width:min(100%,620px)}}figure.wide .pv{{height:auto;padding:0}}
.welcome{{background:#fff;border:1px solid #DCE4F2;border-radius:16px;height:360px;display:flex;align-items:center;justify-content:center;max-width:620px}}button{{margin-top:10px;font:inherit;padding:8px 16px;border-radius:8px;border:1px solid #C7D7F5;background:#fff;cursor:pointer}}
.fav{{display:flex;gap:16px;align-items:center}}</style></head><body>
<h1>Kaname ロゴ一式（積み石）</h1><p class="lead">大小の丸い石が少し傾きながら支え合い、いちばん上にミントの石。紺 #22345C・ミント #3CC8A8（ミントは正本に足す）。字は仮に Inter 600（仕上げで字を線に起こす）。</p>
<h2>ようこそ（積み上がるアニメーション）</h2><div class="welcome" id="w"><img id="wa" src="welcome-animation.svg" style="width:100%;max-width:600px"></div><button onclick="var i=document.getElementById('wa');var s=i.src;i.src='';i.src=s">もう一度</button>
<p class="lead" style="margin-top:8px">いちばん下の石が横から転がってくる。楕円なので、重さ・重力・転がりの抵抗を入れた運動の式を 1/60 秒ずつ解いた動き：立ち上がる所で重心が上がって遅く、寝る所で速く、最後は立ち上がりを越えられずに揺れ戻って寝て止まる。そのあと上の 2 つが落ちて弾みながら乗り、最後にミントの石、名前が出る（約 6 秒）。動きを減らす設定の人には、最初から出来上がった形を出す。</p>
<h2>ローディング（順に灯る）</h2><div class="grid">
<figure><div class="pv"><img src="loading.svg" style="width:96px"></div><figcaption><b>ローディング</b><span>loading.svg</span>下から順に石がふっと持ち上がって戻る（1.4 秒で 1 巡・繰り返し）</figcaption></figure>
<figure><div class="pv" style="gap:24px"><img src="loading.svg" style="width:48px"><img src="loading.svg" style="width:24px"></div><figcaption><b>小さいサイズ（48・24px）</b><span>loading.svg</span>ボタンの中などにも使える</figcaption></figure></div>
<h2>アイコンだけ</h2><div class="grid">{card("シンボル（主）","symbol.svg",w=130)}{card("シンボル（反転）","symbol-reverse.svg","#22345C",130)}{card("1 色（黒）","symbol-mono-black.svg",w=130)}{card("1 色（白）","symbol-mono-white.svg","#22345C",130)}</div>
<h2>アプリのアイコン・ファビコン</h2><div class="grid">{card("アプリのアイコン（紺）","app-icon.svg",w=140)}{card("アプリのアイコン（明るい）","app-icon-light.svg",w=140)}
<figure><div class="pv"><div class="fav"><img src="favicon.svg" width="64"><img src="favicon.svg" width="32"><img src="favicon.svg" width="16"></div></div><figcaption><b>ファビコン（64・32・16px）</b><span>favicon.svg</span>小さいと石が潰れるので少し太らせた版</figcaption></figure></div>
<h2>Kaname 入り</h2><div class="grid">{card("横組み","lockup-horizontal.svg",w=260)}{card("横組み（反転）","lockup-horizontal-reverse.svg","#22345C",260)}{card("縦組み","lockup-vertical.svg",w=170)}</div>
<h2>アイキャッチ（SNS で共有したときの画像 1200×630）</h2><div class="grid">{card("アイキャッチ","eyecatch-1200x630.svg",w=600).replace("<figure>","<figure class='wide'>")}</div>
</body></html>'''
open("index.html","w").write(html)
