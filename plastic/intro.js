// 舞台開場。標題及副標只讀取 body，重播時也重新讀取。
(function () {
  'use strict';
  const {sin,cos,PI,min,max,exp}=Math;
  const TAU=PI*2,W=1600,H=900;
  const ramp=(a,b,t)=>{
    const u=max(0,min(1,(t-a)/(b-a)));
    return u*u*(3-2*u);
  };
  function layer(w,h) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    return canvas.getContext('2d');
  }
  function wash(g,x,y,r,stops) {
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    stops.forEach(([f,col])=>grad.addColorStop(f,col));
    g.fillStyle=grad;
    g.fillRect(x-r,y-r,2*r,2*r);
  }
  // 從水底向上看。預繪折射的光柱和波面，潛入時隨鏡頭一起移動。
  function ocean() {
    const g=layer(W,1100),r=SIM.rng(127);
    const blue=g.createLinearGradient(0,0,0,1100);
    blue.addColorStop(0,'#1a8fa4');blue.addColorStop(.25,'#084663');
    blue.addColorStop(.66,'#082343');blue.addColorStop(1,'#05112b');
    g.fillStyle=blue;g.fillRect(0,0,W,1100);
    wash(g,800,-130,870,[[0,'#bdfff5'],[.5,'#23bacc40'],[1,'#11548700']]);
    for(let i=0;i<160;i++) {
      const x=r()*W,u=x+(x-790)*1.25,w=3+r()**3*96;
      const grad=g.createLinearGradient(0,0,0,400+r()*700);
      grad.addColorStop(0,'#acffff');grad.addColorStop(1,'#5ce5ff00');
      g.globalAlpha=.016+r()**2*.135;
      g.fillStyle=grad;g.beginPath();
      g.moveTo(x,0);g.lineTo(x+w,0);g.lineTo(u+w*2.7,1080);g.lineTo(u,1080);g.fill();
    }
    for(let i=0;i<1950;i++) {
      const x=r()*W,y=1+r()**3*90;
      g.globalAlpha=(1-y/92)*r()*.55;g.fillStyle=r()<.5?'#09517a':'#b9fff8';
      g.beginPath();g.ellipse(x,y,5+r()*66,1+r()*3.4,sin(x*.016)*.065,0,TAU);g.fill();
    }
    return g.canvas;
  }
  function air(g,h,t) {
    const r=SIM.rng(506);
    const sky=g.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#05132f');sky.addColorStop(.7,'#143e65');sky.addColorStop(1,'#54a2b6');
    g.fillStyle=sky;g.fillRect(0,0,W,h+2);
    g.save();
    for(let i=0;i<210;i++) {
      const x=r()*W,y=r()*h*.79,w=1+r()**3*2;
      g.globalAlpha=r()*.63;g.fillStyle='#cbfaff';g.fillRect(x,y,w,w);
    }
    wash(g,800,h,560,[[0,'#bdffff99'],[1,'#82cbff00']]);
    for(let i=0;i<400;i++) {
      const x=r()*W,y=h-r()**3*55;
      g.globalAlpha=.06+r()*.23;
      g.fillStyle=i%3?'#c7fcff':'#062752';
      g.beginPath();g.ellipse(x,y+2*sin(x*.04+t),r()*95,1+r()*2,.01,0,TAU);g.fill();
    }
    g.restore();
  }
  function impact(g,h,t) {
    if(t<0||t>1.85) return;
    const r=SIM.rng(322);
    g.save();
    for(let i=0;i<6;i++) {
      const u=t-i*.085;
      if(u<0)break;
      g.globalAlpha=(1-ramp(0,1.4,u))*.85;
      g.beginPath();g.ellipse(800,h,45+u*440,3+u*28,0,0,TAU);
      g.strokeStyle='#e1ffff';g.lineWidth=3;g.stroke();
    }
    for(let i=0;i<196;i++) {
      const side=i%2?1:-1,v=r(),dx=side*(30+t*(80+r()*360));
      const y=h+t*(720*t-170-385*v);
      g.globalAlpha=.38*(1-ramp(h-5,h+18,y));
      g.fillStyle='#ddffff';g.beginPath();
      g.ellipse(800+dx,y,1+r()*3,1+r()*7,side*.6,0,TAU);g.fill();
    }
    for(let i=0;i<118;i++) {
      const delay=r()*.51,u=t-delay,dx=(r()-.5)*(116+t*163),rise=r()*160;
      const y=h+16+delay*790-rise*u,radius=1+r()**4*9;
      if(u<0||y<h)continue;
      const x=800+dx+12*sin(i+u*5);
      g.globalAlpha=.62*(1-ramp(.25,1.35,u));
      g.strokeStyle='#83f9ff';g.lineWidth=1.5;
      g.beginPath();g.arc(x,y,radius,0,TAU);g.stroke();
      g.fillStyle='#f1ffff';g.beginPath();g.arc(x-radius*.3,y-radius*.62,radius*.24,0,TAU);g.fill();
    }
    g.restore();
  }
  let active=false;
  function intro() {
    const {intro:mode,introTitle:title='',introSub:sub=''}=document.body.dataset;
    const stage=document.getElementById('stage'),card=mode==='card';
    if(active||!stage||(!card&&mode!=='open')||new URLSearchParams(location.hash.slice(1)).has('k')) return;
    active=true;
    const d=min(2,devicePixelRatio||1),g=layer(Math.round(W*d),Math.round(H*d)),el=g.canvas;
    el.style.cssText='position:absolute;inset:0;width:1600px;height:900px;z-index:10000;background:#05132b;touch-action:manipulation;cursor:pointer';
    el.setAttribute('aria-label',[title,sub,card?'':'點一下開始'].filter(Boolean).join('，'));
    el.setAttribute('role',card?'img':'button');el.tabIndex=card?-1:0;
    stage.appendChild(el);
    g.scale(el.width/W,el.height/H);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sea=ocean(),bead=layer(96,96),rng=SIM.rng(99);
    wash(bead,48,48,48,[[0,'#ffffff'],[.14,'#d1ffff'],[.26,'#72fff7bd'],[.54,'#3ccaff44'],[1,'#2d8eff00']]);
    const stars=Array.from({length:reduced?410:1040},()=>{
      const x=rng()*W,y=rng()*H,z=rng()**3;
      return {x,y,z,a:rng()*TAU,start:3.28+Math.hypot(x-800,y-290)/520+rng()*1.4};
    });
    function dot(x,y,r) {g.drawImage(bead.canvas,x-r,y-r,r*2,r*2)}
    function words(text,y,size,space,color) {
      if(!text)return;
      g.save();
      g.font='900 '+size+'px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
      g.fillStyle=color;g.shadowColor='#001328';g.shadowBlur=16;
      const chars=Array.from(text),widths=chars.map(s=>g.measureText(s).width);
      const width=widths.reduce((a,b)=>a+b)+space*(chars.length-1);
      g.translate(800,y);g.scale(min(1,1450/width),1);
      let x=-width/2;
      chars.forEach((s,i)=>{g.fillText(s,x,0);x+=widths[i]+space});
      g.restore();
    }
    function draw(seconds) {
      const t=card?6.3+seconds:seconds,hit=t-.94,u=max(0,hit);
      const still=reduced?.24:1,depth=ramp(1.22,3.75,t);
      const h=412-(reduced?170:558)*ramp(1.15,2.8,t)+3*sin(t*2);
      g.globalAlpha=1;
      g.drawImage(sea,0,h);
      if(h>0) air(g,h,t);
      if(reduced&&depth>0) {g.globalAlpha=depth;g.drawImage(sea,0,-146)}
      g.globalAlpha=.16*depth+.55*ramp(2.1,5.1,t);
      g.fillStyle='#030b23';g.fillRect(0,0,W,H);
      g.globalAlpha=1;
      const z=ramp(1.12,4.16,t);
      const bx=800+sin(u*1.66)*46*(1-z)*still;
      const by=hit<0?-189+465*(t/.94)**2:276+340*(1-exp(-u*2.93))-326*ramp(1.33,4.18,t);
      const size=.57*(1-z)+.017;
      if(t<4.18) {
        g.save();g.globalAlpha=1-ramp(3.48,4.18,t);
        const angle=(.13+.35*min(t,1)+.72*sin(u*1.9))*still;
        OCEAN.drawBottle(g,bx,by,540*size,angle);
        g.restore();
        impact(g,h,hit);
      }
      g.save();g.globalCompositeOperation='lighter';
      const clock=seconds*still;
      for(const s of stars) {
        const show=ramp(s.start,s.start+.8,t);
        if(!show)continue;
        const wave=sin(clock*.81+s.a);
        const quiet=1-.79*ramp(300,398,s.y)*ramp(625,492,s.y)*ramp(754,456,Math.abs(s.x-800));
        g.globalAlpha=show*quiet*(.55+.29*wave);
        dot(s.x+wave*(3+14*s.z),s.y+cos(clock*.47+s.a)*(6+18*s.z),2.4+10*s.z);
      }
      const birth=ramp(3.23,4.03,t);
      if(birth) {
        g.globalAlpha=birth;
        const pulse=sin(clock*1.4);
        wash(g,bx,by,176,[[0,'#50ecff85'],[.33,'#1db0f433'],[1,'#1a79ff00']]);
        dot(bx,by,22+pulse*3);
        g.globalAlpha*=.6;
        for(let i=0;i<3;i++) {
          g.beginPath();g.ellipse(bx,by+4,46+i*30+pulse*3,6+i*4,0,0,TAU);
          g.lineWidth=1.8;g.strokeStyle=['#8bfffa','#4adceca0','#5aeaff50'][i];g.stroke();
        }
      }
      g.restore();
      const show=card?ramp(0,.45,seconds):ramp(4.43,5.51,t);
      if(show) {
        g.globalAlpha=show;
        words(title,486+18*(1-show)*still,108,15,'#efffff');
        g.globalAlpha=card?show:ramp(4.84,5.76,t);
        words(sub,572,35,7,'#9aebea');
        if(!card) {
          g.globalAlpha=ramp(5.25,6,t)*(.86+.12*cos(clock*2));
          words('點一下開始',807,29,6,'#fff1cc');
        }
      }
      g.globalAlpha=1;
    }
    let raf,last,age=0,end=null;
    function finish() {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange',visibility);
      document.removeEventListener('keydown',key,true);
      el.removeEventListener('click',leave);
      el.remove();el.width=0;active=false;
    }
    function frame(now) {
      age+=last==null?0:max(0,now-last)/1000;
      last=now;
      const alpha=max(card?ramp(1.52,2,age):0,end==null?0:ramp(end,end+.65,age));
      if(alpha===1){finish();return}
      draw(age);el.style.opacity=1-alpha;
      raf=requestAnimationFrame(frame);
    }
    function visibility() {
      cancelAnimationFrame(raf);last=null;
      if(!document.hidden)raf=requestAnimationFrame(frame);
    }
    function leave() {
      if(end!=null)return;
      end=age;
      // 保留 window 上 fx.js 的 pointerdown 解鎖與靜音判斷。
      window.FX?.sfx?.(card?'act':'intro');
    }
    function key(e) {
      if(![' ','Enter','ArrowRight','ArrowLeft','Escape','Tab'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      if(e.key!=='Tab'&&!e.repeat)leave();
    }
    el.addEventListener('click',leave);
    document.addEventListener('keydown',key,true);
    document.addEventListener('visibilitychange',visibility);
    draw(0);visibility();
  }
  OCEAN.intro=intro;
  intro();
})();
