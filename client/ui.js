/* =====================  UI helpers, icons, charts, shell  ===================== */
const fa=(n,o)=>Number.isFinite(Number(n))?Number(n).toLocaleString('fa-IR',o):'—';
const rt=n=>fa(n,{minimumFractionDigits:1,maximumFractionDigits:1});
const pct=x=>fa(Math.round(x*100))+'٪';
const money=n=>'<span class="num">'+fa(Math.round(n))+'</span> <small class="muted">تومان</small>';
const fmtM=n=>fa(n/1e6,{maximumFractionDigits:2})+' م';
const nz=s=>String(s).replace(/[‌\s]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').toLowerCase();
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];

const IC={
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 cart:'<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 11.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6"/>',
 store:'<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/>',
 scale:'<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 7a3 3 0 0 0 6 0z"/><path d="M19 7l-3 7a3 3 0 0 0 6 0z"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
 truck:'<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
 shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
 star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 check:'<path d="m5 12 4.5 4.5L19 7"/>',
 home:'<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
 alert:'<path d="M12 3 2 20h20z"/><path d="M12 10v4"/><path d="M12 17.5v.01"/>',
 chart:'<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M13 16V7M18 16v-8"/>',
 message:'<path d="M4 5h16v11H9l-5 4z"/>',
 users:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.8.3 4.5 2.4 4.5 5"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
 sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
 dash:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
 tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 box:'<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
 headset:'<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
 up:'<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
 down:'<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
 filter:'<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
 x:'<path d="M6 6l12 12M18 6 6 18"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
 dboff:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/><path d="M3 3l18 18"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
 moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
 flag:'<path d="M5 21V4h11l-2 4 2 4H5"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
 swap:'<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
 verified:'<path d="M12 3l2.3 1.8 2.9-.1 1 2.7 2.4 1.7-.9 2.8.9 2.8-2.4 1.7-1 2.7-2.9-.1L12 21l-2.3-1.8-2.9.1-1-2.7-2.4-1.7.9-2.8-.9-2.8 2.4-1.7 1-2.7 2.9.1z"/><path d="m9 12 2 2 4-4"/>',
 phone:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
 headphones:'<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="7" rx="2"/><rect x="16.5" y="14" width="4.5" height="7" rx="2"/>',
 speaker:'<rect x="6" y="2.5" width="12" height="19" rx="3"/><circle cx="12" cy="14.5" r="3.5"/><circle cx="12" cy="7" r="1"/>',
 laptop:'<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 20h20l-1.5-4h-17z"/>',
 watch:'<rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3"/><path d="M12 10v2.5l1.5 1"/>',
 coffee:'<path d="M5 9h12v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"/><path d="M17 10h2a2 2 0 0 1 0 4h-2"/><path d="M8 3v3M12 3v3"/>',
 fryer:'<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="4"/><path d="M12 8v4l2 1"/>',
 vacuum:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v2"/>',
 pot:'<path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M2 10h20M9 7h6"/>',
 shoe:'<path d="M2 17v-4l4-1 3 3 4 1c3 0 7 1 7 4v1H2z"/>',
 shirt:'<path d="M8 3l-5 3 2.5 4L8 9v12h8V9l2.5 1L21 6l-5-3a4 4 0 0 1-8 0z"/>',
 bag:'<path d="M5 8h14l1 13H4z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
 backpack:'<path d="M8 6a4 4 0 0 1 8 0"/><rect x="5" y="6" width="14" height="15" rx="4"/><path d="M9 14h6M9 11h6"/>',
 mat:'<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 8v8M11 8v8"/>',
 book:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/>',
 pen:'<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
 cream:'<rect x="6" y="10" width="12" height="11" rx="2"/><path d="M8 10V7h8v3"/><path d="M10 7V4h4v3"/>',
 perfume:'<rect x="6" y="11" width="12" height="10" rx="3"/><path d="M10 11V8h4v3"/><path d="M9 8V5h6v3"/><path d="M12 15v2"/>',
 toy:'<rect x="3" y="12" width="8" height="8" rx="1.5"/><rect x="13" y="12" width="8" height="8" rx="1.5"/><rect x="8" y="4" width="8" height="8" rx="1.5"/>',
 drill:'<path d="M3 8h12a3 3 0 0 1 3 3v2H3z"/><path d="M18 10h3M18 12h3"/><path d="M7 13v7h4v-7"/>',
 car:'<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="8" cy="17" r="1.8"/><circle cx="16" cy="17" r="1.8"/><path d="M4 12h16"/>',
 camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="3.5"/>',
 tv:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
 gamepad:'<rect x="2" y="8" width="20" height="10" rx="5"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="12" r=".8"/><circle cx="18" cy="14" r=".8"/>',
 keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
 lamp:'<path d="M7 3h10l3 9H4z"/><path d="M12 12v8M8 21h8"/>',
 dumbbell:'<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>',
 bottle:'<path d="M10 3h4v3l2 3v12H8V9l2-3z"/><path d="M8 14h8"/>'
};
const ico=(n,c='')=>`<svg class="i ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]||''}</svg>`;
const tile=p=>p.img?`<div class="tile has-img" style="--h:${p.h}"><img src="${esc(p.img)}" alt="" loading="lazy" decoding="async"></div>`:`<div class="tile" style="--h:${p.h}">${ico(p.icon)}</div>`;
const avatar=(s,c='')=>`<div class="avatar ${c}" style="--h:${s.hue}">${s.name[0]}</div>`;
const stars=r=>`<span class="stars" style="--p:${(r/5*100).toFixed(0)}%" role="img" aria-label="${rt(r)} از ۵"><i></i></span>`;
const scoreTone=v=>v>=80?'good':v>=65?'brand':v>=50?'warn':'bad';
const scoreColor=v=>v>=80?'var(--good)':v>=65?'var(--brand)':v>=50?'var(--warn)':'var(--bad)';
const bar=(v,cls='',max=100)=>`<div class="bar ${cls}"><i style="--v:${Number.isFinite(v/max)?clamp(v/max*100,0,100).toFixed(1):0}%"></i></div>`;
const delta=(d,{inv=false,unit='',dec=1}={})=>{if(d==null||!isFinite(d))return '';const up=d>0.0001,dn=d<-0.0001;const good=inv?dn:up,bad=inv?up:dn;return `<span class="delta ${up||dn?(good?'up':bad?'down':'flat'):'flat'}">${up?ico('up'):dn?ico('down'):''}${fa(Math.abs(d),{maximumFractionDigits:dec})}${unit}</span>`};
const ring=(v,{size=84,sw=9,fs=22,color}={})=>{const r=(size-sw)/2,c=2*Math.PI*r;return `<div class="ring" style="--fs:${fs}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${sw}"/><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${color||scoreColor(v)}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c*v/100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size/2} ${size/2})"/></svg><b>${fa(v)}</b></div>`};

/* ---------- charts (drawn after layout so they fit the container) ---------- */
let CH=[];
function cx(fn,h=0){CH.push(fn);return `<div class="chartbox" data-ch="${CH.length-1}" style="min-height:${h}px"></div>`}
function drawCharts(root=document){$$('[data-ch]',root).forEach(el=>{const fn=CH[+el.dataset.ch];if(fn)el.innerHTML=fn(Math.max(260,Math.floor(el.clientWidth||520)))})}
function lineChart(w,{series,h=220,fmt=fa,xl=[],yMin,yMax,ticks=4}){
  const pL=8,pR=50,pT=14,pB=26,iw=w-pL-pR,ih=h-pT-pB;
  const all=series.flatMap(s=>s.v);let lo=yMin??Math.min(...all),hi=yMax??Math.max(...all);if(hi-lo<1e-9){hi+=1;lo-=1}
  const n=series[0].v.length,X=i=>w-pR-(n===1?0:i*iw/(n-1)),Y=v=>pT+ih-(v-lo)/(hi-lo)*ih;
  let g='';
  for(let k=0;k<=ticks;k++){const v=lo+(hi-lo)*k/ticks,y=Y(v);g+=`<line x1="${pL}" x2="${w-pR}" y1="${y}" y2="${y}" stroke="var(--line)" ${k?'stroke-dasharray="3 4"':''}/><text x="${w-pR+8}" y="${y+4}">${fmt(v)}</text>`}
  xl.forEach((t,i)=>{if(t)g+=`<text x="${X(i)}" y="${h-6}" text-anchor="middle">${t}</text>`});
  series.forEach(s=>{
    const pts=s.v.map((v,i)=>[X(i),Y(v)]),d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
    if(!s.dash&&s.area!==false)g+=`<path d="${d} L${pts[n-1][0].toFixed(1)} ${pT+ih} L${pts[0][0].toFixed(1)} ${pT+ih}Z" fill="${s.c}" opacity=".11"/>`;
    g+=`<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" ${s.dash?'stroke-dasharray="6 5" opacity=".8"':''}/>`;
    if(!s.dash){const e=pts[n-1];g+=`<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4.5" fill="var(--surface)" stroke="${s.c}" stroke-width="2.5"/>`}
  });
  return `<svg viewBox="0 0 ${w} ${h}" role="img">${g}</svg>`;
}
function radar(w,series,labels=TK.map(t=>TOPICS[t].s)){
  const S=Math.min(w,400),c=S/2,R=S/2-58,n=labels.length,A=i=>-Math.PI/2+i*2*Math.PI/n;
  let g='';
  [.25,.5,.75,1].forEach(f=>{g+=`<polygon points="${labels.map((_,i)=>[c+Math.cos(A(i))*R*f,c+Math.sin(A(i))*R*f].map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`});
  labels.forEach((l,i)=>{const x=c+Math.cos(A(i))*R,y=c+Math.sin(A(i))*R,lx=c+Math.cos(A(i))*(R+14),ly=c+Math.sin(A(i))*(R+14),cs=Math.cos(A(i));
    g+=`<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/><text x="${lx.toFixed(1)}" y="${(ly+4).toFixed(1)}" text-anchor="${Math.abs(cs)<.3?'middle':cs>0?'start':'end'}" style="font-weight:600">${l}</text>`});
  series.forEach(s=>{const pts=s.v.map((v,i)=>[c+Math.cos(A(i))*R*v/100,c+Math.sin(A(i))*R*v/100]);
    g+=`<polygon points="${pts.map(p=>p.map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="${s.c}" fill-opacity=".14" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round" ${s.dash?'stroke-dasharray="5 4"':''}/>`;
    if(!s.dash)pts.forEach(p=>g+=`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${s.c}"/>`)});
  return `<svg viewBox="0 0 ${S} ${S}" style="max-width:${S}px;margin-inline:auto" role="img">${g}</svg>`;
}
function spark(vals,color='var(--brand)'){
  const n=vals.length,lo=Math.min(...vals),hi=Math.max(...vals),sp=(hi-lo)||1;
  const pts=vals.map((v,i)=>[100-i*100/(n-1),27-(v-lo)/sp*24]);
  const d=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none"><path d="${d} L${pts[n-1][0]} 30 L${pts[0][0]} 30Z" fill="${color}" opacity=".12"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function groupBars(w,groups,series,{h=230}={}){ // groups: labels, series:[{name,c,v:[0..100]}]
  const pL=6,pR=36,pT=10,pB=30,iw=w-pL-pR,ih=h-pT-pB,gw=iw/groups.length,bw=Math.min(26,(gw-12)/series.length);
  let g='';[0,25,50,75,100].forEach(v=>{const y=pT+ih-v/100*ih;g+=`<line x1="${pL}" x2="${w-pR}" y1="${y}" y2="${y}" stroke="var(--line)" ${v?'stroke-dasharray="3 4"':''}/><text x="${w-pR+6}" y="${y+4}">${fa(v)}</text>`});
  groups.forEach((l,gi)=>{const cxg=w-pR-gw*(gi+.5),x0=cxg-bw*series.length/2;g+=`<text x="${cxg}" y="${h-8}" text-anchor="middle" style="font-weight:600">${l}</text>`;
    series.forEach((s,si)=>{const v=s.v[gi],bh=v/100*ih;g+=`<rect x="${(x0+si*bw).toFixed(1)}" y="${(pT+ih-bh).toFixed(1)}" width="${(bw-3).toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${s.c}"/>`})});
  return `<svg viewBox="0 0 ${w} ${h}" role="img">${g}</svg>`;
}
const legend=items=>`<div class="row sm muted" style="gap:14px">${items.map(i=>`<span class="row" style="gap:6px"><i style="width:12px;height:12px;border-radius:4px;background:${i.c};${i.dash?'opacity:.6':''}"></i>${i.n}</span>`).join('')}</div>`;

/* ---------- state + toast ---------- */
const state={
  w:{...PRESETS.balanced.w},preset:'balanced',
  basket:[{id:'p3',q:1},{id:'p6',q:1},{id:'p4',q:1}],alerts:{},compare:['s1','s2','s4'],
  q:'',cat:'all',minRating:0,freeShip:false,maxDays:0,sort:'varano',tab:'products',
  sf:{sent:'all',topic:'all',sus:false},pf:{shop:'all'},histR:90,
  adminShop:'s1',user:null,aiPlan:{},mod:null,tasks:{},replied:{},ai:{busy:false,round:0},rf:{f:'all',topic:'all',q:''},sim:{price:0,days:0,reply:0,free:false,neg:0}
};
let toastT;
function toast(msg){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';document.body.appendChild(t)}t.textContent='';const d=document.createElement('div');d.textContent=String(msg);t.appendChild(d);clearTimeout(toastT);toastT=setTimeout(()=>{t.innerHTML=''},2800)}
const ACT={},INP={};
function setRegion(sel,html){const el=$(sel);if(!el)return;const start=CH.length;el.innerHTML=html;drawCharts(el)}
