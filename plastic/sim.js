// 漂流模擬的物理核心（不含畫面）。需先載入 data.js（OCEAN_DATA）。
// 做法：每個粒子每天依「洋流年平均」移動，再加上以當地流速標準差估計的隨機擾動（渦流）。
// 經度一律用 0–360 的東經表示（西經 140 度＝220）。範圍：東經 105–260、南緯 5–北緯 65。
// 簡化之處：只用年平均、沒有季節與颱風；粒子不會擱淺上岸、不會下沉；沒有風直接吹瓶身的效果。
// 這份檔案的數值行為由 tools/check_sim.mjs 鎖住，改動演算法前先跑一次。
(function(root){
  const D=typeof OCEAN_DATA!=='undefined'?OCEAN_DATA:root.OCEAN_DATA,NX=D.nx,NY=D.ny,L0=D.lon0,B0=D.lat0,R=D.res;
  const dec=(s,T)=>{const b=typeof atob==='function'?atob(s):Buffer.from(s,'base64').toString('binary');
    const a=new T(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a};
  const u8=dec(D.u,Uint8Array),v8=dec(D.v,Uint8Array),su8=dec(D.su,Uint8Array),sv8=dec(D.sv,Uint8Array);
  const N=NX*NY,U=new Float32Array(N),V=new Float32Array(N),SU=new Float32Array(N),SV=new Float32Array(N),OC=new Uint8Array(N);
  for(let k=0;k<N;k++){const a=u8[k]>127?u8[k]-256:u8[k],b=v8[k]>127?v8[k]-256:v8[k];
    OC[k]=a===-128?0:1;U[k]=OC[k]?a/D.uvScale:0;V[k]=OC[k]?b/D.uvScale:0;SU[k]=su8[k]/D.sdScale;SV[k]=sv8[k]/D.sdScale}
  const TL=3;                 // 渦流的記憶時間（天），典型值 2–5 天
  const KR=Math.sqrt(2*TL);   // 一天的隨機位移＝標準差 × sqrt(2·TL)
  const M=111195;             // 緯度 1 度的公尺數
  function isOcean(lon,lat){const i=Math.floor((lon-L0)/R),j=Math.floor((lat-B0)/R);return i>=0&&i<NX&&j>=0&&j<NY&&OC[j*NX+i]===1}
  function samp(A,lon,lat){let x=(lon-L0)/R-.5,y=(lat-B0)/R-.5,i=Math.floor(x),j=Math.floor(y);
    if(i<0)i=0;else if(i>NX-2)i=NX-2;if(j<0)j=0;else if(j>NY-2)j=NY-2;
    let fx=x-i,fy=y-j;fx=fx<0?0:fx>1?1:fx;fy=fy<0?0:fy>1?1:fy;const k=j*NX+i;
    return A[k]*(1-fx)*(1-fy)+A[k+1]*fx*(1-fy)+A[k+NX]*(1-fx)*fy+A[k+NX+1]*fx*fy}
  // 平均流速（公尺每秒）：u 向東、v 向北
  const vel=(lon,lat)=>[samp(U,lon,lat),samp(V,lon,lat)];
  // 可重現的亂數（mulberry32）與常態分布
  function rng(seed){let a=seed>>>0;const f=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
    f.n=()=>{let x=0;while(x===0)x=f();return Math.sqrt(-2*Math.log(x))*Math.cos(6.283185307179586*f())};return f}
  // 在 (lon,lat) 附近放出 n 個粒子；落在陸地上的粒子改放在放流點
  function release(o){const n=o.n||2000,r=rng(o.seed||1),sp=o.spread==null?.15:o.spread;
    const s={n,day:0,lon:new Float32Array(n),lat:new Float32Array(n),r};
    for(let p=0;p<n;p++){let lo=o.lon+r.n()*sp,la=o.lat+r.n()*sp;if(!isOcean(lo,la)){lo=o.lon;la=o.lat}s.lon[p]=lo;s.lat[p]=la}
    return s}
  // 前進 days 天（每步一天）；走進陸地或範圍外的那一步作廢，粒子留在原地
  function step(s,days){days=days||1;const r=s.r;
    for(let d=0;d<days;d++){for(let p=0;p<s.n;p++){const lo=s.lon[p],la=s.lat[p];
        const du=samp(U,lo,la)+samp(SU,lo,la)*KR*r.n(),dv=samp(V,lo,la)+samp(SV,lo,la)*KR*r.n();
        const nla=la+dv*86400/M,nlo=lo+du*86400/(M*Math.cos(la*Math.PI/180));
        if(isOcean(nlo,nla)){s.lon[p]=nlo;s.lat[p]=nla}}
      s.day++}
    return s}
  const med=a=>{const b=Float32Array.from(a).sort();return b[b.length>>1]};
  // 垃圾帶的參考框（判斷粒子是否進入北太平洋副熱帶輻合區）：西經 155–125 度、北緯 25–42 度
  const PATCH={lon0:205,lon1:235,lat0:25,lat1:42};
  function summary(s){let inP=0,e130=0,e180=0;for(let p=0;p<s.n;p++){const lo=s.lon[p],la=s.lat[p];
      if(lo>PATCH.lon0&&lo<PATCH.lon1&&la>PATCH.lat0&&la<PATCH.lat1)inP++;if(lo>130)e130++;if(lo>180)e180++}
    return{day:s.day,medLon:med(s.lon),medLat:med(s.lat),patch:inP/s.n,east130:e130/s.n,east180:e180/s.n}}
  // 兩點的大圓距離（公里）
  function km(lo1,la1,lo2,la2){const t=Math.PI/180,a=Math.sin((la2-la1)*t/2)**2+Math.cos(la1*t)*Math.cos(la2*t)*Math.sin((lo2-lo1)*t/2)**2;return 12742*Math.asin(Math.sqrt(a))}
  root.SIM={NX,NY,L0,B0,R,U,V,SU,SV,OC,PATCH,isOcean,vel,samp,rng,release,step,summary,km,
    HUALIEN:{lon:122.0,lat:23.9}}; // 花蓮溪口外海（岸邊格點沒有浮標資料，放流點往外海移約 35 公里）
})(typeof window!=='undefined'?window:globalThis);
