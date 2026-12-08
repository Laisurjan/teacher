// 共用流程：每一步都是「預測 → 檢查（答錯先說明原因、不揭曉）→ 揭曉」。
// 頁面需先定義全域：STEPS（步驟陣列）、END（結尾頁）、PREV（上一頁網址，可省略）。
// 需先載入 fx.js（動畫與音效）；本檔只在狀態改變的前後通知它。
// 步驟型別：show（只展示）、num（滑桿）、choice（單選）、multi（複選）、draw（在圖上畫線）。
const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg', svg=$('svg');
function el(n,a,p){const e=document.createElementNS(NS,n);for(const k in a)e.setAttribute(k,a[k]);(p||svg).appendChild(e);return e}
function txt(p,x,y,s,cls,anchor){const t=el('text',{x,y,class:cls||'t','text-anchor':anchor||'start'},p);t.textContent=s;return t}
const gV=el('g',{});
let cur=0;
const blank=()=>STEPS.map(()=>({val:null,chk:null,rev:false,free:null}));
let ST=blank();

const hasVal=(s,v)=>s.ready?s.ready(v):v!==null&&!(Array.isArray(v)&&!v.length);
function isOk(s,v){
  if(s.type==='choice')return v===s.ans;
  if(s.type==='multi')return s.opts.every((o,j)=>!!o.ok===v.includes(j));
  return s.ok(v)}
const phase=st=>st.rev?'rev':st.chk?'chk':'ask';

// ---- 側欄控制項 ----
let ctlKey='';
function buildCtl(s,st){
  const key=cur+'|'+s.type+'|'+(st.rev?1:0), c=$('ctl');
  if(key!==ctlKey){ctlKey=key;c.innerHTML='';
    if(s.type==='num'&&(!st.rev||s.free)){
      const r=st.rev?s.free:s;
      c.innerHTML=`<div class="val">${r.label||'預測'}：<b id="vv"></b></div><div class="track" id="trk"><div class="thumb" id="thb"></div></div>`
        +`<div class="ends"><span>${r.fmt(r.min)}</span><span>${r.fmt(r.max)}</span></div>`;
      const trk=$('trk');let on=false;
      const set=e=>{const b=trk.getBoundingClientRect(),f=Math.max(0,Math.min(1,(e.clientX-b.left)/b.width));
        const v=Math.round((r.min+f*(r.max-r.min))/r.step)*r.step;
        if(v!==(st.rev?st.free:st.val))FX.tick(f);
        if(st.rev)st.free=v;else{st.val=v;st.chk=null}render()};
      trk.addEventListener('pointerdown',e=>{on=true;try{trk.setPointerCapture(e.pointerId)}catch(_){}set(e)});
      trk.addEventListener('pointermove',e=>{if(on)set(e)});
      ['pointerup','pointercancel'].forEach(n=>trk.addEventListener(n,()=>{on=false}));
    }else if(s.type==='choice'||s.type==='multi'){
      const box=document.createElement('div');box.className='chips'+(s.opts.length>3?' two':'');
      s.opts.forEach((o,j)=>{const b=document.createElement('button');b.className='chip';b.textContent=o.t||o;
        b.onclick=()=>{if(st.rev)return;
          if(s.type==='choice')st.val=j;else{const a=st.val||[];st.val=a.includes(j)?a.filter(x=>x!==j):a.concat(j)}
          st.chk=null;render()};box.appendChild(b)});c.appendChild(box);
    }else if(s.type==='draw'&&!st.rev){
      const b=document.createElement('button');b.className='chip';b.style.width='100%';b.textContent='清除重畫';
      b.onclick=()=>{st.val=null;st.chk=null;render()};c.appendChild(b)}
  }
  // 更新顯示（不重建元素，拖曳才不會中斷）
  if(s.type==='num'&&$('trk')){const r=st.rev?s.free:s,v=st.rev?st.free:st.val;
    $('vv').textContent=v===null?'？':r.fmt(v);
    $('thb').style.left=((v===null?r.min:v)-r.min)/(r.max-r.min)*100+'%';$('trk').classList.toggle('off',v===null)}
  if(s.type==='choice'||s.type==='multi'){[...c.querySelectorAll('.chip')].forEach((b,j)=>{
      const sel=s.type==='choice'?st.val===j:(st.val||[]).includes(j),right=s.type==='choice'?j===s.ans:!!s.opts[j].ok;
      b.classList.toggle('sel',sel);b.classList.toggle('right',st.rev&&right);b.classList.toggle('dim',st.rev&&!right&&!sel);b.disabled=st.rev})}
}
// 內容沒變就不重建 <li>，進場動畫才不會被拖曳時的重畫打斷
// 頁籤文字後面接課本頁數的小標
function setTag(tag,pg){const p=$('pn');p.textContent=tag;if(pg){const b=document.createElement('b');b.className='pg';b.textContent=pg;p.appendChild(b)}}
const setClue=a=>{const h=(a||[]).map(c=>`<li>${c}</li>`).join(''),c=$('clue');if(c._h!==h){c._h=h;c.innerHTML=h}};
function fitRead(){const rd=$('read');let f=24;rd.style.fontSize=f+'px';
  while(rd.scrollHeight>rd.clientHeight+1&&f>14){f--;rd.style.fontSize=f+'px'}}

FX.ghost=true; // 換步驟與揭曉時，用舊畫面的複本做交叉轉場
function render(){const d=cur>=STEPS.length,s=STEPS[cur],st=ST[cur];
  FX.begin({k:cur,ph:d?'end':s.type==='show'?'show':phase(st),tag:d?END.tag:s.tag,hit:!d&&st.rev&&hasVal(s,st.val)?isOk(s,st.val):null});
  paint();FX.end()}
function paint(){
  const done=cur>=STEPS.length,rd=$('read');rd.className='';gV.innerHTML='';
  const tried=STEPS.map((s,j)=>s.type!=='show'&&hasVal(s,ST[j].val)&&(ST[j].rev||ST[j].chk)?isOk(s,ST[j].val):null).filter(v=>v!==null);
  $('score').textContent=tried.length?`命中 ${tried.filter(Boolean).length}／${tried.length}`:'';
  if(done){ctlKey='';$('ctl').innerHTML='';setTag(END.tag,END.pg);$('name').textContent=END.name;setClue(END.clue);
    rd.textContent=END.note||'';$('go').textContent=END.next?END.next.label:'從頭再來';if(END.draw)END.draw(gV);fitRead();return}
  const s=STEPS[cur],st=ST[cur];
  setTag(s.tag,s.pg);$('name').textContent=s.name;setClue(typeof s.clue==='function'?s.clue(st):s.clue);
  if(s.draw)s.draw(gV,st);
  buildCtl(s,st);
  if(s.type==='show'){rd.textContent=s.note||'';$('go').textContent='下一個'}
  else if(!st.rev){
    if(st.chk){rd.className='miss';rd.innerHTML=st.chk+'<br>請再試一次。';$('go').textContent='揭曉答案'}
    else{const h=hasVal(s,st.val);rd.textContent=h?(s.echo?s.echo(st.val):'按「檢查」確認預測。'):s.ask;$('go').textContent=h?'檢查':'直接揭曉'}}
  else{const hit=hasVal(s,st.val)&&isOk(s,st.val);if(hit)rd.className='hit';
    rd.textContent=(hit?'預測正確。':'')+(typeof s.reveal==='function'?s.reveal(st):s.reveal);$('go').textContent='下一個'}
  fitRead();
}
function go(){
  if(cur>=STEPS.length){if(END.next)FX.go(END.next.href);else reset();return}
  const s=STEPS[cur],st=ST[cur];
  if(s.type==='show'||st.rev)cur++;
  else if(hasVal(s,st.val)&&!st.chk&&!isOk(s,st.val))st.chk=s.hint(st.val);
  else{st.rev=true;if(s.free)st.free=s.free.init}
  render()}
function back(){
  if(cur>=STEPS.length)cur=STEPS.length-1;
  else{const st=ST[cur];if(st.rev)st.rev=false;else if(cur>0)cur--;else if(typeof PREV==='string'){FX.go(PREV);return}}
  render()}
function reset(){cur=0;ST=blank();render()}
$('go').onclick=go;$('back').onclick=back;$('rs').onclick=reset;
addEventListener('keydown',e=>{if(e.key===' '||e.key==='ArrowRight'||e.key==='Enter'){e.preventDefault();go()}else if(e.key==='ArrowLeft')back()});

// ---- 在圖上直接操作的步驟（draw 型） ----
let dragging=false;
function ptr(e,ph){const s=STEPS[cur];if(!s||!s.pointer)return;if(ph==='down'&&!ST[cur].rev)FX.sfx('pin');const r=svg.getBoundingClientRect();
  s.pointer((e.clientX-r.left)/r.width*1040,(e.clientY-r.top)/r.height*860,ph,ST[cur]);render()}
svg.addEventListener('pointerdown',e=>{if(!e.isPrimary)return;dragging=true;try{svg.setPointerCapture(e.pointerId)}catch(_){}ptr(e,'down')});
svg.addEventListener('pointermove',e=>{if(dragging&&e.isPrimary)ptr(e,'move')});
['pointerup','pointercancel'].forEach(n=>svg.addEventListener(n,()=>{dragging=false}));

// ---- 舞台縮放與擋系統手勢 ----
const stage=$('stage');
function fit(){const v=window.visualViewport,w=v?v.width:innerWidth,h=v?v.height:innerHeight,k=Math.min(w/1600,h/900);
  stage.style.transform=`translate(${(w-1600*k)/2}px,${(h-900*k)/2}px) scale(${k})`}
addEventListener('resize',fit);if(window.visualViewport)visualViewport.addEventListener('resize',fit);
['gesturestart','gesturechange'].forEach(n=>document.addEventListener(n,e=>e.preventDefault()));
document.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
document.addEventListener('contextmenu',e=>e.preventDefault());
// 網址加 #k=步驟編號 可直接跳到某一步（k 從 0 起算）；另可帶 v（預測值）、chk、rev、f，供檢查畫面用
(()=>{const H=new URLSearchParams(location.hash.slice(1));if(!H.has('k'))return;cur=Math.max(0,Math.min(STEPS.length,+H.get('k')||0));
  if(cur>=STEPS.length)return;const s=STEPS[cur],st=ST[cur];let v=H.has('v')?JSON.parse(H.get('v')):null;if(v!==null&&s.demo)v=s.demo(v);st.val=v;
  if(H.has('chk')&&v!==null&&!isOk(s,v))st.chk=s.hint(v);
  if(H.has('rev')){st.rev=true;if(s.free)st.free=H.has('f')?+H.get('f'):s.free.init}})();
fit();render();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(render);
