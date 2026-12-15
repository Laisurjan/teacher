// 動畫、轉場與音效（三頁共用，搭配 fx.css）。不碰題目邏輯：頁面在 render() 前後呼叫 FX.begin(狀態)／FX.end()，
// 只有「狀態改變」（換步驟、出現提示、揭曉）才觸發效果；拖曳時的重畫不會觸發。
// 頁面設定寫在 <body>：data-fx="intro"（開場動畫）或 "card"（幕卡，另給 data-fx-a、data-fx-t）。網址帶 #k= 時略過。
// 音效全部用 Web Audio 即時合成，沒有音檔。
(()=>{
const $=id=>document.getElementById(id),stage=$('stage'),svg=$('svg'),side=$('side'),wrap=$('chartWrap'),body=document.body;
const H=new URLSearchParams(location.hash.slice(1));
const FX=window.FX={ghost:false};

// ================= 音效 =================
let ctx=null,out=null,wet=null,noise=null,armed=false,muted=false;
try{muted=localStorage.getItem('carbonMute')==='1'}catch(_){}
function audio(){
  if(muted)return null;
  if(!ctx){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;
    try{ctx=new C()}catch(_){return null}
    const comp=ctx.createDynamicsCompressor();comp.connect(ctx.destination);
    out=ctx.createGain();out.gain.value=.6;out.connect(comp);
    // 簡易殘響：一段帶低通的回授延遲
    wet=ctx.createGain();wet.gain.value=.22;
    const d=ctx.createDelay(.5),fb=ctx.createGain(),lp=ctx.createBiquadFilter();d.delayTime.value=.17;fb.gain.value=.34;lp.type='lowpass';lp.frequency.value=2600;
    wet.connect(d);d.connect(lp);lp.connect(fb);fb.connect(d);lp.connect(out);
    const n=ctx.sampleRate;noise=ctx.createBuffer(1,n,n);const ch=noise.getChannelData(0);for(let i=0;i<n;i++)ch[i]=Math.random()*2-1}
  return ctx}
function tone(t,f,dur,o){o=o||{};const os=ctx.createOscillator(),g=ctx.createGain(),v=o.v||.2;
  os.type=o.type||'sine';os.frequency.setValueAtTime(f,t);if(o.to)os.frequency.exponentialRampToValueAtTime(o.to,t+dur);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+(o.a||.006));g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  os.connect(g);g.connect(out);if(o.wet!==0){const w=ctx.createGain();w.gain.value=o.wet||.5;g.connect(w);w.connect(wet)}
  os.start(t);os.stop(t+dur+.05)}
function whoosh(t,dur,f0,f1,v){const s=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),g=ctx.createGain();
  s.buffer=noise;s.loop=true;bp.type='bandpass';bp.Q.value=1.2;bp.frequency.setValueAtTime(f0,t);bp.frequency.exponentialRampToValueAtTime(f1,t+dur);
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+dur*.45);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  s.connect(bp);bp.connect(g);g.connect(out);s.start(t);s.stop(t+dur+.05)}
const bell=(t,f,v,d)=>{v=v||.16;d=d||.5;tone(t,f,d,{v});tone(t,f*2,d*.6,{v:v*.35});tone(t,f*3.01,d*.3,{v:v*.12,wet:0})};
const C4=261.63,D4=293.66,G4=392,C5=523.25,D5=587.33,E5=659.25,G5=783.99,A5=880,C6=1046.5,D6=1174.66,E6=1318.5,G6=1567.98;
const S={
  tap:t=>tone(t,420,.07,{to:300,v:.12,wet:0}),
  sel:t=>{tone(t,E5,.12,{type:'triangle',v:.13});tone(t+.04,A5,.14,{v:.08})},
  tick:(t,f)=>tone(t,330*Math.pow(2,f*1.5),.045,{type:'triangle',v:.06,wet:0}),
  pin:t=>tone(t,520,.11,{to:240,v:.16,wet:.3}),
  next:t=>{whoosh(t,.26,500,2400,.07);bell(t+.05,G5,.07,.3)},
  back:t=>{whoosh(t,.24,2200,500,.06);bell(t+.04,D5,.06,.28)},
  // 答錯：兩個低而柔的音，不用刺耳的錯誤聲（猜錯沒有關係）
  miss:t=>{tone(t,D4,.16,{type:'triangle',v:.13});tone(t+.14,220,.26,{type:'triangle',v:.13})},
  reveal:t=>{whoosh(t,.5,300,3000,.08);bell(t+.08,C5);bell(t+.18,G5);bell(t+.3,D6,.1,.7)},
  hit:t=>{whoosh(t,.45,400,3600,.07);[C5,E5,G5,C6].forEach((f,i)=>bell(t+.05+i*.08,f,.15,.55));bell(t+.42,E6,.07,.5);bell(t+.5,G6,.06,.7)},
  act:t=>{whoosh(t,.6,200,2600,.08);[C4,G4,E5].forEach(f=>tone(t+.05,f,1.1,{type:'triangle',v:.09,a:.15}));bell(t+.38,C6,.08,.8)},
  intro:t=>{whoosh(t,1.1,120,3400,.11);tone(t,65,.9,{to:131,v:.22,a:.08,wet:0});
    [C4,G4,C5,E5,G5,C6,E6].forEach((f,i)=>bell(t+.12+i*.09,f,.13,.7));[C4,G4,E5].forEach(f=>tone(t+.75,f,1.4,{type:'triangle',v:.07,a:.25}))},
  leave:t=>{whoosh(t,.4,2400,300,.08);bell(t,G4,.07,.4)}
};
let lastTick=0;
function sfx(name,arg){const c=audio();if(!c)return;
  const play=()=>{try{S[name](c.currentTime+.01,arg)}catch(_){}};
  if(c.state==='running')play();else if(armed)c.resume().then(play).catch(()=>{})} // 還沒有使用者手勢時不排程，避免累積到第一次點擊一起響
FX.sfx=sfx;
FX.tick=f=>{const n=performance.now();if(n-lastTick<45)return;lastTick=n;sfx('tick',Math.max(0,Math.min(1,f)))};
addEventListener('pointerdown',()=>{armed=true;const c=audio();if(c&&c.state!=='running')c.resume().catch(()=>{});stopInner()},true);
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(!b||b.id==='fxm')return;sfx(b.classList.contains('chip')?'sel':'tap')},true);
// 音效開關：放在側欄最下面那一排
(()=>{const mini=$('mini');if(!mini)return;const b=document.createElement('button');b.id='fxm';
  const lab=()=>{b.textContent=muted?'音效：關':'音效：開'};lab();
  b.onclick=()=>{muted=!muted;try{localStorage.setItem('carbonMute',muted?'1':'0')}catch(_){}lab();if(!muted)sfx('sel')};mini.appendChild(b)})();

// ================= 小工具 =================
function anim(e,cls,all){(all||[cls]).forEach(c=>e.classList.remove(c));void e.getBoundingClientRect();e.classList.add(cls);
  const kf=cls.replace('-','').toLowerCase(); // 只認自己的動畫結束，別的動畫（例如側欄進場）結束時不要誤收
  const off=ev=>{if(ev.target===e&&ev.animationName.toLowerCase()===kf){e.classList.remove(cls);e.removeEventListener('animationend',off)}};e.addEventListener('animationend',off)}
let innerT=0,sideT=0;
function stopInner(){svg.classList.remove('fx-in','fx-rev');side.classList.remove('fx-in')}
function svgFx(cls){svg.classList.remove('fx-in','fx-rev');void svg.getBoundingClientRect();svg.classList.add(cls);
  clearTimeout(innerT);innerT=setTimeout(()=>svg.classList.remove('fx-in','fx-rev'),2800)}
function sideIn(dir){side.style.setProperty('--dy',dir>0?'18px':'-18px');side.classList.remove('fx-in');void side.offsetWidth;side.classList.add('fx-in');
  clearTimeout(sideT);sideT=setTimeout(()=>side.classList.remove('fx-in'),1100)}
function enter(){sideIn(1);svgFx('fx-in')}
function mkGhost(){wrap.querySelectorAll('.fx-ghost').forEach(g=>g.remove());const g=svg.cloneNode(true);
  g.removeAttribute('id');g.setAttribute('class','fx-ghost');g.setAttribute('aria-hidden','true');wrap.insertBefore(g,svg)}
function ghostOut(g,cls){g.classList.add(cls);g.addEventListener('animationend',e=>{if(e.target===g)g.remove()});setTimeout(()=>g.remove(),1500)}
function ring(){const r=document.createElement('div');r.className='fx-ring';wrap.appendChild(r);r.addEventListener('animationend',()=>r.remove());setTimeout(()=>r.remove(),1200)}
const actOf=tag=>{const p=(tag||'').split('　');return /^第/.test(p[0])&&p[1]?p[0]+'　'+p[1]:''};
function banner(text){stage.querySelectorAll('.fx-act').forEach(x=>x.remove());const p=text.split('　'),d=document.createElement('div');d.className='fx-act';
  const a=document.createElement('span'),b=document.createElement('b');a.textContent=p[0];b.textContent=p[1];d.append(a,b);stage.appendChild(d);
  d.addEventListener('animationend',e=>{if(e.target===d)d.remove()});setTimeout(()=>d.remove(),2400)}

// ================= 彩紙（預測正確時） =================
let cv=null,cc=null,P=[],raf=0,prevT=0;
function confetti(){
  if(!cv){cv=document.createElement('canvas');cv.id='fxc';cv.width=1600;cv.height=900;stage.appendChild(cv);cc=cv.getContext('2d')}
  const r=$('read').getBoundingClientRect(),sr=stage.getBoundingClientRect(),k=sr.width/1600,x0=(r.left+r.width/2-sr.left)/k,y0=(r.top-sr.top)/k;
  const cols=['#b4451f','#1b7f3b','#2b6cb0','#e8b23a','#3fa37a','#f0b79f'];
  for(let i=0;i<64;i++){const a=-Math.PI/2+(Math.random()-.5)*1.9,v=520+Math.random()*640;
    P.push({x:x0+(Math.random()-.5)*300,y:y0,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:Math.random()*6.28,vr:(Math.random()-.5)*14,
      w:10+Math.random()*10,h:6+Math.random()*8,c:cols[i%6],t:0,L:1.1+Math.random()*.6,o:Math.random()<.3})}
  if(!raf){prevT=performance.now();raf=requestAnimationFrame(loop)}}
function loop(now){const dt=Math.min(.05,(now-prevT)/1000);prevT=now;cc.clearRect(0,0,1600,900);
  P=P.filter(p=>(p.t+=dt)<p.L);
  for(const p of P){p.vy+=1500*dt;p.vx*=.985;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=p.vr*dt;
    cc.save();cc.globalAlpha=Math.min(1,(p.L-p.t)/.4);cc.translate(p.x,p.y);cc.rotate(p.r);cc.fillStyle=p.c;
    if(p.o){cc.beginPath();cc.arc(0,0,p.h*.7,0,6.283);cc.fill()}else cc.fillRect(-p.w/2,-p.h/2*Math.cos(p.r*2),p.w,p.h*Math.cos(p.r*2));cc.restore()}
  raf=P.length?requestAnimationFrame(loop):0}

// ================= 狀態改變 → 效果 =================
// 狀態 s：{k:步驟序號（數字，越後面越大）, ph:'ask'|'chk'|'rev'|'show'|'end', tag:頁籤文字, hit:揭曉時是否命中（沒有預測為 null）}
let last=null,pend=null,lastGo='',lastScore='';
FX.begin=s=>{pend=null;const prev=last;last=s;if(!prev)return;
  let type=null;
  if(s.k!==prev.k)type='step';
  else if(s.ph!==prev.ph)type=s.ph==='rev'?'rev':s.ph==='chk'?'miss':prev.ph==='rev'?'undo':null;
  if(!type)return;
  pend={type,dir:s.k>prev.k?1:-1,s,prev};
  if(FX.ghost&&type!=='miss')mkGhost()}; // 趁畫面還沒重畫，先複製一份舊畫面
FX.end=()=>{
  const go=$('go'),gt=go.textContent;if(gt!==lastGo){if(lastGo)anim(go,'fx-pulse');lastGo=gt}
  const sc=$('score'),st=sc.textContent;if(st!==lastScore){if(st)anim(sc,'fx-score');lastScore=st}
  if(!pend)return;const p=pend,g=wrap.querySelector('.fx-ghost');pend=null;
  const SV=['fx-inR','fx-inL','fx-iris'];
  if(p.type==='step'){sideIn(p.dir);
    if(g){anim(svg,p.dir>0?'fx-inR':'fx-inL',SV);ghostOut(g,p.dir>0?'fx-outL':'fx-outR')}
    svgFx('fx-in');
    const a=actOf(p.s.tag);if(p.dir>0&&a&&a!==actOf(p.prev.tag)){banner(a);sfx('act')}else sfx(p.dir>0?'next':'back')}
  else side.classList.remove('fx-in'); // 側欄進場動畫的優先度比較高，先收掉，說明框的抖動與彈出才播得出來
  if(p.type==='rev'){
    // 圖裡有逐格或描線的專屬動畫（100 格、二氧化碳曲線），或頁面不用複本時，走柔和版；其餘用圓形展開
    const soft=!g||svg.querySelector('.cell,.drawin');
    if(g){if(soft)ghostOut(g,'fx-fade');else{anim(svg,'fx-iris',SV);ring();ghostOut(g,'fx-hold')}}
    if(soft)svgFx('fx-rev');
    anim($('read'),'fx-rise',['fx-rise','fx-shake']);
    if(p.s.hit){sfx('hit');confetti()}else sfx('reveal')}
  else if(p.type==='miss'){anim($('read'),'fx-shake',['fx-rise','fx-shake']);sfx('miss')}
  else if(p.type==='undo'){if(g)ghostOut(g,'fx-fade2');sfx('back')}};

// ================= 開場、幕卡、換頁 =================
let cov=null,dismiss=null;
function fitBox(){const v=window.visualViewport,w=v?v.width:innerWidth,h=v?v.height:innerHeight,k=Math.min(w/1600,h/900);
  document.querySelectorAll('.fx-box').forEach(b=>{b.style.transform=`translate(${(w-1600*k)/2}px,${(h-900*k)/2}px) scale(${k})`})}
addEventListener('resize',fitBox);if(window.visualViewport)visualViewport.addEventListener('resize',fitBox);
function cover(html,cls){const c=document.createElement('div');c.className='fx-cover '+(cls||'');c.innerHTML=`<div class="fx-box">${html}</div>`;body.appendChild(c);fitBox();return c}
// 遮罩還在時，鍵盤只用來關遮罩，不讓底下的頁面先往下走
addEventListener('keydown',e=>{armed=true;if(!cov)return;e.stopImmediatePropagation();e.preventDefault();
  if(e.key===' '||e.key==='Enter'||e.key==='ArrowRight')dismiss()},true);

// 開場背景：往上飄的微粒，以及碳原子的兩層電子軌道（內層 2 顆、外層 4 顆，共 6 顆電子）
// 軌道有前後：後半圈畫在原子球底下的畫布（被球擋住），前半圈畫在球上面的畫布（蓋過球）；電子靠近時稍大、遠離時稍小
function dust(cBack,cFront){const c=cBack.getContext('2d'),cf=cFront.getContext('2d'),D=[];let run=true,boost=0;const t0=performance.now();let prev=t0;
  for(let i=0;i<54;i++)D.push({x:Math.random()*1600,y:Math.random()*900,r:1.5+Math.random()*3.5,v:12+Math.random()*30,ph:Math.random()*6.28,a:.12+Math.random()*.4,warm:Math.random()<.35});
  const RINGS=[{rx:150,ry:50,rot:-.45,n:2,sp:1.5},{rx:228,ry:80,rot:.5,n:4,sp:-.9}],CX=800,CY=250,PI=Math.PI;
  (function f(now){if(!run)return;const dt=Math.min(.05,(now-prev)/1000),T=(now-t0)/1000;prev=now;c.clearRect(0,0,1600,900);cf.clearRect(0,0,1600,900);
    for(const p of D){p.y-=p.v*(1+boost*16)*dt;p.x+=Math.sin(T*.6+p.ph)*10*dt;if(p.y<-10){p.y=910;p.x=Math.random()*1600}
      c.globalAlpha=p.a;c.fillStyle=p.warm?'#f0a27a':'#e9f2ee';c.beginPath();c.arc(p.x,p.y,p.r,0,6.283);c.fill()}
    const k=boost?0:Math.max(0,Math.min(1,(T-.4)/1.2));
    for(const R of RINGS){
      // 橢圓的下半（sin>0）離觀看者近，是前面；上半是後面
      [[c,PI,2*PI,.3],[cf,0,PI,.6]].forEach(([g,a0,a1,al])=>{g.save();g.translate(CX,CY);g.rotate(R.rot);g.globalAlpha=al*k;g.strokeStyle='#fff';g.lineWidth=al>.5?3:2;
        g.beginPath();g.ellipse(0,0,R.rx,R.ry,0,a0,a1);g.stroke();g.restore()});
      for(let j=0;j<R.n;j++){const a=T*R.sp+j*6.283/R.n;
        for(let q=7;q>=0;q--){const b=a-q*.07*Math.sign(R.sp),z=Math.sin(b),g=z>0?cf:c,sz=(q?7-q*.7:8)*(1+.3*z);
          g.save();g.translate(CX,CY);g.rotate(R.rot);g.globalAlpha=k*(1-q/8)*(q?.35:1)*(z>0?1:.75);g.fillStyle=q?'#f0a27a':'#fff';
          g.beginPath();g.arc(Math.cos(b)*R.rx,z*R.ry,sz,0,6.283);g.fill();g.restore()}}}
    c.globalAlpha=1;requestAnimationFrame(f)})(t0);
  return{stop(){run=false},boost(){boost=1}}}
// 遮罩從碳原子的位置挖出一個越來越大的圓洞，露出底下的頁面
function openIris(c,sx,sy,done){const b=c.querySelector('.fx-box').getBoundingClientRect(),k=b.width/1600,cx=b.left+sx*k,cy=b.top+sy*k,
    max=Math.hypot(Math.max(cx,innerWidth-cx),Math.max(cy,innerHeight-cy))+20,t0=performance.now();
  let fin=false;const end=()=>{if(fin)return;fin=true;c.remove();done&&done()};
  (function f(n){if(fin)return;const p=Math.min(1,(n-t0)/900),e=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2,R=e*max,
      m=`radial-gradient(circle at ${cx}px ${cy}px,transparent ${R}px,#000 ${R+3}px)`;
    c.style.webkitMaskImage=m;c.style.maskImage=m;if(p<1)requestAnimationFrame(f);else end()})(t0);
  setTimeout(end,1700)}
function intro(){
  const title=[...'一顆碳的去向'].map((ch,i)=>`<span style="--i:${i}">${ch}</span>`).join('');
  const path=['岩石圈','水圈','生物圈','大氣圈'].map((s,i)=>(i?`<em style="--i:${i}"></em>`:'')+`<span style="--i:${i}">${s}</span>`).join('');
  const c=cover(`<canvas class="fx-dust" width="1600" height="900"></canvas><div class="fx-atom"><b>C</b></div><canvas class="fx-dust fx-orb" width="1600" height="900"></canvas>`
    +`<div class="fx-eye">對應地理課本第三章　永續環境與人類的挑戰</div><h1 class="fx-title">${title}</h1><div class="fx-path">${path}</div>`
    +`<div class="fx-cta">點一下畫面開始</div><div class="fx-note">內含音效，側欄最下面的「音效」按鈕可以關閉</div>`,'fx-intro');
  const d=dust(c.querySelector('.fx-dust'),c.querySelector('.fx-orb'));cov=c;
  dismiss=()=>{if(!cov)return;cov=null;armed=true;sfx('intro');d.boost();c.classList.add('fx-bye');
    setTimeout(()=>openIris(c,800,250,()=>d.stop()),260);setTimeout(enter,640)};
  c.addEventListener('click',dismiss)}
function card(){
  const c=cover(`<div class="fx-cardA"></div><div class="fx-cardT"></div><i class="fx-cardL"></i>`);
  c.querySelector('.fx-cardA').textContent=body.dataset.fxA||'';c.querySelector('.fx-cardT').textContent=body.dataset.fxT||'';
  cov=c;let auto=0;
  dismiss=()=>{if(!cov)return;cov=null;clearTimeout(auto);c.classList.add('fx-up');enter();
    c.addEventListener('animationend',e=>{if(e.target===c)c.remove()});setTimeout(()=>c.remove(),1000)};
  c.addEventListener('click',dismiss);auto=setTimeout(dismiss,1600);sfx('act')}
// 換頁：先蓋上遮罩再跳轉，下一頁載入時用幕卡接手
FX.go=href=>{sfx('leave');const c=document.createElement('div');c.className='fx-cover fx-leave';body.appendChild(c);setTimeout(()=>{location.href=href},360)};
addEventListener('pageshow',e=>{if(e.persisted)document.querySelectorAll('.fx-cover').forEach(c=>c.remove())}); // 從瀏覽器的上一頁回來時，別留著遮罩
(()=>{const mode=body.dataset.fx;
  if(H.has('k')||!mode){const c=document.createElement('div');c.className='fx-cover fx-plain';body.appendChild(c);
    c.addEventListener('animationend',()=>c.remove());setTimeout(()=>c.remove(),900);return}
  if(mode==='intro')intro();else card()})();
})();
