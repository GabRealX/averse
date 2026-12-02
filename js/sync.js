/* sync.js — v31 : synchro chiffrée de bout en bout via le petit serveur AVERSE (Cloudflare Worker).
   Le serveur ne voit que des blobs déjà chiffrés. Les notes restent d'abord locales (ça marche hors ligne).
   L'ancienne synchro Gist (cloud.js) reste disponible pour migrer, mais n'est plus l'écran principal. */
(function(){
const TEST=!!sessionStorage.getItem('averse-tests');
const CFG='averse-sync-cfg';
const IDB_NAME='averse-sync', IDB_STORE='kv';
const DEFAULT_URL=''; /* à renseigner (champ avancé) ; en local : http://127.0.0.1:8788 */
const PUSH_DELAY=2000, POLL=5*60*1000;
const te=new TextEncoder(), td=new TextDecoder();

let S=null; /* {url,token,accountId,exp,lastSync,base} */
let M={key:null,state:'off',busy:false,again:false,t:0,poll:0,used:0,quota:209715200,prf:false,err:''};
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
  const lab={off:'',busy:'Synchro…',ok:'Synchronisé',err:detail||'Synchro en erreur',wait:'En attente d\'envoi',lock:'Synchro verrouillée'};
  st.hidden=!state||state==='off';
  st.textContent=lab[state]||detail||'';
  st.title='Synchro AVERSE'+(S&&S.accountId?' — compte '+S.accountId.slice(0,8):'');
}

function close(){if(W){W.remove();W=null;}WS={};}
function dialog(html){
  close();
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
    field('url','Adresse du serveur (avancé)', urlOf()||'http://127.0.0.1:8788')+
    '<p class="cw-small">Laisse vide tant que le serveur n\'est pas déployé, ou mets l\'URL locale (<code>http://127.0.0.1:8788</code>) pour tester.</p>'+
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
    if(act==='gist'){close();if(window.cloudSync)cloudSync.open();else toast('Ancienne synchro indisponible');return;}
  }catch(err){setErr(err.message||String(err));}
}

async function doRegister(){
  const invite=(($('sy-invite')||{}).value||'').trim();
  if(!invite){setErr('Colle le code d\'invitation.');return;}
  saveUrl();
  const b=await api('/auth/register/begin',{invite});
  const cred=await pkCreate(b.options);
  const fin=await api('/auth/register/finish',Object.assign({challengeId:b.challengeId},attPayload(cred)));
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,lastSync:0,base:{}});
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
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,lastSync:S&&S.lastSync||0,base:S&&S.base||{}});
  store();
  const prf=prfBytes(cred);
  let mk=null;
  if(prf){
    const wraps=await api('/sync/wraps',{});
    const w=(wraps.wraps||[]).find(x=>x.kind==='prf');
    if(w){mk=await unwrapKey(w.blob,prf);M.prf=true;}
  }
  if(!mk)mk=await deviceUnwrap();
  if(!mk){show('recover');setErr('Clé absente de cet appareil. Utilise le code de secours ou un QR depuis un appareil déjà connecté.');return;}
  await setMaster(mk);
  ui('ok');show('home');watch();syncNow('open');
}

async function doLogout(){
  try{await api('/auth/logout',{ });}catch(e){}
  S=null;store();M.key=null;ui('off');close();toast('Déconnecté de la synchro');
}

function recoveryLookup(code){return sha256(te.encode(String(code).toUpperCase().replace(/[^A-Z0-9]/g,''))).then(b=>b64url(b));}
function formatRecovery(u){
  const s=b64url(u).replace(/[^A-Za-z0-9]/g,'').toUpperCase().slice(0,24);
  return 'AVERSE-R-'+s.slice(0,4)+'-'+s.slice(4,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20,24);
}

async function makeRecovery(silent){
  if(!M.key)throw new Error('Pas de clé chargée.');
  const raw=rnd(18);
  const code=formatRecovery(raw);
  const material=te.encode(code.replace(/[^A-Z0-9]/g,''));
  const mk=await exportMk();
  const lookup=await recoveryLookup(code);
  const blob=await wrapKey(mk, await sha256(material));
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
  const mk=await unwrapKey(rec.wrap, await sha256(te.encode(code.toUpperCase().replace(/[^A-Z0-9]/g,''))));
  await setMaster(mk);
  const en=await api('/auth/enroll/begin',{challengeId:rec.challengeId,enroll:rec.enroll});
  const cred=await pkCreate(en.options);
  const fin=await api('/auth/enroll/finish',Object.assign({challengeId:en.challengeId},attPayload(cred)));
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,lastSync:0,base:{}});
  store();
  const prf=prfBytes(cred);
  if(prf){M.prf=true;await api('/sync/wrap',{kind:'prf',lookup:attPayload(cred).credentialId,blob:await wrapKey(mk,prf)});}
  ui('ok');show('home');watch();syncNow('open');
}

async function ecdh(){return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);}
async function pubRaw(k){return b64url(new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey)));}
async function importPub(b64){return crypto.subtle.importKey('raw',toBuf(b64),{name:'ECDH',namedCurve:'P-256'},false,[]);}
async function shared(priv, pubB64){const pub=await importPub(pubB64);return new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:pub},priv,256));}
async function confirmCode(bits){const h=await sha256(bits);return b64url(h).replace(/[^A-Z0-9]/gi,'').toUpperCase().slice(0,5);}

async function startPair(){
  if(!M.key||!S)throw new Error('Connecte-toi d\'abord.');
  const p=await api('/pair/begin',{});
  WS.ec=await ecdh();
  WS.pairId=p.pairId;
  const aPub=await pubRaw(WS.ec);
  await api('/pair/publish',{pairId:p.pairId,aPub});
  WS.pairText='AVERSEPAIR:'+urlOf()+'|'+p.pairId+'|'+aPub;
  try{
    if(typeof qrcode!=='function')await new Promise((ok,ko)=>{const s=document.createElement('script');s.src='js/vendor/qrcode.js';s.onload=ok;s.onerror=ko;document.head.appendChild(s);});
    const q=qrcode(0,'M');q.addData(WS.pairText,'Byte');q.make();WS.qr=q.createDataURL(4,2);
  }catch(e){WS.qr='';}
  show('pairShow');
  WS.pairTimer=setInterval(async()=>{
    try{
      const st=await api('/pair/status',{pairId:WS.pairId});
      if(st.bPub&&!WS.confirm){
        const bits=await shared(WS.ec.privateKey, st.bPub);
        WS.shared=bits;WS.confirm=await confirmCode(bits);
        show('pairShow');
      }
    }catch(e){}
  },1000);
}
async function confirmPair(){
  if(!WS.shared||!WS.pairId)return;
  const mk=await exportMk();
  const blob=await wrapKey(mk, WS.shared);
  await api('/pair/publish',{pairId:WS.pairId,wrap:blob});
  clearInterval(WS.pairTimer);
  toast('Clé transmise. Termine sur l\'autre appareil.');
  show('home');
}
function parsePair(text){
  const s=String(text||'').trim();
  const m=s.match(/^AVERSEPAIR:([^|]+)\|([^|]+)\|([^|]+)$/);
  if(!m)return null;
  return{url:m[1],pairId:m[2],aPub:m[3]};
}
async function joinPair(text){
  const p=parsePair(text);if(!p){setErr('Code d\'appairage illisible.');return;}
  if(!S)S=load()||{};S.url=p.url.replace(/\/$/,'');store();
  const ec=await ecdh();
  const bPub=await pubRaw(ec);
  const j=await api('/pair/join',{pairId:p.pairId,bPub});
  const aPub=j.aPub||p.aPub;
  const bits=await shared(ec.privateKey,aPub);
  const code=await confirmCode(bits);
  WS.confirm=code;WS.pairId=p.pairId;WS.shared=bits;WS.enroll=j.enroll;
  dialog('<h2>Confirmer l\'appairage</h2><p>Le même code doit s\'afficher sur l\'autre appareil :</p><div class="cw-code">'+code+'</div>'+
    '<p class="cw-small">Quand c\'est confirmé de l\'autre côté, clique sur Continuer.</p>'+errbox()+
    '<div class="cw-b"><button type="button" class="btn ghost" data-act="intro">Annuler</button><button type="button" class="btn primary" data-act="pair-finish">Continuer</button></div>');
  W.querySelector('[data-act="pair-finish"]').addEventListener('click',async()=>{
    try{await finishJoin();}catch(e){setErr(e.message||String(e));}
  });
}
async function finishJoin(){
  const t=await api('/pair/ticket',{pairId:WS.pairId});
  const mk=await unwrapKey(t.wrap, WS.shared);
  await setMaster(mk);
  const en=await api('/auth/enroll/begin',{challengeId:t.challengeId,enroll:t.enroll});
  const cred=await pkCreate(en.options);
  const fin=await api('/auth/enroll/finish',Object.assign({challengeId:en.challengeId},attPayload(cred)));
  S=Object.assign(S||{},{url:urlOf(),token:fin.token,accountId:fin.accountId,exp:fin.exp,lastSync:0,base:{}});
  store();
  const prf=prfBytes(cred);
  if(prf){M.prf=true;await api('/sync/wrap',{kind:'prf',lookup:attPayload(cred).credentialId,blob:await wrapKey(mk,prf)});}
  ui('ok');show('home');watch();syncNow('open');
}

/* ---------- synchro des notes ---------- */
function localPayload(){
  if(!window.notesApi)return{notes:{},deleted:{}};
  const all=notesApi.all&&notesApi.all()||{};
  const notes={};Object.keys(all).forEach(k=>notes[k]=all[k]);
  const deleted=(JSON.parse(localStorage.getItem('noxe-notes')||'{}').deleted)||{};
  const o={notes,deleted};
  if(typeof TPL!=='undefined'){const t=TPL.payload&&TPL.payload();if(t&&(Object.keys(t.items||{}).length||Object.keys(t.deleted||{}).length))o.templates=t;}
  return o;
}

async function encryptItem(kind,id,obj){
  const blob=await sealJson(M.key,obj,'averse-sync|'+kind+'|'+id);
  return{id,kind,blob,updated:obj.updated||Date.now(),rev:(obj.rev||0)+1,deleted:0};
}

async function pushDirty(){
  const loc=localPayload();
  const base=S.base||{};
  const items=[];
  for(const n of Object.values(loc.notes)){
    if(base[n.id]==null||(n.updated||0)>base[n.id]){
      items.push(Object.assign(await encryptItem('note',n.id,n),{baseRev:base['_rev_'+n.id]}));
    }
  }
  for(const id of Object.keys(loc.deleted||{})){
    if(base['_del_'+id]==null){
      items.push({id,kind:'note',rev:(base['_rev_'+id]||0)+1,updated:loc.deleted[id]||Date.now(),deleted:1,baseRev:base['_rev_'+id]});
    }
  }
  if(window.ATT){
    /* haveIds() est async et renvoie un Set — pas un tableau */
    let ids=[];
    try{
      if(typeof ATT.haveIds==='function'){const have=await ATT.haveIds();ids=have&&typeof have[Symbol.iterator]==='function'?[...have]:[];}
      else if(ATT.payload){const p=ATT.payload();ids=Object.keys((p&&p.items)||{});}
    }catch(e){ids=[];}
    for(const id of ids){
      if(base['_att_'+id])continue;
      const blob=await ATT.getBlob(id);if(!blob)continue;
      const buf=new Uint8Array(await blob.arrayBuffer());
      const meta=ATT.get&&ATT.get(id)||{id};
      const sealed=await sealJson(M.key,{meta,data:b64url(buf)},'averse-sync|att|'+id);
      items.push({id:'att-'+id,kind:'att',rev:1,updated:Date.now(),blob:sealed,baseRev:base['_rev_att-'+id]});
    }
  }
  if(!items.length)return{pushed:0};
  const r=await api('/sync/push',{items});
  const bad=(r.results||[]).filter(x=>x.error);
  if(bad.length)throw new Error('Envoi incomplet ('+bad.map(x=>x.id+': '+x.error).join(', ')+').');
  if(r.conflicts&&r.conflicts.length&&window.notesApi){
    /* on fusionne via notesApi.merge : la version serveur est déchiffrée et passée comme « autre appareil » */
    const remoteNotes={}, remoteDel={};
    for(const c of r.conflicts){
      if(!c.server||!c.server.blob||c.server.deleted){if(c.server&&c.server.deleted)remoteDel[c.id]=c.server.updated;continue;}
      try{remoteNotes[c.id]=await openJson(M.key,c.server.blob,'averse-sync|note|'+c.id);}catch(e){}
    }
    if(Object.keys(remoteNotes).length||Object.keys(remoteDel).length){
      const res=notesApi.merge({notes:remoteNotes,deleted:remoteDel}, S.base||{});
      if(res&&res.c)toast(res.c+' conflit(s) : les deux versions sont gardées (tag « conflit »)');
    }
  }
  M.used=r.usedBytes||M.used;
  S.base=S.base||{};
  (r.results||[]).forEach(x=>{
    if(x.status!=='ok')return;
    const n=loc.notes[x.id];
    if(n)S.base[x.id]=n.updated||0;
    S.base['_rev_'+x.id]=x.rev;
    if(loc.deleted&&loc.deleted[x.id]!=null)S.base['_del_'+x.id]=1;
    if(x.id&&String(x.id).indexOf('att-')===0)S.base['_att_'+x.id.slice(4)]=1;
  });
  store();
  return r;
}

async function pullSince(){
  const r=await api('/sync/pull',{since:S.lastSync||0});
  const notes={}, deleted={};
  for(const it of r.items||[]){
    if(it.kind==='note'&&it.deleted){deleted[it.id]=it.updated;continue;}
    if(it.kind==='note'&&it.blob){
      try{notes[it.id]=await openJson(M.key,it.blob,'averse-sync|note|'+it.id);}catch(e){}
    }
    if(it.kind==='att'&&it.blob&&window.ATT){
      try{
        const o=await openJson(M.key,it.blob,'averse-sync|att|'+it.id.replace(/^att-/,''));
        const id=(o.meta&&o.meta.id)||it.id.replace(/^att-/,'');
        if(!ATT.get||!ATT.get(id)){
          const bytes=unb64url(o.data);
          const file=new File([bytes],(o.meta&&o.meta.name)||id,{type:(o.meta&&o.meta.type)||'application/octet-stream'});
          /* importAll / put if available */
          if(ATT.importAll){/* skip structured */}
        }
        if(S.base)S.base['_att_'+id]=1;
      }catch(e){}
    }
    if(S.base)S.base['_rev_'+it.id]=it.rev;
  }
  if(window.notesApi&&(Object.keys(notes).length||Object.keys(deleted).length)){
    const res=notesApi.merge({notes,deleted}, S.base||{});
    if(res&&res.c)toast(res.c+' conflit(s) : les deux versions sont gardées (tag « conflit »)');
  }
  S.lastSync=r.serverTime||Date.now();
  S.base=S.base||{};
  Object.keys(notes).forEach(id=>{S.base[id]=notes[id].updated||0;if(notes[id].rev)S.base['_rev_'+id]=notes[id].rev;});
  Object.keys(deleted).forEach(id=>{S.base['_del_'+id]=1;});
  store();
  M.used=r.usedBytes||M.used;M.quota=r.quotaBytes||M.quota;
  return r;
}

async function syncNow(why){
  if(!S||!S.token||!M.key)return;
  if(M.busy){M.again=true;return;}
  M.busy=true;ui('busy');
  try{
    await pullSince();
    await pushDirty();
    await pullSince();
    ui('ok');
  }catch(e){
    ui('err',e.message||String(e));
  }finally{
    M.busy=false;
    if(M.again){M.again=false;syncNow('again');}
  }
}
function later(){
  if(!S||!M.key)return;
  clearTimeout(M.t);
  M.t=setTimeout(()=>syncNow('edit'),PUSH_DELAY);
  ui(M.state==='err'?'err':'wait');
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
  /* lien « j'ai un QR » depuis l'intro */
}

async function init(){
  S=load();
  const h=location.hash.match(/^#syncpair=(.+)$/);
  if(h){history.replaceState(null,'',location.pathname+location.search);WS.pair=decodeURIComponent(h[1]);show('pairJoin');const inp=$('sy-pair');if(inp)inp.value=WS.pair;}
  if(!S||!S.token){if(!(window.cloudSync&&cloudSync.configured()))ui('off');return;}
  try{const mk=await deviceUnwrap();if(mk)await setMaster(mk);}catch(e){}
  if(!M.key){ui('lock');return;}
  ui('busy');watch();await syncNow('open');
}

{const b=$('cloudBtn');if(b){b.title='Synchro chiffrée entre tes appareils';b.addEventListener('click',e=>{e.preventDefault();openPanel();});}
  document.addEventListener('click',e=>{
    const j=e.target.closest('[data-sync-join]');if(j){e.preventDefault();show('pairJoin');}
    const r=e.target.closest('[data-sync-recover]');if(r){e.preventDefault();show('recover');}
  });
  document.addEventListener('input',e=>{if(S&&M.key&&(e.target.id==='bodyIn'||e.target.id==='titleIn'||e.target.id==='tagsIn'))later();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S&&M.key)syncNow('focus');});
}

const ready0=init();
window.averseSync={
  open:openPanel,close,sync:syncNow,later,ready:()=>ready0,
  configured:()=>!!(S&&S.token),unlocked:()=>!!M.key,
  state:()=>M.state,status:()=>{const s=$('cloudState');return s?s.textContent:'';},
  setUrl:u=>{if(!S)S=load()||{};S=S||{};S.url=String(u||'').replace(/\/$/,'');store();},
  parsePair,pending:()=>M.state==='wait'
};
if(TEST)window.averseSyncDebug={M,get S(){return S;},api,setMaster,exportMk,deviceUnwrap,show,close,view:()=>WS.view};
})();
