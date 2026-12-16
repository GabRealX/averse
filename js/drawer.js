/* drawer.js — tiroir « Contenu » (comme le Content Drawer d'Unreal) : tout ce qu'AVERSE garde vraiment.
   Déjà stocké, rien d'autre (on ne crée pas de deuxième coffre) :
   - les notes : localStorage « noxe-notes » (le même carnet que notes.html et le panneau Ctrl+J)
   - les pièces jointes : liste « averse-att » + fichiers IndexedDB « averse-att »
     (images PNG/JPG/WebP/GIF, PDF, dessins). Elles voyagent avec la synchro si elle est active,
     parce qu'on passe par ATT.rename / ATT.remove et par notesApi (pierre tombale + cloudLater).
   Pas dedans, parce que l'appli ne les garde pas :
   - un fichier déposé dans un outil (optimiser, PDF, hash…) : il sert le temps de l'outil, puis il est oublié
   - les caches (appli, OCR, modèle IA), l'index « recherche par le sens », le fichier de synchro lié
   Ouvert partout : bouton [data-content-btn] et Ctrl+Espace (⌘+Espace aussi, comme les autres raccourcis). */
(function(){
const NKEY='noxe-notes';
const PREF='averse-drawer';
const KIND={
  note:{label:'Note'},
  image:{label:'Image'},
  pdf:{label:'PDF'},
  draw:{label:'Dessin'}
};
const GO={
  note:['json','base64','url','encodage','regex','qr'],
  image:['optimiser','convertir','editeur','ocr','pdf'],
  pdf:['pdfoutils'],
  draw:[]
};
const STATIC={
  optimiser:'Optimiser',convertir:'Convertir',editeur:'Éditeur d\'image',ocr:'Texte d\'une image',pdf:'Images en PDF',
  pdfoutils:'Outils PDF',json:'JSON',base64:'Base64',url:'URL',encodage:'Hash',regex:'Regex',qr:'QR code'
};
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const fmt=n=>{
  if(n==null||!isFinite(n))return '—';
  if(n<1024)return n+' o';
  if(n<1048576)return (n/1024).toFixed(n<10*1024?1:0).replace('.',',')+' Ko';
  return (n/1048576).toFixed(n<10*1048576?1:0).replace('.',',')+' Mo';
};
const when=t=>{if(!t)return '';try{return new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});}catch(e){return '';}};
/* v39 : date courte pour les cartes (« Aujourd'hui », « Hier », « 3 déc. », ou avec l'année si ce n'est pas cette année) */
function whenShort(t){
  if(!t)return '';
  const d=new Date(t),n=new Date();
  const day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
  const diff=Math.round((day(n)-day(d))/86400000);
  if(diff===0)return "Aujourd'hui";
  if(diff===1)return 'Hier';
  try{return d.toLocaleDateString('fr-FR',d.getFullYear()===n.getFullYear()?{day:'numeric',month:'short'}:{day:'numeric',month:'short',year:'numeric'});}catch(e){return '';}
}
/* v39 : texte d'une note sans les signes Markdown (#, **, listes, liens, ![image](att:…)), pour l'aperçu des cartes */
function plain(md){
  return String(md||'')
    .replace(/```[^\n]*\n?/g,'')                     // barrières de blocs de code
    .replace(/!\[[^\]]*\]\([^)]*\)/g,' ')          // images
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g,(m,a,b)=>(b||a))   // liens [[note]] ou [[note|texte]]
    .replace(/\[([^\]]*)\]\([^)]*\)/g,'$1')         // liens [texte](url)
    .replace(/^[ \t]{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm,'')   // titres, citations, listes
    .replace(/^[ \t]*(?:[-*_]\s*){3,}$/gm,'')           // lignes horizontales
    .replace(/[*_~`]+/g,'')                          // gras, italique, code
    .replace(/\|/g,' ')                              // tableaux
    .replace(/\$+/g,'')                             // formules $…$
    .replace(/\s+/g,' ').trim();
}
const untitled=t=>{const s=String(t||'').trim();return !s||s==='Sans titre';};
function prefRead(){
  const p=getLS(PREF,null)||{};
  const sort=p.sort==='name'||p.sort==='size'||p.sort==='date'?p.sort:'date';
  if(p.view==='list'||p.view==='grid')return{view:p.view,sort};
  /* v39 : pas encore de choix enregistré -> liste sur téléphone (plus lisible), grille sur grand écran */
  let narrow=false;try{narrow=!!(window.matchMedia&&matchMedia('(max-width:760px)').matches);}catch(e){}
  return{view:narrow?'list':'grid',sort};
}
function isNarrow(){try{return !!(window.matchMedia&&matchMedia('(max-width:760px)').matches);}catch(e){return false;}}
const saved=prefRead();
const st={q:'',type:'all',folder:null,sort:saved.sort,view:saved.view,sel:null};
function savePref(){try{setLS(PREF,{view:st.view,sort:st.sort});}catch(e){}}

function onNotes(){return !!(document.getElementById('noteApp')&&window.notesApi&&typeof notesApi.all==='function');}
function readN(){
  const d=getLS(NKEY,null);
  if(!d||!d.notes||typeof d.notes!=='object')return{notes:{},openId:null,deleted:{}};
  if(!d.deleted||typeof d.deleted!=='object')d.deleted={};
  return d;
}
function noteMap(){
  if(onNotes()){try{const a=notesApi.all();if(a&&typeof a==='object')return a;}catch(e){}}
  return readN().notes;
}
function noteOf(id){const m=noteMap();return m&&m[id]||null;}
function noteBytes(n){return ((n.title||'').length+(n.body||'').length+((n.tags||[]).join('')).length)*2;}
/* NOXE et CTX sont des const globales (pas des propriétés de window) : typeof, pas window.NOXE. */
const hasNoxe=()=>typeof NOXE!=='undefined'&&NOXE&&typeof NOXE.open==='function';
const hasCtx=()=>typeof CTX!=='undefined'&&CTX;
function ping(){
  if(window.notePanel&&notePanel.refresh)notePanel.refresh();
  if(hasNoxe()&&NOXE.refreshHome)try{NOXE.refreshHome();}catch(e){}
  if(window.notesAtt&&notesAtt.render)try{notesAtt.render();}catch(e){}
}
function toolLabel(key){
  if(hasNoxe()&&NOXE.tools){const t=NOXE.tools.find(x=>x.key===key);if(t)return t.title;}
  return STATIC[key]||key;
}

/* ---------- le catalogue (pur : sert aussi aux tests) ---------- */
function catalog(){
  const notes=noteMap(),out=[];
  Object.keys(notes).forEach(id=>{
    const n=notes[id];if(!n||typeof n!=='object')return;
    /* v39 : une note sans titre prend sa première ligne comme titre ; l'aperçu est le texte qui suit */
    const body=plain(n.body);
    let name=String(n.title||'Sans titre').trim()||'Sans titre',preview=body;
    if(untitled(n.title)){
      const first=String(n.body||'').split(/\n/).map(plain).find(Boolean)||'';
      if(first){name=first.length>80?first.slice(0,79).trim()+'…':first;preview=body.slice(first.length).trim()||'';}
    }
    out.push({key:'note:'+id,id,kind:'note',name,preview,size:noteBytes(n),
      date:+n.updated||+n.created||0,noteId:id,noteTitle:String(n.title||'Sans titre'),tags:n.tags||[],mime:'text/markdown'});
  });
  if(window.ATT&&typeof ATT.list==='function'){
    ATT.list().forEach(x=>{
      const n=notes[x.note];
      const kind=x.type===ATT.DRAWT?'draw':x.type==='application/pdf'?'pdf':'image';
      out.push({key:'att:'+x.id,id:x.id,kind,name:x.name||'fichier',size:+x.size||0,date:+x.updated||+x.created||0,
        noteId:x.note,noteTitle:n?String(n.title||'Sans titre'):'',tags:[],mime:x.type||''});
    });
  }
  return out;
}
function narrow(items,o){
  o=o||{};
  let list=items.slice();
  if(o.folder)list=list.filter(it=>it.noteId===o.folder);
  if(o.type&&o.type!=='all')list=list.filter(it=>it.kind===o.type);
  const q=fold(o.q||'').trim();
  if(q)list=list.filter(it=>fold(it.name+' '+(it.noteTitle||'')+' '+(it.tags||[]).join(' ')+' '+(it.preview||'')+' '+(KIND[it.kind]?KIND[it.kind].label:'')).includes(q));
  list.sort((a,b)=>{
    if(o.sort==='name')return a.name.localeCompare(b.name,'fr',{sensitivity:'base'})||String(a.id).localeCompare(String(b.id));
    if(o.sort==='size')return (b.size||0)-(a.size||0)||a.name.localeCompare(b.name,'fr',{sensitivity:'base'});
    return (b.date||0)-(a.date||0)||a.name.localeCompare(b.name,'fr',{sensitivity:'base'});
  });
  return list;
}
function items(opt){
  const o=Object.assign({q:st.q,type:st.type,folder:st.folder,sort:st.sort},opt||{});
  return narrow(catalog(),o);
}
function foldersOf(items){
  const map=new Map();
  items.forEach(it=>{
    if(it.kind==='note')return;
    if(!map.has(it.noteId))map.set(it.noteId,{id:it.noteId,name:it.noteTitle||'Note absente',n:0});
    map.get(it.noteId).n++;
  });
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr',{sensitivity:'base'}));
}

/* ---------- actions (réutilisent le carnet et les pièces jointes) ---------- */
function renameNote(id,title){
  title=String(title||'').replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,300);
  if(!title)return false;
  if(onNotes()&&notesApi.get(id)){notesApi.update(id,n=>{n.title=title;});ping();return true;}
  const d=readN();if(!d.notes[id])return false;
  const s=sanitizeNote(Object.assign({},d.notes[id],{title,updated:Date.now()}));
  if(!s)return false;
  d.notes[id]=s;setLS(NKEY,d);ping();return true;
}
async function deleteNote(id){
  if(onNotes()&&notesApi.get(id)){
    if(window.ATT)await ATT.removeNote(id);
    const ok=notesApi.remove(id);ping();return !!ok;
  }
  const d=readN();if(!d.notes[id])return false;
  delete d.notes[id];d.deleted[id]=Date.now();
  if(d.openId===id)d.openId=null;
  setLS(NKEY,d);
  if(window.ATT)await ATT.removeNote(id);
  ping();return true;
}
function openNote(id){
  close();
  if(onNotes()&&notesApi.get(id)&&notesApi.open){notesApi.open(id);return;}
  if(noteOf(id))location.href='notes.html#'+encodeURIComponent(id);
  else toast('Cette note n\'existe plus');
}
async function fileOf(it){
  if(it.kind==='note'){
    const n=noteOf(it.id);if(!n)return null;
    const text=(n.title?n.title+'\n\n':'')+(n.body||'');
    return{text};
  }
  if(!window.ATT)return null;
  const m=ATT.get(it.id);if(!m)return null;
  const b=await ATT.getBlob(it.id);if(!b)return null;
  return{files:[new File([b],m.name,{type:m.type||b.type||''})]};
}
async function sendTo(key,it){
  const r=await fileOf(it);
  if(!r){toast(it.kind==='note'?'Note introuvable':'Fichier pas encore reçu sur cet appareil');return;}
  if(hasNoxe()){
    close();
    if(r.files)NOXE.open(key,{files:r.files});
    else if(NOXE.sendTo)NOXE.sendTo(key,r);
    return;
  }
  if(r.text!=null){
    try{sessionStorage.setItem('averse-send',JSON.stringify({key,text:r.text}));}
    catch(e){toast('Note trop longue pour être envoyée d\'ici');return;}
    location.href='index.html';
    return;
  }
  try{sessionStorage.setItem('averse-drawer-send',JSON.stringify({key,att:it.id}));}
  catch(e){toast('Envoi impossible');return;}
  location.href='index.html';
}
async function openItem(it){
  if(!it)return;
  if(it.kind==='note'){openNote(it.id);return;}
  if(it.kind==='draw'&&window.DRAW&&DRAW.edit){close();DRAW.edit(it.id);return;}
  if(window.ATT)ATT.open(it.id);
}

/* ---------- fenêtres (les mêmes que le reste de l'appli) ---------- */
function askName(label,value,ok){
  if(hasCtx()&&CTX.ask)return CTX.ask(label,value,ok);
  return new Promise(res=>{
    const ov=document.createElement('div');ov.className='ctx-ov';
    ov.innerHTML='<form class="ctx-dlg" role="dialog" aria-modal="true"><label class="ctx-dt">'+esc(label)+'</label>'+
      '<input type="text" spellcheck="false" value="'+esc(value||'')+'">'+
      '<div class="ctx-db"><button class="btn ghost" type="button" data-x>Annuler</button><button class="btn primary" type="submit">'+esc(ok||'OK')+'</button></div></form>';
    document.body.appendChild(ov);
    const done=v=>{ov.remove();res(v);};
    ov.addEventListener('click',e=>{if(e.target===ov||e.target.closest('[data-x]'))done(null);});
    ov.firstChild.onsubmit=e=>{e.preventDefault();done(ov.querySelector('input').value.trim()||null);};
    ov.querySelector('input').focus();ov.querySelector('input').select();
  });
}
function askConfirm(msg,ok){
  if(hasCtx()&&CTX.confirm)return CTX.confirm(msg,ok);
  if(typeof window.confirmBox==='function')return window.confirmBox(msg,ok);
  return Promise.resolve(false);
}

/* ---------- interface ---------- */
let root=null,before=null,useGen=0,gridGen=0,prevGen=0;
function busy(){return document.querySelector('.ctx-ov, .keys-ov, .modal-overlay, #ctxMenu, #accentDlg, #setDlg, #storeDlg');}
function shell(){
  root=document.createElement('div');root.className='cdraw-ov';root.id='contentDrawer';
  root.innerHTML=
    '<div class="cdraw" role="dialog" aria-modal="true" aria-labelledby="cdT">'+
      '<div class="cd-head">'+
        '<div class="cd-title"><div id="cdT">Contenu</div><span class="cd-sub" id="cdCount"></span></div>'+
        '<input type="search" id="cdQ" class="cd-q" placeholder="'+(isNarrow()?'Chercher…':'Chercher une note, une image, un PDF…')+'" aria-label="Chercher dans le contenu" autocomplete="off">'+
        '<label class="cd-sort">Trier <select id="cdSort" aria-label="Trier">'+
          '<option value="date">Date</option><option value="name">Nom</option><option value="size">Taille</option></select></label>'+
        '<div class="cd-views" role="group" aria-label="Affichage">'+
          '<button type="button" class="btn ghost" data-view="grid">Grille</button>'+
          '<button type="button" class="btn ghost" data-view="list">Liste</button></div>'+
        '<button type="button" class="cd-x" data-x aria-label="Fermer le contenu">x</button>'+
      '</div>'+
      '<div class="cd-body">'+
        '<div class="cd-side" id="cdSide" role="navigation" aria-label="Types et notes"></div>'+
        '<div class="cd-main" id="cdMain"></div>'+
        '<div class="cd-prev" id="cdPrev" role="complementary" aria-label="Aperçu"></div>'+
      '</div>'+
      '<div class="cd-foot">'+
        '<p class="cd-use" id="cdUse">Mesure…</p>'+
        '<p class="cd-hint">Les fichiers déposés dans un outil (image à optimiser, PDF, hash…) ne sont pas gardés : ils servent seulement le temps de l\'outil. Ici : tes notes, et les images, PDF ou dessins joints à une note.</p>'+
      '</div>'+
    '</div>';
  document.body.appendChild(root);
  const q=root.querySelector('#cdQ');
  q.value=st.q;
  q.addEventListener('input',()=>{st.q=q.value;paintMain();paintCount();});
  root.querySelector('#cdSort').value=st.sort;
  root.querySelector('#cdSort').addEventListener('change',e=>{st.sort=e.target.value;savePref();paintMain();});
  root.addEventListener('click',e=>{
    if(e.target===root||e.target.closest('[data-x]')){close();return;}
    const v=e.target.closest('[data-view]');
    if(v){st.view=v.dataset.view==='list'?'list':'grid';savePref();paintViews();paintMain();return;}
    const ty=e.target.closest('[data-type]');
    if(ty){st.type=ty.dataset.type;st.folder=null;paintSide();paintMain();paintCount();return;}
    const fo=e.target.closest('[data-folder]');
    if(fo){st.folder=fo.dataset.folder;st.type='all';paintSide();paintMain();paintCount();return;}
    const card=e.target.closest('[data-key]');
    if(card&&card.closest('#cdMain')){select(card.dataset.key);return;}
    const act=e.target.closest('[data-act]');
    if(act){doAct(act.dataset.act,act.dataset.go);return;}
  });
  root.addEventListener('dblclick',e=>{
    const card=e.target.closest('#cdMain [data-key]');if(!card)return;
    const it=items().find(x=>x.key===card.dataset.key);if(it)openItem(it);
  });
  root.querySelector('#cdMain').addEventListener('keydown',e=>{
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp'&&e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    const box=root.querySelector('#cdMain'),cards=[...box.querySelectorAll('[data-key]')];
    const i=cards.indexOf(document.activeElement);if(i<0)return;
    const cols=st.view==='list'?1:Math.max(1,Math.floor(box.clientWidth/148)||1);
    const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:e.key==='ArrowUp'?-cols:cols;
    const n=cards[i+d];if(!n)return;
    e.preventDefault();n.focus();select(n.dataset.key);
  });
}
function select(key){st.sel=key;mark();paintPrev();}
function current(){return items().find(x=>x.key===st.sel)||catalog().find(x=>x.key===st.sel)||null;}
function mark(){
  if(!root)return;
  root.querySelectorAll('#cdMain [data-key]').forEach(b=>{
    const on=b.dataset.key===st.sel;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
  });
}
function paintViews(){
  if(!root)return;
  root.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('on',b.dataset.view===st.view));
  const m=root.querySelector('#cdMain');if(m)m.classList.toggle('is-list',st.view==='list');
}
function paintCount(){
  if(!root)return;
  const n=items().length,all=catalog().length;
  root.querySelector('#cdCount').textContent=n===all?all+(all>1?' éléments':' élément'):n+' / '+all;
}
function paintSide(){
  const side=root.querySelector('#cdSide');if(!side)return;
  const all=catalog();
  const types=[['all','Tout',all.length],['note','Notes',all.filter(x=>x.kind==='note').length],
    ['image','Images',all.filter(x=>x.kind==='image').length],['pdf','PDF',all.filter(x=>x.kind==='pdf').length],
    ['draw','Dessins',all.filter(x=>x.kind==='draw').length]];
  const folds=foldersOf(all);
  side.innerHTML=types.map(([id,lab,n])=>'<button type="button" data-type="'+id+'" class="'+(st.type===id&&!st.folder?'on':'')+'" aria-pressed="'+(st.type===id&&!st.folder)+'">'+
      '<span>'+esc(lab)+'</span><small>'+n+'</small></button>').join('')+
    (folds.length?'<div class="cd-sec">Dans une note</div>'+folds.map(f=>'<button type="button" data-folder="'+esc(f.id)+'" class="'+(st.folder===f.id?'on':'')+'" aria-pressed="'+(st.folder===f.id)+'">'+
      '<span>'+esc(f.name)+'</span><small>'+f.n+'</small></button>').join(''):'');
}
function cardHtml(it){
  const lab=KIND[it.kind]?KIND[it.kind].label:'';
  const list=st.view==='list';
  /* vignette seulement pour les images et les dessins : une note n'a pas besoin d'un grand cadre « Note » vide */
  const thumb=it.kind==='image'||it.kind==='draw'
    ?'<span class="cd-thumb"><img alt="" data-thumb="'+esc(it.id)+'" data-kind="'+it.kind+'"></span>'
    :it.kind==='pdf'&&list?'<span class="cd-thumb cd-ico">PDF</span>':'';
  const snip=it.kind==='note'?(it.preview||''):(it.noteTitle?'Dans « '+it.noteTitle+' »':'');
  const meta=[whenShort(it.date),it.kind==='note'?(it.tags&&it.tags.length?it.tags.slice(0,2).map(t=>'#'+t).join(' '):''):fmt(it.size)].filter(Boolean).join(' · ');
  return '<button type="button" class="cd-card cd-k-'+it.kind+(list?' cd-row':'')+(it.key===st.sel?' on':'')+'" data-key="'+esc(it.key)+'" aria-pressed="'+(it.key===st.sel)+'">'+
    thumb+'<span class="cd-txt">'+
      '<span class="cd-top"><span class="cd-kind">'+esc(lab)+'</span><span class="cd-date">'+esc(meta)+'</span></span>'+
      '<span class="cd-name">'+esc(it.name)+'</span>'+
      (snip?'<span class="cd-snip">'+esc(snip)+'</span>':'')+
    '</span></button>';
}
function paintMain(){
  const box=root.querySelector('#cdMain');if(!box)return;
  const list=items();
  box.classList.toggle('is-list',st.view==='list');
  if(!list.length){
    box.innerHTML='<p class="cd-empty">'+(st.q||st.type!=='all'||st.folder?'Rien ne correspond.':'Pas encore de contenu. Écris une note, ou joins une image ou un PDF à une note.')+'</p>';
    return;
  }
  if(st.sel&&!list.some(x=>x.key===st.sel)&&!catalog().some(x=>x.key===st.sel))st.sel=null;
  box.innerHTML=list.map(cardHtml).join('');
  const gen=++gridGen;
  box.querySelectorAll('img[data-thumb]').forEach(async im=>{
    const id=im.dataset.thumb;
    try{
      if(im.dataset.kind==='draw'&&window.DRAW){
        const d=await DRAW.load(id);if(gen!==gridGen||!im.isConnected||!d)return;
        im.src=DRAW.svgUrl(d);im.onload=()=>URL.revokeObjectURL(im.src);return;
      }
      if(window.ATT){const u=await ATT.url(id);if(gen===gridGen&&im.isConnected&&u)im.src=u;}
    }catch(e){}
  });
}
function excerpt(body){return String(body||'').replace(/[#>*_`\[\]!-]+/g,' ').replace(/\s+/g,' ').trim().slice(0,320);}
function paintPrev(){
  const box=root.querySelector('#cdPrev');if(!box)return;
  const it=current();
  if(!it){box.innerHTML='<p class="cd-empty">Choisis une note ou un fichier pour le voir et l\'ouvrir.</p>';return;}
  const acts=[];
  const add=(act,lab,cls,go)=>acts.push('<button type="button" class="btn '+(cls||'ghost')+'" data-act="'+act+'"'+(go?' data-go="'+go+'"':'')+'>'+esc(lab)+'</button>');
  if(it.kind==='note')add('open','Ouvrir','primary');
  else if(it.kind==='draw'&&window.DRAW)add('open','Modifier','primary');
  else add('open','Ouvrir','primary');
  if(it.kind!=='note')add('note','Ouvrir la note','ghost');
  if(it.kind!=='note')add('dl','Télécharger','ghost');
  if(it.kind==='draw'&&window.DRAW)add('png','Télécharger PNG','ghost');
  const gos=GO[it.kind]||[];
  const send=gos.length?'<div class="cd-send"><div class="cd-sec">Envoyer vers…</div>'+
    gos.map(k=>'<button type="button" class="btn ghost" data-act="send" data-go="'+k+'">'+esc(toolLabel(k))+'</button>').join('')+'</div>':'';
  add('ren','Renommer…','ghost');
  add('del','Supprimer…','danger');
  let visual='';
  if(it.kind==='image'||it.kind==='draw')visual='<div class="cd-pv"><img alt="" id="cdPv" data-thumb="'+esc(it.id)+'" data-kind="'+it.kind+'"></div>';
  else if(it.kind==='pdf')visual='<div class="cd-pv cd-ico">PDF</div>';
  else{
    const n=noteOf(it.id);
    visual='<div class="cd-excerpt">'+esc(n?excerpt(n.body)||'Note vide.':'' )+'</div>';
  }
  const where=it.kind==='note'?(it.tags&&it.tags.length?it.tags.join(' · '):'Note du carnet')
    :(KIND[it.kind].label+(it.noteTitle?' · dans « '+it.noteTitle+' »':it.noteId?' · note absente':''));
  box.innerHTML='<h3 class="cd-pn">'+esc(it.name)+'</h3><p class="cd-pm">'+esc(where)+'<br>'+esc(fmt(it.size))+(it.date?' · '+esc(when(it.date)):'')+'</p>'+
    visual+'<div class="cd-acts">'+acts.join('')+'</div>'+send+
    (it.kind==='draw'?'<p class="cd-hint">Un dessin se modifie dans le carnet. Il n\'est pas envoyé vers les outils image.</p>':'');
  const im=box.querySelector('#cdPv');
  if(im){
    const gen=++prevGen;
    (async()=>{
      try{
        if(im.dataset.kind==='draw'&&window.DRAW){const d=await DRAW.load(it.id);if(gen!==prevGen||!im.isConnected||!d)return;im.src=DRAW.svgUrl(d);return;}
        if(window.ATT){const u=await ATT.url(it.id);if(gen===prevGen&&im.isConnected&&u)im.src=u;}
      }catch(e){}
    })();
  }
}
async function paintUsage(){
  const el=root&&root.querySelector('#cdUse');if(!el)return;
  const gen=++useGen;
  const notes=Object.values(noteMap());
  const nb=notes.reduce((a,n)=>a+noteBytes(n),0);
  const att=window.ATT&&ATT.used?ATT.used():{n:0,bytes:0};
  const max=window.ATT&&ATT.TOTAL?ATT.TOTAL:50*1048576;
  let est=null;
  try{if(navigator.storage&&navigator.storage.estimate)est=await navigator.storage.estimate();}catch(e){}
  if(gen!==useGen||!el.isConnected)return;
  let t=notes.length+' note'+(notes.length>1?'s':'')+' · '+fmt(nb)+'  ·  pièces jointes '+fmt(att.bytes)+' / '+fmt(max);
  if(est&&est.usage!=null)t+='  ·  cet appareil '+fmt(est.usage)+(est.quota?' / '+fmt(est.quota):'');
  el.textContent=t;
}
function paint(){paintViews();paintSide();paintCount();paintMain();paintPrev();paintUsage();}

async function doAct(act,go){
  const it=current();if(!it)return;
  if(act==='open'){openItem(it);return;}
  if(act==='note'){if(it.noteId)openNote(it.noteId);return;}
  if(act==='dl'){if(window.ATT)ATT.download(it.id);return;}
  if(act==='png'&&window.DRAW){
    const d=await DRAW.load(it.id);if(!d){toast('Dessin pas encore reçu sur cet appareil');return;}
    const m=ATT.get(it.id),bl=await DRAW.png(d),u=URL.createObjectURL(bl),a=document.createElement('a');
    a.href=u;a.download=(m&&m.name||'dessin').replace(/\.json$/i,'')+'.png';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);return;
  }
  if(act==='send'&&go){sendTo(go,it);return;}
  if(act==='ren'){
    const v=await askName(it.kind==='note'?'Nouveau titre':'Nouveau nom',it.name,'Renommer');
    if(!v)return;
    if(it.kind==='note'){if(!renameNote(it.id,v))toast('Renommage impossible');}
    else if(window.ATT){const r=ATT.rename(it.id,v);if(!r)toast('Renommage impossible');}
    paint();return;
  }
  if(act==='del'){
    const msg=it.kind==='note'
      ?'Supprimer la note « '+it.name+' » ? Cette action est définitive. Ses pièces jointes aussi.'
      :'Supprimer « '+it.name+' » ? Le fichier disparaît aussi de tes autres appareils.';
    if(!(await askConfirm(msg,'Supprimer')))return;
    if(it.kind==='note')await deleteNote(it.id);
    else if(window.ATT)await ATT.remove(it.id);
    st.sel=null;toast(it.kind==='note'?'Note supprimée':'Fichier supprimé');paint();
  }
}

function open(){
  if(root)return;
  before=document.activeElement;
  shell();
  document.body.classList.add('cd-on');
  paint();
  const q=root.querySelector('#cdQ');if(q)q.focus();
}
function close(){
  if(!root)return;
  root.remove();root=null;gridGen++;prevGen++;useGen++;
  document.body.classList.remove('cd-on');
  if(before&&before.isConnected&&before.focus)before.focus({preventScroll:true});
}
function toggle(){if(root)close();else open();}
const isOpen=()=>!!root;

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-content-btn]');if(!b)return;
  e.preventDefault();open();
});
addEventListener('keydown',e=>{
  if(e.altKey||e.isComposing||e.repeat)return;
  const mod=e.ctrlKey||e.metaKey,space=e.code==='Space'||e.key===' '||e.key==='Spacebar';
  if(mod&&!e.shiftKey&&space){
    if(busy())return;
    e.preventDefault();e.stopPropagation();toggle();return;
  }
  if(e.key==='Escape'&&root){
    if(busy())return;
    e.preventDefault();e.stopImmediatePropagation();close();
  }
},true);
if(window.ATT&&ATT.on)ATT.on(()=>{if(root)paint();});
addEventListener('storage',e=>{if(root&&(e.key===NKEY||e.key==='averse-att'))paint();});

/* un « Envoyer vers… » lancé depuis le carnet : l'accueil ouvre l'outil avec le fichier déjà stocké */
function consumeSend(){
  let s=null;
  try{s=JSON.parse(sessionStorage.getItem('averse-drawer-send')||'null');sessionStorage.removeItem('averse-drawer-send');}catch(e){}
  if(!s||!s.key||!s.att||typeof NOXE==='undefined'||!NOXE.open||!window.ATT)return;
  setTimeout(async()=>{
    try{
      const m=ATT.get(s.att);if(!m){toast('Élément introuvable');return;}
      const b=await ATT.getBlob(s.att);if(!b){toast('Fichier pas encore reçu sur cet appareil');return;}
      NOXE.open(s.key,{files:[new File([b],m.name,{type:m.type||b.type||''})]});
    }catch(e){toast('Envoi impossible');}
  },0);
}
consumeSend();

window.DRAWER={open,close,toggle,isOpen,items,catalog,renameNote,deleteNote,renameAtt:(id,name)=>window.ATT?ATT.rename(id,name):null};
})();
