// 「一個瓶子的去向」海洋畫面。先載入 data.js、sim.js。
(function () {
  'use strict';
  const W = 1040, H = 860, TAU = Math.PI * 2;
  const {sin, cos, floor, sqrt, min, max, abs} = Math;
  const clamp = x => min(1, max(0, x));
  const mix = (a,b,t) => a + (b-a)*t;
  const smooth = t => (t=clamp(t), t*t*(3-2*t));
  const ramp = (a,b,x) => smooth((x-a)/(b-a));
  const mod = (n,d) => n - d*floor(n/d);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let c, dpi, map, current, sea, old, last, raf, time = 0, fade = 1;
  let scene = '', signature, p = {}, view = 0, run, budget, reduced = motion.matches;
  let frameCost=0, lightMode=false;

  function surface(w=W,h=H,d=1) {
    const el = document.createElement('canvas');
    el.width = Math.round(w*d);
    el.height = Math.round(h*d);
    const g = el.getContext('2d');
    g.scale(el.width/w,el.height/h);
    g.lineJoin = g.lineCap = 'round';
    return g;
  }
  function gradient(g,x,y,u,v,colors,r=0) {
    const grad = r ? g.createRadialGradient(x,y,0,x,y,r) : g.createLinearGradient(x,y,u,v);
    colors.forEach((color,i) => grad.addColorStop(i/(colors.length-1),color));
    return grad;
  }
  function disc(g,x,y,r,color) {
    g.beginPath(); g.arc(x,y,r,0,TAU); g.fillStyle=color; g.fill();
  }
  function glow(g,x,y,r,color) {
    g.fillStyle=gradient(g,x,y,0,0,[color,color.slice(0,7)+'00'],r);
    g.fillRect(x-r,y-r,2*r,2*r);
  }
  function stroke(g,color,width,path) {
    g.strokeStyle=color; g.lineWidth=width;
    if(path) g.stroke(path); else g.stroke();
  }
  function line(g,points,color,width) {
    g.beginPath();
    for(let i=0;i<points.length;i+=2) g.lineTo(points[i],points[i+1]);
    stroke(g,color,width);
  }
  function shape(g,d,fill,edge,w=1) {
    const path=new Path2D(d);
    if(fill){g.fillStyle=fill; g.fill(path)}
    if(edge) stroke(g,edge,w,path);
    return path;
  }
  function ring(g,x,y,r,color,w) {
    g.beginPath(); g.arc(x,y,r,0,TAU); stroke(g,color,w);
  }
  function sprite(colors) {
    const g=surface(64,64);
    disc(g,32,32,32,gradient(g,32,32,0,0,colors,32));
    return g.canvas;
  }
  const light=sprite(['#f4ffff','#75faffd9','#32dff977','#299cff30','#436aff10','#254eff00']);
  const ember=sprite(['#fff8cc','#ffdd88df','#ffad4577','#ff803322','#ff602000']);
  const violet=sprite(['#ffffff','#b7cbff','#839fff66','#635aff22','#5744ff00']);
  function spark(g,x,y,r,img=light) {
    g.drawImage(img,x-r,y-r,r*2,r*2);
  }

  // 固定的弧形經緯網。先還原經度，再扣除緯線的彎曲量。
  function project(lon,lat) {
    const u=lon-182.5;
    return [520+6.64*u,800-11.2*lat-.010*u*u];
  }
  function unproject(x,y) {
    const u=(x-520)/6.64;
    return [182.5+u,(800-y-.010*u*u)/11.2];
  }

  // 標記獨立於場景快照。拖曳沿用原圖釘的進場時間，停止變動後保留畫布。
  const font='"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
  const hualien=project(121.6,23.98);
  const afloat=[hualien[0]+46,hualien[1]+14];
  const mapScene=()=>['still','flow','drift','budget','gyre'].includes(scene);
  let ink, markKey='', labels=[], layout=[], dirty=true, repaint=true;
  function marks(items=[]) {
    const key=JSON.stringify(items);
    if(key===markKey) return;
    markKey=key;
    const rest=labels.slice();
    labels=items.map(m=>{
      const i=rest.findIndex(a=>a.kind===m.kind && (m.kind==='pin' ||
        (a.lon===m.lon && a.lat===m.lat && (a.text===m.text || m.kind==='callout'))));
      const prior=i<0?null:rest.splice(i,1)[0];
      return {...m,alpha:prior?.alpha||0,age:prior?.age||0};
    });
    if(mapScene()) for(const a of rest) if(a.alpha>0) {a.out=true;labels.push(a)}
    dirty=repaint=true;
  }
  function arrange() {
    dirty=false;
    const lens=run?.lens, obstacles=[];
    const box=(x,y,w,h)=>({x,y,w:w/2,h:h/2});
    if(scene==='gyre' && diagram) obstacles.push(...diagram.tags);
    if(scene==='still') obstacles.push(box(...afloat,46,54));
    const hit=(a,b)=>abs(a.x-b.x)<a.w+b.w+6 && abs(a.y-b.y)<a.h+b.h+6;
    const dist=(a,x,y)=>Math.hypot(max(0,abs(a.x-x)-a.w),max(0,abs(a.y-y)-a.h));
    const items=labels.map(m=>{
      const [x,y]=project(m.lon,m.lat);
      return {m,x,y};
    });
    if(lens) {
      // 避免放大窗遮掉恰好落在下方的預測點。只在標記改變時選位。
      const sites=[[535,571],[780,486],[531,264],[265,545],[794,260]];
      const score=([x,y])=>min(Math.hypot(x-lens.src[0],y-lens.src[1])-320,
        ...items.filter(a=>!a.m.out).map(a=>Math.hypot(x-a.x,y-a.y)-282));
      [lens.x,lens.y]=sites.find(s=>score(s)>0)||sites.sort((a,b)=>score(b)-score(a))[0];
      for(const {m} of items.slice()) if(m.kind==='pin') {
        const [u,v]=lens.zoom(m.lon,m.lat);
        if(Math.hypot(u-202,v-202)<=199)
          items.push({m,x:lens.x+(u-202)*lens.scale,y:lens.y+(v-202)*lens.scale,inside:true});
      }
    }
    if(run) {
      // 圖釘尖端必須對準原座標。學生若點到讀數區，改挪讀數。
      const slots=[[885,781],[885,80],[160,781],[520,80]];
      const slot=slots.find(([x,y])=>{
        const rect=box(x,y,260,80);
        return (!lens||dist(rect,lens.x,lens.y)>239) &&
          !items.some(a=>a.m.kind!=='callout'&&dist(rect,a.x,a.y)<45);
      })||slots[0];
      run.clock=box(...slot,260,80);
      obstacles.push(run.clock);
      if(run.outlets) for(const {x,y} of run.outlets) obstacles.push(box(x,y,63,63));
      if(run.done && !run.outlets) for(const {s} of run.groups) {
        obstacles.push(box(...project(s.lon[0],s.lat[0]),34,34));
        if(lens) {
          const [u,v]=lens.zoom(s.lon[0],s.lat[0]);
          obstacles.push(box(lens.x+(u-202)*lens.scale,lens.y+(v-202)*lens.scale,67,67));
        }
      }
    }
    for(const a of items) if(a.m.kind!=='callout') obstacles.push(box(a.x,a.y,21,21));
    layout=[];
    // 優先排圖釘，先試指定位置，再從近到遠沿同心圓尋找空位。
    items.sort((a,b)=>Number(b.m.kind==='pin')-Number(a.m.kind==='pin'));
    for(const {m,x,y,inside} of items) {
      const pin=m.kind==='pin', big=m.kind==='callout';
      const size=big?28:24;
      ink.font='900 '+size+'px '+font;
      const w=min(1000,Math.ceil(ink.measureText(m.text).width)+(big?42:23)),h=big?56:39;
      const valid=b=>{
        if(b.x-b.w<9||b.x+b.w>1031||b.y-b.h<9||b.y+b.h>819) return false;
        if(lens) {
          if(inside) {
            if(Math.hypot(abs(b.x-lens.x)+b.w,abs(b.y-lens.y)+b.h)>219) return false;
          } else if(dist(b,lens.x,lens.y)<239) return false;
        }
        return !obstacles.some(o=>hit(b,o));
      };
      let px=x,py=y;
      if(pin) {
        // 最底下一列也接受觸控。保留原落點，必要時延長針身，讓針頭高於出處。
        head: for(const length of [42,56,78,104]) {
          for(const angle of [-2.42,-2.15,-1.05,2.22,1.05,Math.PI,0,-1.57,1.57]) {
            px=x+length*cos(angle);py=y+length*sin(angle);
            if(valid(box(px,py,28,28))) break head;
          }
        }
        obstacles.push(box(px,py,32,32));
      }
      const dx=m.dx??(pin?(px<x?-1:1)*(w/2+26):0),dy=m.dy??(pin?0:big?-100:-43);
      const fit=(v,lo,hi)=>max(lo,min(hi,v));
      let b=box(fit(px+dx,10+w/2,1030-w/2),fit(py+dy,10+h/2,818-h/2),w,h);
      if(!valid(b)) {
        const start=Math.atan2(dy,dx);
        search: for(let r=44;r<1400;r+=14) for(let j=0;j<24;j++) {
          const t=start+(j%2?1:-1)*Math.ceil(j/2)*TAU/24;
          const candidate=box(px+r*cos(t),py+r*sin(t),w,h);
          if(valid(candidate)){b=candidate;break search}
        }
      }
      obstacles.push(b);
      layout.push({m,x,y,px,py,b,pin,big,size,inside});
    }
  }
  function leader(g,x,y,b,hue) {
    line(g,[x,y,b.x,b.y],'#041329',5);
    line(g,[x,y,b.x,b.y],hue,2);
  }
  function placeDot(g,x,y) {
    disc(g,x,y,7,'#041425');disc(g,x,y,4.6,'#e3ffff');
  }
  function drawMarks(dt) {
    if(dirty) arrange();
    if(!repaint) return;
    const g=ink;
    g.clearRect(0,0,W,H);
    repaint=false;
    for(const m of labels) {
      m.age+=dt;
      m.alpha=clamp(m.alpha+(m.out?-1:1)*dt/.3);
      if(m.out?m.alpha>0:m.age<.38 || m.alpha<1) repaint=true;
    }
    if(labels.some(m=>m.out&&!m.alpha)) {
      labels=labels.filter(m=>!m.out||m.alpha);
      dirty=repaint=true;
    }
    g.save();
    g.beginPath();g.rect(0,0,W,824);g.clip();
    for(const {m,px,py,b,pin,big,size,inside} of layout) {
      const hue=pin?'#ff9879':big?'#ffda93':'#abeaf4';
      g.save();g.globalAlpha=smooth(m.alpha);
      if(inside) {
        g.beginPath();g.arc(run.lens.x,run.lens.y,226,0,TAU);g.clip();
      }
        if(pin||(!big&&!run)) leader(g,px,py,b,hue);
      g.translate(b.x,b.y);
      const w=b.w,h=b.h;
      g.beginPath();
      for(const [u,v] of [[-w+8,-h],[w,-h],[w,h-8],[w-8,h],[-w,h],[-w,-h+8]])g.lineTo(u,v);
      g.closePath();g.fillStyle='#051628f5';g.fill();
      stroke(g,pin||big?hue:'#6298ac',pin||big?2:1.4);
      if(big) line(g,[-w+15,h,w-15,h],hue,3);
      g.font='900 '+size+'px '+font;g.textAlign='center';
      g.fillStyle=pin?'#ffb79b':big?hue:'#f1ffff';
      g.fillText(m.text,0,size*.35,w*2-16);
      g.restore();
    }
    for(const {m,x,y,px,py,pin,big} of layout) {
      if(big) continue;
      g.save();g.globalAlpha=smooth(m.alpha);
      if(pin) {
        const drop=reduced?0:-37*(1-ramp(0,.23,m.age))+4*sin(Math.PI*ramp(.23,.36,m.age));
        g.translate(x,y+drop);g.rotate(Math.atan2(py-y,px-x)+Math.PI/2);
        const extra=Math.hypot(px-x,py-y)-42;
        if(extra>1) {
          line(g,[0,0,0,-extra-3],'#261323',6);
          line(g,[0,0,0,-extra-3],'#ff9879',3);
          g.translate(0,-extra);
        }
        shape(g,'M0 0 Q-16 -28 -16 -42 A16 16 0 1 1 16 -42 Q16 -28 0 0Z','#ff795b','#261323',4);
        ring(g,0,-42,12,'#ffb592',3);
        disc(g,0,-42,7,'#441f31');disc(g,-4,-48,3,'#fff3cb');
        disc(g,0,0,3,'#fff0cb');
      } else if(!run) placeDot(g,x,y);
      g.restore();
    }
    g.restore();
  }

  // 僅用在靜態底圖的多尺度明暗紋理，沒有方向、速度或時間資訊。
  function texture(g,w,h,seed,strength) {
    const r=SIM.rng(seed);
    g.save();
    for(let n=5;n<1100;n*=3) {
      const tile=surface(n,n), data=tile.createImageData(n,n);
      for(let i=0;i<data.data.length;i+=4) {
        const v=r();
        data.data[i]=v>.5?90:1;
        data.data[i+1]=v>.5?202:7;
        data.data[i+2]=v>.5?242:36;
        data.data[i+3]=abs(v-.5)*255;
      }
      tile.putImageData(data,0,0);
      g.globalAlpha=strength*(n<100?.095:.065);
      g.drawImage(tile.canvas,0,0,w,h);
    }
    g.restore();
  }
  function atlas(w,h,proj,d,global=false) {
    const g=surface(w,h,d);
    g.fillStyle=gradient(g,0,0,w*.28,h,['#0a1833','#082e4e','#061734','#05132b']);
    g.fillRect(0,0,w,h);
    glow(g,w*.23,h*.51,w*.42,'#045f7955');
    glow(g,w*.78,h*.48,w*.45,'#214e9577');
    const path=new Path2D(), shore=new Path2D();
    // 全球圖保留多邊形的連續經度，在裁切線兩側各畫一次，避免橫跨整幅地圖的假海岸。
    const land=global?WORLD_DATA.land:OCEAN_DATA.land;
    for(const offset of global?[0,360]:[0]) for(const poly of land) {
      const at=([lon,lat])=>proj(lon+offset,lat);
      path.moveTo(...at(poly[0]));
      shore.moveTo(...at(poly[0]));
      for(let i=1;i<poly.length;i++) {
        const pt=at(poly[i]);
        path.lineTo(...pt);
        // 楚科奇半島沿換日線切成兩塊，接縫不是海岸。
        if((abs(poly[i-1][0])===180 && abs(poly[i][0])===180) ||
          (global && poly[i][1]===-90 && poly[i-1][1]===-90)) shore.moveTo(...pt);
        else shore.lineTo(...pt);
      }
      path.closePath();
    }
    for(const [width,color] of [[82,'#0d8ab515'],[41,'#0cc1d414'],[19,'#15daed26'],[8,'#2de4ff33']])
      stroke(g,color,global?width*.48:width,shore);
    g.fillStyle=gradient(g,0,0,0,h,['#223450','#235263','#16465a','#213956']);
    g.fill(path);
    g.save(); g.clip(path);
    stroke(g,'#07203180',23,shore);
    stroke(g,'#09253bf0',8,shore);
    texture(g,w,h,13,1.75);
    g.restore();
    texture(g,w,h,70,.96);
    if(global) {
      g.beginPath();
      for(let lon=30;lon<=375;lon+=15) {
        g.moveTo(...proj(lon,-90));g.lineTo(...proj(lon,90));
      }
      for(let lat=-90;lat<=90;lat+=15) {
        g.moveTo(...proj(20,lat));g.lineTo(...proj(380,lat));
      }
      stroke(g,'#9ae6ff1c',1.1);
      line(g,[0,proj(20,0)[1],W,proj(20,0)[1]],'#9ae6ff55',2);
    } else if(w===W) {
      g.beginPath();
      for(let lon=110;lon<=260;lon+=10) {
        g.moveTo(...proj(lon,-10)); g.lineTo(...proj(lon,75));
      }
      for(let lat=0;lat<=70;lat+=10) {
        g.moveTo(...proj(100,lat));
        for(let lon=102;lon<=265;lon+=2) g.lineTo(...proj(lon,lat));
      }
      stroke(g,'#9ae6ff22',1.15);
      for(let lon=110;lon<=260;lon+=10) for(let lat=0;lat<=70;lat+=10) {
        const [x,y]=proj(lon,lat);
        line(g,[x-3,y,x+3,y],'#a3f6ff55',1.5);
        line(g,[x,y-3,x,y+3],'#a3f6ff55',1.5);
      }
    }
    stroke(g,'#51ddee99',global?2.7:3.7,shore);
    stroke(g,global?'#abf6f5cc':'#b3f9fa',global?1.35:1.85,shore);
    return g.canvas;
  }
  function beacon() {
    const [x,y]=hualien, wave=.5+.5*sin(time*1.8);
    c.save(); c.globalAlpha=.68;
    spark(c,x,y,26+9*wave,ember);
    ring(c,x,y,16+6*wave,'#ffd486',2.5);
    c.restore();
    disc(c,x,y,7,'#ffaf42'); disc(c,x,y,4,'#fffadd');
    if(scene==='still') {
      const bx=afloat[0],by=afloat[1]+2.6*sin(time*1.25);
      glow(c,bx,by,44,'#43eaff63');
      drawBottle(c,bx,by,48,.53+.15*sin(time*.9),{map:true});
    }
  }

  // 沿平均流線向前與向後積分，以弧長取樣。流速決定光絲的亮度及亮端行進速度。
  function thread(lon,lat,sample) {
    let strength=0;
    const points=[];
    for(const dir of [-1,1]) {
      let x=lon,y=lat;
      for(let i=0;i<22;i++) {
        if(!sample && !SIM.isOcean(x,y)) break;
        const [u,v]=sample?sample(x,y):SIM.vel(x,y), speed=Math.hypot(u,v);
        if(speed<.009) break;
        strength+=speed;
        points.push(sample?worldXY(x,y):project(x,y));
        const dx=u/cos(y*Math.PI/180), step=dir*(sample?.49:.23)/Math.hypot(dx,v);
        x+=dx*step; y+=v*step;
      }
      if(dir<0){points.reverse(); points.pop()}
    }
    if(points.length<9) return;
    const s=strength/points.length;
    const west=sample?0:ramp(170,143,lon)*ramp(14,23,lat)*ramp(43,35,lat);
    const power=clamp(s*(1.7+west*2));
    return {points, power, speed:3+min(34,s*(37+west*18))};
  }
  function streams(sample) {
    const r=SIM.rng(923), trails=[], g=surface(W,H,1);
    g.globalCompositeOperation='lighter';
    const count=reduced?1800:3800;
    for(let i=0;i<count+(sample?0:380);i++) {
      const local=i>=count;
      const lon=sample?20+r()*360:local?121+r()*39:105+r()*155;
      const lat=sample?-73+r()*154:local?19+r()*20:-5+r()*70;
      const f=thread(lon,lat,sample);
      if(!f || (local && f.power<.62)) continue;
      const {points:a,power:q}=f;
      f.phase=r(); f.tint=r();
      trails.push(f);
      g.beginPath();
      for(const pt of a) g.lineTo(...pt);
      g.globalAlpha=.085+q*.13;
      stroke(g,f.tint<.33?'#577bff':'#0aaeda',.75+q);
      if(q>.45) {
        g.globalAlpha=q*.045;
        stroke(g,'#09cfdc',5+q*5);
      }
    }
    return {bed:g.canvas,trails};
  }
  let ignition=0,wave;
  function flow(dt) {
    ignition+=dt;
    if(reduced||ignition>=1.96) {water(c,1);return}
    // 在實際流線上開曝光遮罩，從臺灣東岸循強流往日本，再向外掃過大洋。
    const g=wave||(wave=surface());
    g.clearRect(0,0,W,H);
    water(g,1);
    const f=ramp(.05,1.96,ignition),r=78+f*1220;
    const mask=g.createRadialGradient(129,476,max(0,r-205),129,476,r);
    mask.addColorStop(0,'#fff');mask.addColorStop(1,'#ffffff00');
    g.save();g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(0,0,W,H);g.restore();
    c.save();c.globalCompositeOperation='lighter';
    c.drawImage(g.canvas,0,0,W,H);c.restore();
  }
  function water(c,alpha,field) {
    const subtle=scene==='drift';
    if(!field) {
      if(!current || current.reduced!==reduced) current={...streams(),reduced};
      field=current;
    }
    if(subtle && run.backdrop && field.chart) c.drawImage(run.backdrop,0,0,W,H);
    else if(subtle||diagram) {
      // 示意圖與漂流各自合成海岸和靜態流線，保留不同的曝光值。
      const cache=diagram||field;
      if(!cache.chart) {
        const g=cache.base?cache.base.getContext('2d'):surface(W,H,dpi);
        if(!cache.base)g.drawImage(map,0,0,W,H);
        g.save();
        g.globalCompositeOperation='lighter';g.globalAlpha=alpha;
        g.drawImage(field.bed,0,0);g.restore();
        cache.chart=g.canvas;
      }
      c.drawImage(cache.chart,0,0,W,H);
    }
    c.save();
    c.globalCompositeOperation='lighter';
    c.globalAlpha=alpha;
    if(!subtle&&!diagram) c.drawImage(field.bed,0,0);
    const paths=Array.from({length:8},()=>new Path2D());
    const tails=Array.from({length:4},()=>new Path2D());
    const tips=Array.from({length:4},()=>new Path2D());
    for(let i=0;i<field.trails.length;i++) {
      const f=field.trails[i], {points:a,power:q}=f;
      // 漂流時只保留少量移動的亮端，避免光絲蓋過瓶子。
      const stride=subtle ? (run.outlets?24:lightMode?18:9) : diagram&&lightMode ? (q<.55?8:3) :
        q<.55 ? (lightMode?4:2) : 1;
      if(i%stride) continue;
      const len=6+floor(q*11), n=a.length+len;
      const end=mod(f.phase*n+time*f.speed,n), k=floor(end);
      const start=max(0,k-len), stop=min(k,a.length-1);
      if(start>=a.length) continue;
      const bin=min(3,floor(q*4)), path=paths[bin*2+(f.tint<.33?1:0)];
      if(!subtle) {
        const mid=min(stop,start+floor(len*.47));
        tails[bin].moveTo(...a[start]);
        for(let j=start+2;j<mid;j+=2) tails[bin].lineTo(...a[j]);
        tails[bin].lineTo(...a[mid]);
        path.moveTo(...a[mid]);
        for(let j=mid+2;j<stop;j+=2) path.lineTo(...a[j]);
        path.lineTo(...a[stop]);
      }
      if(k<a.length-1) {
        const x=mix(a[k][0],a[k+1][0],end-k),y=mix(a[k][1],a[k+1][1],end-k);
        if(!subtle) path.lineTo(x,y);
        const tip=tips[bin];
        tip.moveTo(...a[max(0,k-1)]); tip.lineTo(x,y);
        if(q>.49 || subtle) spark(c,x,y,subtle?4:2+q*3);
      }
    }
    for(let i=0;i<4;i++) {
      if(!subtle) {
        c.globalAlpha=alpha*(.22+.085*i);
        stroke(c,i>1?'#27dfdc':'#308ada',1.05+i*.28,tails[i]);
        c.globalAlpha=alpha*(.47+.13*i);
        stroke(c,i>1?'#55ffe5':'#24bde6',1.25+i*.36,paths[i*2]);
        stroke(c,i>1?'#50ebff':'#6195ff',1.25+i*.36,paths[i*2+1]);
      }
      c.globalAlpha=alpha*(.59+.13*i);
      stroke(c,i>1?'#dcffff':'#70efff',1.75+i*.36,tips[i]);
    }
    c.restore();
  }

  // 示意圖和漂流模擬分開。把投影後的曲線按弧長查表，讓光紋等速通過彎道。
  let diagram;
  const coral=['#ff644c','#ffad56','#fff2bc'], ice=['#339aff','#62e7ff','#eaffff'];
  function route(points) {
    const lengths=[0];
    for(let j=1;j<points.length;j++) {
      const [x,y]=points[j], [u,v]=points[j-1];
      lengths.push(lengths[j-1]+Math.hypot(x-u,y-v));
    }
    const len=lengths[lengths.length-1];
    let j=1;
    const samples=Array.from({length:Math.ceil(len/3)+1},(_,i)=>{
      const d=min(len,3*i);
      while(lengths[j]<d) j++;
      const [x,y]=points[j-1],[u,v]=points[j],a=Math.atan2(v-y,u-x);
      return {x:x+(d-lengths[j-1])*cos(a),y:y+(d-lengths[j-1])*sin(a),a};
    });
    return samples;
  }
  function curve(pts) {
    const a=pts.map(pt=>project(...pt)),out=[];
    for(let i=0;i<a.length-1;i++) {
      const u=a[max(i-1,0)],v=a[i],w=a[i+1],z=a[min(i+2,a.length-1)];
      for(let j=0;j<32;j++) {
        const t=j/32,s=1-t;
        out.push(v.map((q,k)=>mix(q,w[k],smooth(t))+
          .5*t*s*(s*(w[k]-u[k])-t*(z[k]-q))));
      }
    }
    out.push(a[a.length-1]);
    return route(out);
  }
  function arrowHead({x,y,a},size,palette) {
    c.save();c.translate(x,y);c.rotate(a);c.scale(size,size);
    const path='M0 0 L-35 -20 Q-31 -10 -28 0 Q-31 10 -35 20 Z';
    shape(c,path,'#04162b','#04162b',7);
    shape(c,path,gradient(c,-33,0,0,0,palette),palette[2],2);
    c.restore();
  }
  function highlights(path,palette,small) {
    c.save();
    const interval=small?61:92;
    c.lineDashOffset=-time*(small?38:65);
    for(const [n,w,col] of [[.5,small?3:7,palette[2]+'63'],[.15,small?2:3.5,palette[2]]]) {
      c.setLineDash([n*interval,(1-n)*interval]);stroke(c,col,w,path);
      c.lineDashOffset-=interval*.35;
    }
    c.restore();
  }
  function ribbon(samples,f,palette) {
    const end=Math.round((samples.length-1)*f);
    if(end<2) return;
    const scale=min(1,end/13),stop=max(1,end-Math.round(9*scale));
    const body=new Path2D(),spine=new Path2D();
    for(const side of [1,-1]) for(let j=0;j<=stop;j++) {
      const i=side>0?j:stop-j, {x,y,a}=samples[i];
      const r=side*(2+6.8*ramp(0,22,i)*ramp(-13,9,stop-i));
      body.lineTo(x-r*sin(a),y+r*cos(a));
      if(side>0) spine.lineTo(x,y);
    }
    body.closePath();
    const start=samples[0],tip=samples[end];
    stroke(c,palette[0]+'37',37,spine);
    stroke(c,'#04152dd6',7,body);
    c.fillStyle=gradient(c,start.x,start.y,tip.x,tip.y,[palette[0],palette[1],palette[0]]);
    c.fill(body);stroke(c,palette[2],1.6,body);
    highlights(spine,palette,false);
    arrowHead(tip,scale,palette);
  }
  // 文字的深色底板也交給地名避讓，圖例和地名分層進場。
  function tag(text,x,y,size,color) {
    c.font='900 '+size+'px '+font;
    const w=Math.ceil(c.measureText(text).width/2)+15,h=size/2+10;
    return {text,x:max(w+10,min(W-w-10,x)),y:max(h+10,min(817-h,y)),size,color,w,h};
  }
  function caption({text,x,y,size,color,w,h},alpha=1) {
    if(!alpha)return;
    c.save();c.globalAlpha*=alpha;c.translate(x,y);
    c.beginPath();
    for(const [u,v] of [[-w+9,-h],[w,-h],[w,h-9],[w-9,h],[-w,h],[-w,-h+9]])c.lineTo(u,v);
    c.closePath();c.fillStyle='#04152af5';c.fill();stroke(c,color+'99',1.8);
    c.font='900 '+size+'px '+font;c.textAlign='center';c.fillStyle=color;
    c.fillText(text,0,size*.35);c.restore();
  }
  // 僅用於示意圖的聚集點，無粒子數或濃度含義。
  function makeCluster(r,seed) {
    const rand=SIM.rng(seed),size=3*r,g=surface(size,size,2);
    g.translate(size/2,size/2);
    glow(g,0,0,r*1.3,'#5293ffab');glow(g,0,0,r*.71,'#58e8ffaf');
    g.globalCompositeOperation='lighter';
    for(let i=0;i<r*(reduced?1.9:3.4);i++) {
      const d=r*(.06+rand()**1.4),a=rand()*TAU+d*.08;
      const u=d*cos(a),v=d*sin(a);
      spark(g,u,v,2+rand()*5,i%4?violet:light);
      if(i%3===0)disc(g,u,v,1.5,'#caffff');
    }
    return (x,y)=>{
      c.save();c.translate(x,y);c.rotate(-.21+.06*sin(.32*time+seed));
      c.scale(1,.56);c.rotate(time*.035);
      c.globalCompositeOperation='lighter';
      c.globalAlpha*=.94+.06*sin(time+seed);
      c.drawImage(g.canvas,-size/2,-size/2,size,size);c.restore();
    };
  }
  function pacific() {
    const paths=p.currents.map(s=>curve(s.pts));
    const tags=paths.map((path,i)=>{
      const {x,y}=path[floor(path.length*.5)],s=p.currents[i];
      const [dx,dy]=[[105,17],[0,-61],[22,-187],[0,61]][i];
      return tag(s.name,x+dx,y+dy,29,s.warm?'#ffac81':'#91e3ff');
    });
    const [x,y]=project(p.center.lon,p.center.lat);
    tags.push(tag(p.center.text,x-192,y+8,28,'#e5ffff'));
    return {paths,tags,x,y,cluster:makeCluster(83,373)};
  }
  function gyre(dt) {
    water(c,.32);
    ignition+=dt;
    const {paths,tags,x,y}=diagram;
    const t=reduced?5:ignition/.8;
    paths.forEach((path,i)=>{
      const f=smooth(t-i);
      if(!f)return;
      const palette=p.currents[i].warm?coral:ice;
      // 折點之間保留箭頭的呼吸空間，用細光紋銜接前一段末端。
      const prev=paths[mod(i-1,paths.length)],a=prev[prev.length-1],b=path[0];
      const join=ramp(0,.25,t-(i||4));
      if(join) {
        const d=Math.hypot(b.x-a.x,b.y-a.y)*.4;
        c.save();c.globalAlpha=join*.8;c.setLineDash([3,9]);c.lineDashOffset=-time*32;
        c.beginPath();c.moveTo(a.x,a.y);
        c.bezierCurveTo(a.x+d*cos(a.a),a.y+d*sin(a.a),b.x-d*cos(b.a),b.y-d*sin(b.a),b.x,b.y);
        stroke(c,palette[2],3.5);c.restore();
      }
      ribbon(path,f,palette);
      const alpha=ramp(.38,.9,t-i);
      if(i===2) {
        const a=path[13],b=tags[i];
        c.save();c.globalAlpha=alpha;
        line(c,[b.x,b.y,b.x,b.y+47,a.x+17,a.y],'#05152b',5);
        line(c,[b.x,b.y,b.x,b.y+47,a.x+17,a.y],b.color,2.5);
        c.restore();
      }
      caption(tags[i],alpha);
    });
    const show=ramp(3.55,4.55,t);
    if(show) {
      c.save();c.globalAlpha=show;
      diagram.cluster(x,y);
      caption(tags[4]);c.restore();
    }
  }

  // 全球網格是有號的公分／秒。僅取有資料的相鄰格點，跨換日線時欄號循環。
  const worldX=W/360,worldY=4.3;
  const worldXY=(lon,lat)=>[(lon-20)*worldX,414-lat*worldY];
  const locate=({lon,lat})=>worldXY(20+mod(lon-20,360),lat);
  function worldSampler(data) {
    const {nx,ny,lon0,lat0,res,uvScale}=data;
    const decode=s=>Int8Array.from(atob(s),a=>a.charCodeAt(0));
    const east=decode(data.u),north=decode(data.v);
    return (lon,lat)=>{
      const x=mod((lon-lon0)/res,nx),y=(lat-lat0)/res;
      if(y<0||y>=ny-1)return [0,0];
      const i=floor(x),j=floor(y),fx=x-i,fy=y-j;
      let u=0,v=0,sum=0;
      for(let b=0;b<=1;b++) for(let a=0;a<=1;a++) {
        const k=(j+b)*nx+(i+a)%nx;
        if(east[k]===-128||north[k]===-128)continue;
        const w=(a?fx:1-fx)*(b?fy:1-fy);
        u+=east[k]*w;v+=north[k]*w;sum+=w;
      }
      return sum<.5?[0,0]:[u/(sum*uvScale),v/(sum*uvScale)];
    };
  }
  function worldChart() {
    if(typeof WORLD_DATA==='undefined') return null;
    const base=atlas(W,H,worldXY,dpi,true);
    const field=streams(worldSampler(WORLD_DATA));
    const loops=p.gyres.map((s,i)=>{
      const [x,y]=locate(s),rx=s.rx*worldX,ry=s.ry*worldY;
      const path=new Path2D();
      path.ellipse(x,y,rx,ry,0,0,s.cw?TAU:-TAU,!s.cw);
      path.closePath();
      const name=tag(s.name,x,y+(s.lat>0?-1:1)*(ry+53),25,'#e0fffa');
      return {x,y,ry,path,name,dir:s.cw?1:-1,cluster:makeCluster(min(rx*.41,ry*.84),850+i)};
    });
    const [x,y]=locate(p.here);
    return {base,field,loops,x,y,here:tag(p.here.text,x-76,y-34,26,'#ffdc97')};
  }
  function world(dt) {
    if(!diagram) {c.clearRect(0,0,W,H);return}
    ignition+=dt;
    const {field,loops,x,y,here}=diagram;
    water(c,.59,field);
    const mint=['#34dfc7','#9dffeb','#f2ffff'];
    loops.forEach(({x,y,ry,path,dir,name,cluster},i)=>{
      const f=reduced?1:ramp(i*.44,i*.44+.59,ignition);
      if(!f)return;
      c.save();c.globalAlpha=f;
      cluster(x,y);
      stroke(c,'#00ffc937',22,path);
      stroke(c,'#02152bf5',13,path);
      stroke(c,'#40efd4',8,path);
      highlights(path,mint,true);
      for(const side of [-1,1]) {
        const sign=-side*dir;
        arrowHead({x:x+sign*14,y:y+side*ry,a:sign>0?0:Math.PI},.82,mint);
      }
      caption(name);c.restore();
    });
    line(c,[here.x,here.y,x,y],'#061325',6);
    line(c,[here.x,here.y,x,y],'#ffdb83',2.8);
    spark(c,x,y,37,ember);
    const r=14+2*sin(time*2);
    ring(c,x,y,r,'#061325',7);ring(c,x,y,r,'#ffbd53',3.5);
    disc(c,x,y,6.5,'#ffea9d');caption(here);
  }

  // 只把來源的前 n 顆交給 SIM，未放出的尾段仍保留原始座標。
  function release() {
    const sources=p.sources || [{...SIM.HUALIEN,n:2000,seed:1}];
    const total=sources.reduce((n,a)=>n+(a.n||2000),0);
    let left=6000;
    const groups=sources.map((a,i)=>{
      const count=min(left-(sources.length-i-1),max(1,Math.round((a.n||2000)*min(1,6000/total))));
      left-=count;
      const s=SIM.release({...a,n:count});
      if(p.continuous) s.n=1;
      return {s,count,x:s.lon.slice(),y:s.lat.slice(),prev:s.n,path:[[s.lon[0],s.lat[0]]],history:[],angle:.53};
    });
    run={groups,day:0,elapsed:0,fraction:0,done:false,step:0};
    if(sources.length>1) run.outlets=sources.map(({lon,lat},i)=>outlet([lon,lat],i));
    if(p.days<=60 && sources.length===1) {
      const a=sources[0], off=abs(a.lon-122)<2 && abs(a.lat-24)<2;
      const zoom=(x,y)=>[202+(x-a.lon-(off?3:0))*23,202-(y-a.lat-(off?3:0))*26];
      const islands=new Path2D();
      for(const poly of OCEAN_DATA.land) {
        if(!poly.some(pt=>Math.hypot(...zoom(...pt).map(v=>v-202))<205)) continue;
        islands.moveTo(...zoom(...poly[0]));
        for(const pt of poly) islands.lineTo(...zoom(...pt));
        islands.closePath();
      }
      run.lens={zoom,islands,base:atlas(404,404,zoom,min(1.6,dpi*1.14)),src:project(a.lon,a.lat),
        scale:1.14,lon:a.lon+(off?3:0),lat:a.lat+(off?3:0)};
    }
  }
  function advance(dt) {
    if(run.done) return;
    const days=p.days||365, secs=p.secs||8;
    run.elapsed+=dt;
    // 十年鏡頭前段多留一點時間給黑潮，尾段輕緩收住。仍逐日積分。
    const f=clamp(run.elapsed/secs);
    const target=f===1?days:days*(days>=730&&!p.continuous ? f*(.29+f*(2.12-1.41*f)) : f);
    const goal=min(days,Math.ceil(target));
    const start=performance.now();
    // 每次只在整天邊界讓出主執行緒，避免掉格時一次補算數千天。
    while(run.step<goal) {
      for(const a of run.groups) {
        const {s,x,y,path,count}=a;
        if(s.day+1===goal) {
          x.set(s.lon); y.set(s.lat); a.prev=s.n;
        }
        SIM.step(s,1);
        if(p.continuous) s.n=1+floor((count-1)*s.day/days);
        if(!run.outlets) path.push([s.lon[0],s.lat[0]]);
        if(days>60 && s.day%(days>=730?12:4)===0) {
          // 回收最早的座標緩衝區，保留最近十筆實際取樣作為微弱的光絲。
          const trace=a.history.length<10?new Float32Array(count*2):a.history.shift();
          trace.n=s.n;
          for(let i=0;i<s.n;i++) {
            const u=s.lon[i]-182.5;
            trace[i*2]=520+6.64*u;trace[i*2+1]=800-11.2*s.lat[i]-.010*u*u;
          }
          a.history.push(trace);
        }
      }
      run.step++;
      if(performance.now()-start>12) break;
    }
    const exact=min(target,run.step);
    run.day=floor(exact);
    run.fraction=exact-run.day;
    run.done=run.day===days;
    return run.done;
  }
  function state() {
    if(scene!=='drift') return {scene};
    const {day,done,groups,fraction}=run;
    const n=groups.reduce((n,a)=>n+(fraction?a.prev:a.s.n),0);
    const lon=new Float32Array(n),lat=new Float32Array(n),hero=[];
    let k=0;
    for(const a of groups) {
      const num=fraction?a.prev:a.s.n;
      lon.set((fraction?a.x:a.s.lon).subarray(0,num),k);
      lat.set((fraction?a.y:a.s.lat).subarray(0,num),k);
      if(!run.outlets) hero.push({lon:lon[k],lat:lat[k]});
      k+=num;
    }
    return {scene,day,done,summary:SIM.summary({day,n,lon,lat}),hero};
  }
  // 所有來源先累加到同一張低解析度密度圖。用非線性亮度保留核心的星點。
  const haze=surface(W/4,H/4);
  const fog=haze.createImageData(W/4,H/4);
  const density=new Float32Array(fog.width*fog.height);
  const cloud=new Float32Array(density.length), temp=new Float32Array(density.length);
  // 滑動視窗做兩次方框模糊，外層曝光取自同一份粒子密度。
  function spread(src,r) {
    const w=fog.width,h=fog.height,m=1/(2*r+1);
    for(let y=0;y<h;y++) {
      let sum=0;
      for(let x=-r,k=y*w-r;x<w;x++,k++) {
        if(x+r<w) sum+=src[k+r];
        if(x>r) sum-=src[k-r-1];
        if(x>=0) temp[k]=sum*m;
      }
    }
    for(let x=0;x<w;x++) {
      let sum=0;
      for(let y=-r,k=x-r*w;y<h;y++,k+=w) {
        if(y+r<h) sum+=temp[k+r*w];
        if(y>r) sum-=temp[k-(r+1)*w];
        if(y>=0) cloud[k]=sum*m;
      }
    }
  }
  // 將歷史軌跡按弧長灑到半尺寸的光柵。相鄰點以二次曲線相接，
  // 每次有新取樣才更新，避免每格對數千條曲線做向量描邊。
  const silk=surface(W/2,H/2), rays=silk.createImageData(W/2,H/2);
  const energy=new Float32Array(W*H/4);
  function weave() {
    energy.fill(0);
    const every=reduced?5:run.outlets?(lightMode?7:4):3;
    for(const {history:h,s} of run.groups) {
      for(let i=0;i<s.n;i+=every) {
        for(let j=1;j<h.length-1;j++) {
          if(i>=h[j-1].n) continue;
          const k=i*2,u=h[j][k]/2,v=h[j][k+1]/2;
          const x0=h[j-1][k]/4+u/2,y0=h[j-1][k+1]/4+v/2;
          const x1=h[j+1][k]/4+u/2,y1=h[j+1][k+1]/4+v/2;
          const len=Math.hypot(u-x0,v-y0)+Math.hypot(x1-u,y1-v);
          if(!len) continue;
          const n=Math.ceil(len*(run.outlets ? .85 : 1.3)),amp=len/n*min(1,j/3,(h.length-j-1)/2);
          for(let l=0;l<n;l++) {
            const t=l/n,q=1-t,x=q*q*x0+2*q*t*u+t*t*x1,y=q*q*y0+2*q*t*v+t*t*y1;
            if(x<0||x>=519||y<0||y>=429) continue;
            const a=x-floor(x),b=y-floor(y),idx=floor(y)*520+floor(x);
            energy[idx]+=amp*(1-a)*(1-b);energy[idx+1]+=amp*a*(1-b);
            energy[idx+520]+=amp*(1-a)*b;energy[idx+521]+=amp*a*b;
          }
        }
      }
    }
    const rgb=rays.data;
    for(let j=0;j<energy.length;j++) {
      const e=energy[j],v=e/(2+e),k=j*4;
      rgb[k]=v*45;rgb[k+1]=v*87;rgb[k+2]=v*146;rgb[k+3]=255;
    }
    silk.putImageData(rays,0,0);
  }
  function voyage(path,pt,proj,lens) {
    // 長程航跡以短窗平均抑制日際鋸齒，兩端固定在真實座標。
    const step=lens||p.days<=60?1:p.days>=730?9:3;
    const track=new Path2D();
    let [u,v]=proj(...path[0]);
    track.moveTo(u,v);
    for(let j=step;j<run.day;j+=step) {
      let lon=0,lat=0,n=0;
      for(let k=j-step+1;k<=min(run.day,j+step-1);k++) {
        lon+=path[k][0];lat+=path[k][1];n++;
      }
      const [x,y]=proj(lon/n,lat/n);
      if(step===1) track.lineTo(x,y);
      else track.quadraticCurveTo(u,v,(u+x)*.5,(v+y)*.5);
      u=x;v=y;
    }
    track.quadraticCurveTo(u,v,...pt);
    stroke(c,'#160c24ce',5.6,track);
    stroke(c,'#ff873f',3.2,track);
    stroke(c,'#fff8b9',1.75,track);
  }
  const dots=new Float32Array(12000);
  function constellation(proj,lens) {
    const heroes=[], t=run.fraction||1;
    const w=fog.width;
    let count=0;
    // 密度和光絲共用一次曝光，前景的各顆粒子仍逐格移動。
    const wide=!lens && p.days>60;
    const interval=run.outlets ? (lightMode ? .16 : .112) : (lightMode ? .091 : .058);
    const refresh=!wide||run.exposure==null||(!run.frozen &&
      (run.done||run.elapsed-run.exposure>=interval));
    if(refresh) density.fill(0);
    c.save();
    for(const {s,x,y,prev,path,angle} of run.groups) {
      const n=run.fraction?prev:s.n;
      for(let i=0;i<n;i++) {
        const pt=proj(mix(x[i],s.lon[i],t),mix(y[i],s.lat[i],t));
        if(!run.outlets && i===0) heroes.push({path,pt,angle});
        const [u,v]=pt;
        if(u<0||v<0||u>W||v>H||(lens&&Math.hypot(u-202,v-202)>209)) continue;
        // 以來源內的固定索引取樣，別的河口新增粒子時不會換掉整批亮點。
        if(!run.outlets || i%(reduced?5:3)===0){dots[count++]=u;dots[count++]=v}
        if(!refresh) continue;
        const cx=u/4,cy=v/4;
        for(let j=max(0,floor(cy)-3);j<=min(fog.height-1,cy+3);j++) {
          const dy=j+.5-cy;
          for(let k=max(0,floor(cx)-3);k<=min(w-1,cx+3);k++) {
            const dx=k+.5-cx;
            const a=max(0,1-(dx*dx+dy*dy)*.085);
            density[j*w+k]+=a*a;
          }
        }
      }
    }
    if(refresh) {
      if(wide) {spread(density,7);spread(cloud,8)}
      for(let i=0;i<density.length;i++) {
        const k=i*4, v=density[i], core=v/(v+5);
        const outer=wide?cloud[i]/(cloud[i]+1.65):0;
        fog.data[k]=32*outer+core*(30+45*core);
        fog.data[k+1]=14*outer+core*(37+110*core);
        fog.data[k+2]=105*outer+core*109;
        fog.data[k+3]=255;
      }
      haze.putImageData(fog,0,0);
      if(wide) {
        weave();
        silk.globalCompositeOperation='lighter';
        silk.drawImage(haze.canvas,0,0,W/2,H/2);
        run.exposure=run.elapsed;
        run.frozen=run.done;
      }
    }
    if(run.outlets && wide) {
      // 緩存大面積的疊色。新密度圖完成後才合成，亮點和流線仍逐格移動。
      if(refresh) {
        const g=run.backdrop?run.backdrop.getContext('2d'):surface(W,H,dpi);
        g.globalCompositeOperation='source-over';g.drawImage(current.chart,0,0,W,H);
        g.globalCompositeOperation='lighter';g.drawImage(silk.canvas,0,0,W,H);
        run.backdrop=g.canvas;
        c.drawImage(run.backdrop,0,0,W,H);
      }
    } else {
      c.globalCompositeOperation='lighter';
      c.drawImage(wide?silk.canvas:haze.canvas,0,0,W,H);
      c.globalCompositeOperation='source-over';
    }
    const stride=run.outlets?2:(reduced || (lightMode && count>3000) ? 4 : 2);
    // 多源停格只保留最後一張星點層，河口與背景流線仍逐格動。
    if(!run.stars) {
      const g=run.outlets && run.done?surface(W,H,dpi):c;
      for(let j=0;j<count;j+=stride) {
        const i=j/2,u=dots[j],v=dots[j+1];
        const r=(i%17===0?8:i%5===0?5.6:3.25)*(lens?1.18:run.outlets?1.2:1);
        spark(g,u,v,r,i%4===0?violet:light);
        if(!(i%5)) disc(g,u,v,r*.29,'#eeffff');
      }
      if(g!==c) run.stars=g.canvas;
    }
    if(run.stars)c.drawImage(run.stars,0,0,W,H);
    if(lens) {
      stroke(c,'#071b34e0',5.7,run.lens.islands);
      stroke(c,'#b5ffff',2.3,run.lens.islands);
    }
    for(const {path,pt} of heroes) voyage(path,pt,proj,lens);
    // 漂過沖繩時讓瓶身在地名定位點之上。圖釘和文字仍在上層畫布。
    if(!lens) {
      c.save();c.beginPath();c.rect(0,0,W,824);c.clip();
      for(const {m,x,y,b,pin,big} of layout) if(!pin&&!big) {
        c.globalAlpha=smooth(m.alpha);
        leader(c,x,y,b,'#abeaf4');placeDot(c,x,y);
      }
      c.restore();
    }
    for(const {pt,path,angle} of heroes) {
      const [u,v]=pt;
      const r=(lens?36:20)+1.3*sin(2*time);
      glow(c,u,v,r*1.95,'#ff9c328f');
      disc(c,u,v,r,'#051629bf');
      ring(c,u,v,r,'#23172c',5);
      ring(c,u,v,r,'#ffcc70',2.5);
      const phase=time*.83+path[0][0];
      const roll=.28*sin(phase)+.21*sin(phase*.51);
      drawBottle(c,u,v,lens?61:32,angle+roll,{map:true});
    }
    c.restore();
  }
  function drift(dt) {
    // 只調整顯示角度。以當地年平均流向帶動瓶身，主圖和放大窗用同一個角度。
    if(!run.outlets) for(const group of run.groups) {
      const {s,angle}=group;
      const [east,north]=SIM.vel(s.lon[0],s.lat[0]);
      const turn=Math.atan2(east,north)-angle;
      const speed=min(1,Math.hypot(east,north)*4);
      group.angle+=Math.atan2(sin(turn),cos(turn))*(1-Math.exp(-dt*speed*(reduced?.18:.79)));
    }
    water(c,.18);
    constellation(project,false);
    if(run.outlets) pour(run.outlets,1,true);
    if(run.lens) {
      const {zoom,base,x,y,lon,lat,scale}=run.lens;
      c.save();
      // 將放大窗圓周逐點反投影回主圖，讓兩端對應同一段海岸。
      const edge=t=>project(lon+199*cos(t)/23,lat-199*sin(t)/26);
      c.beginPath();
      for(let i=0;i<=80;i++) c.lineTo(...edge(i*TAU/80));
      stroke(c,'#031c37',5);stroke(c,'#a2edff',2.4);
      const [cx,cy]=project(lon,lat),angle=Math.atan2(y-cy,x-cx);
      for(const t of [angle-1.95,angle+1.95]) {
        const pts=[...edge(t),x+227*cos(t),y+227*sin(t)];
        line(c,pts,'#041428a0',4);line(c,pts,'#a2edffcd',2);
      }
      c.translate(x,y);c.scale(scale,scale);
      ring(c,0,0,202,'#041428dd',12);
      ring(c,0,0,201,'#a2edff',3);
      c.beginPath(); c.arc(0,0,199,0,TAU); c.clip();
      c.translate(-202,-202);
      c.drawImage(base,0,0,404,404);
      constellation(zoom,true);
      c.restore();
    }
    const day=run.day;
    c.save();
    c.font='900 48px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
    c.textAlign='right'; c.fillStyle='#fff4ce';
    c.shadowColor='#021122'; c.shadowBlur=10;
    const msg=day<=730?'第 '+day+' 天':'第 '+floor(day/365)+' 年';
    c.fillText(msg,run.clock.x+107,run.clock.y+19);
    c.restore();
  }


  // 水下共用的折射光、懸浮物與水面。移動視點時，各深度平面分開滑動。
  function underwater(depth) {
    if(!sea) {
      const g=surface(W+100,H+200), r=SIM.rng(425);
      g.fillStyle=gradient(g,0,0,0,1020,['#197d9a','#074465','#082647','#051630','#06112a']);
      g.fillRect(0,0,1140,1060);
      glow(g,533,22,550,'#4bd4df99');
      for(let i=0;i<125;i++) {
        const x=r()*1300-100, w=r()**3*90+3, drift=(x-770)*.74;
        g.globalAlpha=.045+r()*.075;
        shape(g,`M${x} 0h${w}L${x+drift+2*w} 960h${-2*w}Z`,
          gradient(g,0,0,0,720+r()*260,['#9effff','#48c7ff00']));
      }
      g.globalAlpha=1;
      for(let i=0;i<2400;i++) {
        const x=r()*1140,y=r()**2*158;
        g.globalAlpha=.035+.35*(1-y/158)*r();
        g.beginPath(); g.ellipse(x,y,r()*50+3,.5+r()*3,.09*sin(x*.013+y),0,TAU);
        g.fillStyle=r()>.4?'#abffff':'#044068';g.fill();
      }
      g.globalAlpha=1;texture(g,1140,1060,32,.52);
      sea=g.canvas;
    }
    c.drawImage(sea,-50+22*sin(time*.33),-12-depth*77+6*sin(time*.48));
    c.fillStyle='rgba(1,10,32,'+min(.77,depth*.34)+')'; c.fillRect(0,0,W,H);
    glow(c,480+80*sin(time*.4),-45,620,'#39dff526');
  }
  function snow(count,offset,fall=0,scale=1) {
    const r=SIM.rng(601);
    c.save(); c.globalCompositeOperation='lighter';
    for(let i=0;i<(reduced?count*.46:lightMode?count*.7:count);i++) {
      const z=r()**3,phase=r()*TAU;
      const x=mod(r()*1120+sin(.28*time+phase)*(14+27*z)+time*(3+6*z),1120)-40;
      const y=mod(r()*950+cos(time*.43+phase)*9-offset*(.4+z)+time*fall*(.2+z),950)-45;
      const size=(.8+z*5)*scale*(.85+.15*sin(phase+time*1.3));
      c.globalAlpha=(.24+.67*r())*scale;
      if(size>1.8) spark(c,x,y,size*2.65,i%6?violet:light);
      c.fillStyle=i%13?'#bcfffb':'#ffc986';
      c.beginPath(); c.moveTo(x-size,y);
      c.lineTo(x+size*cos(phase+time*.45),y-size*.83); c.lineTo(x+size,y+size*.35);
      c.lineTo(x-size*.28,y+size*.56); c.fill();
    }
    c.restore();
  }
  // 近景的塑膠片、纖維、繩股與瓶蓋。明暗跟著薄片法線翻轉。
  const flakes=[
    new Path2D('M-1 -.5 L-.35 -.82 L.19 -.4 L.84 -.64 L.67 .53 L-.29 .84 L-.53 .27 Z'),
    new Path2D('M-.94 -.26 L.62 -.68 L1 -.16 L.41 .08 L.29 .58 L-.72 .44 Z'),
    new Path2D('M-1 .3 L-.24 -.69 L.24 -.34 L.85 -.46 L.45 .55 L-.42 .69 Z')
  ];
  function fragments(amount,deep) {
    const r=SIM.rng(71);
    for(let i=0;i<(reduced?95:185);i++) {
      const z=i<4?1:r()**2,phase=r()*TAU;
      const t=phase+time*(.26+r()*.29),f=cos(t),glint=Math.pow(abs(sin(t+.65)),14);
      const x=mod((i<4?[301,864,158,718][i]:r()*1160)+time*(2+z*4)+27*sin(t*.64),1160)-60;
      const y=mod((i<4?[440,690,866,281][i]:r()*1020)+23*sin(t)+
        (1-view)*(reduced?90:395)*(.45+z),1020)-80;
      const color=['#a6edff','#a8daca','#ffd2cc','#f7f1dd','#93cef7','#bdebd6'][i%6];
      const size=3.6+z*11;
      c.save();c.translate(x,y);c.rotate(phase+.42*sin(t*.7)+time*.063);
      c.globalAlpha=amount*(1-deep*.78)*(.56+.3*z+.14*glint);
      if(i<2) {
        const b=8+5*f;
        // 帶齒紋的圓蓋，口緣前後有厚度。
        c.beginPath();c.ellipse(0,5,19,b,0,0,TAU);c.fillStyle='#31526a';c.fill();
        stroke(c,i?'#98cfe7':'#e29a94',2.5);
        for(let j=-17;j<18;j+=3) {
          const h=b*sqrt(1-(j/19)**2);
          line(c,[j,h-4,j,h+4],i?'#95d2f6':'#faada0',1.6);
        }
        c.beginPath();c.ellipse(0,-4,19,b,0,0,TAU);
        c.fillStyle=i?'#488ac1':'#ce7169';c.fill();stroke(c,color,2);
        c.beginPath();c.ellipse(0,-4,15,b*.78,0,Math.PI,TAU);stroke(c,'#ffffffc5',1.8);
      } else if(i<4||i%4===0) {
        const rope=i<4,w=rope?49:size*2;
        c.beginPath();c.moveTo(-w,0);c.bezierCurveTo(-w*.4,w*.84*f,w*.6,-w*.72,w,w*.24);
        if(rope) {
          stroke(c,'#143749',7);stroke(c,'#78baad',5);
          c.setLineDash([2,4]);stroke(c,'#e6e3be',4);
        } else stroke(c,glint>.84?'#fff':color,1+z*1.45);
      } else {
        c.scale(size,size*(.13+.87*abs(f)));
        const piece=flakes[i%3];
        c.fillStyle=glint>.8?'#f2ffff':color;c.fill(piece);
        c.save();c.clip(piece);
        c.fillStyle=f>0?'#17598966':'#32629380';c.fillRect(-1,-1,.95,2);
        c.restore();
        stroke(c,glint>.58?'#ffffff':'#d8ffffba',1.3/size);
      }
      c.restore();
    }
  }
  function horizon(h) {
    const r=SIM.rng(895);
    c.fillStyle=gradient(c,0,0,0,h,['#071431','#123568','#3c83a2','#b2dfe2']);
    c.fillRect(0,0,W,h);
    for(let i=0;i<340;i++) {
      const x=r()*W,y=r()*h;
      if(y<h*.8) spark(c,x,y,r()**3*3.3+1,violet);
    }
    const moon=h-147;
    glow(c,676,moon,224,'#7ebcfa55'); glow(c,676,moon,90,'#c5f9ff99');
    disc(c,676,moon,29,'#e2fdff');
    for(let i=0;i<65;i++) {
      const x=r()*1200-80,y=h-9-r()**2*101;
      c.beginPath();c.ellipse(x,y,r()*150,1+r()*6,-.014,0,TAU);
      c.fillStyle=i%3?'#d5f7fc20':'#2b59872b';c.fill();
    }
    c.fillStyle=gradient(c,0,h,0,H,['#267798','#0c4167','#072844','#06132c']);
    c.fillRect(0,h,W,H-h);
    line(c,[0,h,W,h],'#99e0ef',2);
    for(let i=0;i<(lightMode||reduced?1500:2700);i++) {
      const z=r()**2, x=r()*1220-90;
      const phase=x*.019+time*(.46+r()*.44)+r()*TAU;
      const y=h+z*(H-h)+sin(phase)*z*6;
      const len=(.2+z)*(r()*96+14);
      c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(x+len*.36,y-6*z*sin(phase),x+len,y);
      const reflection=Math.exp(-(((x+len*.4-676+sin(phase)*22)/(27+z*130))**2));
      const a=reflection*(.35+.32*sin(phase)+.33*r());
      stroke(c,a>.14?'rgba(194,250,255,'+a+')':i%3?'#04173055':'#469ece44',.65+z*4*r());
    }
  }
  function net() {
    c.save();
    c.translate(479+58*sin(time*.082),395+17*cos(.18*time)+(2-view)*1000);
    c.rotate(-.16+.04*sin(time*.155));
    c.scale(1.55,1.55);
    // 摺疊網片共用同一組交點，結目隨網布一起起伏。
    for(let k=0;k<4;k++) {
      const knot=(i,j)=>{
        const u=i/28,v=j/14, a=u*10+k*2+time*.112;
        return [(u-.5)*(660-k*70)+sin(v*5+a)*32+cos(a*1.3)*24+v*55,
          (v-.5)*(285-k*28)+42*sin(a+.8*v)+62*cos(5*u+2*k)+sin(10*v+3*u)*15+22*k-37];
      };
      const grid=Array.from({length:15},(_,j)=>Array.from({length:29},(_,i)=>knot(i,j)));
      c.beginPath();
      for(let j=0;j<=14;j++) {
        const row=grid[j];c.moveTo(...row[0]);for(const pt of row)c.lineTo(...pt);
      }
      for(let i=0;i<=28;i++) {
        c.moveTo(...grid[0][i]); for(const row of grid)c.lineTo(...row[i]);
      }
      stroke(c,'#041222a8',4);
      stroke(c,['#367387','#488994','#67afb4','#a3d6c6'][k],1.45+k*.2);
      for(const j of [0,14]) {
        const row=grid[j];
        c.beginPath(); for(const pt of row)c.lineTo(...pt);
        stroke(c,'#062433',8); stroke(c,'#87bfae',4);
        c.setLineDash([3,5]);stroke(c,'#def5d7',3);c.setLineDash([]);
        if(k===0 && !j) for(let i=0;i<29;i+=4) {
          const [x,y]=row[i]; disc(c,x,y,10,'#693f36');disc(c,x-2,y-2,8,'#d99a68');
          disc(c,x-4,y-5,3,'#ffe0a9');
        }
      }
    }
    for(let j=0;j<13;j++) {
      const x=j*42-222, dy=sin(time*.22+j)*32;
      c.beginPath(); c.moveTo(x,0);
      c.bezierCurveTo(x+85,244+dy,x-170,260+dy,x-286,158+dy);
      c.bezierCurveTo(x-364,94+dy,x-434,199,x-664,210+dy);
      stroke(c,'#041625',j%4?3:9);stroke(c,j%4?'#6aa0a4':'#b9c9a6',j%4?1.5:4);
    }
    c.restore();
  }
  function soup() {
    const dive=ramp(.03,.82,view),deep=ramp(1,2,view);
    if(dive<1) horizon(339+5*sin(time*.52)-(reduced?45:295)*dive);
    if(dive>0) {
      c.save();
      if(!reduced && dive<1) {
        // 水線自下往上越過鏡頭；下半部先看見水下的折射光。
        const y=(1-dive)*(H+40)-20;
        c.beginPath();
        for(let x=0;x<=W;x+=8)c.lineTo(x,y+8*sin(x*.019+time*3)+3*sin(x*.064+time*4));
        stroke(c,'#a9fafd99',10);stroke(c,'#defdfd',3);
        c.lineTo(W,H);c.lineTo(0,H);c.clip();
        c.translate(0,y+20);
      } else c.globalAlpha=dive;
      underwater(.18+deep*1.55);
      c.translate(520,430);
      const z=1+(reduced?.035:.22)*deep;
      c.scale(z,z);c.translate(-520,-430);
      const alpha=ramp(.21,.85,view);
      if(deep>0) net();
      snow(2050,view*(reduced?65:420),2,alpha*(1-deep*.54));
      fragments(alpha,deep);
      c.restore();
    }
  }

  let reveal=0;
  // 背心袋兩側的薄膜折回形成雙層提把，挖空處能直接看見海水。
  function vest(index,a) {
    const flip=index%2?1:-1, r=SIM.rng(index+58);
    c.save();c.scale(flip,1);c.rotate(-.115+.08*sin(a*.62));
    c.transform(1,.026,.04*sin(a*.71),1,0,-9+8*sin(a*.37));
    const film=gradient(c,-99,0,99,0,['#aec0c49e','#fbf3e9e6','#97a4ac82',
      '#ebf2f0cd','#fffdf1ce','#a9b7b799','#f8eeeecc','#acbbc0c9']);
    for(const d of [-1,1]) {
      c.save();c.scale(d,1);
      c.transform(1,0,.046*sin(a+d),1,0,0);
      shape(c,'M29 -40 C49 -75 30 -147 50 -161 Q65 -170 81 -157 C94 -133 81 -85 93 -43 L75 -31 C65 -79 81 -140 66 -142 C49 -145 72 -65 54 -38Z',
        '#dbe1debb','#eef6ee',2.5);
      shape(c,'M38 -44 C53 -83 29 -154 57 -163 L65 -156 C44 -146 61 -76 47 -42Z M74 -152 C87 -150 78 -80 87 -42 L79 -44Z','#e25c6287');
      shape(c,'M57 -145 Q43 -143 53 -77 L48 -134Z M71 -153 Q82 -111 77 -81 L84 -117Z','#ffffffdb');
      line(c,[50,-156,66,-154,81,-151],'#fff9f3',2);
      c.restore();
    }
    // 後層袋口、前層的弧形封邊和側褶。
    shape(c,'M-91 -54 Q-73 -68 -39 -64 Q-12 -46 45 -62 L91 -55 L83 3H-84Z','#b3bfc6a6','#faf9ed',2.2);
    const body=shape(c,'M-90 -59 Q-65 -52 -42 -64 C-32 -27 29 -34 38 -62 Q58 -52 87 -65 L94 -44 L90 -26 Q109 56 87 131 L94 165 L68 159 Q19 171 -65 161 L-94 167 L-86 142 Q-104 87 -94 37 L-98 19Z',
      film,'#fff9ef',2.7);
    c.save();c.clip(body);
    for(let i=-4;i<=4;i++) {
      const x=i*22,bend=i*3+5*sin(a*.53+i);
      c.beginPath();c.moveTo(x-5,-73);c.bezierCurveTo(x+bend-3,1,x+bend-7,100,x-7,171);
      c.lineTo(x+5,171);c.bezierCurveTo(x+bend+6,93,x+bend+9,1,x+4,-73);
      c.fillStyle=i%2?'#e14c519c':'#f5706e8f';c.fill();
    }
    shape(c,'M-95 -67 L-68 -31 L-80 42 L-59 159 L-88 141Z M85 -58 L64 -36 L84 68 L61 159 L97 148Z','#3b364c55');
    shape(c,'M-86 159 L-72 108 L-65 149 L-22 161Z M60 154 L92 112 L84 161Z','#fffcf687');
    for(let i=0;i<32;i++) {
      const x=r()*192-96,top=i%2?-68:168;
      const y=top+(i%2?1:-1)*(38+r()*162);
      const dx=sin(i*17+a*.47)*13-x*.13;
      c.beginPath();c.moveTo(x,top);c.lineTo(x+dx*.46+6,(y+top)*.5);
      c.lineTo(x+dx,y);c.lineTo(x+dx*.6,(y+top)*.45);
      c.fillStyle=i%3?'#fffefa75':'#49445257';c.fill();
    }
    c.fillStyle=gradient(c,0,-60,0,166,['#f9e4e45a','#fffefe02','#fffafa42','#522c4338','#fffcf26e']);
    c.fillRect(-104,-70,208,250);
    shape(c,'M-95 151 Q-46 148 -24 154 Q45 160 95 150 M-94 156 Q-43 152 -20 158 Q45 164 95 155 M-47 -62 C-41 -25 29 -25 43 -61',
      null,'#fffaf0',2.5);
    c.setLineDash([2,3]);shape(c,'M-94 153 Q0 161 94 153',null,'#753f4e99',2);
    c.restore();c.restore();
  }
  function medusa(index,bag) {
    const a=time*1.27+index*2.12, hard=bag?smooth(reveal):0;
    const pulse=bag?sin(a+.6*sin(1.6*a)+.21*cos(2.47*a))*(1-.74*hard):sin(a);
    const r=SIM.rng(228+index);
    c.save();
    c.translate(130+index*260+sin(a*.53)*9,387+22*cos(a*.61));
    c.rotate(.12*sin(a*.42+index));
    c.scale(1+pulse*.05,1-pulse*.055);
    if(p.picked?.includes(index)) {
      c.beginPath();c.ellipse(0,24-30*hard,117,215+39*hard,0,0,TAU);
      stroke(c,'#ffbb4c33',13);stroke(c,'#ffdb86',4);
    }
    if(hard>0) {
      c.save();c.globalAlpha=hard;
      glow(c,0,-34,189,'#f9ebe444');
      vest(index,a);c.restore();
    }
    if(hard===1){c.restore();return}
    c.globalAlpha=1-hard;
    glow(c,0,-43,155,'#49e9ff45');
    c.save();
    for(let i=0;i<24;i++) {
      const x=(r()-.5)*151, h=64+r()*146, w=4+r()*9;
      c.beginPath();
      for(let j=0;j<=34;j++) {
        const t=j/34;
        const xx=x*(1-.45*t)+sin(11*t+a+i)*w*t+sin(6*t-a)*18*t;
        c.lineTo(xx,-22+h*t);
      }
      stroke(c,i%4?'#8debff80':'#a6f8ffbd',i%4?1.4:3);
      if(i%4===0) stroke(c,'#49e4ff3d',8);
    }
    for(let j=0;j<5;j++) {
      c.beginPath();
      const h=90+r()*57;
      for(let i=0;i<68;i++) {
        const t=i/67;
        c.lineTo((j-2)*16+sin(t*27+j+a)*6+sin(8*t-a)*12,-30+t*h);
      }
      stroke(c,'#5bddff42',12);stroke(c,'#dbffffac',2.7);
    }
    c.restore();
    // 提把與皺褶在逆光裡和觸手重疊，揭曉才增加稜角和反光。
    if(bag) {
      c.save(); c.globalAlpha*=.25;
      for(const dir of [-1,1]) {
        c.save(); c.scale(dir,1);
        shape(c,'M14 -44 Q15 23 25 91 C29 152 80 143 79 62 L88 -49 L58 -23 Q69 84 49 98 Q37 78 43 -40Z',
          '#e3f0ef73','#f6ffff',2.7);
        line(c,[29,-19,36,89,48,110,63,96,74,-28],'#f5ffffae',2);
        c.restore();
      }
      c.restore();
    }
    const top=-137+7*pulse;
    const bell=new Path2D();
    bell.moveTo(-91,-18);
    bell.bezierCurveTo(-99,top+31,-47,top,0,top);
    bell.bezierCurveTo(51,top,98,top+41,91,-18);
    for(let i=0;i<12;i++){
      const x=91-i*182/12,y=-18+15*sin(Math.PI*i/12)+(bag?(r()-.5)*8:0);
      bell.quadraticCurveTo(x-8,y+8,x-15.2,y);
    }
    bell.closePath();
    const cold=['#d4ffffe0','#51dbf66b','#4880db57','#80fffba6'];
    c.fillStyle=gradient(c,0,top,0,0,cold);c.fill(bell);
    stroke(c,'#a5ffff',3,bell);
    c.save(); c.clip(bell);
    for(let i=-6;i<=6;i++) {
      const x=i*15;
      c.beginPath(); c.moveTo(0,top);
      c.bezierCurveTo(x*.92,top+13,x*1.13,-81,x,6);
      stroke(c,'#aaffff78',1.65);
    }
    for(let i=0;i<155;i++) {
      const x=(r()-.5)*190, y=top+r()*138;
      disc(c,x,y,r()*1.65+.45,'#d8ffffb0');
    }
    for(let i=0;i<4;i++){
      c.beginPath();c.ellipse((i-1.5)*22,-77+6*cos(i*2),10,20,(i-1.5)*.4,0,TAU);
      stroke(c,'#dccfff9e',3);
    }
    if(bag) {
      c.globalAlpha*=.18;
      for(let i=0;i<22;i++){
        const x=(r()-.5)*184,y=-145+r()*110,b=x*.72+sin(i+time*.45)*26;
        c.beginPath(); c.moveTo(x,y);c.lineTo(b,20); c.lineTo(x+13,y+26);
        c.fillStyle=i%2?'#fffef479':'#3646547d';c.fill();stroke(c,'#f7fffacf',1.6);
      }
    }
    c.restore();
    spark(c,-31,top+13,12);
    c.restore();
  }
  function jelly(dt) {
    underwater(1.75); snow(310,0,1,.54);
    reveal=clamp(reveal+(p.reveal?1:-1)*dt*(reduced?4:1));
    for(let i=0;i<4;i++) medusa(i,p.items?.[i]==='bag');
  }

  let bottle, shards, shell, lid;
  function plastic() {
    const g=surface(220,540,2);
    const cross=(colors,x=18,end=202)=>gradient(g,x,0,end,0,colors);
    const body='M78 50H142V88C142 124 199 123 199 196L196 246Q184 273 189 342L200 376V481Q199 536 155 517Q110 536 65 517Q19 535 20 481V376L31 342Q36 273 24 246L21 196C21 123 78 124 78 88Z';
    shell=shape(g,body,cross(['#ceffffda','#198dbd67','#83e7f883','#13639755','#094b7b44',
      '#1b8ebc35','#06396677','#52ceea8f','#bffeffc9']),'#ceffff',4);
    g.save();g.clip(shell);
    // 稜紋內緣有暗帶，外緣沿曲面折射上方的光。
    for(const y of [85,175,203,231,356,385,414,443,472]) {
      g.save();g.translate(0,y);
      shape(g,'M13 -4 Q110 12 207 -4 L207 8 Q110 29 13 8Z',
        gradient(g,0,-2,0,18,['#0a325ac7','#06284bbb','#79e5f9ac','#dbffff22']));
      shape(g,'M15 7 Q110 27 205 7',null,cross(['#ffffff','#8cf3ffb5','#9bcde762','#7feaffdb','#fff']),3.6);
      shape(g,'M21 -4 Q103 12 201 -4',null,'#baf4ff8a',1.6);
      g.restore();
    }
    for(let i=-2;i<=2;i++) {
      g.save();g.translate(110+37*i,489);g.rotate(-i*.15);
      shape(g,'M-22 39 Q-13 -12 0 -9 Q16 -5 22 36 Q3 56 -22 39',
        cross(['#b9fcffb3','#0a386970','#76cee799','#0b3f60b3'],-22,22),'#c6ffffa6',2);
      shape(g,'M-15 33 Q-7 -8 3 -4 Q-7 6 -9 33Z','#ffffff94');
      g.restore();
    }
    shape(g,'M86 65 L98 65 C99 143 44 123 48 191 L32 187 C35 127 90 138 86 65','#e4ffffcf');
    shape(g,'M115 95 Q131 126 164 147 L179 176 Q139 163 115 95','#84f5ff73');
    shape(g,'M132 86 C135 128 179 124 187 178',null,'#ccffffd6',4);
    shape(g,'M36 183 L49 195 L53 373 L46 474 L32 490 L43 367Z','#efffff97');
    shape(g,'M60 147 Q94 130 104 113 L69 185 L58 232Z M63 370 L75 367 L58 461Z','#eeffff61');
    shape(g,'M179 160 Q190 205 170 277 M171 354 Q188 399 179 467',null,'#98fcff99',5);
    // 褪色的標籤繞過腰部，右上角捲起，留出深色摺痕。
    const paper=shape(g,'M25 252 Q90 268 192 255 L194 349 Q112 368 25 349Z',
      cross(['#5098b9','#9edbdc','#4aa6be','#1d769b','#134569','#357993']),'#e4fffbcc',3);
    g.save();g.clip(paper);
    shape(g,'M22 310 Q61 333 107 307 T207 304 L200 349 Q94 366 20 344Z','#d5eee4cc');
    shape(g,'M19 323 Q64 353 115 320 T214 329 L196 350 Q110 371 17 342Z','#066e91a3');
    shape(g,'M35 276 Q110 288 182 276 M35 282 Q110 294 182 282',null,'#e1fff499',2);
    const grain=SIM.rng(703);
    for(let i=0;i<520;i++) {
      g.fillStyle=i%3?'#effff84d':'#00285536';
      g.fillRect(25+grain()*172,251+grain()*108,grain()*5,.5+grain()*2);
    }
    g.fillStyle=cross(['#14385993','#fbfff976','#99fcff00','#06244550','#e3ffff40']);
    g.fillRect(20,248,183,118);
    shape(g,'M143 256 L200 250 L200 308Z','#062c4bd4');
    shape(g,'M143 258 Q174 257 190 247 Q185 266 190 298 Q161 281 143 258',
      gradient(g,148,263,186,298,['#55969f','#f2fff4','#9ab9b6']),'#edfff8',2);
    g.restore();g.restore();
    shape(g,'M68 79 Q110 86 152 79',null,'#b6ffff',6);
    lid=shape(g,'M67 60V16Q110 4 153 16V60Q110 72 67 60Z',
      cross(['#bb462c','#ff963d','#ffdd87','#ff9f47','#db5527','#922c1e'],67,153),'#ffdea2',3);
    for(let x=71;x<152;x+=5) {
      const k=((x-110)/43)**2;
      line(g,[x,20-6*k,x,59-5*k],'#7d381e99',2.4);
      line(g,[x+2,21-6*k,x+2,52-5*k],'#ffe393a8',1.4);
    }
    shape(g,'M68 16 Q110 5 152 16 Q111 25 68 16Z','#ffca72','#fff0c2',2);
    shape(g,'M70 68 Q110 80 150 68',null,'#ffae57',6);
    bottle=g.canvas;
    // 瓶蓋單獨脫落。碎片共用裂縫節點，裂縫只在實際瓶身內反光。
    const r=SIM.rng(564), nodes=[];
    for(let j=0;j<=10;j++) {
      const row=[];
      for(let i=0;i<=5;i++) row.push([44*i+(i&&i<5?r()*34-17:0),74+46.6*j+(j&&j<10?r()*39-19:0)]);
      nodes.push(row);
    }
    // 讓相鄰碎片共用同一段折線，避免裂紋排成規則的方格。
    const edge=(path,a,b)=>{
      const [x,y]=a,[u,v]=b;
      const bend=sin((x+u)*.77+(y+v)*.42)*(x<u||x===u&&y<v?1:-1);
      path.lineTo(mix(x,u,.5)+(v-y)*bend*.18,mix(y,v,.5)+(x-u)*bend*.18);
      path.lineTo(u,v);
    };
    // 標籤波紋跨過兩道裂痕，留下一片能認出圖案的殘紙。
    nodes[5][2]=[69,292];nodes[5][3]=[143,279];
    nodes[6][2]=[78,354];nodes[6][3]=[137,341];
    const cap=new Path2D();cap.rect(0,0,220,74);
    shards=[{path:cap,x:110,y:37,dx:122,dy:-51,spin:1.3,cap:true}];
    for(let j=0;j<10;j++) for(let i=0;i<5;i++) {
      const path=new Path2D();
      const vertices=[nodes[j][i],nodes[j][i+1],nodes[j+1][i+1],nodes[j+1][i]];
      path.moveTo(...vertices[0]);
      for(let k=0;k<4;k++) {
        const a=vertices[k],b=vertices[(k+1)%4];
        if(a[1]===b[1])path.lineTo(...b);else edge(path,a,b);
      }
      path.closePath();
      shards.push({path,x:i*44+22,y:97+j*46.6,dx:(r()-.5)*382,dy:(r()-.5)*204,spin:r()*5-2.5});
    }
  }
  // 所有鏡頭共用一張程序生成的透明瓶身。小尺寸加強輪廓，避免亮粒子吃掉瓶頸。
  function drawBottle(g,x=0,y=0,h=540,angle=0,opts={}) {
    if(!bottle) plastic();
    g.save();g.translate(x,y);g.rotate(angle);g.scale(h/540,h/540);g.translate(-110,-270);
    if(opts.map) {
      const px=540/h;
      stroke(g,'#031429',4.5*px,shell);stroke(g,'#031429',4.5*px,lid);
      g.fillStyle='#0d507c';g.fill(shell);
      stroke(g,'#dbffff',2.3*px,shell);
      stroke(g,'#ffac47',1.9*px,lid);
      g.imageSmoothingQuality='high';
    }
    g.drawImage(bottle,0,0,220,540);
    if(opts.map) {
      shape(g,'M45 263 Q108 277 177 263 M44 347 Q110 360 179 347',null,'#dcffff',540/h);
    }
    g.restore();
  }
  // 第一層沿瓶身的共用節點裂開。第二層以每片的中心再切四片，
  // 微粒從各自的母片散出，保留瓶蓋、標籤與幾片有稜紋的瓶壁。
  function fragmentBottle() {
    const r=SIM.rng(851),dust=[];
    const remain=new Map([[0,[663,155,.84,.54]],[13,[380,165,1.23,-.42]],
      [24,[554,284,1.03,.47]],[28,[279,309,1.08,-.61]],
      [32,[788,345,1.14,.7]],[39,[722,238,.86,-.36]]]);
    shards.forEach((s,i)=>{
      s.stay=remain.get(i);
      s.delay=r()*.22;
      if(s.stay)return;
      s.children=Array.from({length:4},(_,j)=>{
        const a=j*TAU/4+s.spin;
        const path=new Path2D();
        path.moveTo(s.x,s.y);
        for(const u of [a-TAU/8,a+TAU/8])path.lineTo(s.x+120*cos(u),s.y+120*sin(u));
        path.closePath();
        return {path,dx:cos(a)*(54+87*r()),dy:sin(a)*74+67,spin:r()*4-2};
      });
      for(let j=0;j<76;j++)dust.push({s,phase:r(),speed:.027+r()*.047,
        dx:r.n(),size:r()**2,angle:r()*TAU});
    });
    return dust;
  }
  let debris;
  function fracture() {
    if(!bottle) plastic();
    const angle=.41+sin(time*.41)*.094, center=419+13*sin(time*.65);
    if(view<=0) {drawBottle(c,518,center,540,angle);return}
    if(!debris)debris=fragmentBottle();
    const split=ramp(.37,1.08,view), late=ramp(1,2,view), fade=1-ramp(2,2.7,view);
    c.save();c.globalAlpha=fade;
    if(view<.38) {
      drawBottle(c,518,center,540,angle);
      c.save();c.translate(518,center);c.rotate(angle);c.translate(-110,-270);
      c.clip(shell);
      for(const s of shards) {
        const f=ramp(s.delay,.35,view);
        c.globalAlpha=f;
        stroke(c,'#05264be6',4,s.path);stroke(c,'#deffff',1.9,s.path);
      }
      c.restore();c.restore();return;
    }
    for(const s of shards) {
      const u=s.x-110,v=s.y-270;
      const x=518+u*cos(angle)-v*sin(angle),y=center+v*cos(angle)+u*sin(angle);
      const f=ramp(1+s.delay,1.77+s.delay,view);
      const moving=split*(1-.55*late);
      s.px=x+split*(s.dx+u*.95)+moving*13*sin(time*.7+s.spin);
      s.py=y+split*(s.dy+v*.2)+moving*15*cos(time*.61+s.spin);
      let rotation=angle+split*(s.spin+.22*sin(time*.44+s.x)),scale=1-.14*split;
      if(s.stay) {
        const [tx,ty,z,a]=s.stay;
        const k=s.cap?split:late;
        s.px=mix(s.px,tx+17*sin(time*.4+s.spin),k);
        s.py=mix(s.py,ty+12*cos(time*.54+s.x),k);
        rotation=mix(rotation,a+.19*sin(time*.43+s.y),k);
        scale=mix(scale,z,k);
      } else if(f>=.94)continue;
      c.save();c.translate(s.px,s.py);c.rotate(rotation);c.scale(scale,scale);
      const cut=child=>{
        c.save();
        if(child) {
          c.globalAlpha*=1-ramp(.42,.94,f);
          c.translate(child.dx*f,child.dy*f);c.rotate(child.spin*f);
          c.scale(1-f*.73,1-f*.73);
        }
        c.translate(-s.x,-s.y);
        c.clip(s.path);
        if(child)c.clip(child.path);
        c.drawImage(bottle,0,0,220,540);
        if(!s.cap) {
          c.clip(shell);stroke(c,'#ddffff',3,s.path);
          if(child)stroke(c,'#b9ffff',2,child.path);
        }
        c.restore();
      };
      if(f>0&&!s.stay) s.children.forEach(cut);else cut();
      c.restore();
    }
    c.restore();
    if(view<=1)return;
    // 下沉時大薄片先解體，越往下只剩細粒。循環點的兩端消隱。
    c.save();c.globalCompositeOperation='lighter';
    for(let j=0;j<debris.length;j+=reduced?2:1) {
      const {s,phase,speed,dx,size,angle:a}=debris[j];
      const f=ramp(1.07+s.delay,1.78+s.delay,view);
      if(!f)continue;
      const t=mod(phase+time*speed,1),z=sqrt(t);
      const tx=541+dx*(115+z*102)+74*sin(a+time*.46)-99*t;
      const ty=154+768*z+sin(a+time*.6)*48;
      const x=mix(s.px,tx,f),y=mix(s.py,ty,f);
      const w=(1.16+size*5.75)*(1-.75*t)*(.84+.16*cos(a+time*.93));
      c.globalAlpha=f*fade*ramp(0,.07,t)*(1-ramp(.85,1,t))*.88;
      if(size>.57)spark(c,x,y,w*2.3,j%4?light:violet);
      c.fillStyle=j%23?'#d3ffff':'#ffe3af';
      c.beginPath();c.moveTo(x-w,y);c.lineTo(x+.63*w,y-.86*w);
      c.lineTo(x+w,y+.46*w);c.lineTo(x-w*cos(a),y+.6*w);c.fill();
    }
    c.restore();
  }
  function school() {
    const r=SIM.rng(51);
    for(let i=0;i<16;i++) {
      const z=.43+i*.049, a=time*(.9+z*.36)+r()*7;
      const x=mod(r()*1450-time*(38+z*34),1450)-180;
      const y=165+r()*515+sin(a)*21;
      c.save(); c.translate(x,y); c.scale(z,z);c.rotate(cos(a)*-.11);
      const tail=sin(a*4)*10;
      shape(c,`M51 -1 Q99 -14 113 ${-37+tail} L102 ${tail} L112 ${35+tail} Q92 17 51 4Z`,'#5298b68a','#9de7eb',2);
      shape(c,'M-35 -15 L16 -42 L32 -15 M-8 18 L32 37 L23 14','#377291','#8ad6df',2);
      shape(c,'M-96 0Q-44 -59 69 -3L69 4Q-42 59 -96 0Z',
        gradient(c,0,-30,0,27,['#71bdce','#0b3b5c','#185678','#86cad0']),'#b8f8f9',2.3);
      shape(c,'M-39 -22Q-25 -1 -39 21 M-33 -6Q-2 -15 56 0',null,'#66cacf',2.5);
      disc(c,-60,-6,6,'#d3ffff');disc(c,-61,-6,3.8,'#041631');
      for(let j=0;j<5;j++) {
        const phase=mod(time*.36+j*.2+i*.315,1);
        const u=phase<.45?mix(-157,-46,phase/.45):mix(-46,11,(phase-.45)/.55);
        const v=sin(phase*21+i)*6+6*smooth(phase*2);
        spark(c,u,v,11);disc(c,u,v,3,'#edffff');
      }
      c.restore();
    }
  }
  let compare=0;
  function comparison() {
    const enter=ramp(0,.93,compare), cut=ramp(.87,2.35,compare);
    c.save();
    c.globalAlpha=enter;
    c.fillStyle='#020e23b8';c.fillRect(0,0,W,H);
    c.translate(284,409+23*(1-enter));c.rotate(-.095);
    c.globalAlpha=enter*(1-.45*cut);
    glow(c,0,0,273,'#31a2cd4d');
    const card='M-178 -124H178Q197 -124 197 -105V105Q197 124 178 124H-178Q-197 124 -197 105V-105Q-197 -124 -178 -124Z';
    shape(c,card,gradient(c,-190,-111,170,110,['#befaff76','#53cfe033','#c4ffff55','#61baeb23']),
      '#b6ffff',4.2);
    c.save();c.translate(-118,-15);
    shape(c,'M-29 -27H29Q37 -27 37 -19V19Q37 27 29 27H-29Q-37 27 -37 19V-19Q-37 -27 -29 -27Z',
      gradient(c,-37,-20,33,19,['#c69754','#fff2bd','#dda655']),'#ffedb1',2);
    shape(c,'M-37 -10H-15L-6 -18H9L17 -10H37 M-37 10H-15L-6 18H9L17 10H37 M-15 -10V10 M17 -10V10 M0 -27V-18 M0 18V27',null,'#593d39',2);
    c.restore();
    if(cut>0) {
      c.globalAlpha=cut;
      const slash=[-220,151,mix(-220,220,cut),mix(151,-151,cut)];
      line(c,slash,'#05192b',12);
      line(c,slash,'#ffb276',6);
      spark(c,slash[2],slash[3],25*(1-cut),ember);
    }
    c.restore();
    c.save();c.globalAlpha=ramp(.64,1.6,compare);
    c.translate(755,409);
    glow(c,0,0,96,'#42c7da42');
    ring(c,0,0,35+2*sin(time*1.5),'#a4ffff',2.6);
    spark(c,0,0,12);
    shape(c,'M-3 -2L1 -3L3 2L-2 3Z','#ffffff');
    c.restore();
  }

  // 由胸口出發，向頭、手、腳分支，各自繞回。沿弧長移動，岔路不會突然加速。
  let circulation;
  function vessels() {
    const branches=[
      [[0,-135],[14,-194],[13,-233],[26,-276],[16,-312],[6,-288],[9,-262],[6,-215],[3,-159],[0,-135]],
      [[0,-135],[13,-164],[52,-182],[85,-160],[101,-89],[114,-38],[140,52],[128,39],[102,-37],[90,-82],[76,-143],[51,-158],[0,-135]],
      [[0,-135],[11,-89],[9,-31],[24,9],[33,87],[26,164],[41,253],[38,308],[57,326],[45,289],[44,202],[51,149],[56,76],[45,47],[40,5],[17,-41],[19,-94],[0,-135]],
      [[14,-194],[13,-233],[9,-268],[26,-289],[32,-275],[17,-259],[6,-215]],
      [[52,-182],[74,-184],[95,-154],[99,-116],[96,-69],[90,-82]],
      [[114,-38],[121,6],[141,68],[135,70],[128,39]],
      [[24,9],[44,31],[43,98],[31,135],[26,164]],
      [[44,202],[35,239],[38,280],[45,289]],
      [[11,-89],[46,-102],[55,-69],[43,-45],[17,-41]],
      [[13,-164],[47,-154],[59,-122],[36,-137],[0,-135]]
    ];
    return branches.map((a,i)=>{
      const points=[];
      for(let j=0;j<a.length-1;j++) {
        const u=a[max(j-1,0)],v=a[j],w=a[j+1],z=a[min(j+2,a.length-1)];
        for(let k=0;k<12;k++) {
          const t=k/12;
          points.push(v.map((num,d)=>mix(num,w[d],smooth(t))+
            t*(1-t)*.5*((1-t)*(w[d]-u[d])-t*(z[d]-num))));
        }
      }
      points.push(a[a.length-1]);
      return {track:route(points),line:points.flat(),main:i<3};
    });
  }
  function person() {
    if(!circulation)circulation=vessels();
    c.save();c.translate(520,422);
    glow(c,0,0,431,'#1276a589');
    const half='M0 -338 C55 -338 49 -266 31 -246 L30 -220 C46 -201 105 -214 112 -149 L126 -60 L152 48 Q151 92 132 86 L109 29 L83 -49 L74 -102 L62 -17 Q86 61 61 156 L52 300 L79 331 Q82 346 27 340 L19 307 L10 177 L0 83Z';
    for(const d of [-1,1]) {
      c.save();c.scale(d,1);
      shape(c,half,gradient(c,0,0,144,0,['#07172b','#092440','#216883']));
      shape(c,half.slice(0,-1),null,'#8adddf',3);
      c.clip(new Path2D(half));
      circulation.forEach(({track,line:points,main},i)=>{
        line(c,points,main?'#167dbb66':'#258bab52',main?7:5);
        line(c,points,main?'#5de9fbbb':'#61daf586',main?2.3:1.6);
        const n=Math.ceil(track.length/(main?19:32));
        for(let j=0;j<n;j++) {
          const t=mod(time*(main?29:20)+j*track.length/n+d*17+i*7,track.length);
          const {x,y}=track[floor(t)];
          spark(c,x,y,main?12:8,j%4?light:violet);
          disc(c,x,y,main?2.85:2,'#efffff');
        }
      });
      c.restore();
    }
    spark(c,0,-135,26+3*sin(time*4));
    glow(c,0,13,40,'#79dff68a');
    const r=SIM.rng(140);
    for(let i=0;i<24;i++) {
      const x=8*r.n(),y=14+5*r.n();
      spark(c,x,y,6+r()*6,i%3?light:violet);disc(c,x,y,1.9,'#ebffff');
    }
    c.restore();
  }
  function descent(dt) {
    compare=p.level===3 && p.compare?min(2.35,compare+dt*(reduced?4:1)):max(0,compare-dt*3.6);
    underwater(.22+view*.41);
    const dust=ramp(1,2,view),fish=ramp(2.15,3,view),human=ramp(3,4,view);
    c.save();
    c.translate(520,430);
    const z=1+(reduced?.015:.105)*sin(view*Math.PI);
    c.scale(z,z);c.translate(-520,-430);
    snow(310,view*60,3,.49);
    if(view<2.7) fracture();
    if(fish>0) snow(3600,view*148,46,dust*fish*(1-fish*.49)*(1-human*.66));
    if(fish>0 && human<1) {
      const back=ramp(0,.93,compare);
      c.save();c.globalAlpha=fish*(1-human)*(1-.54*back);
      c.translate(-human*430+back*95,(1-fish)*380+back*72);
      c.scale(1-back*.18,1-back*.18);school();c.restore();
    }
    if(compare>0)comparison();
    if(human>0) {
      c.save(); c.globalAlpha=human; c.translate(0,(1-human)*460);person();c.restore();
    }
    c.restore();
  }

  // 河口光流取自獨立的短程放流。只用於曝光，不加入漂流統計。
  const mouths=[[122,23.9],[123.5,31],[114.5,21],[119.5,14.5],[107.5,9],[140.5,34.5],
    [129.5,34.5],[110,16],[235,46],[235,38],[241,33.3],[234,48]];
  function outlet([lon,lat],index) {
    const [x,y]=project(lon,lat);
    const s=SIM.release({lon,lat,n:24,seed:327+index,spread:0});
    const paths=Array.from({length:s.n},()=>[[x,y]]);
    for(let day=0;day<126;day+=3) {
      SIM.step(s,3);
      paths.forEach((pts,i)=>pts.push(project(s.lon[i],s.lat[i])));
    }
    // 平滑短週期擾動，保留從岸邊向外拉開的幾股水束。
    const trails=paths.map(pts=>{
      const points=[[x,y]];
      let span=0;
      for(let j=1;j<pts.length-6;j+=3) {
        let u=0,v=0;
        for(let k=j;k<j+7;k++){u+=pts[k][0]/7;v+=pts[k][1]/7}
        points.push([u,v]);
        span=max(span,Math.hypot(u-x,v-y));
        if(span>95) break;
      }
      return {span,points};
    }).sort((a,b)=>b.span-a.span).slice(0,10);
    const streams=trails.map(t=>{
      const a=route(t.points).slice(0,42),path=new Path2D();
      path.moveTo(x,y);
      for(let k=1;k<a.length*.62;k++)path.lineTo(a[k].x,a[k].y);
      return {a,path};
    });
    return {x,y,phase:index*2.27,streams};
  }
  function pour(sources,q,tap=false) {
    if(q<.001)return;
    c.save();
    for(const {x,y,phase,streams} of sources) {
      const t=time*.68+phase, pulse=.84+.16*cos(TAU*t);
      c.globalAlpha=q;
      glow(c,x,y,(tap?37:53)*q*pulse,'#ff631ef2');
      for(let j=0;j<streams.length;j++) {
        const {a,path}=streams[j];
        if(a.length<3)continue;
        c.globalAlpha=q*(tap?.31:.34);
        stroke(c,'#fc661b',q*(tap?4.5:7),path);
        // 同一批亮端先聚在河口，再順流分開，尾端在海中褪色。
        const n=reduced||lightMode?2:tap?3:4;
        for(let k=0;k<n;k++) {
          const f=mod((t+k+.29*sin(j*7.3))/n,1);
          const u=f*(a.length-1),h=floor(u),r=u-h;
          const px=mix(a[h].x,a[h+1].x,r),py=mix(a[h].y,a[h+1].y,r);
          c.globalAlpha=q*(1-smooth(f))*.85;
          c.beginPath();c.moveTo(px,py);
          for(let l=h;l>=max(0,h-3);l--) c.lineTo(a[l].x,a[l].y);
          stroke(c,'#ffcd62',q*(tap?2.3:3));
          // 剩幾個百分點時保留零星亮端，流入為零才完全熄滅。
          if(!tap && j===0 && k===0) {
            c.globalAlpha=clamp(q*38)*(1-smooth(f));
            spark(c,px,py,7,ember);
          } else spark(c,px,py,(tap?5:7)*q,ember);
        }
      }
      c.globalAlpha=q;
      ring(c,x,y,(tap?10:8)*q,'#ff8b2d',4*q);
      disc(c,x,y,5*q,'#fffcd7');
      if(tap) {
        const u=mod(t,1);
        c.globalAlpha=1-u;
        ring(c,x,y,11+19*u,'#ffbe5a',3);
      }
    }
    c.restore();
  }

  // 存量是全球總數，空間僅示意。以參考框為中心，向西延伸、向外稀釋。
  // 樣點依固定順序逐顆曝光，拖動時已亮起的點不換位置。
  function makeBudget() {
    const r=SIM.rng(168), patch=SIM.PATCH;
    const [cx,cy]=project((patch.lon0+patch.lon1)/2,(patch.lat0+patch.lat1)/2);
    const field=[];
    while(field.length<5400) {
      const core=r()<.68, u=r.n(), v=r.n();
      const dx=u*(core?83:199)-(core?17:116);
      const x=cx+dx,y=cy+v*(core?42:104)+.00067*dx*dx+19*sin(dx/78);
      if(x<0||y<0||x>=W||y>=H||!SIM.isOcean(...unproject(x,y)))continue;
      field.push({x,y,size:2.5+5.2*r()**3,phase:r()*TAU});
    }
    // 分四層存下固定的底光。滑動時只需調整各層的曝光量。
    const layers=Array.from({length:4},(_,k)=>{
      const g=surface();
      g.globalCompositeOperation='lighter';
      for(let i=k;i<field.length;i+=4) {
        const {x,y,size}=field[i];
        g.globalAlpha=.57;
        spark(g,x,y,size,i%3?light:violet);
        if(i%9===0) {
          g.globalAlpha=.042;
          spark(g,x,y,16+size*3,violet);
        }
      }
      return g.canvas;
    });
    return {plume:mouths.map(outlet),field,layers,year:p.year,
      stock:p.stock.slice(),input:0,removed:0,init:true};
  }
  function stockCloud(amount) {
    const {field,layers}=budget;
    const level=layers.length*clamp(amount/3);
    // 將整數層與底圖合成，只在拖曳跨層時更新。每格只需疊上小數層。
    const k=floor(level);
    if(budget.whole!==k) {
      const g=budget.base||(budget.base=surface(W,H,dpi));
      g.globalCompositeOperation='source-over';g.drawImage(map,0,0,W,H);
      g.globalCompositeOperation='lighter';
      for(let j=0;j<k;j++)g.drawImage(layers[j],0,0);
      budget.whole=k;
    }
    c.drawImage(budget.base.canvas,0,0,W,H);
    c.save();c.globalCompositeOperation='lighter';
    if(k<layers.length){c.globalAlpha=level-k;c.drawImage(layers[k],0,0)}
    for(let i=0;i<field.length;i+=reduced?39:lightMode?29:17) {
      const {x,y,size,phase}=field[i];
      c.globalAlpha=max(0,sin(time*1.5+phase))*clamp(level-i%4);
      spark(c,x,y,size*1.45,i%3?light:violet);
    }
    c.restore();
  }
  function boat(x,y,q) {
    c.save();c.translate(x,y);c.rotate(-.22);
    const w=14+min(1,q*3)*11;
    // 清空的窄帶在拖網後方逐漸消散。
    c.fillStyle=gradient(c,-222,0,-84,0,['#03173100','#0317319e','#041730fb']);
    c.fillRect(-222,-w,139,w*2);
    for(const d of [-1,1]) {
      line(c,[-15,5*d,-52,w*d],'#031327',4);
      line(c,[-15,5*d,-52,w*d],'#fff2c5',1.8);
    }
    c.beginPath();c.moveTo(-52,-w);c.bezierCurveTo(-106,-w,-106,w,-52,w);
    stroke(c,'#041831',9);stroke(c,'#ffab40',5);
    c.setLineDash([3,6]); c.lineDashOffset=time*(8+q*19);
    stroke(c,'#fffad3',3); c.setLineDash([]);
    shape(c,'M-21 -11 H8 Q20 -10 28 0 Q20 11 8 11 H-21Z','#f5efe0','#052039',3.5);
    c.fillStyle='#17677a';c.fillRect(-6,-7,15,14);
    c.fillStyle='#ff974a';c.fillRect(-16,-6,7,12);
    spark(c,16,0,9,ember);
    c.restore();
  }
  function stockGraph(years,stock,year,value,top) {
    const x=631,y=778,w=362,h=168, end=years.length-1;
    const px=yr=>x+w*clamp((yr-years[0])/(years[end]-years[0]||1));
    const py=s=>y-h*s/top;
    const y0=py(stock[0]), y1=py(stock[end]), cursor=px(year);
    const color=stock[end]>stock[0]?'#ffbf68':'#76f8c4';
    c.save();
    shape(c,'M623 585H1000L1016 601V804Q1016 820 1000 820H622L606 804V602Q606 585 623 585Z',
      '#031328f5','#55839a',1.8);
    const path=new Path2D();
    years.forEach((yr,j)=>path.lineTo(px(yr),py(stock[j])));
    const area=new Path2D(path);
    area.lineTo(x+w,y);area.lineTo(x,y);
    c.fillStyle=gradient(c,0,y-h,0,y,['#29eddf99','#138ecf25']);c.fill(area);
    line(c,[x,y,x+w,y],'#82aabd',2);
    c.setLineDash([10,7]);line(c,[x,y0,x+w,y0],'#c3e8f3',2.5);c.setLineDash([]);
    stroke(c,'#72fff0',4.5,path);
    line(c,[cursor,py(value),cursor,y],color,3);
    disc(c,x,y0,6,'#c5ffff');disc(c,cursor,py(value),8,color);
    if(p.axis) {
      const label=(s,u,v,align,hue)=>{
        if(!s)return;
        c.font='800 22px '+font;c.textAlign=align;c.textBaseline='middle';
        c.lineWidth=6;c.strokeStyle='#021327';c.strokeText(s,u,v,165);
        c.fillStyle=hue;c.fillText(s,u,v,165);
      };
      label(p.axis.x0,x,800,'left','#e4f6ff');
      label(p.axis.x1,x+w,800,'right','#e4f6ff');
      label(p.axis.y0,x,y0+(y0<y-36?24:-24),'left','#d6ffff');
      label(p.axis.y1,x+w,y1-24,'right',color);
    }
    c.restore();
  }
  function drawBudget(dt) {
    const {years,inflow,removed,stock}=p,b=budget,end=years.length-1;
    const f=b.init||reduced?1:1-Math.exp(-dt*18);
    b.year=mix(b.year,p.year,f);
    let i=0;
    while(i<end-1 && b.year>years[i+1]) i++;
    const t=end?clamp((b.year-years[i])/(years[i+1]-years[i])):0;
    const value=a=>end?mix(a[i],a[i+1],t):a[0];
    if(b.stock.length!==stock.length)b.stock=stock.slice();
    stock.forEach((s,j)=>b.stock[j]=mix(b.stock[j],s,f));
    b.input=mix(b.input,value(inflow),f);
    b.removed=mix(b.removed,value(removed),f);
    b.init=false;
    // 用期初存量固定曝光與刻度，直接開低流入的網址也不會自行增亮。
    const base=b.stock[0]||max(...b.stock,1e-9)/3;
    const full=max(base/18,...inflow,b.input);
    const amount=value(b.stock);
    stockCloud(amount/base);
    pour(b.plume,clamp(b.input/full));
    if(b.removed>0)boat(812+29*sin(time*.23),410-9*sin(time*.23),b.removed/full);
    stockGraph(years,b.stock,b.year,amount,max(3*base,...b.stock)*1.08);
  }
  function set(name,params={}) {
    const key=JSON.stringify(params);
    if(scene===name && key===signature) return;
    const change=scene!==name, reset=change || p.key!==params.key;
    if(change && scene && c) {
      old=surface(W,H,dpi);
      old.drawImage(c.canvas,0,0,W,H);
      fade=0;
    }
    scene=name; signature=key; p=JSON.parse(key);
    diagram=scene==='gyre'?pacific():scene==='world'?worldChart():null;
    if(diagram) dirty=repaint=true;
    if(change && ink) ink.canvas.style.opacity=mapScene()?1:0;
    if(reset) {
      dirty=repaint=true;
      ignition=0;
      frameCost=0; lightMode=false;
      view=scene==='descent' && (p.level===1||p.level===2)?0:p.stage??p.level??0;
      run=null;
      if(scene==='drift') release();
      budget=scene==='budget'?makeBudget():null;
      if(scene==='jelly') reveal=0;
      if(scene==='descent') compare=0;
    }
  }
  function frame(now) {
    const dt=last==null?0:max(0,(now-last)/1000);
    last=now;
    // 過場結束後持續低於約 28 fps 才減少繪製量。物理、主角和統計始終保留。
    if(!old && !lightMode && !run?.done) {
      frameCost=.94*frameCost+.06*min(dt,.08);
      if(frameCost>.036) lightMode=true;
    }
    reduced=motion.matches;
    time+=dt*(reduced?.32:1);
    const target=p.stage??p.level??0;
    if(scene==='descent' && target<=2 && view<target)
      view=min(target,view+dt/(reduced?.63:2.32));
    else view=mix(view,target,1-Math.exp(-dt*(reduced?5:scene==='soup'?1.27:2.65)));
    if(abs(view-target)<.001) view=target;
    let notify=false;
    if(scene==='drift') notify=advance(dt);
    if(notify) dirty=repaint=true;
    c.save();
    if(mapScene()) {
      drawMarks(dt);
      if(!map) map=atlas(W,H,project,dpi);
      if(scene!=='drift'&&scene!=='budget'&&!diagram) c.drawImage(map,0,0,W,H);
      if(scene==='still') beacon();
      if(scene==='flow') {flow(dt); beacon()}
      if(scene==='gyre') gyre(dt);
      if(scene==='drift') drift(dt);
      if(scene==='budget') drawBudget(dt);
    } else if(scene==='world') world(dt);
    else if(scene==='soup') soup();
    else if(scene==='jelly') jelly(dt);
    else if(scene==='descent') descent(dt);
    c.restore();
    if(old) {
      fade=min(1,fade+dt/.8);
      c.globalAlpha=1-smooth(fade);
      c.drawImage(old.canvas,0,0,W,H); c.globalAlpha=1;
      if(fade===1){old.canvas.width=0;old=null}
    }
    raf=requestAnimationFrame(frame);
    if(notify) window.OCEAN.onchange?.();
  }
  function visibility() {
    cancelAnimationFrame(raf);
    last=null;
    if(!document.hidden) raf=requestAnimationFrame(frame);
  }
  function mount(host) {
    if(c) return;
    dpi=min(2,window.devicePixelRatio||1);
    c=surface(W,H,dpi);
    c.canvas.style.cssText='position:absolute;left:0;top:0;width:1040px;height:860px;pointer-events:none';
    c.canvas.setAttribute('aria-hidden','true');
    host.insertBefore(c.canvas,host.firstChild);
    ink=surface(W,H,dpi);
    ink.canvas.style.cssText=c.canvas.style.cssText;
    ink.canvas.style.transition='opacity .3s';
    ink.canvas.setAttribute('aria-hidden','true');
    host.insertBefore(ink.canvas,c.canvas.nextSibling);
    ink.canvas.style.opacity=mapScene()?1:0;
    if(!scene) set('still');
    document.addEventListener('visibilitychange',visibility);
    visibility();
  }
  window.OCEAN={mount,set,marks,state,project,unproject,drawBottle,onchange:null};
})();
