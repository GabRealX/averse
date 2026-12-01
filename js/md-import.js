/* md-import.js — v30 : importer un dossier Markdown / un coffre Obsidian.
   Chaque fichier .md devient une note. Les liens [[Note]], [[Note|alias]] et [[Note#titre]]
   deviennent des liens internes AVERSE. Les images et PDF référencés (![[img]] et ![](chemin))
   sont joints si le format est accepté. On ignore .obsidian/ et .trash/.
   Aperçu avant l'import (nombre, doublons) puis un résumé. */
const MDIMPORT=(function(){
const IMG=/\.(png|jpe?g|webp|gif|pdf)$/i;
const SKIP=new Set(['.obsidian','.trash','.git','.stfolder','.DS_Store']);
const TAGRE=/(^|[\s(])#([A-Za-zÀ-ÿ][\wÀ-ÿ/-]{0,59})/g;

function skipPath(p){
  return String(p||'').split(/[/\\]/).some(x=>SKIP.has(x));
}
function baseName(p){return String(p||'').split(/[/\\]/).pop()||'';}
function dirOf(p){const s=String(p||'').replace(/\\/g,'/'),i=s.lastIndexOf('/');return i<0?'':s.slice(0,i+1);}
function join(a,b){
  const rel=String(b||'').replace(/\\/g,'/');
  if(!rel||/^([a-z]+:)?\/\//i.test(rel)||rel.startsWith('/'))return rel;
  const left=dirOf(a).split('/').filter(Boolean);
  rel.split('/').forEach(x=>{if(!x||x==='.')return;if(x==='..')left.pop();else left.push(x);});
  return left.join('/');
}
function unquote(s){s=String(s||'').trim();return /^["'].*["']$/.test(s)?s.slice(1,-1):s;}
function parseYAML(src){
  const o={},lines=String(src||'').replace(/\r/g,'').split('\n');
  let i=0;
  while(i<lines.length){
    const line=lines[i];
    if(!line.trim()||line.trim().startsWith('#')){i++;continue;}
    const m=line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if(!m){i++;continue;}
    const k=m[1].toLowerCase();let v=m[2].trim();
    if(v===''||v==='|'||v==='>'){
      const arr=[];i++;
      while(i<lines.length&&/^\s+-\s+/.test(lines[i])){arr.push(unquote(lines[i].replace(/^\s+-\s+/,'')));i++;}
      o[k]=arr.length?arr:v;continue;
    }
    if(v.startsWith('[')&&v.endsWith(']'))o[k]=v.slice(1,-1).split(',').map(s=>unquote(s)).filter(Boolean);
    else o[k]=unquote(v);
    i++;
  }
  return o;
}
function splitFM(text){
  const s=String(text||'').replace(/^\uFEFF/,'');
  const m=s.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if(!m)return{fm:{},body:s};
  return{fm:parseYAML(m[1]),body:s.slice(m[0].length)};
}
function asTags(v){
  if(Array.isArray(v))return v.map(x=>String(x).replace(/^#/,'').trim()).filter(Boolean);
  if(typeof v==='string')return v.split(/[,\s]+/).map(x=>x.replace(/^#/,'').trim()).filter(Boolean);
  return[];
}
function asTime(v){
  if(v==null||v==='')return 0;
  if(typeof v==='number'&&isFinite(v))return v<1e12?v*1000:v;
  const t=Date.parse(String(v));return isFinite(t)?t:0;
}
function titleOf(fm,body,path){
  const t=fm.title||fm.titre;if(t&&String(t).trim())return String(t).trim().slice(0,300);
  const h=String(body||'').match(/^#[ \t]+(.+)$/m);if(h)return h[1].trim().slice(0,300);
  return baseName(path).replace(/\.md$/i,'').replace(/_/g,' ').trim()||'Sans titre';
}
function bodyTags(body){
  const out=[],seen={};let m;TAGRE.lastIndex=0;
  const s=String(body||'');
  while((m=TAGRE.exec(s))){const t=m[2];if(!seen[t.toLowerCase()]){seen[t.toLowerCase()]=1;out.push(t);}}
  return out;
}

function convertLinks(body,path,files){
  const atts=[];
  let text=String(body||'');
  /* images / PDF Obsidian : ![[img.png]] ou ![[img.png|400]] */
  text=text.replace(/!\[\[([^\]]+)\]\]/g,(all,inner)=>{
    const src=String(inner).split('|')[0].trim();
    if(!IMG.test(src))return '[['+src.split('#')[0].split('|')[0].trim()+']]';
    const key=join(path,src);atts.push({src,key,alt:baseName(src)});
    return '§§ATT'+ (atts.length-1) +'§§';
  });
  /* Markdown : ![alt](chemin) — on laisse les URL http(s) */
  text=text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g,(all,alt,src)=>{
    const u=String(src||'').trim().replace(/^<|>$/g,'').split(/\s+/)[0];
    if(/^https?:\/\//i.test(u)||u.startsWith('att:')||u.startsWith('data:'))return all;
    if(!IMG.test(u))return all;
    const key=join(path,u);atts.push({src:u,key,alt:alt||baseName(u)});
    return '§§ATT'+(atts.length-1)+'§§';
  });
  /* liens internes : [[Note]], [[Note|alias]], [[Note#titre]] */
  text=text.replace(/\[\[([^\]]+)\]\]/g,(all,inner)=>{
    const w=(window.MD&&MD.wikiParse)?MD.wikiParse(inner):{title:String(inner).split('|')[0].split('#')[0].trim()};
    return w.title?'[['+w.title+']]':all;
  });
  return{body:text,atts};
}

function parseEntry(path,text,mtime){
  if(skipPath(path)||!/\.md$/i.test(path))return null;
  const {fm,body:raw}=splitFM(text);
  const tags=[].concat(asTags(fm.tags||fm.tag),bodyTags(raw));
  const seen={};const uniq=tags.filter(t=>{const k=t.toLowerCase();if(seen[k])return false;seen[k]=1;return true;});
  const {body,atts}=convertLinks(raw,path);
  const created=asTime(fm.created||fm.created_at||fm.ctime||fm.date)||mtime||0;
  const updated=asTime(fm.updated||fm.updated_at||fm.mtime||fm.modified)||created||mtime||0;
  return{path,title:titleOf(fm,raw,path),body,tags:uniq.slice(0,40),created,updated,atts};
}

/* entries : {path, text?, file?, lastModified?} */
async function scan(entries){
  const map={},skipped=[];
  (entries||[]).forEach(e=>{
    if(!e||!e.path)return;
    if(skipPath(e.path)){skipped.push({path:e.path,why:'ignoré'});return;}
    map[e.path.replace(/\\/g,'/')]=e;
  });
  const notes=[],files={};
  for(const [path,e] of Object.entries(map)){
    if(/\.md$/i.test(path)){
      let text=e.text;
      if(text==null&&e.file)text=await e.file.text();
      if(text==null){skipped.push({path,why:'illisible'});continue;}
      const n=parseEntry(path,text,e.lastModified||(e.file&&e.file.lastModified)||0);
      if(n)notes.push(n);else skipped.push({path,why:'ignoré'});
    }else if(IMG.test(path))files[path]=e;
  }
  notes.sort((a,b)=>a.path.localeCompare(b.path,'fr'));
  return{notes,skipped,files};
}

function dupsOf(notes,existing){
  existing=existing||[];
  const have={};
  existing.forEach(n=>{have[normTitle(n.title)]=n;});
  return notes.filter(n=>have[normTitle(n.title)]).map(n=>({note:n,current:have[normTitle(n.title)]}));
}
function normTitle(t){return String(t||'').trim().toLowerCase();}
function uniqueTitle(title,taken){
  const base=title||'Sans titre';if(!taken[normTitle(base)])return base;
  for(let i=2;i<9999;i++){const t=base+' ('+i+')';if(!taken[normTitle(t)])return t;}
  return base+' ('+Date.now().toString(36)+')';
}

async function apply(scan,opt){
  opt=opt||{};
  const mode=opt.onDup||'rename';          // ignore | rename | replace
  const api=window.notesApi;if(!api||!api.create)throw new Error('carnet indisponible');
  const existing=Object.values(api.all&&api.all()||{});
  const taken={};existing.forEach(n=>{taken[normTitle(n.title)]=n;});
  const out={created:0,replaced:0,ignored:0,renamed:0,atts:0,failed:[]};
  /* pour 500 fichiers : une seule écriture à la fin (api.importBatch si présent, sinon create un par un) */
  const batch=typeof api.importBatch==='function';
  const jobs=[];
  for(const n of scan.notes){
    const hit=taken[normTitle(n.title)];
    let title=n.title,action='create',id=null;
    if(hit){
      if(mode==='ignore'){out.ignored++;continue;}
      if(mode==='replace'){action='replace';id=hit.id;}
      else{title=uniqueTitle(n.title,taken);out.renamed++;}
    }
    const note={title,body:n.body,tags:n.tags,created:n.created,updated:n.updated||n.created,atts:n.atts,id,action};
    taken[normTitle(title)]={title};jobs.push(note);
  }
  const made=batch?await api.importBatch(jobs):await oneByOne(api,jobs,out);
  if(batch){out.created=made.created;out.replaced=made.replaced;made.ids&&made.ids.forEach((id,i)=>jobs[i]&&(jobs[i].id=id));}
  /* pièces jointes */
  if(window.ATT){
    for(const n of jobs){
      if(!n.id||!n.atts||!n.atts.length)continue;
      let body=n.body;
      for(let i=0;i<n.atts.length;i++){
        const a=n.atts[i],ent=findFile(scan.files,a.key,a.src);
        if(!ent||(!ent.file&&!ent.blob)){body=body.replace('§§ATT'+i+'§§','!['+(a.alt||a.src)+']('+a.src+')');continue;}
        try{
          const file=ent.file||new File([ent.blob],baseName(a.src),{type:ent.type||''});
          const rec=await ATT.add(n.id,file,{compress:false});
          body=body.replace('§§ATT'+i+'§§','!['+escName(a.alt||rec.name)+'](att:'+rec.id+')');
          out.atts++;
        }catch(e){body=body.replace('§§ATT'+i+'§§','!['+(a.alt||a.src)+']('+a.src+')');out.failed.push(a.src+': '+(e.message||e));}
      }
      if(body!==n.body)api.update(n.id,x=>{x.body=body;});
    }
  }else{
    jobs.forEach(n=>{if(!n.atts)return;let b=n.body;n.atts.forEach((a,i)=>{b=b.replace('§§ATT'+i+'§§','!['+(a.alt||a.src)+']('+a.src+')');});if(n.id)api.update(n.id,x=>{x.body=b;});});
  }
  if(typeof api.renderAll==='function')api.renderAll();
  else if(window.notesReloadFromStorage)notesReloadFromStorage();
  return out;
}
function escName(s){return String(s||'').replace(/[\[\]]/g,'');}
function findFile(files,key,src){
  if(!files)return null;
  if(files[key])return files[key];
  const want=baseName(src).toLowerCase();
  const hits=Object.keys(files).filter(p=>baseName(p).toLowerCase()===want);
  return hits.length===1?files[hits[0]]:null;
}
async function oneByOne(api,jobs,out){
  for(const n of jobs){
    if(n.action==='replace'){api.update(n.id,x=>{x.title=n.title;x.body=n.body;x.tags=n.tags;if(n.created)x.created=n.created;x.updated=n.updated||Date.now();});out.replaced++;}
    else{n.id=api.create(n.title,n.body,n.tags,{created:n.created,updated:n.updated});if(n.id)out.created++;}
  }
  return out;
}

/* ---------- lecture d'un dossier (FileList webkitdirectory, ou showDirectoryPicker) ---------- */
async function fromFileList(list){
  const entries=[];
  for(const f of list){
    const path=f.webkitRelativePath||f.name;
    if(skipPath(path))continue;
    entries.push({path,file:f,lastModified:f.lastModified});
  }
  return scan(entries);
}
async function fromDirectoryHandle(dir,prefix){
  prefix=prefix||(dir.name?dir.name+'/':'');
  const entries=[];
  for await(const [name,h] of dir.entries()){
    if(SKIP.has(name))continue;
    const path=prefix+name;
    if(h.kind==='directory')entries.push(...await fromDirectoryHandle(h,path+'/'));
    else if(h.kind==='file'){const f=await h.getFile();entries.push({path,file:f,lastModified:f.lastModified});}
  }
  return scan(entries);
}

/* ---------- fenêtre ---------- */
let ov=null,current=null;
function close(){if(ov){ov.remove();ov=null;}current=null;}
function dialog(html){
  close();
  ov=document.createElement('div');ov.className='ctx-ov';ov.id='mdiDlg';
  ov.innerHTML='<div class="ctx-dlg st-dlg mdi-dlg" role="dialog" aria-modal="true" aria-labelledby="mdiT">'+html+'</div>';
  document.body.appendChild(ov);
  ov.addEventListener('click',e=>{if(e.target===ov||e.target.closest('[data-x]'))close();});
  return ov;
}
function openPicker(){
  if(window.showDirectoryPicker){
    showDirectoryPicker({mode:'read'}).then(h=>fromDirectoryHandle(h).then(preview)).catch(e=>{
      if(e&&e.name==='AbortError')return;
      fallbackInput();
    });
  }else fallbackInput();
}
function fallbackInput(){
  let inp=document.getElementById('mdImportDir');
  if(!inp){inp=document.createElement('input');inp.type='file';inp.id='mdImportDir';inp.setAttribute('webkitdirectory','');inp.multiple=true;inp.style.display='none';document.body.appendChild(inp);}
  inp.onchange=e=>{const l=e.target.files;e.target.value='';if(l&&l.length)fromFileList(l).then(preview);};
  inp.click();
}
function preview(scanRes){
  current=scanRes;
  const existing=window.notesApi&&notesApi.all?Object.values(notesApi.all()):[];
  const dups=dupsOf(scanRes.notes,existing);
  const n=scanRes.notes.length;
  dialog('<div class="st-head"><div class="ctx-dt" id="mdiT">Importer Markdown</div><button type="button" class="keys-x" data-x aria-label="Fermer">x</button></div>'+
    '<div class="st-body">'+
    '<p class="st-lead"><b>'+n+'</b> note'+(n>1?'s':'')+' trouvée'+(n>1?'s':'')+
    (dups.length?' · <b>'+dups.length+'</b> titre'+(dups.length>1?'s':'')+' déjà présent'+(dups.length>1?'s':'')+' dans le carnet':'')+'.</p>'+
    (scanRes.skipped.length?'<p class="st-hint">'+scanRes.skipped.length+' fichier(s) ignoré(s) (.obsidian, .trash, ou illisible).</p>':'')+
    (dups.length?('<div class="st-sec">Doublons</div><p class="st-hint">Que faire quand une note du dossier a le même titre qu\'une note déjà là ?</p>'+
      '<div class="mdi-dups" role="radiogroup" aria-label="Doublons">'+
      '<label><input type="radio" name="mdiDup" value="ignore"> Ignorer</label>'+
      '<label><input type="radio" name="mdiDup" value="rename" checked> Renommer (ajouter un numéro)</label>'+
      '<label><input type="radio" name="mdiDup" value="replace"> Remplacer la note existante</label></div>'+
      '<ul class="mdi-list">'+dups.slice(0,8).map(d=>'<li>'+esc(d.note.title)+'</li>').join('')+(dups.length>8?'<li>… +'+(dups.length-8)+'</li>':'')+'</ul>'):'')+
    (n?('<p class="st-hint">Les liens [[Note]] sont convertis. Les images et PDF du dossier sont joints si le format le permet.</p>'+
      '<div class="ctx-db st-acts"><button type="button" class="btn ghost" data-x>Annuler</button><button type="button" class="btn primary" data-go>Importer</button></div>'):
      '<div class="ctx-db st-acts"><button type="button" class="btn ghost" data-x>Fermer</button></div>')+
    '</div>');
  const go=ov.querySelector('[data-go]');
  if(go)go.addEventListener('click',()=>{
    const r=ov.querySelector('input[name=mdiDup]:checked');
    run(scanRes,r?r.value:'rename');
  });
}
async function run(scanRes,onDup){
  const body=ov&&ov.querySelector('.st-body');
  if(body)body.innerHTML='<p class="st-wait">Import en cours…</p>';
  try{
    const r=await apply(scanRes,{onDup});
    const parts=[];
    if(r.created)parts.push(r.created+' note'+(r.created>1?'s':'')+' créée'+(r.created>1?'s':''));
    if(r.replaced)parts.push(r.replaced+' remplacée'+(r.replaced>1?'s':''));
    if(r.renamed)parts.push(r.renamed+' renommée'+(r.renamed>1?'s':''));
    if(r.ignored)parts.push(r.ignored+' ignorée'+(r.ignored>1?'s':''));
    if(r.atts)parts.push(r.atts+' pièce'+(r.atts>1?'s':'')+' jointe'+(r.atts>1?'s':''));
    const sum=parts.length?parts.join(', '):'Rien à importer';
    if(ov)ov.querySelector('.st-body').innerHTML='<p class="st-lead"><b>Terminé.</b> '+esc(sum)+'.</p>'+
      (r.failed.length?'<p class="st-hint">'+r.failed.length+' pièce(s) n\'ont pas pu être jointes.</p>':'')+
      '<div class="ctx-db st-acts"><button type="button" class="btn primary" data-x>Fermer</button></div>';
    if(window.toast)toast(sum);
    return r;
  }catch(e){
    if(ov)ov.querySelector('.st-body').innerHTML='<p class="st-lead">L\'import a échoué : '+esc(e.message||String(e))+'.</p><div class="ctx-db st-acts"><button type="button" class="btn ghost" data-x>Fermer</button></div>';
    throw e;
  }
}
function open(){openPicker();}

document.addEventListener('click',e=>{const b=e.target.closest('[data-md-import]');if(!b)return;e.preventDefault();open();});

return{scan,apply,parseEntry,parseYAML,splitFM,dupsOf,fromFileList,fromDirectoryHandle,preview,run,open,close,skipPath,
  get current(){return current;},get dialog(){return ov;}};
})();
window.MDIMPORT=MDIMPORT;
