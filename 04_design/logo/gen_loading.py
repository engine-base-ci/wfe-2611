"""読み込み中（積み石）の案 1〜4 の作り手。形は gen_kit.py の STONES。CSS の名前は全部 kl- で始める（ようこその kw- と混ざらない）。
決めたのは案 1（L1）＝ kit/loading.svg で、gen_kit.py が書く。このファイルを直に流すと、比べる頁（kit/loading-1〜4.svg・loading.html）を書く。
"""
import pathlib
from gen_kit import NAVY, MINT, STONES
HERE=pathlib.Path(__file__).resolve().parent
def st(c,a):
    return "".join(f'<g class="kl-s{i}"><ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{a if i==2 else c}" transform="rotate({r} {cx} {cy})"/></g>' for i,(cx,cy,rx,ry,r) in enumerate(STONES))
RM='@media (prefers-reduced-motion:reduce){.kl-s0,.kl-s1,.kl-s2{animation:none!important;opacity:1!important;transform:none!important}}'
# 1 順に灯る：下から順に石がふっと持ち上がって戻る（1.4 秒で 1 巡）
L1=f'''.kl-s0,.kl-s1,.kl-s2{{transform-box:fill-box;transform-origin:50% 100%;animation:kl-lift 1.4s cubic-bezier(.45,0,.55,1) infinite}}
.kl-s1{{animation-delay:.18s}}.kl-s2{{animation-delay:.36s}}
@keyframes kl-lift{{0%,55%,100%{{transform:none}}22%{{transform:translateY(-5px)}}}}{RM}'''
# 2 揺れる要：上のミントの石が、中の石の上でやじろべえのようにゆっくり揺れる（2.4 秒）
L2=f'''.kl-s2{{transform-box:fill-box;transform-origin:50% 100%;animation:kl-rock 2.4s cubic-bezier(.45,0,.55,1) infinite}}
@keyframes kl-rock{{0%,100%{{transform:rotate(-11deg) translateX(-2px)}}50%{{transform:rotate(11deg) translateX(2px)}}}}{RM}'''
# 3 積んでは崩す：石が 1 つずつ落ちて積まれ、少し置いて、ふっと消えてまた積む（3.2 秒）
L3=f'''.kl-s0,.kl-s1,.kl-s2{{transform-box:fill-box;transform-origin:50% 100%;opacity:0;animation:kl-stack 3.2s cubic-bezier(.3,1.25,.5,1) infinite}}
.kl-s1{{animation-delay:.35s}}.kl-s2{{animation-delay:.7s}}
@keyframes kl-stack{{0%{{opacity:0;transform:translateY(-22px)}}10%{{opacity:1;transform:translateY(1px) scaleY(.92)}}16%{{transform:none;opacity:1}}70%{{opacity:1;transform:none}}82%,100%{{opacity:0;transform:translateY(4px)}}}}{RM}'''
import math
def _pw(pts,t):
    # 区切りの点を、なめらか（ease-in-out）に結ぶ
    for (t0,v0),(t1,v1) in zip(pts,pts[1:]):
        if t0<=t<=t1:
            u=(t-t0)/(t1-t0) if t1>t0 else 1; u=u*u*(3-2*u); return v0+(v1-v0)*u
    return pts[-1][1]
# 時間は 0〜1（1.8 秒で 1 巡）。値：y（上がマイナス）・縦のつぶれ
MID_Y=[(0,0),(.06,.8),(.22,-9),(.34,-9),(.44,1.2),(.50,-1.2),(.56,0),(1,0)]
MID_SY=[(0,1),(.06,.94),(.14,1),(.40,1),(.44,.9),(.50,1),(1,1)]
TOP_Y=[(0,0),(.12,0),(.18,.8),(.36,-13),(.48,-13),(.60,1.4),(.67,-1.6),(.73,0),(1,0)]   # 中の石に乗った上での自分の動き
TOP_R=[(0,0),(.18,0),(.36,-6),(.48,4),(.60,0),(1,0)]
TOP_SY=[(0,1),(.18,.92),(.26,1),(.56,1),(.60,.86),(.67,1),(1,1)]
BASE_SY=[(0,1),(.40,1),(.45,.96),(.52,1),(.58,1),(.62,.95),(.70,1),(1,1)]
H_BASE,H_MID=26,22   # 石の高さ（つぶれると上に乗る物が下がる量の元）
def _kf(name,fn):
    return "@keyframes "+name+"{"+"".join(f"{i}%{{transform:{fn(i/100)}}}" for i in range(0,101,2))+"}"
def base(t): return f"scaleY({_pw(BASE_SY,t):.3f})"
def mid(t):
    dy=_pw(MID_Y,t)-(1-_pw(BASE_SY,t))*H_BASE      # 下の石が沈んだ分も下がる
    return f"translateY({dy:.2f}px) scaleY({_pw(MID_SY,t):.3f})"
def top(t):
    under=_pw(MID_Y,t)-(1-_pw(BASE_SY,t))*H_BASE-(1-_pw(MID_SY,t))*H_MID   # 中の石の上面の動き
    return f"translateY({under+_pw(TOP_Y,t):.2f}px) rotate({_pw(TOP_R,t):.2f}deg) scaleY({_pw(TOP_SY,t):.3f})"
L4=(".kl-s0,.kl-s1,.kl-s2{transform-box:fill-box;transform-origin:50% 100%;animation-duration:1.8s;animation-iteration-count:infinite;animation-timing-function:linear}"
    ".kl-s0{animation-name:kl-bear}.kl-s1{animation-name:kl-hop1}.kl-s2{animation-name:kl-hop2}"+_kf("kl-bear",base)+_kf("kl-hop1",mid)+_kf("kl-hop2",top)+RM)
C={"4":("順に積み直す（1＋3）","いちばん下の石はいつもそこにいる。中の石とミントの石が順にふわっと持ち上がり、落ちて乗るように戻る。着いた瞬間に少しつぶれて弾み、下の石も重さを受けて少し沈む。石は一度も消えない（1.8 秒で 1 巡）",L4),"1":("順に灯る","下から順に、石がふっと持ち上がって戻る。点が 3 つ光る読み込みの形を、積み石でやる。小さくても動きが分かり、長く見ても疲れない（1.4 秒で 1 巡）",L1),
   "2":("揺れる要","上のミントの石だけが、やじろべえのようにゆっくり揺れる。いちばん静かで品がある。ただ小さいと動きが見えにくい（2.4 秒）",L2),
   "3":("積んでは崩す","石が 1 つずつ落ちて積まれ、少し置いてふっと消え、また積む。ようこそと同じ物語で楽しいが、少しにぎやか（3.2 秒）",L3)}
def svg(css,c,a,size=None):
    s=f' width="{size}" height="{size}"' if size else ''
    raw=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="12 14 76 82"{s}><style>{css}</style>{st(c,a)}</svg>'
    if size is None: return raw
    import base64
    return f'<img width="{size}" height="{size}" alt="" src="data:image/svg+xml;base64,{base64.b64encode(raw.encode()).decode()}">'
def main():
    kit=HERE/"kit"
    for k,(n,_,css) in C.items(): open(kit/f"loading-{k}.svg","w",encoding="utf-8").write(svg(css,NAVY,MINT))
    rows="".join(f'''<section><h2>{k}　{n}</h2><p>{d}</p><div class="row">
    <div class="box">{svg(css,NAVY,MINT,96)}<span>96px</span></div><div class="box">{svg(css,NAVY,MINT,48)}<span>48px</span></div><div class="box">{svg(css,NAVY,MINT,24)}<span>24px（ボタンの中など）</span></div>
    <div class="box dark">{svg(css,"#FFFFFF",MINT,48)}<span>紺の地</span></div>
    <div class="box"><div class="btn">{svg(css,"#FFFFFF",MINT,18)}読み込み中</div><span>ボタンの中</span></div></div></section>''' for k,(n,d,css) in C.items())
    open(kit/"loading.html","w",encoding="utf-8").write(f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaname ローディング案</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap">
    <style>body{{margin:0;background:#F4F6FA;color:#101C33;font-family:"Noto Sans JP",sans-serif;padding:24px 16px}}h1{{font-size:24px;margin:0 0 4px}}.lead{{color:#4A5675;margin:0 0 20px}}
    section{{background:#fff;border:1px solid #DCE4F2;border-radius:12px;padding:18px;margin-bottom:14px}}h2{{font-size:18px;margin:0 0 4px}}section>p{{color:#4A5675;font-size:14px;margin:0 0 12px;max-width:72ch}}
    .row{{display:flex;flex-wrap:wrap;gap:14px;align-items:stretch}}.box{{border:1px solid #DCE4F2;border-radius:12px;min-width:120px;height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:0 12px}}.box span{{font-size:12px;color:#7A86A5}}.box.dark{{background:#22345C}}.box.dark span{{color:#C7D7F5}}
    .btn{{display:flex;align-items:center;gap:8px;background:#22345C;color:#fff;border-radius:8px;padding:10px 16px;font-size:14px}}</style></head><body>
    <h1>Kaname ローディングの案</h1><p class="lead">終わりが分からない間ずっと繰り返す・小さく出ても動きが分かる・長く見ても疲れない、の 3 つを基準にした。動きを減らす設定の人には、止まった積み石を出す。</p>{rows}</body></html>''')
if __name__=="__main__":
    main()
