/* storage.js — v16 : panneau « Stockage ».
   Montre l'espace utilisé (navigator.storage.estimate), la taille des notes et des pièces jointes,
   et celle de chaque cache du service worker (app, vendors, OCR, modèle IA).
   On peut vider UNIQUEMENT les caches lourds (OCR, vendors, modèle IA) — jamais les notes,
   ni les pièces jointes, ni les réglages / jetons. Bouton pour demander un stockage persistant. */
const STORE=(function(){
const HEAVY=[
  {id:'vendor',name:'averse-vendor-1',label:'Bibliothèques (KaTeX, PDF, QR)'},
  {id:'ocr',name:'averse-ocr-1',label:'OCR (Tesseract)'},
  {id:'ai',names:['averse-ai-1','transformers-cache'],label:'Modèle IA local'}
];
const APP=/^averse-v\d+$/;
const fmt=n=>{
  if(n==null||!isFinite(n))return '—';
  if(n<1024)return n+' o';
  if(n<1048576)return (n/1024).toFixed(n<10*1024?1:0).replace('.',',')+' Ko';
  return (n/1048576).toFixed(n<10*1048576?1:0).replace('.',',')+' Mo';
};
const lsBytes=pred=>{
  let n=0;
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k||(pred&&!pred(k)))continue;const v=localStorage.getItem(k)||'';n+=(k.length+v.length)*2;}}catch(e){}
  return n;
};
async function cacheBytes(name){
  try{
    if(!(await caches.has(name)))return 0;
    const c=await caches.open(name),keys=await c.keys();let n=0;
    for(const req of keys){
      const res=await c.match(req);if(!res)continue;
      const len=res.headers.get('content-length');
      if(len&&isFinite(+len)){n+=+len;continue;}
      try{n+=(await res.clone().arrayBuffer()).byteLength;}catch(e){}
    }
    return n;
  }catch(e){return 0;}
}
/* Mesurer une base existante SANS la créer : open() tout seul inventerait
   une base vide (ex. averse-ai sans magasins kv/vec) et casserait l'IA. */
async function idbExists(name){
  try{
    if(typeof indexedDB.databases==='function'){
      const dbs=await indexedDB.databases();
      return !!(dbs&&dbs.some(d=>d.name===name));
    }
  }catch(e){}
  return null;
}
async function idbBytes(dbName){
  const known=await idbExists(dbName);
  if(known===false)return 0;
  return new Promise(res=>{
    let n=0,created=false,done=false;
    const finish=v=>{if(done)return;done=true;res(v);};
    const forget=db=>{
      try{if(db)db.close();}catch(e){}
      try{indexedDB.deleteDatabase(dbName);}catch(e){}
      finish(0);
    };
    const r=indexedDB.open(dbName);
    r.onupgradeneeded=()=>{created=true;try{r.transaction.abort();}catch(e){}};
    r.onerror=()=>{if(created)forget();else finish(0);};
    r.onsuccess=()=>{
      const db=r.result;
      if(created){forget(db);return;}
      const names=[...db.objectStoreNames];
      if(!names.length){db.close();finish(0);return;}
      let left=names.length;
      const next=()=>{if(--left<=0){db.close();finish(n);}};
      try{
        const t=db.transaction(names,'readonly');
        t.onerror=()=>{db.close();finish(n);};
        names.forEach(nm=>{
          const q=t.objectStore(nm).getAll();
          q.onsuccess=()=>{(q.result||[]).forEach(v=>{
            if(!v)return;
            if(v instanceof Blob)n+=v.size;
            else if(v.buf instanceof ArrayBuffer)n+=v.buf.byteLength;
            else if(v.buf&&v.buf.byteLength)n+=v.buf.byteLength;
            else{try{n+=JSON.stringify(v).length*2;}catch(e){}}
          });next();};
          q.onerror=()=>next();
        });
      }catch(e){db.close();finish(0);}
    };
  });
}
async function snapshot(){
  const est=(navigator.storage&&navigator.storage.estimate)?await navigator.storage.estimate().catch(()=>null):null;
  const persisted=(navigator.storage&&navigator.storage.persisted)?await navigator.storage.persisted().catch(()=>false):null;
  const persistOk=!!(navigator.storage&&navigator.storage.persist);
  let cachesList=[];
  try{cachesList=await caches.keys();}catch(e){}
  const appName=cachesList.find(k=>APP.test(k))||null;
  const app=appName?await cacheBytes(appName):0;
  const heavy=[];
  for(const h of HEAVY){
    const names=h.names||[h.name];
    let bytes=0,present=false;
    for(const nm of names){if(cachesList.includes(nm)){present=true;bytes+=await cacheBytes(nm);}}
    heavy.push({id:h.id,label:h.label,names,bytes,present});
  }
  const notes=lsBytes(k=>k==='noxe-notes');
  const attMeta=lsBytes(k=>k==='averse-att'||k==='averse-tests-att');
  const test=typeof sessionStorage!=='undefined'&&sessionStorage.getItem('averse-tests')==='1';
  const attIdb=await idbBytes(test?'averse-tests-att':'averse-att');
  const aiIdb=await idbBytes('averse-ai');
  return{
    usage:est&&est.usage!=null?est.usage:null,
    quota:est&&est.quota!=null?est.quota:null,
    persisted,persistOk,
    app:{name:appName,bytes:app},
    heavy,notes,attachments:attMeta+attIdb,attMeta,attIdb,aiIndex:aiIdb
  };
}
function confirmBox(message,okLabel){
  if(typeof window.confirmBox==='function')return window.confirmBox(message,okLabel);
  return new Promise(res=>{
    const prev=document.activeElement;
    const ov=document.createElement('div');ov.className='ctx-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');
    ov.innerHTML='<div class="ctx-dlg" role="document"><div class="ctx-dt">Confirmer</div><p class="ctx-msg"></p><div class="ctx-db">'+
      '<button type="button" class="btn ghost" data-x>Annuler</button><button type="button" class="btn primary" data-ok></button></div></div>';
    ov.querySelector('.ctx-msg').textContent=message;
    ov.querySelector('[data-ok]').textContent=okLabel||'Confirmer';
    document.body.appendChild(ov);
    const done=v=>{ov.remove();if(prev&&prev.focus)prev.focus();res(v);};
    ov.addEventListener('click',e=>{if(e.target===ov||e.target.closest('[data-x]'))done(false);if(e.target.closest('[data-ok]'))done(true);});
    ov.querySelector('[data-ok]').focus();
  });
}
async function clearNames(names){
  for(const nm of names){
    try{await caches.delete(nm);}catch(e){}
  }
  /* modèle IA : aussi les vecteurs dérivés, comme le bouton déjà présent dans les réglages IA */
  if(names.includes('averse-ai-1')||names.includes('transformers-cache')){
    if(window.AI&&typeof AI.disableLocal==='function'){
      try{await AI.disableLocal();}catch(e){}
    }else{
      try{await caches.delete('transformers-cache');await caches.delete('averse-ai-1');}catch(e){}
    }
  }
}
async function persist(){
  if(!navigator.storage||!navigator.storage.persist)return{ok:false,supported:false};
  const already=navigator.storage.persisted?await navigator.storage.persisted().catch(()=>false):false;
  if(already)return{ok:true,supported:true,already:true};
  const ok=await navigator.storage.persist();
  return{ok,supported:true,already:false};
}

function row(label,value,action){
  return'<div class="st-row"><span class="st-lab">'+esc(label)+'</span><span class="st-val">'+esc(value)+'</span>'+
    (action||'')+'</div>';
}

async function render(box){
  box.innerHTML='<p class="st-wait">Mesure en cours…</p>';
  const s=await snapshot();
  const pct=s.usage!=null&&s.quota?Math.min(100,Math.round(100*s.usage/s.quota)):null;
  let html='<p class="st-lead">Utilisation de cet appareil'+(s.usage!=null?' : <b>'+esc(fmt(s.usage))+'</b>'+(s.quota?' sur '+esc(fmt(s.quota)):''):' : le navigateur ne donne pas le total')+
    (pct!=null?' ('+pct+' %)':'')+'.</p>';
  html+='<div class="st-sec">Données (jamais vidées d\'ici)</div>';
  html+=row('Notes',fmt(s.notes));
  html+=row('Pièces jointes',fmt(s.attachments));
  if(s.aiIndex)html+=row('Index « recherche par le sens »',fmt(s.aiIndex));
  html+='<div class="st-sec">Caches</div>';
  html+=row('Application'+(s.app.name?' ('+s.app.name+')':''),fmt(s.app.bytes));
  s.heavy.forEach(h=>{
    const btn=h.present||h.bytes?'<button type="button" class="btn ghost st-del" data-clear="'+h.id+'">Vider</button>':'';
    html+=row(h.label,h.present||h.bytes?fmt(h.bytes):'vide',btn);
  });
  html+='<div class="ctx-db st-acts"><button type="button" class="btn ghost" data-clear="heavy">Vider les caches lourds</button></div>';
  html+='<p class="st-hint">Les caches lourds (OCR, bibliothèques, modèle IA) se rechargent tout seuls à la prochaine utilisation. Tes notes et pièces jointes ne sont pas touchées.</p>';
  html+='<div class="st-sec">Stockage persistant</div>';
  if(!s.persistOk)html+='<p class="st-hint">Ce navigateur ne propose pas le stockage persistant.</p>';
  else if(s.persisted)html+='<p class="st-hint">Accordé : le navigateur évitera d\'effacer tes données s\'il manque de place.</p>';
  else html+='<p class="st-hint">Sans cet accord, le navigateur peut effacer le site s\'il manque de place.</p>'+
    '<div class="ctx-db st-acts"><button type="button" class="btn primary" data-persist>Demander le stockage persistant</button></div>';
  box.innerHTML=html;
  return s;
}

function open(){
  if(document.getElementById('storeDlg'))return;
  const prev=document.activeElement;
  const ov=document.createElement('div');ov.className='ctx-ov';ov.id='storeDlg';
  ov.innerHTML='<div class="ctx-dlg st-dlg" role="dialog" aria-modal="true" aria-labelledby="stT">'+
    '<div class="st-head"><div class="ctx-dt" id="stT">Stockage</div>'+
    '<button type="button" class="keys-x" data-x aria-label="Fermer">x</button></div>'+
    '<div class="st-body" id="stBody"></div></div>';
  document.body.appendChild(ov);
  const body=ov.querySelector('#stBody');
  const close=()=>{ov.remove();if(prev&&prev.focus)prev.focus({preventScroll:true});};
  const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();removeEventListener('keydown',key,true);}};
  addEventListener('keydown',key,true);
  ov.addEventListener('click',async e=>{
    if(e.target===ov||e.target.closest('[data-x]')){removeEventListener('keydown',key,true);close();return;}
    const del=e.target.closest('[data-clear]');
    if(del){
      const id=del.dataset.clear;
      const targets=id==='heavy'?HEAVY:HEAVY.filter(h=>h.id===id);
      if(!targets.length)return;
      const ok=await confirmBox(id==='heavy'
        ?'Vider les caches lourds (OCR, bibliothèques, modèle IA) ? Tes notes et pièces jointes restent intactes.'
        :'Vider « '+targets[0].label+' » ? Tes notes et pièces jointes restent intactes.',
        'Vider');
      if(!ok)return;
      const names=targets.flatMap(h=>h.names||[h.name]);
      await clearNames(names);
      if(window.toast)toast('Cache vidé');
      await render(body);
      return;
    }
    if(e.target.closest('[data-persist]')){
      const r=await persist();
      if(window.toast)toast(r.already?'Déjà accordé':r.ok?'Stockage persistant accordé':'Demande refusée');
      await render(body);
    }
  });
  render(body);
  ov.querySelector('[data-x]').focus();
}

document.addEventListener('click',e=>{const a=e.target.closest('[data-storage-btn]');if(a){e.preventDefault();open();}});
return{open,snapshot,clearNames,persist,fmt,HEAVY};
})();
window.STORE=STORE;
