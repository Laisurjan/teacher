// 兩頁共用的疊圖小工具。載入順序：data.js → sim.js → ocean.js → common.js →（頁面的 STEPS）→ fx.js → engine.js
// el()、txt() 由 engine.js 提供；這裡的函式都在 draw() 裡才被呼叫，所以可以先定義。
OCEAN.mount(document.getElementById('chartWrap'));
OCEAN.onchange=()=>{if(typeof render==='function')render()};

// 地圖上的參考地點（東經 0–360、北緯）
const PL={hualien:[121.6,23.98],okinawa:[127.7,26.2],kyushu:[130.6,31.6],tokyo:[139.8,35.7],hawaii:[202.2,21.3],sf:[237.6,37.8],patch:[217,32],yangtze:[122,31.3],busan:[129.1,35.1],la:[241.8,34]};
const HERO={lon:SIM.HUALIEN.lon,lat:SIM.HUALIEN.lat,n:2000,seed:7};
const P=(lon,lat)=>OCEAN.project(lon,lat);

function pill(g,x,y,s,o){o=o||{};const fs=o.fs||24,w=[...s].reduce((a,c)=>a+(c.charCodeAt(0)>255?fs:fs*.58),0)+28,h=fs+20;
  x=Math.max(w/2+8,Math.min(1032-w/2,x));
  const G=el('g',{class:'pop',style:'--n:'+(o.n!=null?o.n:g.querySelectorAll('.pop').length)},g);
  el('rect',{class:'pillbg',x:x-w/2,y:y-h/2,width:w,height:h,rx:h/2,...(o.stroke?{style:'stroke:'+o.stroke}:{})},G);
  const t=txt(G,x,y+fs*.36,s,'t','middle');t.style.fontSize=fs+'px';if(o.color)t.style.fill=o.color;return G}
// 地名、預測圖釘、重點說明都交給畫布（OCEAN.marks），放大窗裡也看得到圖釘。每次 draw 收集一批，畫完一次送出。
let MARKS=[];
function place(g,key,name,dx,dy){const [lon,lat]=PL[key];MARKS.push({kind:'place',lon,lat,text:name,dx,dy})}
function pin(g,lon,lat,label){MARKS.push({kind:'pin',lon,lat,text:label||''})}
function callout(lon,lat,text,dy){MARKS.push({kind:'callout',lon,lat,text,dy:dy==null?-120:dy})}
// 頁面定義完 STEPS、END 之後呼叫一次：包住每一步的 draw，畫完把這一批標記送給畫布
function useMarks(){for(const s of [...STEPS,END]){const d=s.draw;s.draw=function(...a){MARKS=[];if(d)d.apply(this,a);OCEAN.marks(MARKS)}}}
// 右下角的資料來源小字
function src(g,s){txt(g,1024,846,s,'sm halo','end')}
function note(g,s){txt(g,16,846,s,'sm halo','start')}
