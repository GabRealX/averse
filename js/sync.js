/* sync.js — v31 : synchro chiffrée de bout en bout via le petit serveur AVERSE (Cloudflare Worker).
   Le serveur ne voit que des blobs déjà chiffrés. Les notes restent d'abord locales (ça marche hors ligne).
   L'ancienne synchro Gist (cloud.js) reste disponible pour migrer, mais n'est plus l'écran principal. */
(function(){
const TEST=!!sessionStorage.getItem('averse-tests');
const CFG='averse-sync-cfg';
const IDB_NAME='averse-sync', IDB_STORE='kv';
const DEFAULT_URL='https://averse-sync.gabmulr17.workers.dev'; /* serveur de Gabriel ; modifiable (champ avancé), ex. http://127.0.0.1:8788 en local */
const PUSH_DELAY=2000, POLL=5*60*1000;
const te=new TextEncoder(), td=new TextDecoder();

let S=null; /* {url,token,accountId,exp,cursor (seq serveur),base} */
let M={key:null,state:'off',busy:false,again:false,t:0,poll:0,used:0,quota:52428800,prf:false,err:''};
let W=null, WS={};

function load(){try{const o=JSON.parse(localStorage.getItem(CFG)||'null');return o&&o.url?o:null;}catch(e){return null;}}
function store(){try{if(S)localStorage.setItem(CFG,JSON.stringify(S));else localStorage.removeItem(CFG);}catch(e){}}
function urlOf(){return (S&&S.url||(load()||{}).url||DEFAULT_URL).replace(/\/$/,'');}

function idb(){return new Promise((ok,ko)=>{const r=indexedDB.open(IDB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore(IDB_STORE);r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error);});}
async function idbGet(k){const db=await idb();return new Promise((ok,ko)=>{const q=db.transaction(IDB_STORE,'readonly').objectStore(IDB_STORE).get(k);q.onsuccess=()=>{db.close();ok(q.result||null);};q.onerror=()=>{db.close();ko(q.error);};});}
async function idbSet(k,v){const db=await idb();return new Promise((ok,ko)=>{const q=db.transaction(IDB_STORE,'readwrite').objectStore(IDB_STORE).put(v,k);q.onsuccess=()=>{db.close();ok();};q.onerror=()=>{db.close();ko(q.error);};});}

function b64url(u){const b=u instanceof Uint8Array?u:new Uint8Array(u);let s='';for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unb64url(s){s=String(s||'').replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;}
function rnd(n){const u=new Uint8Array(n);crypto.getRandomValues(u);return u;}
async function sha256(u){return new Uint8Array(await crypto.subtle.digest('SHA-256',u instanceof Uint8Array?u:te.encode(u)));}

async function api(path, body, tok){
  const base=urlOf();if(!base)throw new Error('Indique d\'abord l\'adresse du serveur.');
  const h={'content-type':'application/json'};
  const t=tok!==undefined?tok:(S&&S.token);
  if(t)h.authorization='Bearer '+t;
  const r=await fetch(base+path,{method:'POST',headers:h,body:body!=null?JSON.stringify(body):'{}'});
  let j={};try{j=await r.json();}catch(e){}
  if(!r.ok){const e=new Error(j.message||('Erreur '+r.status));e.code=j.error;e.status=r.status;e.body=j;throw e;}
  return j;
}
async function apiGet(path){
  const base=urlOf();if(!base)throw new Error('Indique d\'abord l\'adresse du serveur.');
  const h={};if(S&&S.token)h.authorization='Bearer '+S.token;
  const r=await fetch(base+path,{headers:h});
  let j={};try{j=await r.json();}catch(e){}
  if(!r.ok){const e=new Error(j.message||('Erreur '+r.status));e.code=j.error;e.status=r.status;throw e;}
  return j;
}

function ab(u){return u.buffer.slice(u.byteOffset,u.byteOffset+u.byteLength);}
async function aesKey(raw,extractable){return crypto.subtle.importKey('raw',ab(raw instanceof Uint8Array?raw:new Uint8Array(raw)),{name:'AES-GCM'},!!extractable,['encrypt','decrypt']);}
async function wrapKey(keyRaw, wrappingRaw){
  const k=await aesKey(wrappingRaw,false);
  const iv=rnd(12), pt=keyRaw instanceof Uint8Array?keyRaw:new Uint8Array(keyRaw);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,pt));
  return b64url(iv)+'.'+b64url(ct);
}
async function unwrapKey(blob, wrappingRaw){
  const [iv,ct]=String(blob).split('.');
  const k=await aesKey(wrappingRaw,false);
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64url(iv)},k,unb64url(ct)));
}
async function sealJson(key, obj, aad){
  const iv=rnd(12), k=(typeof CryptoKey!=='undefined'&&key instanceof CryptoKey)?key:await aesKey(key,false);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad||'averse-sync')},k,te.encode(JSON.stringify(obj))));
  return b64url(iv)+'.'+b64url(ct);
}
async function openJson(key, blob, aad){
  const [iv,ct]=String(blob).split('.');
  const k=(typeof CryptoKey!=='undefined'&&key instanceof CryptoKey)?key:await aesKey(key,false);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64url(iv),additionalData:te.encode(aad||'averse-sync')},k,unb64url(ct));
  return JSON.parse(td.decode(pt));
}

async function deviceWrap(mk){
  let dk=await idbGet('device-key');
  if(!dk){dk=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await idbSet('device-key',dk);}
  const iv=rnd(12), ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},dk,mk));
  await idbSet('device-wrap',{iv:b64url(iv),ct:b64url(ct)});
}
async function deviceUnwrap(){
  const w=await idbGet('device-wrap'), dk=await idbGet('device-key');
  if(!w||!dk)return null;
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64url(w.iv)},dk,unb64url(w.ct)));
}

function prfBytes(cred){
  try{const e=cred.getClientExtensionResults();const u=e&&e.prf&&e.prf.results&&e.prf.results.first;return u?new Uint8Array(u):null;}catch(e){return null;}
}
function toBuf(b64){return ab(unb64url(b64));}
function pkCreate(opt){
  const o={
    challenge:toBuf(opt.challenge),
    rp:opt.rp,
    user:opt.user?{id:toBuf(opt.user.id),name:opt.user.name,displayName:opt.user.displayName||opt.user.name}:undefined,
    pubKeyCredParams:opt.pubKeyCredParams||[{type:'public-key',alg:-7}],
    timeout:opt.timeout||120000,
    attestation:opt.attestation||'none',
    authenticatorSelection:opt.authenticatorSelection,
    extensions:opt.extensions&&opt.extensions.prf?{prf:{eval:{first:toBuf(opt.extensions.prf.eval.first)}}}:undefined
  };
  return navigator.credentials.create({publicKey:o});
}
function pkGet(opt){
  const o={
    challenge:toBuf(opt.challenge),
    rpId:opt.rpId||(opt.rp&&opt.rp.id),
    userVerification:opt.userVerification||'required',
    timeout:opt.timeout||120000,
    extensions:opt.extensions&&opt.extensions.prf?{prf:{eval:{first:toBuf(opt.extensions.prf.eval.first)}}}:undefined
  };
  return navigator.credentials.get({publicKey:o});
}
function attPayload(cred){
  const r=cred.response;
  return{
    credentialId:b64url(new Uint8Array(cred.rawId)),
    attestationObject:b64url(new Uint8Array(r.attestationObject)),
    clientDataJSON:b64url(new Uint8Array(r.clientDataJSON)),
    transports:(cred.response.getTransports&&cred.response.getTransports())||[],
    prf:!!prfBytes(cred)
  };
}
function asPayload(cred){
  const r=cred.response;
  return{
    credentialId:b64url(new Uint8Array(cred.rawId)),
    authenticatorData:b64url(new Uint8Array(r.authenticatorData)),
    clientDataJSON:b64url(new Uint8Array(r.clientDataJSON)),
    signature:b64url(new Uint8Array(r.signature))
  };
}

async function holdKey(raw){
  M.key=raw instanceof CryptoKey?raw:await aesKey(raw,false);
  M.prf=M.prf||false;
  await deviceWrap(raw instanceof Uint8Array?raw:new Uint8Array(await crypto.subtle.exportKey('raw', raw))); /* if non-extractable this throws — then already in M.key */
}
async function setMaster(raw){
  const u=raw instanceof Uint8Array?raw:new Uint8Array(raw);
  M.key=await aesKey(u,false);
  await deviceWrap(u);
  await idbSet('mk-held',1);
}

function ui(state,detail){
  M.state=state;if(detail!=null)M.err=detail;
  const st=$('cloudState');if(!st)return;
  const lab={off:'',busy:'Synchro…',ok:'Synchronisé',err:detail||'Synchro en erreur',wait:'En attente d\'envoi',lock:'Synchro verrouillée',
    offline:(S&&M.key&&dirty())?'Hors ligne · envoi en attente':'Hors ligne'};   // v33 : pas d'erreur rouge quand le réseau manque
  st.hidden=!state||state==='off';
  st.textContent=lab[state]||detail||'';
  st.title='Synchro AVERSE'+(S&&S.accountId?' — compte '+S.accountId.slice(0,8):'');
}

function closeDlg(){if(W){W.remove();W=null;}}
function close(){closeDlg();if(WS.pairTimer)clearInterval(WS.pairTimer);WS={};}
function dialog(html){
  closeDlg();
  W=document.createElement('div');W.className='ctx-ov cw-ov';W.innerHTML='<div class="ctx-dlg cw" role="dialog" aria-modal="true">'+html+'</div>';
  document.body.appendChild(W);
  W.addEventListener('click',e=>{if(e.target===W||e.target.closest('[data-x]'))close();});
  W.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('click',onAct));
  return W;
}
function field(name,label,ph,type){
  return '<label class="cw-l" for="sy-'+name+'">'+label+'</label><input id="sy-'+name+'" class="cw-in" '+(type==='password'?'type="password"':'type="text"')+' placeholder="'+(ph||'')+'" autocomplete="off" spellcheck="false">';
}
function errbox(){return '<p class="cw-err" id="syErr"></p>';}
function setErr(t){const e=$('syErr');if(e)e.textContent=t||'';}

function show(view){
  WS.view=view;
  if(view==='intro')dialog(
    '<h2>Synchro entre appareils</h2>'+
    '<p>Tes notes voyagent chiffrées sur <b>ton</b> petit serveur. Le serveur ne peut pas les lire. Ça marche aussi hors ligne : l\'envoi se fait dès que tu es connecté.</p>'+
    '<div class="cw-b">'+
    '<button type="button" class="btn primary" data-act="login">Se connecter avec une passkey</button>'+
    '<button type="button" class="btn" data-act="register">Créer un compte avec un code d\'invitation</button>'+
    '</div>'+
    field('url','Adresse du serveur (avancé)', urlOf())+
    '<p class="cw-small">Rien à changer en général. Pour tester en local : <code>http://127.0.0.1:8788</code>.</p>'+
    errbox()+
    '<p class="cw-small"><button type="button" class="cw-link" data-act="join">J\'ai un QR d\'appairage</button> · <button type="button" class="cw-link" data-act="recover">J\'ai un code de secours</button></p>'+
    '<p class="cw-small"><button type="button" class="cw-link" data-act="gist">Importer depuis GitHub (ancienne synchro)</button></p>'+
    '<div class="cw-b"><button type="button" class="btn ghost" data-x>Fermer</button></div>');
  else if(view==='register')dialog(
    '<h2>Créer un compte</h2>'+
    '<p>Il te faut un <b>code d\'invitation</b> à usage unique (donné par la personne qui gère le serveur).</p>'+
    field('invite','Code d\'invitation','AVERSE-…')+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="intro">Retour</button><button type="button" class="btn primary" data-act="do-register">Créer avec une passkey</button></div>');
  else if(view==='home')dialog(
    '<h2>Synchro</h2>'+
    '<p>Espace utilisé : <b id="syUsed">…</b>.</p>'+
    '<p class="cw-prf" id="syPrf" data-s="'+(M.prf?'yes':'no')+'">'+(M.prf?'Ce navigateur a enveloppé la clé avec la passkey (PRF).':'PRF indisponible ici : la clé reste sur cet appareil (non extractible). Garde le code de secours et ajoute tes autres appareils par QR.')+'</p>'+
    '<div class="cw-b">'+
    '<button type="button" class="btn" data-act="pair">Ajouter un appareil (QR)</button>'+
    '<button type="button" class="btn" data-act="recovery">Code de secours</button>'+
    '<button type="button" class="btn" data-act="syncnow">Synchroniser maintenant</button>'+
    '</div>'+
    '<p class="cw-small"><button type="button" class="cw-link" data-act="gist">Importer depuis GitHub</button></p>'+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn" data-act="logout">Se déconnecter</button><button type="button" class="btn ghost" data-x>Fermer</button></div>');
  else if(view==='recovery')dialog(
    '<h2>Code de secours</h2>'+
    (WS.recoveryCode
      ?('<p>Écris ce code quelque part de sûr. Il permet de récupérer tes notes si tu perds tes passkeys. Il ne sera plus affiché en clair.</p><div class="cw-code">'+WS.recoveryCode+'</div>')
      :('<p>Tu as déjà un code, ou tu veux en créer un nouveau (l\'ancien cessera de fonctionner).</p>'+
        field('rec','J\'ai déjà un code','')+
        '<div class="cw-b"><button type="button" class="btn primary" data-act="make-recovery">Créer un nouveau code</button></div>'))+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="home">Retour</button></div>');
  else if(view==='recover')dialog(
    '<h2>Récupérer le compte</h2>'+
    '<p>Tu as perdu tes passkeys ? Entre le code de secours, puis enregistre une nouvelle passkey sur cet appareil.</p>'+
    field('rec','Code de secours','')+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="intro">Retour</button><button type="button" class="btn primary" data-act="do-recover">Récupérer</button></div>');
  else if(view==='pairShow')dialog(
    '<h2>Ajouter un appareil</h2>'+
    '<p>Sur l\'autre appareil, ouvre Synchro puis « J\'ai un QR », ou scanne ce code. Confirme ensuite le même court code des deux côtés.</p>'+
    (WS.qr?'<div class="cw-qr"><img alt="QR d\'appairage" src="'+WS.qr+'"></div>':'')+
    '<div class="cw-code small">'+esc(WS.pairText||'')+'</div>'+
    (WS.confirm?'<p>Code à confirmer : <b class="cw-code" style="display:inline-block">'+WS.confirm+'</b></p><div class="cw-b"><button type="button" class="btn primary" data-act="pair-confirm">C\'est le même code</button></div>':'<p class="cw-small">En attente de l\'autre appareil…</p>')+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="home">Annuler</button></div>');
  else if(view==='pairJoin')dialog(
    '<h2>Rejoindre un appareil</h2>'+
    field('pair','Code ou lien d\'appairage', '')+
    errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="intro">Retour</button><button type="button" class="btn primary" data-act="do-join">Rejoindre</button></div>');
  else if(view==='gist'){
    const old=!!(window.cloudSync&&cloudSync.configured()),open=old&&cloudSync.unlocked();
    dialog('<h2>Importer depuis GitHub</h2>'+
      '<p>Récupère le carnet de l\'ancienne synchro (Gist chiffré) sur cet appareil'+(S&&S.token?', puis envoie-le sur ton serveur':'')+'. Le Gist n\'est ni modifié ni supprimé.</p>'+
      (open?'<p class="cw-small">L\'ancienne synchro est active et déverrouillée sur ce navigateur : rien à saisir.</p>'
        :(old?'<p class="cw-small">L\'ancienne synchro est configurée ici mais verrouillée : mot de passe (et passkey de cet appareil), ou code de secours + jeton.</p>'+field('gpw','Mot de passe de l\'ancienne synchro','','password'):'')+
          field('gtok','Jeton GitHub (droit « gist »)','github_pat_…','password')+
          field('gid','Adresse ou identifiant du Gist (facultatif)','trouvé automatiquement')+
          field('gcode','Code de secours de l\'ancienne synchro',''))+
      errbox()+'<p class="cw-small" id="syGistOut"></p>'+
      '<div class="cw-b"><button type="button" class="btn ghost" data-act="'+(S&&S.token?'home':'intro')+'">Retour</button><button type="button" class="btn primary" data-act="do-gist">Importer</button></div>'+
      (old?'<p class="cw-small"><button type="button" class="cw-link" data-act="old-gist">Ouvrir l\'ancienne synchro</button></p>':''));
  }
  if(view==='intro'||view==='register'){
    const inp=$('sy-url');if(inp)inp.value=urlOf();
  }
  if(view==='home')refreshUsed();
}
async function refreshUsed(){
  const el=$('syUsed');if(!el||!S)return;
  try{const me=await apiGet('/me');M.used=me.usedBytes;M.quota=me.quotaBytes;el.textContent=fmtMo(me.usedBytes)+' / '+fmtMo(me.quotaBytes);}catch(e){el.textContent='?';}
}
function fmtMo(n){return (n/1024/1024).toFixed(n>=1048576?1:2).replace('.',',')+' Mo';}

function saveUrl(){
  const inp=$('sy-url');if(!inp)return;
  const u=inp.value.trim().replace(/\/$/,'');
  if(!S)S=load()||{};
  S.url=u;store();
}

async function onAct(e){
  const act=e.currentTarget.getAttribute('data-act');
  setErr('');
  try{
    if(act==='intro'){show('intro');return;}
    if(act==='home'){show('home');return;}
    if(act==='register'){saveUrl();show('register');return;}
    if(act==='login'){saveUrl();await doLogin();return;}
    if(act==='do-register'){saveUrl();await doRegister();return;}
    if(act==='logout'){await doLogout();return;}
    if(act==='syncnow'){close();await syncNow('manual');return;}
    if(act==='recovery'){show('recovery');return;}
    if(act==='make-recovery'){await makeRecovery();return;}
    if(act==='do-recover'){saveUrl();await doRecover();return;}
    if(act==='pair'){await startPair();return;}
    if(act==='pair-confirm'){await confirmPair();return;}
    if(act==='join'){saveUrl();show('pairJoin');return;}
    if(act==='recover'){saveUrl();show('recover');return;}
    if(act==='do-join'){saveUrl();await joinPair(($('sy-pair')||{}).value||'');return;}
    if(act==='gist'){show('gist');return;}
    if(act==='do-gist'){await doMigrate();return;}
    if(act==='old-gist'){close();if(window.cloudSync)cloudSync.open();return;}
  }catch(err){setErr(err.message||String(err));}
}

async function doRegister(){
  const invite=(($('sy-invite')||{}).value||'').trim();
  if(!invite){setErr('Colle le code d\'invitation.');return;}
  saveUrl();
  const b=await api('/auth/register/begin',{invite});
  const cred=await pkCreate(b.options);
  const fin=await api('/auth/register/finish',Object.assign({challengeId:b.challengeId},attPayload(cred)));
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,cursor:0,base:{}});
  store();
  const mk=rnd(32);
  await setMaster(mk);
  M.prf=false;
  const prf=prfBytes(cred);
  if(prf){M.prf=true;await api('/sync/wrap',{kind:'prf',lookup:attPayload(cred).credentialId,blob:await wrapKey(mk,prf)});}
  show('recovery'); /* forcer un code de secours juste après */
  WS.needRecovery=true;
  await makeRecovery(true);
  ui('ok');watch();syncNow('open');
}

async function doLogin(){
  saveUrl();
  const b=await api('/auth/login/begin',{});
  const cred=await pkGet(b.options);
  const fin=await api('/auth/login/finish',Object.assign({challengeId:b.challengeId},asPayload(cred)));
  const same=S&&S.accountId===fin.accountId;
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,cursor:same&&S.cursor||0,base:same&&S.base||{}});
  store();
  const prf=prfBytes(cred), credId=b64url(new Uint8Array(cred.rawId));
  let mk=null,w=null;
  if(prf){
    const wraps=await api('/sync/wraps',{});
    w=(wraps.wraps||[]).find(x=>x.kind==='prf'&&x.lookup===credId);
    if(w){try{mk=await unwrapKey(w.blob,prf);M.prf=true;}catch(e){mk=null;}}
  }
  if(!mk)mk=await deviceUnwrap();
  if(!mk){show('recover');setErr('Clé absente de cet appareil. Utilise le code de secours ou un QR depuis un appareil déjà connecté.');return;}
  await setMaster(mk);
  if(prf&&!w){await api('/sync/wrap',{kind:'prf',lookup:credId,blob:await wrapKey(mk,prf)});M.prf=true;}
  ui('ok');show('home');watch();syncNow('open');
}

async function doLogout(){
  try{await api('/auth/logout',{ });}catch(e){}
  const url=urlOf();clearInterval(M.poll);clearTimeout(M.t);
  S=url?{url}:null;store();M.key=null;ui('off');close();toast('Déconnecté de la synchro');   // l'adresse du serveur reste
}

/* l'identifiant envoyé au serveur et la clé d'enveloppe sont dérivés SÉPARÉMENT du code (sinon le serveur pourrait ouvrir la clé) */
const recNorm=code=>String(code).toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/^AVERSER/,'');
function recoveryLookup(code){return sha256(te.encode('averse-sync|lookup|'+recNorm(code))).then(b=>b64url(b));}
function recoveryKey(code){return sha256(te.encode('averse-sync|wrap|'+recNorm(code)));}
function formatRecovery(u){
  const s=b64url(u).replace(/[^A-Za-z0-9]/g,'').toUpperCase().slice(0,24);
  return 'AVERSE-R-'+s.slice(0,4)+'-'+s.slice(4,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20,24);
}

async function makeRecovery(silent){
  if(!M.key)throw new Error('Pas de clé chargée.');
  const raw=rnd(18);
  const code=formatRecovery(raw);
  const mk=await exportMk();
  const lookup=await recoveryLookup(code);
  const blob=await wrapKey(mk, await recoveryKey(code));
  await api('/sync/wrap',{kind:'recovery',lookup,blob});
  WS.recoveryCode=code;
  if(!silent)show('recovery');else{
    /* already on recovery view */
    show('recovery');
  }
}
async function exportMk(){
  /* M.key is non-extractable; keep a copy in device wrap */
  const mk=await deviceUnwrap();
  if(!mk)throw new Error('Clé non extractible sur cet appareil.');
  return mk;
}

async function doRecover(){
  const code=(($('sy-rec')||{}).value||'').trim();
  if(!code){setErr('Entre le code de secours.');return;}
  const lookup=await recoveryLookup(code);
  const rec=await api('/auth/recover/begin',{lookup});
  let mk;try{mk=await unwrapKey(rec.wrap, await recoveryKey(code));}catch(e){throw new Error('Code de secours incorrect.');}
  await setMaster(mk);
  const en=await api('/auth/enroll/begin',{challengeId:rec.challengeId,enroll:rec.enroll});
  const cred=await pkCreate(en.options);
  const fin=await api('/auth/enroll/finish',Object.assign({challengeId:en.challengeId},attPayload(cred)));
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,cursor:0,base:{}});
  store();
  const prf=prfBytes(cred);
  if(prf){M.prf=true;await api('/sync/wrap',{kind:'prf',lookup:attPayload(cred).credentialId,blob:await wrapKey(mk,prf)});}
  ui('ok');show('home');watch();syncNow('open');
}

async function ecdh(){return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);}
async function pubRaw(k){return b64url(new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey)));}
async function importPub(b64){return crypto.subtle.importKey('raw',toBuf(b64),{name:'ECDH',namedCurve:'P-256'},false,[]);}
async function shared(priv, pubB64){const pub=await importPub(pubB64);return new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:pub},priv,256));}
/* code court lié aux DEUX clés publiques : un intermédiaire qui remplace une clé obtient un autre code */
async function confirmCode(bits,aPub,bPub){const h=await sha256(te.encode('averse-pair|'+aPub+'|'+bPub+'|'+b64url(bits)));
  return [...h.slice(0,4)].map(x=>x.toString(10).padStart(3,'0')).join('').slice(0,6).replace(/(\d{3})(\d{3})/,'$1 $2');}
async function pairKey(bits){return sha256(te.encode('averse-pair-key|'+b64url(bits)));}

/* ---------- ajouter un appareil (QR) : côté appareil déjà connecté ---------- */
async function startPair(){
  if(!M.key||!S)throw new Error('Connecte-toi d\'abord.');
  if(WS.pairTimer)clearInterval(WS.pairTimer);
  const p=await api('/pair/begin',{});
  WS.ec=await ecdh();WS.pairId=p.pairId;WS.confirm='';WS.shared=null;WS.pairExp=p.exp;
  WS.aPub=await pubRaw(WS.ec);
  await api('/pair/publish',{pairId:p.pairId,aPub:WS.aPub});
  WS.pairText='AVERSEPAIR:'+urlOf()+'|'+p.pairId+'|'+WS.aPub;
  try{
    if(typeof qrcode!=='function')await new Promise((ok,ko)=>{const s=document.createElement('script');s.src='js/vendor/qrcode.js';s.onload=ok;s.onerror=ko;document.head.appendChild(s);});
    const q=qrcode(0,'M');q.addData(location.origin+location.pathname+'#syncpair='+encodeURIComponent(WS.pairText),'Byte');q.make();WS.qr=q.createDataURL(4,2);
  }catch(e){WS.qr='';}
  show('pairShow');
  const id=WS.pairId;
  WS.pairTimer=setInterval(async()=>{
    if(WS.pairId!==id){return;}
    if(Date.now()>WS.pairExp){clearInterval(WS.pairTimer);setErr('Appairage expiré : recommence.');return;}
    try{
      const st=await api('/pair/status',{pairId:id});
      if(st.bPub&&!WS.confirm){
        WS.bPub=st.bPub;WS.shared=await shared(WS.ec.privateKey, st.bPub);
        WS.confirm=await confirmCode(WS.shared,WS.aPub,st.bPub);
        if(WS.view==='pairShow')show('pairShow');
      }
      if(st.used){clearInterval(WS.pairTimer);if(WS.view==='pairSent'||WS.view==='pairShow'){toast('Nouvel appareil ajouté');show('home');}}
    }catch(e){}
  },1000);
}
async function confirmPair(){
  if(!WS.shared||!WS.pairId)return;
  const mk=await exportMk();
  const blob=await wrapKey(mk, await pairKey(WS.shared));
  await api('/pair/publish',{pairId:WS.pairId,wrap:blob});
  WS.view='pairSent';
  dialog('<h2>Clé transmise</h2><p>Termine sur l\'autre appareil (bouton Continuer, puis sa passkey).</p><p class="cw-small">Cette fenêtre se fermera quand ce sera fait.</p>'+errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="home">Fermer</button></div>');
}
function parsePair(text){
  let s=String(text||'').trim();
  const h=s.match(/#syncpair=(.+)$/);if(h){try{s=decodeURIComponent(h[1]);}catch(e){return null;}}
  const m=s.match(/^AVERSEPAIR:(https?:\/\/[^|\s]+)\|([A-Za-z0-9_-]{8,64})\|([A-Za-z0-9_-]{40,120})$/);
  if(!m)return null;
  return{url:m[1],pairId:m[2],aPub:m[3]};
}
/* ---------- rejoindre : côté nouvel appareil ---------- */
async function joinPair(text){
  const p=parsePair(text);if(!p){setErr('Code d\'appairage illisible.');return;}
  if(!S)S=load()||{};S.url=p.url.replace(/\/$/,'');store();
  const ec=await ecdh();
  const bPub=await pubRaw(ec);
  const j=await api('/pair/join',{pairId:p.pairId,bPub});
  const aPub=j.aPub||p.aPub;
  if(aPub!==p.aPub)throw new Error('Clé de l\'autre appareil différente du QR : appairage annulé.');
  const bits=await shared(ec.privateKey,aPub);
  WS.confirm=await confirmCode(bits,aPub,bPub);WS.pairId=p.pairId;WS.shared=bits;WS.joinSecret=j.joinSecret;
  WS.view='pairConfirm';
  dialog('<h2>Confirmer l\'appairage</h2><p>Le même code doit s\'afficher sur l\'autre appareil :</p><div class="cw-code" id="syConfirm">'+WS.confirm+'</div>'+
    '<p class="cw-small">Valide-le là-bas (« C\'est le même code »), puis clique sur Continuer ici.</p>'+errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-x>Annuler</button><button type="button" class="btn primary" data-act="pair-finish">Continuer</button></div>');
}
async function finishJoin(){
  let t;
  try{t=await api('/pair/ticket',{pairId:WS.pairId,joinSecret:WS.joinSecret});}
  catch(e){if(e.code==='pair_wait')throw new Error('Pas encore confirmé sur l\'autre appareil : valide le code là-bas, puis Continuer.');throw e;}
  let mk;try{mk=await unwrapKey(t.wrap, await pairKey(WS.shared));}catch(e){throw new Error('Clé reçue illisible : recommence l\'appairage.');}
  const en=await api('/auth/enroll/begin',{challengeId:t.challengeId,enroll:t.enroll});
  const cred=await pkCreate(en.options);
  const fin=await api('/auth/enroll/finish',Object.assign({challengeId:en.challengeId},attPayload(cred)));
  await setMaster(mk);
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,cursor:0,base:{}});
  store();
  const prf=prfBytes(cred);
  if(prf){M.prf=true;await api('/sync/wrap',{kind:'prf',lookup:attPayload(cred).credentialId,blob:await wrapKey(mk,prf)});}
  ui('ok');show('home');watch();syncNow('open');
}

/* ---------- synchro des notes, des modèles et des pièces jointes ---------- */
function localDeleted(){try{return (JSON.parse(localStorage.getItem('noxe-notes')||'{}').deleted)||{};}catch(e){return{};}}
const isSeed=n=>!!(window.notesApi&&notesApi.isSeed&&notesApi.isSeed(n));
function tplPayload(){if(typeof TPL==='undefined'||!TPL.payload)return null;const t=TPL.payload();return t&&(Object.keys(t.items||{}).length||Object.keys(t.deleted||{}).length)?t:null;}
/* v33 : réglages IA (fournisseur, modèle, clés, langue, confirmation) : un objet chiffré « settings-ai » (type meta) */
const AI_ID='settings-ai',AI_AAD='averse-sync|meta|'+AI_ID;
function aiPayload(){try{return window.AI&&AI.syncAll?AI.syncAll():null;}catch(e){return null;}}
async function aiIn(o){if(!o||!window.AI||!AI.syncAllReceive)return;try{await AI.ready;}catch(e){}AI.syncAllReceive(o);
  const cur=aiPayload();if(cur&&JSON.stringify(cur)===JSON.stringify(o))S.base._aih=fnv(JSON.stringify(cur));}
function fnv(s){let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193);}return(h>>>0).toString(36)+'.'+s.length;}

/* pièce jointe : iv(12) || AES-GCM( longueur(4) || méta JSON || octets du fichier ) — binaire, une seule passe */
async function sealAtt(id,meta,bytes){
  const mj=te.encode(JSON.stringify(meta)),pt=new Uint8Array(4+mj.length+bytes.length);
  new DataView(pt.buffer).setUint32(0,mj.length);pt.set(mj,4);pt.set(bytes,4+mj.length);
  const iv=rnd(12),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode('averse-sync|att|'+id)},M.key,pt));
  const out=new Uint8Array(12+ct.length);out.set(iv);out.set(ct,12);return out;
}
async function openAtt(id,buf){
  const pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.subarray(0,12),additionalData:te.encode('averse-sync|att|'+id)},M.key,buf.subarray(12)));
  const n=new DataView(pt.buffer).getUint32(0);
  return{meta:JSON.parse(td.decode(pt.subarray(4,4+n))),bytes:pt.subarray(4+n)};
}
function stdB64(u){let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);}
async function blobReq(method,id,q,body){
  const h={};if(S&&S.token)h.authorization='Bearer '+S.token;if(body)h['content-type']='application/octet-stream';
  const r=await fetch(urlOf()+'/sync/blob?id='+encodeURIComponent(id)+(q||''),{method,headers:h,body:body||undefined});
  if(method==='GET'){if(!r.ok){const e=new Error('Pièce jointe : erreur '+r.status);e.status=r.status;throw e;}return new Uint8Array(await r.arrayBuffer());}
  let j={};try{j=await r.json();}catch(e){}
  if(!r.ok){const e=new Error(j.message||('Erreur '+r.status));e.code=j.error;e.status=r.status;throw e;}
  return j;
}
/* applique les versions serveur renvoyées en conflit : fusion (conflict.js via notesApi.merge), puis nouvel envoi */
async function applyConflicts(list){
  const notes={},deleted={};let tpl=null;
  for(const c of list){
    S.base['_rev_'+c.id]=c.server.rev;
    if(c.kind==='tpl'){if(c.server.blob)try{tpl=await openJson(M.key,c.server.blob,'averse-sync|tpl|'+c.id);}catch(e){}S.base._tplh='';continue;}
    if(c.kind==='meta'&&c.id===AI_ID){S.base._aih='';if(c.server.blob)try{await aiIn(await openJson(M.key,c.server.blob,AI_AAD));}catch(e){}S.base._aih='';continue;}
    if(c.kind!=='note')continue;
    if(c.server.deleted){deleted[c.id]=c.server.updated;S.base['_del_'+c.id]=1;continue;}
    try{notes[c.id]=await openJson(M.key,c.server.blob,'averse-sync|note|'+c.id);}catch(e){}
  }
  if(window.notesApi&&(Object.keys(notes).length||Object.keys(deleted).length||tpl)){
    const d={notes,deleted};if(tpl)d.templates=tpl;
    notesApi.merge(d, S.base);
  }
  Object.keys(notes).forEach(id=>{const n=window.notesApi&&notesApi.get(id);S.base[id]=Math.min(notes[id].updated||0,n&&n.updated||0);});
}

const PUSH_N=20, PUSH_CHARS=1400000;
async function pushDirty(){
  const base=S.base||(S.base={});
  const all=window.notesApi&&notesApi.all?notesApi.all():{},del=localDeleted();
  const items=[];
  for(const n of Object.values(all)){
    if(isSeed(n)&&base['_rev_'+n.id]==null)continue;                        // exemple non modifié : reste local
    if(base[n.id]==null||(n.updated||0)>base[n.id])items.push({n,it:{id:n.id,kind:'note',updated:n.updated||Date.now(),blob:await sealJson(M.key,n,'averse-sync|note|'+n.id),baseRev:base['_rev_'+n.id]}});
  }
  for(const id of Object.keys(del)){
    if(base['_del_'+id]||all[id])continue;
    if(base['_rev_'+id]==null){base['_del_'+id]=1;continue;}               // jamais envoyée : rien à effacer là-bas
    items.push({del:id,it:{id,kind:'note',deleted:1,updated:del[id]||Date.now(),baseRev:base['_rev_'+id]}});
  }
  const tp=tplPayload();
  if(tp){const h=fnv(JSON.stringify(tp));if(base._tplh!==h)items.push({tplh:h,it:{id:'templates',kind:'tpl',updated:Date.now(),blob:await sealJson(M.key,tp,'averse-sync|tpl|templates'),baseRev:base['_rev_templates']}});}
  const ai=aiPayload();
  if(ai){const h=fnv(JSON.stringify(ai));if(base._aih!==h)items.push({aih:h,it:{id:AI_ID,kind:'meta',updated:Date.now(),blob:await sealJson(M.key,ai,AI_AAD),baseRev:base['_rev_'+AI_ID]}});}
  const ap=window.ATT&&ATT.payload&&ATT.payload();
  if(ap)for(const id of Object.keys(ap.deleted||{})){
    if(ap.items[id]||base['_attdel_'+id])continue;
    if(base['_rev_att-'+id]==null){base['_attdel_'+id]=1;continue;}
    items.push({attdel:id,it:{id:'att-'+id,kind:'att',deleted:1,updated:ap.deleted[id]||Date.now(),baseRev:base['_rev_att-'+id]}});
  }
  let sent=0,conf=[];
  /* envois groupés (taille de requête bornée) */
  for(let i=0;i<items.length;){
    const batch=[];let chars=0;
    while(i<items.length&&batch.length<PUSH_N&&(!batch.length||chars+(items[i].it.blob||'').length<=PUSH_CHARS)){chars+=(items[i].it.blob||'').length;batch.push(items[i++]);}
    const r=await api('/sync/push',{items:batch.map(x=>x.it)});
    const bad=(r.results||[]).filter(x=>x.error);
    if(bad.length)throw new Error('Envoi incomplet ('+bad.map(x=>x.id+' : '+x.error).join(', ')+').');
    (r.results||[]).forEach((res,k)=>{
      const x=batch[k];if(!x||res.status!=='ok')return;
      base['_rev_'+res.id]=res.rev;sent++;
      if(x.n)base[x.n.id]=x.n.updated||0;
      if(x.del)base['_del_'+x.del]=1;
      if(x.tplh)base._tplh=x.tplh;
      if(x.aih)base._aih=x.aih;
      if(x.attdel)base['_attdel_'+x.attdel]=1;
    });
    if(r.conflicts&&r.conflicts.length)conf=conf.concat(r.conflicts);
    M.used=r.usedBytes!=null?r.usedBytes:M.used;M.quota=r.quotaBytes||M.quota;
    store();
  }
  /* pièces jointes : une requête binaire chacune */
  if(ap&&ATT.haveIds){
    const have=await ATT.haveIds();
    for(const x of Object.values(ap.items||{})){
      const aid='att-'+x.id;
      if(!have.has(x.id)||(base['_att_'+x.id]||0)>=(x.updated||1))continue;
      const b=await ATT.blob(x.id);if(!b)continue;
      const body=await sealAtt(x.id,x,new Uint8Array(await b.arrayBuffer()));
      const q='&updated='+(x.updated||Date.now())+(base['_rev_'+aid]!=null?'&baseRev='+base['_rev_'+aid]:'');
      const r=await blobReq('PUT',aid,q,body);
      if(r.result&&r.result.status==='ok'){base['_rev_'+aid]=r.result.rev;base['_att_'+x.id]=x.updated||1;sent++;}
      else if(r.conflict){base['_rev_'+aid]=r.conflict.server.rev;}            // la plus récente des métadonnées gagnera au prochain tour
      M.used=r.usedBytes!=null?r.usedBytes:M.used;
      store();
    }
  }
  if(conf.length){await applyConflicts(conf);store();}
  return{sent,conflicts:conf.length};
}

async function pullSince(){
  const base=S.base||(S.base={}),first=!S.cursor;
  const notes={},deleted={};let tpl=null,gotNotes=0,more=true,pages=0,ai=null;
  const atts=[];
  while(more&&pages<50){
    const r=await api('/sync/pull',{since:S.cursor||0});pages++;
    for(const it of r.items||[]){
      if(base['_rev_'+it.id]===it.rev&&!(it.kind==='att'&&!it.deleted&&!(window.ATT&&ATT.get&&ATT.get(it.id.slice(4)))))continue;   // déjà connu (notre propre envoi)
      if(it.kind==='note'){
        if(it.deleted){deleted[it.id]=it.updated;delete notes[it.id];}
        else if(it.blob){try{notes[it.id]=await openJson(M.key,it.blob,'averse-sync|note|'+it.id);gotNotes++;}catch(e){continue;}}
      }else if(it.kind==='tpl'&&it.blob){try{tpl=await openJson(M.key,it.blob,'averse-sync|tpl|'+it.id);}catch(e){continue;}}
      else if(it.kind==='meta'&&it.id===AI_ID&&it.blob){try{ai=await openJson(M.key,it.blob,AI_AAD);}catch(e){continue;}}
      else if(it.kind==='att')atts.push(it);
      base['_rev_'+it.id]=it.rev;
    }
    S.cursor=r.next!=null?r.next:S.cursor;more=!!r.more;
    M.used=r.usedBytes!=null?r.usedBytes:M.used;M.quota=r.quotaBytes||M.quota;
  }
  /* premier passage d'un nouvel appareil sur un compte qui a déjà des notes : on retire ses exemples non modifiés */
  if(first&&gotNotes&&window.notesApi&&notesApi.dropSeeds)notesApi.dropSeeds();
  if(window.notesApi&&(Object.keys(notes).length||Object.keys(deleted).length||tpl)){
    const d={notes,deleted};if(tpl)d.templates=tpl;
    const res=notesApi.merge(d, base);
    if(res&&res.c)toast(res.c+' conflit(s) : les deux versions sont gardées (tag « conflit »)');
  }
  Object.keys(notes).forEach(id=>{base[id]=notes[id].updated||0;});
  Object.keys(deleted).forEach(id=>{base['_del_'+id]=1;});
  if(tpl)base._tplh=fnv(JSON.stringify(tplPayload()||{}));
  if(ai)await aiIn(ai);
  store();
  /* pièces jointes : la liste vient du pull, le contenu par GET /sync/blob, écrit dans le stockage local (IndexedDB) */
  if(window.ATT&&atts.length){
    const have=ATT.haveIds?await ATT.haveIds():new Set();
    for(const it of atts){
      const id=it.id.slice(4);
      if(it.deleted){ATT.merge({deleted:{[id]:it.updated||Date.now()}});base['_attdel_'+id]=1;continue;}
      try{
        const ldel=(ATT.payload()||{deleted:{}}).deleted[id];
        if(have.has(id)&&ATT.get(id)){base['_att_'+id]=Math.max(base['_att_'+id]||0,it.updated||0);continue;}
        const o=await openAtt(id,await blobReq('GET',it.id));
        if(!o.meta||o.meta.id!==id)continue;
        if(ldel&&ldel>=(o.meta.updated||0))continue;                           // supprimée ici depuis
        const v=ATT.validate({items:{[id]:o.meta},deleted:{},blobs:{[id]:stdB64(o.bytes)}});
        if(v&&v.items[id]){await ATT.importAll(v);base['_att_'+id]=o.meta.updated||1;}
      }catch(e){if(e.status!==404)M.attErr=(M.attErr||0)+1;}
    }
    store();
  }
  return{notes:Object.keys(notes).length,deleted:Object.keys(deleted).length,atts:atts.length};
}

async function syncNow(why){
  if(!S||!S.token||!M.key)return;
  if(M.busy){M.again=true;return M.run;}
  if(navigator.onLine===false){ui('offline');return;}   // v33 : on attend l'événement « online »
  M.busy=true;ui('busy');
  M.run=(async()=>{
    try{
      if(window.AI&&AI.ready)try{await AI.ready;}catch(e){}   // v33 : clés IA déchiffrées avant de comparer / envoyer
      await pullSince();
      const p=await pushDirty();
      if(p.conflicts)await pushDirty();          // version fusionnée renvoyée
      if(p.sent)await pullSince();
      M.at=Date.now();ui('ok');
    }catch(e){
      if(e.status===401){S.token=null;store();ui('lock','Session expirée : reconnecte-toi');}
      else if(navigator.onLine===false||(e instanceof TypeError&&!e.status))ui('offline');   // réseau coupé : on réessaiera
      else ui('err',e.code==='quota'?e.message:(e.message||String(e)));
    }finally{
      M.busy=false;
      if(M.again){M.again=false;setTimeout(()=>syncNow('again'),0);}
    }
  })();
  return M.run;
}
/* quelque chose à envoyer ? (calcul local, aucune requête) — ouvrir une note ne déclenche donc rien */
function dirty(){
  const base=S&&S.base||{},all=window.notesApi&&notesApi.all?notesApi.all():{};
  for(const n of Object.values(all)){if(isSeed(n)&&base['_rev_'+n.id]==null)continue;if(base[n.id]==null||(n.updated||0)>base[n.id])return true;}
  const del=localDeleted();for(const id of Object.keys(del))if(!base['_del_'+id]&&!all[id]&&base['_rev_'+id]!=null)return true;
  const tp=tplPayload();if(tp&&base._tplh!==fnv(JSON.stringify(tp)))return true;
  const ai=aiPayload();if(ai&&base._aih!==fnv(JSON.stringify(ai)))return true;
  const ap=window.ATT&&ATT.payload&&ATT.payload();
  if(ap){for(const x of Object.values(ap.items||{}))if((base['_att_'+x.id]||0)<(x.updated||1))return true;
    for(const id of Object.keys(ap.deleted||{}))if(!ap.items[id]&&!base['_attdel_'+id]&&base['_rev_att-'+id]!=null)return true;}
  return false;
}
function later(){
  if(!S||!S.token||!M.key)return;
  if(!dirty())return;
  clearTimeout(M.t);
  M.t=setTimeout(()=>syncNow('edit'),PUSH_DELAY);
  if(M.state==='offline'||navigator.onLine===false)ui('offline');
  else if(M.state!=='err'&&M.state!=='busy')ui('wait');
}
function watch(){
  clearInterval(M.poll);
  if(!S||!M.key)return;
  M.poll=setInterval(()=>{if(!document.hidden)syncNow('poll');},POLL);
}
function openPanel(){
  saveUrl();
  if(S&&S.token&&M.key)show('home');
  else if(S&&S.token&&!M.key)show('recover');
  else show('intro');
}

/* ---------- migration depuis l'ancienne synchro GitHub (Gist) ---------- */
async function doMigrate(o){
  if(!window.cloudSync||!cloudSync.migrateRead)throw new Error('Ancienne synchro indisponible.');
  const v=id=>(($(id)||{}).value||'').trim();
  o=o||{token:v('sy-gtok'),gistId:v('sy-gid'),code:v('sy-gcode'),password:v('sy-gpw')};
  if(!(cloudSync.configured()&&(cloudSync.unlocked()||o.password))&&(!o.token||!o.code))throw new Error('Il faut le jeton GitHub et le code de secours de l\'ancienne synchro.');
  const out=$('syGistOut');if(out)out.textContent='Lecture du Gist…';
  const r=await cloudSync.migrateRead(o);
  const d=r.data||{};
  const n=Object.keys(d.notes||{}).length;
  if(n&&notesApi.dropSeeds)notesApi.dropSeeds();
  const m={notes:d.notes||{},deleted:d.deleted||{}};if(d.templates)m.templates=d.templates;if(d.secrets)m.secrets=d.secrets;
  const res=notesApi.merge(m,null);
  let files={down:0,err:0},na=0;
  if(d.att&&window.ATT){
    na=Object.keys(d.att.items||{}).length;
    ATT.merge({items:d.att.items||{},deleted:d.att.deleted||{}});          // la liste, sans l'adresse de l'ancien Gist
    if(out)out.textContent='Pièces jointes…';
    files=await ATT.importFromGist(r.ctx,d.att.gist&&d.att.gist.id);
  }
  if(cloudSync.configured()&&cloudSync.stopHere)await cloudSync.stopHere();   // une seule synchro active ; le Gist reste intact
  const msg=n+' note(s) et '+files.down+'/'+na+' pièce(s) jointe(s) importée(s)'+(res&&res.c?', '+res.c+' conflit(s) gardés en double':'')+'. Le Gist n\'a pas été modifié.';
  WS.migrated=msg;
  if(out)out.textContent=msg;
  toast(msg);
  if(S&&S.token&&M.key){await syncNow('migrate');if(out)out.textContent=msg+(M.state==='ok'?' Envoyé sur ton serveur.':' Envoi : '+(M.err||M.state));}
  return{notes:n,atts:files.down,attTotal:na,attErr:files.err,conflicts:res&&res.c||0};
}

async function init(){
  S=load();
  const h=location.hash.match(/^#syncpair=(.+)$/);
  if(h){history.replaceState(null,'',location.pathname+location.search);WS.pair=decodeURIComponent(h[1]);show('pairJoin');const inp=$('sy-pair');if(inp)inp.value=WS.pair;}
  const want=!h&&/[?&]sync=1(&|$)/.test(location.search);   // v32 : « Synchro » depuis l'accueil (notes.html?sync=1)
  if(want)history.replaceState(null,'',location.pathname+location.hash);
  if(!S||!S.token){if(!(window.cloudSync&&cloudSync.configured()))ui('off');if(want)openPanel();return;}
  try{const mk=await deviceUnwrap();if(mk)await setMaster(mk);}catch(e){}
  if(want)openPanel();
  if(!M.key){ui('lock');return;}
  ui('busy');watch();await syncNow('open');
}

{const b=$('cloudBtn');if(b){b.title='Synchro chiffrée entre tes appareils';b.addEventListener('click',e=>{e.preventDefault();openPanel();});}
  document.addEventListener('click',e=>{
    const j=e.target.closest('[data-sync-join]');if(j){e.preventDefault();show('pairJoin');}
    const r=e.target.closest('[data-sync-recover]');if(r){e.preventDefault();show('recover');}
    const f=e.target.closest('[data-act="pair-finish"]');if(f&&W&&W.contains(f)){e.preventDefault();finishJoin().catch(err=>setErr(err.message||String(err)));}
  });
  /* toute sauvegarde du carnet (frappe, création, suppression, import…) et tout ajout/retrait de pièce jointe */
  const prevLater=window.cloudLater;
  window.cloudLater=function(){if(typeof prevLater==='function')prevLater();later();};
  if(window.ATT&&ATT.on)ATT.on(k=>{if(k!=='merge'&&k!=='import'&&k!=='gist')later();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S&&M.key)syncNow('focus');});
  /* v33 : hors ligne, les changements restent en local (« envoi en attente ») et partent au retour du réseau */
  window.addEventListener('offline',()=>{if(S&&M.key)ui('offline');});
  window.addEventListener('online',()=>{if(S&&S.token&&M.key)syncNow('online');});
}

const ready0=init();
window.averseSync={
  open:openPanel,close,sync:syncNow,later,ready:()=>ready0,
  configured:()=>!!(S&&S.token),unlocked:()=>!!M.key,
  state:()=>M.state,status:()=>{const s=$('cloudState');return s?s.textContent:'';},
  setUrl:u=>{if(!S)S=load()||{};S=S||{};S.url=String(u||'').replace(/\/$/,'');store();},
  parsePair,pending:()=>M.state==='wait',migrate:doMigrate,lastSync:()=>M.at||0
};
if(TEST)window.averseSyncDebug={M,get S(){return S;},api,setMaster,exportMk,deviceUnwrap,show,close,view:()=>WS.view,sealAtt,openAtt,recoveryLookup,recoveryKey};
})();
