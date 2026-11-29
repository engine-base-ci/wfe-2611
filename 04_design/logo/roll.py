"""楕円の石が滑らずに転がる運動を解く（剛体・平面・重力・転がりの抵抗）。
座標：上向き y。体の角度 th は数学の向き（反時計回り＋）。右へ転がる＝th が減る。
中心の高さ h(th) と横の位置 X(th) は形だけで決まる（ホロノミック）。運動は th 1 つの式：
  (m(X'^2+h'^2)+I) th'' + m(X'X''+h'h'') th'^2 + m g h' = -抵抗
"""
import math
A,B=34.0,13.0                  # 石の半径（下の石と同じ）
M=1.0; I=M*(A*A+B*B)/4         # 楕円板の慣性モーメント
def low(th):
    # 最も低い点の媒介変数 t（y = a cos t sin th + b sin t cos th を最小に）
    t=math.atan2(-B*math.cos(th), -A*math.sin(th))
    x=A*math.cos(t)*math.cos(th)-B*math.sin(t)*math.sin(th)
    y=A*math.cos(t)*math.sin(th)+B*math.sin(t)*math.cos(th)
    return t,x,-y               # t・接地点の中心からの横のずれ・中心の高さ h
# th の表を作る（-4π〜0.5π）。X は接地点がたどった周の長さから
N=24000; T0,T1=-8*math.pi,1.0*math.pi
ths=[T0+(T1-T0)*i/N for i in range(N+1)]
S=[0.0]; prev=low(ths[0])[0]
for th in ths[1:]:
    t=low(th)[0]; dt=(t-prev+math.pi)%(2*math.pi)-math.pi
    tm=prev+dt/2; S.append(S[-1]+math.hypot(A*math.sin(tm),B*math.cos(tm))*dt); prev=t
H=[low(th)[2] for th in ths]; U=[low(th)[1] for th in ths]
# 滑らずに転がる物の中心の横の速さ＝回る速さ × 中心の高さ（v = ω h）。だから X は h を角度で積んだ物
X=[0.0]
for i in range(N): X.append(X[-1]-0.5*(H[i]+H[i+1])*(ths[i+1]-ths[i]))   # th が減ると右へ（X が増える）
X0=X[ths.index(min(ths,key=abs))] if False else None
def interp(arr,th):
    f=(th-T0)/(T1-T0)*N; i=max(0,min(N-1,int(f))); r=f-i; return arr[i]*(1-r)+arr[i+1]*r
def d(arr,th,e=1e-4): return (interp(arr,th+e)-interp(arr,th-e))/(2*e)
def dd(arr,th,e=1e-3): return (interp(arr,th+e)-2*interp(arr,th)+interp(arr,th-e))/(e*e)
def simulate(w0,g,crr,visc,th0=0.0,dt=1/600,tmax=8):
    th,w=th0,w0; out=[]; t=0.0; still=0
    def acc(th,w):
        Xp,Hp=d(X,th),d(H,th); Xpp,Hpp=dd(X,th),dd(H,th)
        meff=M*(Xp*Xp+Hp*Hp)+I
        tau=-crr*M*g*A*0.05*math.tanh(w/0.3) - visc*w   # 転がりの抵抗（0 の近くでなめらかに）＋速さに比例する抵抗
        return (-M*(Xp*Xpp+Hp*Hpp)*w*w - M*g*Hp + tau)/meff
    while t<tmax:
        k1=acc(th,w); k2=acc(th+w*dt/2,w+k1*dt/2); k3=acc(th+(w+k1*dt/2)*dt/2,w+k2*dt/2); k4=acc(th+(w+k2*dt/2)*dt,w+k3*dt)
        th+= (w+ (k1+k2+k3)*dt/6)*dt; w+=(k1+2*k2+2*k3+k4)*dt/6; t+=dt
        out.append((t,th,w))
        if abs(w)<0.02 and abs(acc(th,w))<0.05: still+=1
        else: still=0
        if still>120: break
    return out
def keyframes(fps=60):
    # 重さが伝わる速さ：g を決め、初めの勢い w0 を「1 回転ほど転がり、立ち上がりを越えられなくなって揺れ戻り、寝て止まる」に合わせる
    # 値は探して決めた（約 1.5 回転・立ち上がりを越えられず揺れ戻り・寝た向きで止まる・約 3.8 秒）
    g,crr,visc,w0=3000.0,2.5,200.0,-25*math.sqrt(1.5)
    tr=simulate(w0,g,crr,visc,tmax=6)
    th_end=tr[-1][1]; Xend=interp(X,th_end); Hend=interp(H,th_end)
    T=tr[-1][0]; frames=[]; step=max(1,int(round(1/fps/(1/600))))
    for t,th,w in tr[::step]+[tr[-1]]:
        x=interp(X,th)-Xend; y=-(interp(H,th)-Hend)        # SVG は y 下向き
        rot=-math.degrees(th-th_end)                       # SVG は時計回り＋
        frames.append(f"{t/T*100:.2f}%{{transform:translate({x:.2f}px,{y:.2f}px) rotate({rot:.2f}deg)}}")
    return "@keyframes roll{"+"".join(frames)+"}", round(T,2), w0
if __name__=="__main__":
    k,T,w0=keyframes(); print("秒",T,"初めの勢い",w0,"コマ",k.count("%{"))
