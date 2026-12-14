/* notes.js — le carnet : notes liées par [[liens]], recherche, tags, graphe, export/import.
   Tout est stocké dans le navigateur (localStorage). Aucun serveur. */
const uid=()=>'n_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const now=()=>Date.now();
const norm=s=>String(s||'').trim().toLowerCase();
function fmtDate(t){const d=new Date(t),j=86400000,diff=now()-t;
  if(diff<60000)return'à l\'instant';
  if(diff<3600000)return Math.floor(diff/60000)+' min';
  if(diff<j)return Math.floor(diff/3600000)+' h';
  if(diff<7*j)return Math.floor(diff/j)+' j';
  return d.toLocaleDateString('fr-FR',{day:'2-digit',month:'short'});}

/* ===== TOAST & CONFIRMATION (remplacent alert/confirm, cohérents avec le thème) ===== */
function confirmBox(message,okLabel){
  return new Promise(res=>{
    const prev=document.activeElement;
    const ov=document.createElement('div');ov.className='modal-overlay on';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');
    ov.innerHTML='<div class="modal-card"><div class="m-title">Confirmer</div>'+
      '<p class="m-sub">'+esc(message)+'</p>'+
      '<div class="m-actions"><button class="btn" data-x>Annuler</button>'+
      '<button class="btn primary" data-ok>'+esc(okLabel||'Confirmer')+'</button></div></div>';
    document.body.appendChild(ov);
    const done=v=>{ov.remove();removeEventListener('keydown',onKey);if(prev&&prev.focus)prev.focus();res(v);};
    const onKey=e=>{if(e.key==='Escape'){e.preventDefault();done(false);}};
    ov.addEventListener('click',e=>{if(e.target===ov)done(false);});
    ov.querySelector('[data-x]').onclick=()=>done(false);
    ov.querySelector('[data-ok]').onclick=()=>done(true);
    addEventListener('keydown',onKey);
    ov.querySelector('[data-ok]').focus();
  });
}

/* ===== TEINTE du graphe ===== v6 : suit la couleur d'accent du site (accent.js), relue à chaque changement */
const ACC={hex:'#ffffff',rgb:[255,255,255]};
function accRead(){if(typeof ACCENT==='undefined')return;const h=ACCENT.readable(ACCENT.get());ACC.hex=h;ACC.rgb=ACCENT.rgb(h);}
accRead();
document.addEventListener('averse-accent',e=>{ACC.hex=e.detail.hex;ACC.rgb=e.detail.rgb;if(typeof redraw==='function'&&G.canvas){redraw();renderLegend();}});
const acc=a=>'rgba('+ACC.rgb[0]+','+ACC.rgb[1]+','+ACC.rgb[2]+','+a+')';

/* ===== ÉTAT / PERSISTANCE ===== */
const KEY='noxe-notes';           // (clé gardée telle quelle pour ne pas perdre les notes déjà écrites)
let data={notes:{},openId:null};
let tagFilter=null, query='', view='editor';

/* Écriture du carnet. Si le stockage refuse (quota, navigation privée), on le dit :
   le même message que le panneau latéral (js/panel.js). Avant, l'erreur était avalée et les notes disparaissaient en silence. */
const STORAGE_WARN='[!] Stockage plein : non enregistré';
const CORRUPT_KEY='noxe-notes-corrompu';
let _storAt=0;
function warnStorage(){const t=Date.now();if(t-_storAt<2000)return;_storAt=t;if(typeof toast==='function')toast(STORAGE_WARN);}
function persistNotes(){try{localStorage.setItem(KEY,JSON.stringify(data));return true;}catch(e){warnStorage();return false;}}
addEventListener('beforeunload',()=>{persistNotes();});
function save(){persistNotes();if(typeof fsLater==='function')fsLater();if(window.cloudLater)cloudLater();}   // v5 : + synchro Gist
/* missing : jamais enregistré (on peut proposer les exemples).
   ok : carnet lisible. bad : du texte est là mais illisible — on en garde une copie, on n'écrase pas avec les exemples.
   blocked : le stockage lui-même ne se lit pas. */
function readStored(){
  let s;try{s=localStorage.getItem(KEY);}catch(e){return {kind:'blocked'};}
  if(s==null)return {kind:'missing'};
  try{const d=JSON.parse(s);if(d&&typeof d==='object'&&d.notes&&typeof d.notes==='object')return {kind:'ok',data:d};}catch(e){}
  try{localStorage.setItem(CORRUPT_KEY,s);}catch(e){}
  return {kind:'bad'};
}
function load(){const r=readStored();return r.kind==='ok'?r.data:null;}

/* v31 : les 3 notes d'exemple d'un carnet neuf. Tant qu'elles ne sont pas modifiées, la synchro ne les envoie pas,
   et un nouvel appareil les retire à sa première synchro si le compte a déjà des notes (elles ne se mélangent pas). */
const SEEDS=[
  {title:'Bienvenue',body:'# Le carnet\nUn espace pour **garder des traces** de ce que tu apprends.\n\nRelie tes notes entre elles avec des liens : tape [[Liens]] pour pointer vers une autre note.\n\n- Recherche et filtre par tag à gauche\n- Bascule en vue [[Graphe]] pour voir tout le réseau\n- Tout reste sur ton appareil'},
  {title:'Liens',body:'## Liens entre notes\nÉcris le titre d\'une note entre doubles crochets : `[[Bienvenue]]`.\n\nSi la note n\'existe pas encore, cliquer dessus la crée. Les notes qui pointent vers celle-ci apparaissent dans **Référencé par**.\n\nLiens externes classiques aussi : [Anthropic](https://www.anthropic.com) ou collés directement https://exemple.fr'},
  {title:'Graphe',body:'## Le graphe\nChaque note est un nœud, chaque [[Liens]] une arête. Plus une note est reliée, plus son carré est grand.\n\nClique un nœud pour l\'ouvrir, glisse-le pour réorganiser.'}];
function seed(){
  let first=null;
  SEEDS.forEach(x=>{const id=uid();if(!first)first=id;data.notes[id]={id,title:x.title,tags:['méta'],created:now(),updated:now(),body:x.body};});
  data.openId=first;save();
}
const isSeed=n=>!!n&&n.tags&&n.tags.length===1&&n.tags[0]==='méta'&&!n.pinned&&SEEDS.some(x=>x.title===n.title&&x.body===n.body);
function dropSeeds(){                                      // retire les exemples non modifiés, SANS marqueur de suppression
  const ids=Object.keys(data.notes).filter(id=>isSeed(data.notes[id]));
  ids.forEach(id=>{delete data.notes[id];});
  if(ids.length){if(!data.notes[data.openId])data.openId=null;persistNotes();renderAll();}
  return ids.length;
}

/* ===== ACCÈS NOTES ===== */
const allNotes=()=>Object.values(data.notes);
/* Recherche d'une note par titre. Pendant un rendu de toute la liste / du graphe, withTitles() construit
   un index une seule fois (v4 : sinon chaque lien parcourait toutes les notes -> lent à 500 notes). */
let TI=null;
const byTitle=t=>{const k=norm(t);if(TI)return TI.get(k)||null;return allNotes().find(n=>norm(n.title)===k)||null;};
function withTitles(fn){
  if(TI)return fn();
  TI=new Map();allNotes().forEach(n=>{const k=norm(n.title);if(!TI.has(k))TI.set(k,n);});
  try{return fn();}finally{TI=null;}
}
function wikiTargets(body){const out=[],re=/\[\[([^\]]+)\]\]/g;let m;
  while((m=re.exec(body||''))){const t=window.MD&&MD.wikiParse?MD.wikiParse(m[1]).title:m[1].trim();if(t)out.push(t);}return out;}
function outLinks(note){const seen={},res=[];wikiTargets(note.body).forEach(t=>{const tg=byTitle(t);if(tg&&tg.id!==note.id&&!seen[tg.id]){seen[tg.id]=1;res.push(tg);}});return res;}
function backlinks(note){const k=norm(note.title);return allNotes().filter(n=>n.id!==note.id&&wikiTargets(n.body).some(t=>norm(t)===k));}
function allTags(){const s={};allNotes().forEach(n=>(n.tags||[]).forEach(t=>{s[t]=(s[t]||0)+1;}));return s;}

/* ===== RENDU MARKDOWN LÉGER ===== */
// v6 : le moteur est dans md.js (partagé avec share.html, la page de lecture d'une note partagée)
const safeUrl=MD.safeUrl;
const MDO={exists:t=>!!byTitle(t),att:true};               // v9 : att -> ![nom](att:ID) = image jointe
const inline=t=>MD.inline(t,MDO);
const render=body=>MD.render(body,MDO);
const renderMd=body=>MD.renderMd(body,MDO);
const typeset=el=>{if(typeof MATH!=='undefined')MATH.typeset(el);if(window.ATT)ATT.resolve(el);};

/* ===== LISTE ===== */
let listKb=-1;
function listItems(){return [...$('list').querySelectorAll('.note-item')];}
function markKb(i){
  const its=listItems();if(!its.length){listKb=-1;return;}
  listKb=((i%its.length)+its.length)%its.length;
  its.forEach((el,j)=>el.classList.toggle('kb',j===listKb));
  its[listKb].scrollIntoView({block:'nearest'});
}
function matchQuery(n){if(!query)return true;const q=norm(query);
  return norm(n.title).includes(q)||norm(n.body).includes(q)||(n.tags||[]).some(t=>norm(t).includes(q));}
function renderList(){withTitles(renderList0);}
function renderList0(){
  const host=$('list');listKb=-1;
  /* v16 : avec une requête, on réutilise SEARCH (sans accents, classé, extrait surligné). Sans requête, la liste habituelle. */
  if(query.trim()&&window.SEARCH){
    let list=SEARCH.notes(query,1e9).list;
    if(tagFilter)list=list.filter(x=>(x.tags||[]).includes(tagFilter));
    if(!list.length){host.innerHTML='<div class="list-empty">Aucune note pour ce filtre.</div>';if(window.AINOTES)AINOTES.semantic(query,host,[]);return;}
    host.setAttribute('role','listbox');host.setAttribute('aria-label','Résultats de recherche');
    host.innerHTML=list.map(x=>{
      const n=data.notes[x.id];if(!n)return'';
      return'<div class="note-item hit'+(x.id===data.openId?' active':'')+'" data-id="'+esc(x.id)+'" role="option" aria-selected="'+(x.id===data.openId)+'">'+
        '<h4>'+(n.pinned?'<span class="pin" title="Épinglée">*</span> ':'')+x.titleHtml+'</h4>'+
        (x.snip?'<div class="note-snip">'+x.snip+'</div>':'')+
        '<div class="meta"><span>'+fmtDate(n.updated)+'</span>'+
        ((x.tags||[]).length?'<span class="dot"></span><span>'+esc(x.tags.join(' · '))+'</span>':'')+
        '</div></div>';
    }).join('');
    if(window.AINOTES)AINOTES.semantic(query,host,list.map(x=>x.id));
    return;
  }
  host.removeAttribute('role');host.removeAttribute('aria-label');
  let ns=allNotes().filter(n=>matchQuery(n)&&(!tagFilter||(n.tags||[]).includes(tagFilter)));
  ns.sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||b.updated-a.updated);   // épinglées d'abord
  if(!ns.length){host.innerHTML='<div class="list-empty">Aucune note'+(query||tagFilter?' pour ce filtre.':' — crée la première.')+'</div>';if(window.AINOTES)AINOTES.semantic(query,host,[]);return;}
  host.innerHTML=ns.map(n=>{
    const links=outLinks(n).length;
    return'<div class="note-item'+(n.id===data.openId?' active':'')+'" data-id="'+esc(n.id)+'">'+
      '<h4>'+(n.pinned?'<span class="pin" title="Épinglée">*</span> ':'')+esc(n.title||'Sans titre')+'</h4>'+
      '<div class="meta"><span>'+fmtDate(n.updated)+'</span>'+
      (links?'<span class="dot"></span><span>'+links+' lien'+(links>1?'s':'')+'</span>':'')+
      ((n.tags||[]).length?'<span class="dot"></span><span>'+esc(n.tags.join(' · '))+'</span>':'')+
      '</div></div>';
  }).join('');
  if(window.AINOTES)AINOTES.semantic(query,host,ns.map(n=>n.id));   // v7 : « par le sens » sous les résultats
}
function renderTags(){
  const t=allTags(),keys=Object.keys(t).sort(),host=$('tagbar');
  if(!keys.length){host.innerHTML='';return;}
  host.innerHTML=keys.map(k=>'<span class="tag-chip'+(tagFilter===k?' on':'')+'" data-tag="'+esc(k)+'">'+esc(k)+' '+t[k]+'</span>').join('');
}

/* ===== ÉDITEUR ===== */
function openNote(id){data.openId=id;save();renderEditor();renderList();}
function renderEditor(){
  const main=$('main'),n=data.notes[data.openId];
  if(!n){main.querySelector('.editor').style.display='none';$('blank').style.display='flex';return;}
  $('blank').style.display='none';
  const ed=main.querySelector('.editor');ed.style.display='flex';
  $('titleIn').value=n.title||'';
  $('tagsIn').value=(n.tags||[]).join(', ');
  $('bodyIn').value=n.body||'';
  $('preview').innerHTML='<div class="rendered">'+render(n.body)+'</div>';typeset($('preview'));
  renderBacklinks(n);
  if(window.notesAtt)notesAtt.render();                     // v9 : pièces jointes de la note
  if(window.CONFLICT)CONFLICT.check(n);                     // v9 : copie de conflit -> bandeau « Comparer »
}
function renderBacklinks(n){
  const bl=backlinks(n),host=$('backlinks');
  host.innerHTML='<div class="bl-head">Référencé par ('+bl.length+')</div>'+
    (bl.length?bl.map(b=>'<a data-id="'+esc(b.id)+'">'+esc(b.title||'Sans titre')+'</a>').join(''):'<div class="none">Aucune note ne pointe encore ici.</div>');
  if(window.AINOTES)AINOTES.related(n,host);                 // v7 : notes liées par le sens (si l'IA locale est activée)
}
let saveT;
function liveSave(){
  const n=data.notes[data.openId];if(!n)return;
  n.title=$('titleIn').value;
  n.tags=$('tagsIn').value.split(',').map(s=>s.trim()).filter(Boolean);
  n.body=$('bodyIn').value;n.updated=now();
  clearTimeout(saveT);saveT=setTimeout(()=>{saveT=0;save();},250);
}
function livePreview(){
  const n=data.notes[data.openId];if(!n)return;
  $('preview').innerHTML='<div class="rendered">'+render($('bodyIn').value)+'</div>';typeset($('preview'));
}
/* modèles : v6 -> templates.js (ceux d'AVERSE + les tiens, avec variables {{date}}, {{titre}}…).
   tpl = id d'un modèle AVERSE (« tp », « cours »…) ou « u:<id> » pour un des tiens */
function tplOf(v){if(!v||typeof TPL==='undefined')return null;return v.startsWith('u:')?TPL.get(v.slice(2)):TPL.builtin(v);}
function newNote(title,tpl){
  const T=tplOf(tpl),X=T?TPL.expand(T):null;
  const id=uid();data.notes[id]={id:id,title:X?X.title:(title||'Sans titre'),tags:X?X.tags:[],created:now(),updated:now(),body:X?X.body:''};
  data.openId=id;save();renderAll();
  if(innerWidth<=820)$('side').classList.remove('open');   // v32 : sur téléphone, la liste se referme pour montrer la note
  $('titleIn').focus();$('titleIn').select&&$('titleIn').select();
}
async function delNote(){
  const n=data.notes[data.openId];if(!n)return;
  const ok=await confirmBox('Supprimer « '+(n.title||'Sans titre')+' » ? Cette action est définitive.','Supprimer');
  if(!ok)return;
  (data.deleted||(data.deleted={}))[data.openId]=now();    // pierre tombale : les autres onglets la suppriment aussi
  if(window.ATT)ATT.removeNote(data.openId);                // v9 : ses pièces jointes aussi (pierres tombales synchronisées)
  delete data.notes[data.openId];
  data.openId=allNotes().sort((a,b)=>b.updated-a.updated)[0]?.id||null;
  save();renderAll();
  toast('Note supprimée');
}

/* ===== EXPORT / IMPORT ===== */
async function exportJSON(){
  const out=Object.assign({},data);
  if(window.ATT){try{const a=await ATT.exportAll();if(a)out.attachments=a;}catch(e){}}   // v9 : pièces jointes (base64) dans l'export
  const blob=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});
  const u=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=u;a.download='noxe-carnet-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(u),2000);
}
function importJSON(file){
  const r=new FileReader();
  r.onload=()=>{try{const d=JSON.parse(r.result);if(!d||!d.notes)throw 0;
    if(d.app==='averse'&&d.kind==='sauvegarde'){save();BACKUP.importFile(file).then(r=>{if(r.ok){data=load()||data;renderAll();}});return;}   // une sauvegarde complète
    let merged=0;Object.values(d.notes).forEach(n=>{if((n=sanitizeNote(n))){   // même nettoyage que la sauvegarde complète (core.js)
      if(data.deleted&&data.deleted[n.id]){delete data.deleted[n.id];n.updated=now();}   // réimportée exprès : elle gagne
      data.notes[n.id]=n;merged++;}});
    data.openId=data.openId||allNotes()[0]?.id||null;save();renderAll();
    if(d.attachments&&window.ATT){const v=ATT.validate(d.attachments);ATT.importAll(v).then(k=>{if(k){toast(k+' pièce(s) jointe(s) importée(s)');renderEditor();}});}
    toast(merged+' note(s) importée(s)');
  }catch(e){toast('Fichier illisible');}};
  r.readAsText(file);
}

/* PDF propre d'une note : une vue d'impression dédiée (#printArea, voir @media print dans notes.css)
   puis la boîte « Imprimer » du navigateur -> « Enregistrer au format PDF ». */
async function printNote(){
  const n=data.notes[data.openId];if(!n){toast('Aucune note ouverte');return;}
  let a=$('printArea');if(!a){a=document.createElement('div');a.id='printArea';document.body.appendChild(a);}
  const d=new Date(n.updated||now()).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
  a.innerHTML='<article class="print-note"><h1>'+esc(n.title||'Sans titre')+'</h1>'+
    '<div class="print-meta">'+esc(d)+((n.tags||[]).length?' · '+n.tags.map(t=>'#'+esc(t)).join(' '):'')+'</div>'+
    '<div class="rendered">'+render(n.body)+'</div></article>';
  a.querySelectorAll('input[type=checkbox]').forEach(c=>c.disabled=true);
  if(typeof MATH!=='undefined')await MATH.typeset(a);
  try{await document.fonts.ready;}catch(e){}
  const old=document.title;document.title=n.title||'note';        // nom proposé pour le fichier PDF
  window.print();
  document.title=old;
}
window.printNote=printNote;

function exportMd(){
  const n=data.notes[data.openId];if(!n)return;
  const text=(n.title?'# '+n.title+'\n\n':'')+n.body+'\n';
  const u=URL.createObjectURL(new Blob([text],{type:'text/markdown'})),a=document.createElement('a');
  a.href=u;a.download=(n.title||'note').replace(/[^\w\-À-ÿ ]+/g,'').trim().replace(/\s+/g,'-')+'.md';a.click();
  setTimeout(()=>URL.revokeObjectURL(u),2000);
}

/* ===== FICHIER LIÉ = synchro entre appareils (v4) =====
   Le bouton « Fichier » lie le carnet à un vrai fichier .json (File System Access API : Chrome / Edge, ordinateur).
   Placé dans un dossier OneDrive / Google Drive / Dropbox, ce fichier sert de synchro entre appareils :
   - on surveille le fichier : au retour sur l'onglet (focus) et toutes les SYNC_MS ms (lastModified + taille) ;
   - AVANT chaque écriture on relit le fichier : s'il a changé ailleurs, on fusionne d'abord (rien n'est écrasé) ;
   - fusion = mergeNotes (la plus récente gagne, pierres tombales comprises) ;
   - CONFLIT (même note modifiée ici ET ailleurs depuis la dernière synchro, ou modifiée d'un côté et supprimée
     de l'autre) : on garde les deux — la plus récente reste en place, l'autre devient une note « (conflit …) »
     avec le tag « conflit » ;
   - fichier illisible (le service de synchro est en train de l'écrire, JSON coupé…) : on n'écrit PAS par-dessus,
     on affiche « erreur » et on réessaie au prochain passage ;
   - le fichier contient les notes triées, sans l'état de l'appareil (note ouverte) : deux appareils à jour
     produisent exactement le même fichier, donc pas d'écritures en ping-pong.
   Firefox / Safari n'ont pas cette API : le bouton explique d'utiliser Sauvegarde / Restaurer. */
const FS={ok:'showSaveFilePicker' in window,h:null,t:0,mod:-1,size:-1,base:null,busy:null,again:false,dirty:false,state:'off',
  name:'',at:0,conflicts:0,poll:0};
const SYNC_MS=5000,SYNC_KEY='noxe-sync';
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open(IDB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const idbGet=async k=>{const d=await idb();return new Promise(r=>{const q=d.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>r(q.result);q.onerror=()=>r(null);});};
const idbSet=async(k,v)=>{const d=await idb();return new Promise(r=>{const t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=()=>r();t.onerror=()=>r();});};
const hhmm=t=>new Date(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
/* indicateur : off · busy · ok (synchro OK) · ext (modifié ailleurs -> fusionné) · err (erreur) · re (à reconnecter) */
function fsUi(state,detail){
  FS.state=state;
  const b=$('fileBtn'),st=$('syncState');
  if(b){b.textContent=FS.h?'Fichier [ok]':state==='re'?'Fichier — reconnecter':'Fichier';b.classList.toggle('on',!!FS.h&&state!=='err');}
  if(!st)return;
  const T={busy:'synchro…',ok:'synchro OK',ext:'modifié ailleurs — fusionné',err:'erreur',re:'accès au fichier à redonner'};
  st.hidden=state==='off';st.dataset.state=state;
  st.textContent=state==='off'?'':'* '+T[state]+(detail?' : '+detail:'')+(state==='ok'||state==='ext'?' · '+hhmm(FS.at):'');
  st.title=st.textContent+(FS.name?'\n':'')+(FS.name?'Fichier lié : '+FS.name+(FS.conflicts?' — '+FS.conflicts+' copie(s) de conflit créée(s)':''):'');
}
/* Fusion avec un autre onglet / le fichier lié. « Pierres tombales » : data.deleted = {id: date de suppression}.
   Une note supprimée ne revient plus, sauf si elle a été modifiée APRÈS sa suppression (dans un autre onglet). */
function mergeNotes(d){
  let n=0;const del=data.deleted||(data.deleted={});
  Object.entries(d.deleted||{}).forEach(([id,t])=>{t=+t||0;if(t>(del[id]||0))del[id]=t;});
  Object.values(d.notes||{}).forEach(x=>{if((x=sanitizeNote(x))){
    if((del[x.id]||0)>=(x.updated||0))return;              // supprimée depuis : on ne la ressuscite pas
    const old=data.notes[x.id];if(!old||cmpNote(x,old)>0){data.notes[x.id]=x;n++;}}});
  Object.keys(del).forEach(id=>{const x=data.notes[id];if(x&&(x.updated||0)<=del[id]){delete data.notes[id];n++;}});
  if(data.openId&&!data.notes[data.openId])data.openId=allNotes().sort((a,b)=>b.updated-a.updated)[0]?.id||null;
  return n;
}
/* v9 : qui gagne entre deux versions d'une même note ? la plus récente ; À ÉGALITÉ DE DATE (deux appareils
   modifiés dans la même milliseconde — c'était la cause du smoke « conflit » instable) on départage par le
   contenu, de façon identique sur tous les appareils : sinon chacun gardait la sienne et ils divergeaient. */
const noteKey=n=>(n.title||'')+'\u0002'+(n.body||'')+'\u0002'+(n.tags||[]).join('\u0001');
function cmpNote(a,b){const d=(a.updated||0)-(b.updated||0);if(d)return d;const x=noteKey(a),y=noteKey(b);return x>y?1:x<y?-1:0;}
const sameNote=(a,b)=>a.title===b.title&&a.body===b.body&&(a.tags||[]).join('\u0001')===(b.tags||[]).join('\u0001');
/* ce qu'on écrit dans le fichier : trié et normalisé (identique d'un appareil à l'autre) */
function fileText(){
  const notes={},deleted={},del=data.deleted||{};
  Object.keys(data.notes).sort().forEach(k=>{const n=sanitizeNote(data.notes[k]);if(n)notes[k]=n;});
  Object.keys(del).sort().forEach(k=>{deleted[k]=del[k];});
  const o={app:'averse',kind:'carnet',version:2,notes,deleted};
  if(typeof TPL!=='undefined'){const t=TPL.payload();if(Object.keys(t.items).length||Object.keys(t.deleted).length)o.templates=t;}   // v6 : tes modèles voyagent avec les notes (absents s'il n'y en a pas : fichier identique à la v5)
  return JSON.stringify(o,null,1);
}
const baseNow=()=>{const b={};Object.values(data.notes).forEach(n=>{b[n.id]=n.updated||0;});return b;};
function setBase(){FS.base=baseNow();
  try{localStorage.setItem(SYNC_KEY,JSON.stringify({name:FS.name,base:FS.base}));}catch(e){}}
function conflictCopy(n,why){                               // copie gardée en cas de conflit (id stable : pas de doublon)
  const id=('c'+n.id).slice(0,48)+'-'+(n.updated||0).toString(36);
  if(data.notes[id]||(data.deleted||{})[id])return 0;
  data.notes[id]={id,title:((n.title||'Sans titre')+' (conflit — '+why+')').slice(0,300),body:n.body||'',
    tags:[...new Set((n.tags||[]).concat('conflit'))].slice(0,40),created:n.created||now(),updated:now(),pinned:false};
  return 1;
}
/* fusionne le contenu d d'un fichier modifié ailleurs ; renvoie {n: changements, c: conflits}
   v5 : base = état de la dernière synchro de CE canal (fichier lié ou Gist : chacun garde la sienne) */
function syncMerge(d,base){
  if(arguments.length<2)base=FS.base;
  const del=data.deleted||(data.deleted={}),rdel=d.deleted&&typeof d.deleted==='object'?d.deleted:{};
  const notes=d.notes&&typeof d.notes==='object'?d.notes:{},keep={notes:Object.create(null),deleted:rdel};
  const since=(id,t)=>!base||base[id]==null||(t||0)>base[id];      // modifiée depuis la dernière synchro ?
  let c=0;
  for(const k of Object.keys(notes)){
    const r=sanitizeNote(notes[k]);if(!r)continue;
    const l=data.notes[r.id];
    if(l&&!sameNote(l,r)&&since(r.id,l.updated)&&since(r.id,r.updated)){     // v9 : même date ≠ même contenu
      /* la plus récente reste « la » note (comme mergeNotes, donc les deux appareils convergent),
         la plus ancienne est gardée à côté en copie de conflit */
      const older=cmpNote(r,l)>0?l:r;
      c+=conflictCopy(older,(older===r?'version de l\'autre appareil, ':'version de cet appareil, ')+new Date(older.updated||0).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}));
    }
    if(!l&&del[r.id]&&del[r.id]>=(r.updated||0)&&base&&base[r.id]!=null&&r.updated>base[r.id])
      c+=conflictCopy(r,'modifiée sur l\'autre appareil, supprimée ici');               // sinon cette modification serait perdue
    keep.notes[r.id]=r;
  }
  for(const id of Object.keys(rdel)){                       // supprimée là-bas, mais modifiée ici depuis la synchro
    const l=data.notes[id];
    if(l&&!notes[id]&&(+rdel[id]||0)>=(l.updated||0)&&base&&base[id]!=null&&l.updated>base[id])
      c+=conflictCopy(l,'modifiée ici, supprimée sur l\'autre appareil');
  }
  let n=mergeNotes(keep)+c;
  if(d.templates&&typeof TPL!=='undefined'){const t=TPL.merge(d.templates);if(t){n+=t;if(typeof tplRefresh==='function')tplRefresh();}}   // v6 : modèles
  return {n,c};
}
/* LA synchro : relit le fichier, fusionne si besoin, puis écrit si le fichier n'est pas à jour */
function fsSync(why){
  if(!FS.h)return Promise.resolve();
  if(FS.busy){FS.again=true;return FS.busy;}
  FS.busy=(async()=>{
    let res=null;
    try{
      const f=await FS.h.getFile();FS.name=f.name;
      const changed=f.lastModified!==FS.mod||f.size!==FS.size;
      if(!changed&&!FS.dirty)return;                        // rien de neuf ni ici ni là-bas
      if(FS.state!=='ext'&&FS.state!=='err')fsUi('busy');
      let txt='';
      if(changed){
        txt=await f.text();
        if(txt.trim()){
          let d=null;try{d=JSON.parse(txt);}catch(e){}
          if(!d||typeof d!=='object'||!d.notes||typeof d.notes!=='object'){
            fsUi('err','fichier illisible (synchro en cours ?), nouvel essai dans '+SYNC_MS/1000+' s');return;   // surtout ne pas l'écraser
          }
          res=syncMerge(d,FS.base);FS.conflicts+=res.c;
          if(res.n){persistNotes();renderAll();if(res.c)toast(res.c+' conflit(s) : les deux versions sont gardées (tag « conflit »)');}
        }
      }
      const out=fileText();
      if(out!==txt){
        const again=await FS.h.getFile();                   // dernier contrôle juste avant d'écrire
        if(again.lastModified!==f.lastModified||again.size!==f.size){FS.again=true;return;}
        const w=await FS.h.createWritable();await w.write(out);await w.close();
      }
      const f2=await FS.h.getFile();FS.mod=f2.lastModified;FS.size=f2.size;FS.dirty=false;FS.at=Date.now();setBase();
      fsUi(res&&res.n?'ext':(FS.state==='ext'&&why==='poll'?'ext':'ok'),res&&res.c?res.c+' conflit(s) gardé(s) en double':'');
    }catch(e){
      if(e&&(e.name==='NotAllowedError'||e.name==='SecurityError'))fsUi('re');
      else if(e&&e.name==='NotFoundError')fsUi('err','fichier introuvable (déplacé, renommé ou supprimé ?)');
      else fsUi('err',(e&&e.message||'écriture impossible').slice(0,120));
    }finally{
      FS.busy=null;
      if(FS.again){FS.again=false;setTimeout(()=>fsSync('again'),50);}
    }
  })();
  return FS.busy;
}
function fsLater(){if(!FS.h)return;FS.dirty=true;clearTimeout(FS.t);FS.t=setTimeout(()=>fsSync('save'),800);}
function fsWatch(){
  clearInterval(FS.poll);
  FS.poll=setInterval(()=>{if(FS.h&&!document.hidden)fsSync('poll');},SYNC_MS);
}
/* lier un fichier (h = FileSystemFileHandle) — aussi utilisé par les tests avec un fichier OPFS */
async function fsAttach(h,known){
  FS.h=h;FS.mod=-1;FS.size=-1;FS.conflicts=0;FS.state='busy';
  let st=null;try{st=JSON.parse(localStorage.getItem(SYNC_KEY)||'null');}catch(e){}
  FS.base=known&&st&&st.base&&typeof st.base==='object'?st.base:null;   // fichier déjà lié ici avant : on reprend la dernière synchro
  try{await idbSet('handle',h);}catch(e){}
  fsUi('busy');await fsSync('link');fsWatch();
}
async function fsLink(){
  if(!FS.ok){
    const m='Ton navigateur (Firefox, Safari, ou un mobile) ne sait pas lier un fichier du disque. Pour passer tes notes d\'un appareil à l\'autre : '+
      '« Sauvegarde » ici, mets le fichier sur ton OneDrive / Google Drive, puis « Restaurer » sur l\'autre appareil (les notes sont fusionnées, rien n\'est écrasé). '+
      'La synchro automatique par fichier marche dans Chrome ou Edge sur ordinateur.';
    if(typeof CTX!=='undefined'&&CTX.message)CTX.message('Synchro par fichier indisponible',m);else alert(m);
    return;
  }
  if(FS.h){FS.h=null;clearInterval(FS.poll);await idbSet('handle',null);try{localStorage.removeItem(SYNC_KEY);}catch(e){}fsUi('off');toast('Fichier délié');return;}
  try{
    const h=await showSaveFilePicker({suggestedName:'carnet-averse.json',types:[{description:'Carnet AVERSE',accept:{'application/json':['.json']}}]});
    try{localStorage.removeItem(SYNC_KEY);}catch(e){}
    await fsAttach(h,false);
    if(FS.state==='ok'||FS.state==='ext')toast('Fichier lié : synchro automatique');
  }catch(e){}
}
async function fsRestore(){
  if(!FS.ok)return;
  try{
    const h=await idbGet('handle');if(!h)return;
    if(await h.queryPermission({mode:'readwrite'})==='granted'){await fsAttach(h,true);return;}
    FS.name=h.name||'';fsUi('re');
    $('fileBtn').onclick=async()=>{                         // la permission se redemande sur un clic
      if(await h.requestPermission({mode:'readwrite'})==='granted'){$('fileBtn').onclick=fsLink;await fsAttach(h,true);}
    };
  }catch(e){}
}
addEventListener('focus',()=>{if(FS.h)fsSync('focus');});
document.addEventListener('visibilitychange',()=>{if(FS.h&&!document.hidden)fsSync('focus');});
/* v5 : ce dont la synchro Gist (cloud.js) a besoin, sans toucher aux variables du carnet */
window.notesApi={
  payload:()=>{const o=JSON.parse(fileText()),p={notes:o.notes,deleted:o.deleted};if(o.templates)p.templates=o.templates;
    /* v7 : clés d'API de l'IA — SEULEMENT ici (coffre Gist chiffré de bout en bout), jamais dans le fichier lié en clair (fileText) */
    const sec=window.AI&&AI.syncPart();if(sec)p.secrets={ai:sec};
    const att=window.ATT&&ATT.payload();if(att)p.att=att;      // v9 : la LISTE des pièces jointes (les fichiers : 2e Gist, attach.js)
    return p;},   // trié, sans l'état de l'appareil
  text:()=>JSON.stringify(window.notesApi.payload()),
  merge:(d,base)=>{const r=syncMerge(d,base);
    if(d.secrets&&d.secrets.ai&&window.AI)AI.syncReceive(d.secrets.ai);   // v7
    if(d.att&&window.ATT){const k=ATT.merge(d.att);if(k)r.n+=k;}          // v9
    if(r.n){persistNotes();renderAll();
      if(r.c)toast(r.c+' conflit(s) : les deux versions sont gardées (tag « conflit »)');}
    return r;},
  base:baseNow,count:()=>Object.keys(data.notes).length,isSeed,dropSeeds,   // v31
  /* v9 : pour attach.js / photo.js / conflict.js */
  current:()=>data.openId,get:id=>data.notes[id]||null,all:()=>data.notes,open:id=>openNote(id),
  insert:t=>{const b=$('bodyIn');if(!b||!data.notes[data.openId])return;const a=b.selectionStart!=null?b.selectionStart:b.value.length,z=b.selectionEnd!=null?b.selectionEnd:a;
    const pre=b.value.slice(0,a),sep=pre&&!pre.endsWith('\n')?'\n':'';b.value=pre+sep+t+'\n'+b.value.slice(z);b.selectionStart=b.selectionEnd=a+sep.length+t.length+1;liveSave();livePreview();},
  create:(title,body,tags,meta)=>{const id=uid(),t=now();
    const raw={id,title:title||'Sans titre',body:body||'',tags:tags||[],created:(meta&&meta.created)||t,updated:(meta&&meta.updated)||t};
    const s=sanitizeNote(raw);if(!s)return null;data.notes[s.id]=s;data.openId=s.id;save();renderAll();return s.id;},
  importBatch:jobs=>{const out={created:0,replaced:0,ids:[]};
    (jobs||[]).forEach(n=>{
      if(n.action==='replace'&&n.id&&data.notes[n.id]){const x=data.notes[n.id];x.title=n.title;x.body=n.body;x.tags=n.tags||[];if(n.created)x.created=n.created;x.updated=n.updated||now();out.replaced++;out.ids.push(n.id);}
      else{const id=uid(),t=now(),raw={id,title:n.title||'Sans titre',body:n.body||'',tags:n.tags||[],created:n.created||t,updated:n.updated||t},s=sanitizeNote(raw);
        if(!s){out.ids.push(null);return;}data.notes[s.id]=s;n.id=s.id;out.created++;out.ids.push(s.id);}
    });if(out.created||out.replaced){save();renderAll();}return out;},
  update:(id,fn)=>{const n=data.notes[id];if(!n)return false;fn(n);n.updated=now();save();renderAll();return true;},
  remove:id=>{if(!data.notes[id])return false;(data.deleted||(data.deleted={}))[id]=now();delete data.notes[id];
    if(data.openId===id)data.openId=allNotes().sort((a,b)=>b.updated-a.updated)[0]?.id||null;save();renderAll();return true;},
  render:b=>render(b),typeset:el=>typeset(el),preview:()=>livePreview(),cmp:(a,b)=>cmpNote(a,b),
  byTitle:t=>byTitle(t),flush:flushSave,renderAll:()=>renderAll()};
/* v9 : la page se ferme -> ce qui est tapé (enregistrement différé de 250 ms) est écrit tout de suite ;
   fichier lié pas encore écrit -> le navigateur demande confirmation (rien si tout est à jour) */
function flushSave(){if(saveT){clearTimeout(saveT);saveT=0;}save();}window.notesFlush=flushSave;
addEventListener('beforeunload',e=>{flushSave();if(FS.h&&FS.dirty){e.preventDefault();e.returnValue='';}});
addEventListener('pagehide',flushSave);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSave();});
window.notesSync={attach:fsAttach,sync:fsSync,state:()=>FS.state,unlink:()=>{FS.h=null;clearInterval(FS.poll);fsUi('off');},
  status:()=>{const s=$('syncState');return s?s.textContent:'';},setPoll:ms=>{clearInterval(FS.poll);FS.poll=setInterval(()=>{if(FS.h&&!document.hidden)fsSync('poll');},ms);}};

/* ===== VUES ===== */
function setView(v){
  view=v;
  $$('.seg button').forEach(b=>b.classList.toggle('active',b.dataset.v===v));
  const g=$('graphWrap');
  if(v==='graph'){g.classList.add('on');startGraph();}
  else{g.classList.remove('on');stopGraph();}
}

/* ===== GRAPHE : voir notes-graph.js (v5) ===== */

/* ===== RENDU GLOBAL ===== */
function renderAll(){renderList();renderTags();renderEditor();if(view==='graph')startGraph();try{bakBar();}catch(e){}}
/* v11 : rappel de sauvegarde, en français simple. Les notes ne vivent que dans ce navigateur : vider les données du site ou
   changer d'appareil les efface. Le bandeau apparaît (3 notes ou plus) s'il n'y a ni fichier lié, ni synchro, ni sauvegarde
   depuis 14 jours ; « Plus tard » le cache 3 jours. */
function bakBar(){
  let bar=$('bakBar');
  if(!bar){
    bar=document.createElement('div');bar.id='bakBar';bar.className='bak-bar';bar.hidden=true;$('list').parentNode.insertBefore(bar,$('list'));
    bar.addEventListener('click',e=>{const b=e.target.closest('[data-bak]');if(!b)return;
      if(b.dataset.bak==='now'){save();BACKUP.download().then(()=>bakBar());}
      else{try{localStorage.setItem('averse-bak-snooze',String(Date.now()));}catch(x){}bakBar();}});
  }
  const num=k=>{try{return+localStorage.getItem(k)||0;}catch(e){return 0;}},day=864e5,last=num('averse-last-backup');
  let cloud=false;try{cloud=!!localStorage.getItem(sessionStorage.getItem('averse-tests')==='1'?'averse-tests-cloud':'averse-cloud');}catch(e){}
  const need=allNotes().filter(n=>!isSeed(n)).length>=3&&   /* v32 : les notes d'exemple ne comptent pas */!FS.h&&!cloud&&Date.now()-last>14*day&&Date.now()-num('averse-bak-snooze')>3*day;
  bar.hidden=!need;if(!need){bar.innerHTML='';return;}
  const ago=last?'il y a '+Math.max(1,Math.round((Date.now()-last)/day))+' jour(s)':'jamais';
  bar.innerHTML='<b>Pense à sauvegarder.</b> Tes notes sont enregistrées <b>uniquement dans ce navigateur</b> : si tu vides les données du site ou que tu changes d\'appareil, elles disparaissent. Dernière sauvegarde : '+ago+'.'+
    '<div class="bak-row"><button class="btn primary" type="button" data-bak="now">Sauvegarder maintenant</button><button class="btn" type="button" data-bak="later">Plus tard</button></div>'+
    '<details><summary>Fichier, Export, Sauvegarder tout : quelle différence ?</summary>'+
    '<p><b>Sauvegarder tout</b> : un fichier avec tout (notes, favoris, réglages) à garder sur une clé USB ou ton Drive. <b>Restaurer</b> le remet.</p>'+
    '<p><b>Export / Import notes</b> : seulement les notes.</p>'+
    '<p><b>Fichier</b> (Chrome ou Edge sur ordinateur) : relie le carnet à un fichier dans ton OneDrive ou Drive ; il se met à jour tout seul, pratique pour avoir les mêmes notes sur deux appareils.</p></details>';
}

/* ===== ÉVÉNEMENTS ===== */
function wire(){
  $('search').oninput=e=>{query=e.target.value;renderList();};
  $('search').addEventListener('keydown',e=>{
    const its=listItems();if(!its.length)return;
    if(e.key==='ArrowDown'){e.preventDefault();markKb(listKb<0?0:listKb+1);}
    else if(e.key==='ArrowUp'){e.preventDefault();markKb(listKb<0?its.length-1:listKb-1);}
    else if(e.key==='Enter'){e.preventDefault();const el=its[Math.max(listKb,0)]||its[0];if(el)openNote(el.dataset.id);}
  });
  $('newBtn').onclick=()=>{const v=$('tplSel').value;newNote(null,v);$('tplSel').value='';};
  $('titleIn').oninput=()=>{liveSave();renderList();};
  $('tagsIn').oninput=()=>{liveSave();renderTags();};
  $('bodyIn').oninput=()=>{liveSave();livePreview();};
  $('delBtn').onclick=delNote;
  $('exportBtn').onclick=exportJSON;
  $('mdBtn').onclick=exportMd;
  $('pdfBtn').onclick=printNote;
  $('bakOut').onclick=()=>{save();BACKUP.download();};
  $('bakIn').onclick=()=>$('bakFile').click();
  $('bakFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;save();
    const r=await BACKUP.importFile(f);if(r.ok){data=load()||data;renderAll();}};
  $('fileBtn').onclick=fsLink;
  if(!FS.ok){$('fileBtn').title='Synchro par fichier : Chrome / Edge sur ordinateur. Ici : Sauvegarde / Restaurer.';$('fileBtn').classList.add('off');}
  $('importBtn').onclick=()=>$('importFile').click();
  $('importFile').onchange=e=>{if(e.target.files[0])importJSON(e.target.files[0]);e.target.value='';};
    $$('.seg button').forEach(b=>b.onclick=()=>setView(b.dataset.v));
  $('menuBtn').onclick=()=>$('side').classList.toggle('open');

  // liste + tags + rétroliens (délégation)
  $('list').onclick=e=>{const it=e.target.closest('[data-id]');if(it){openNote(it.dataset.id);if(innerWidth<=820)$('side').classList.remove('open');}};
  $('tagbar').onclick=e=>{const c=e.target.closest('[data-tag]');if(c){tagFilter=tagFilter===c.dataset.tag?null:c.dataset.tag;renderTags();renderList();}};
  $('backlinks').onclick=e=>{const a=e.target.closest('[data-id]');if(a)openNote(a.dataset.id);};
  // cases à cocher : cocher dans l'aperçu modifie le texte de la note
  $('preview').addEventListener('change',e=>{const c=e.target.closest('input[data-ln]');if(!c)return;
    const n=data.notes[data.openId];if(!n)return;
    const L=n.body.replace(/\r/g,'').split('\n'),k=+c.dataset.ln;
    L[k]=L[k].replace(/\[( |x|X)?\]/,c.checked?'[x]':'[ ]');
    n.body=L.join('\n');n.updated=now();$('bodyIn').value=n.body;save();});
  // clic sur les [[liens]] du rendu
  $('preview').onclick=e=>{const a=e.target.closest('a.wl');if(!a)return;e.preventDefault();
    const t=a.dataset.title,tg=byTitle(t);if(tg)openNote(tg.id);else newNote(t);};

  // onglets écrire/aperçu (mobile)
  $$('.panes-tabs button').forEach(b=>b.onclick=()=>{
    $$('.panes-tabs button').forEach(x=>x.classList.toggle('active',x===b));
    $('paneWrite').classList.toggle('shown',b.dataset.p==='write');
    $('panePrev').classList.toggle('shown',b.dataset.p==='prev');});

  graphWire();                                              // graphe : souris, doigts, légende (notes-graph.js)
}
/* ===== CLIC DROIT SUR UNE NOTE (ctxmenu.js) : liste, rétroliens, nœud du graphe ===== */
const NOTE_OPS={
  get:id=>data.notes[id],
  open:id=>openNoteFromGraph({id}),
  save:(id,x)=>{const n=sanitizeNote(x);if(!n||!data.notes[id])return;data.notes[id]=n;save();renderAll();},
  duplicate:id=>{const n=data.notes[id];if(!n)return;const nid=uid();
    data.notes[nid]=Object.assign({},n,{id:nid,title:(n.title||'Sans titre')+' (copie)',tags:(n.tags||[]).slice(),created:now(),updated:now(),pinned:false});
    data.openId=nid;save();renderAll();},
  remove:id=>{if(!data.notes[id])return;(data.deleted||(data.deleted={}))[id]=now();delete data.notes[id];if(window.ATT)ATT.removeNote(id);
    if(data.openId===id)data.openId=allNotes().sort((a,b)=>b.updated-a.updated)[0]?.id||null;save();renderAll();toast('Note supprimée');},
  pdf:id=>{openNoteFromGraph({id});printNote();}
};
if(typeof CTX!=='undefined')CTX.add((t,e)=>{
  let id=null;
  const it=t.closest('#list [data-id], #backlinks [data-id]');
  if(it)id=it.dataset.id;
  else if(t.id==='graph'&&view==='graph'){const r=t.getBoundingClientRect(),n=nodeAt(e.clientX-r.left,e.clientY-r.top);if(n)id=n.id;}
  if(!id||!data.notes[id])return null;
  const items=CTX.noteItems(id,NOTE_OPS);
  if(t.id==='graph')items.splice(1,0,graphGroupItems(id));    // v5 : sur un nœud, « Groupe… » (groupes manuels)
  return{items,title:data.notes[id].title||'Sans titre'};
},5);
/* une note ajoutée ailleurs (clic droit -> « Ajouter au carnet ») : on relit le stockage avant d'écraser */
/* v5 : accès pour tests.html (les const/let ne sont pas sur window, et la page interdit eval : CSP) */
window.notesDebug={get data(){return data;},get acc(){return ACC.hex;},FS,G,step,tick,get settings(){return GS;},groupOf:id=>groupOf(data.notes[id]),
  styleOf:id=>styleOfGroup(groupOf(data.notes[id])),zoomAt,fit:()=>{fitGraph();redraw();},draw,setFocus:id=>setFocus(G.nodes.find(n=>n.id===id)),
  readStored,CORRUPT_KEY,STORAGE_WARN};
window.notesReloadFromStorage=()=>{const r=readStored();if(r.kind==='ok'&&mergeNotes(r.data))renderAll();else if(r.kind==='bad')toast('Carnet illisible : copie gardée (« '+CORRUPT_KEY+' »). Rien n\'a été remplacé.');};

function openNoteFromGraph(n){if(G.focus)setFocus(null);setView('editor');$$('.seg button').forEach(b=>b.classList.toggle('active',b.dataset.v==='editor'));openNote(n.id);}

/* ===== INIT ===== */
(function init(){
  const got=readStored();
  if(got.kind==='ok')data=got.data;
  else if(got.kind==='missing')seed();
  else setTimeout(()=>toast(got.kind==='blocked'?'[!] Stockage illisible : le carnet n\'a pas été ouvert.':'[!] Carnet illisible : copie gardée (« '+CORRUPT_KEY+' »). Rien n\'a été remplacé.'),400);
  /* pierres tombales : on les garde 90 jours (largement assez pour que tous les onglets soient à jour) */
  data.deleted=data.deleted&&typeof data.deleted==='object'?data.deleted:{};
  /* v11 : filet de sécurité — les notes du test « graphe » (g0… titre N0…) n'ont rien à faire dans un vrai carnet */
  if(!sessionStorage.getItem('averse-tests')){let k=0;Object.keys(data.notes).forEach(id=>{const n=data.notes[id];if(n&&/^g\d+$/.test(id)&&/^N\d+$/.test(n.title)&&/^voir \[\[N\d+\]\]/.test(n.body||'')){delete data.notes[id];data.deleted[id]=now();k++;}});
   if(k){if(data.openId&&!data.notes[data.openId])data.openId=null;save();setTimeout(()=>toast(k+' note(s) de test supprimée(s)'),400);}}
  Object.keys(data.deleted).forEach(id=>{if(now()-data.deleted[id]>90*864e5)delete data.deleted[id];});
  if(!data.openId)data.openId=allNotes().sort((a,b)=>b.updated-a.updated)[0]?.id||null;
  G.canvas=$('graph');G.ctx=G.canvas.getContext('2d');
  const hh=location.hash.slice(1);if(hh&&data.notes[hh])data.openId=hh;
  const qq=new URLSearchParams(location.search).get('q');if(qq)query=qq;
  wire();if(qq)$('search').value=qq;renderAll();fsRestore();
  if(/[?&]print=1/.test(location.search)){history.replaceState(null,'',location.pathname+location.hash);setTimeout(printNote,300);}   // « Exporter PDF » depuis le panneau
  if(/[?&]new=1/.test(location.search)){history.replaceState(null,'',location.pathname);newNote();}   // v32 : « + Nouvelle note » de l'accueil
  addEventListener('storage',e=>{if(e.key!==KEY||!e.newValue)return;if(!sessionStorage.getItem('averse-tests')&&localStorage.getItem('averse-tests-backup'))return;   // v5 : tests.html tourne dans un autre onglet -> on n'avale pas ses notes de test
  try{const d=JSON.parse(e.newValue);if(mergeNotes(d))renderAll();}catch(x){}});
})();