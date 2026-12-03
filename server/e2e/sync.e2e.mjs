/* E2E synchro v31 contre le Worker LOCAL (wrangler dev) avec l'authentificateur WebAuthn virtuel de Chromium.
   Scénarios : compte + code de secours ; ajout d'un appareil par QR (pièce jointe + notes d'exemple) ;
   PRF ; récupération par code de secours ; migration d'un faux Gist (GitHub simulé, lecture seule).
   v33 : réglages IA (clé + réglages) chiffrés de A vers B, jamais en clair (trafic + D1 locale) ; hors ligne -> envoi en attente -> reprise. */
import {chromium} from 'playwright-core';
/* Réglages (variables d'environnement) :
   APP    = adresse du site AVERSE servi en local (dossier racine du dépôt), ex. http://localhost:8781/
   API    = Worker local lancé par `npm run dev` (défaut http://127.0.0.1:8788)
   CHROME = chemin de Chrome/Chromium ; SECRET = INVITE_SECRET de .dev.vars ; OUT = dossier des captures
   Lancer : node e2e/sync.e2e.mjs  (il faut le paquet playwright-core, par ex. npm i -g playwright-core) */
import {mkdirSync} from 'node:fs';
const APP=(process.env.APP||'http://localhost:8781/').replace(/\/?$/,'/');
const API=process.env.API||'http://127.0.0.1:8788';
const OUT=process.env.OUT||'e2e-shots';
const CHROME=process.env.CHROME||'/usr/bin/google-chrome';
const SECRET=process.env.SECRET||'dev-invite-secret-local';
mkdirSync(OUT,{recursive:true});
const R={};
const TRAFFIC=[];   // v33 : tout ce qui part vers / revient du serveur de synchro (pour prouver que la clé IA n'y est jamais en clair)
const ok=(k,v,info)=>{R[k]=!!v;console.log((v?'OK   ':'FAIL ')+k+(info?'  '+(typeof info==='string'?info:JSON.stringify(info)):''));if(!v)throw new Error('échec : '+k+' '+JSON.stringify(info||''));};

async function invite(){
  const r=await fetch(API+'/admin/invites',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+SECRET},body:JSON.stringify({ttlDays:14})});
  const j=await r.json();if(!r.ok)throw new Error('invite '+r.status+' '+JSON.stringify(j));return j.code;
}
async function withAuth(context,page,prf){
  const cdp=await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const options={protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true};
  if(prf)options.hasPrf=true;
  const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options});
  return{cdp,authenticatorId};
}
const browser=await chromium.launch({executablePath:CHROME,args:['--no-sandbox','--disable-dev-shm-usage']});
async function device(name,prf){
  const ctx=await browser.newContext({viewport:{width:1100,height:800},locale:'fr-FR'});
  const page=await ctx.newPage();
  page.on('dialog',d=>d.dismiss().catch(()=>{}));
  page.on('pageerror',e=>console.log('['+name+'] pageerror',e.message));
  page.on('request',r=>{if(r.url().startsWith(API)){const b=r.postDataBuffer();TRAFFIC.push(r.url()+' '+(b?b.toString('latin1'):''));}});
  page.on('response',async r=>{if(r.url().startsWith(API)){try{TRAFFIC.push((await r.body()).toString('latin1'));}catch(e){}}});
  const a=await withAuth(ctx,page,prf);
  await page.goto(APP+'notes.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.averseSync&&window.notesApi&&window.ATT,{timeout:20000});
  await page.evaluate(url=>window.averseSync.setUrl(url),API);
  return{ctx,page,auth:a};
}
const titles=p=>p.evaluate(()=>Object.values(notesApi.all()).map(n=>n.title).sort());
const sync=p=>p.evaluate(async()=>{await averseSync.sync('e2e');return{state:averseSync.state(),status:averseSync.status()};});
async function serverItems(p){
  return p.evaluate(async()=>{const S=JSON.parse(localStorage.getItem('averse-sync-cfg')||'{}');
    const r=await fetch(S.url+'/sync/pull',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+S.token},body:JSON.stringify({since:0})});
    const j=await r.json();return{items:(j.items||[]).filter(i=>!i.deleted).map(i=>({id:i.id,kind:i.kind,size:i.size})),used:j.usedBytes,quota:j.quotaBytes};});
}
const h=await fetch(API+'/health').then(r=>r.json()).catch(e=>({ok:false,e:String(e)}));
ok('worker local joignable',h.ok,h);

/* ================= 1. appareil A : création du compte ================= */
const A=await device('A',false);
const seedsA=await titles(A.page);
ok('A démarre avec les 3 notes d\'exemple',seedsA.join()==='Bienvenue,Graphe,Liens',seedsA);
await A.page.click('#cloudBtn');await A.page.waitForSelector('.cw h2');await A.page.waitForTimeout(150);
await A.page.screenshot({path:OUT+'/synchro-intro.png'});
await A.page.click('[data-act="register"]');
await A.page.fill('#sy-invite',await invite());
await A.page.click('[data-act="do-register"]');
await A.page.waitForSelector('.cw-code',{timeout:20000});
const recovery=(await A.page.textContent('.cw-code')).trim();
ok('code de secours affiché',/^AVERSE-R-/.test(recovery));
await A.page.screenshot({path:OUT+'/synchro-code-secours.png'});
await A.page.click('[data-act="home"]');
await A.page.waitForFunction(()=>/\/ 50,0 Mo/.test((document.getElementById('syUsed')||{}).textContent||''),{timeout:8000});
const usedTxt=await A.page.textContent('#syUsed');
ok('espace affiché sur 50 Mo',/\/ 50,0 Mo$/.test(usedTxt),usedTxt);
await A.page.screenshot({path:OUT+'/synchro-espace-50mo.png'});
await A.page.evaluate(()=>averseSync.close());
let s=await sync(A.page);ok('synchro A',s.state==='ok',s);
let srv=await serverItems(A.page);
ok('exemples non modifiés de A : pas envoyés',srv.items.filter(i=>i.kind==='note').length===0,srv);
ok('quota renvoyé par le serveur = 50 Mo',srv.quota===52428800,srv.quota);

/* note + pièce jointe (image PNG) sur A */
const att=await A.page.evaluate(async()=>{
  const id=notesApi.create('Note appareil A','Contenu secret pour la synchro v31\n',['sync']);
  const c=document.createElement('canvas');c.width=64;c.height=48;const g=c.getContext('2d');g.fillStyle='#e8590c';g.fillRect(0,0,64,48);g.fillStyle='#fff';g.fillRect(8,8,20,20);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));
  const x=await ATT.add(id,new File([blob],'carre.png',{type:'image/png'}),{compress:false});
  notesApi.open(id);const b=document.getElementById('bodyIn');b.value+='![carre](att:'+x.id+')\n';b.dispatchEvent(new Event('input',{bubbles:true}));
  const bytes=new Uint8Array(await (await ATT.blob(x.id)).arrayBuffer());
  return{note:id,id:x.id,size:x.size,sum:bytes.reduce((a,v)=>(a*31+v)>>>0,7)};
});
await A.page.waitForTimeout(400);
s=await sync(A.page);ok('synchro A (note + pièce jointe)',s.state==='ok',s);
srv=await serverItems(A.page);
ok('serveur : 1 note + 1 pièce jointe chiffrée',srv.items.filter(i=>i.kind==='note').length===1&&srv.items.some(i=>i.id==='att-'+att.id&&i.size>att.size),srv);

/* ================= 2. appareil B : ajout par QR / code d'appairage (PRF activé sur cet authentificateur) ================= */
const B=await device('B',true);
ok('B (neuf) a ses propres notes d\'exemple',(await titles(B.page)).join()==='Bienvenue,Graphe,Liens');
await A.page.click('#cloudBtn');await A.page.waitForSelector('[data-act="pair"]');
await A.page.click('[data-act="pair"]');
await A.page.waitForSelector('.cw-code.small',{timeout:10000});
const pairText=(await A.page.textContent('.cw-code.small')).trim();
ok('A affiche le QR et le code d\'appairage',/^AVERSEPAIR:http/.test(pairText)&&await A.page.$('.cw-qr img')!=null,pairText.slice(0,40));
await A.page.screenshot({path:OUT+'/appairage-A-qr.png'});
await B.page.click('#cloudBtn');await B.page.click('[data-act="join"]');
await B.page.fill('#sy-pair',pairText);
await B.page.click('[data-act="do-join"]');
await B.page.waitForSelector('#syConfirm',{timeout:10000});
const codeB=(await B.page.textContent('#syConfirm')).trim();
await A.page.waitForSelector('[data-act="pair-confirm"]',{timeout:10000});
const codeA=await A.page.evaluate(()=>document.querySelector('.cw b.cw-code').textContent.trim());
ok('même code court des deux côtés',codeA===codeB&&/^\d{3} \d{3}$/.test(codeA),{codeA,codeB});
await A.page.screenshot({path:OUT+'/appairage-A-code.png'});
await B.page.screenshot({path:OUT+'/appairage-B-code.png'});
/* un 3e appareil qui aurait vu le QR ne peut plus rejoindre ni récupérer le ticket */
const intrus=await B.page.evaluate(async t=>{const p=averseSync.parsePair(t);
  const j=await fetch(p.url+'/pair/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId:p.pairId,bPub:'x'.repeat(87)})});
  const k=await fetch(p.url+'/pair/ticket',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairId:p.pairId})});
  return[j.status,k.status];},pairText);
ok('intrus refusé (join 409, ticket 403)',intrus[0]===409&&intrus[1]===403,intrus);
/* Continuer trop tôt : message clair */
await B.page.click('[data-act="pair-finish"]');
await B.page.waitForFunction(()=>/Pas encore confirmé/.test(document.getElementById('syErr').textContent),{timeout:8000});
ok('B : « pas encore confirmé » avant validation sur A',true);
await A.page.click('[data-act="pair-confirm"]');
await A.page.waitForFunction(()=>/Clé transmise/.test((document.querySelector('.cw h2')||{}).textContent||''),{timeout:8000});
await B.page.click('[data-act="pair-finish"]');
await B.page.waitForFunction(()=>averseSync.configured()&&averseSync.unlocked(),{timeout:20000});
await B.page.waitForFunction(()=>averseSync.state()==='ok',{timeout:20000});
s=await sync(B.page);ok('synchro B',s.state==='ok',s);
await A.page.waitForFunction(()=>!document.querySelector('.cw')||/Synchro$/.test((document.querySelector('.cw h2')||{}).textContent||''),{timeout:8000});
ok('A : fenêtre d\'appairage refermée après l\'ajout',true);
const tB=await titles(B.page);
ok('B a reçu la note de A et a retiré SES exemples non modifiés',tB.join()==='Note appareil A',tB);
const attB=await B.page.evaluate(async id=>{const m=ATT.get(id),b=await ATT.blob(id);if(!b)return{m,b:null};
  const u=new Uint8Array(await b.arrayBuffer());return{m,size:u.length,sum:u.reduce((a,v)=>(a*31+v)>>>0,7),type:b.type};},att.id);
ok('pièce jointe écrite localement sur B (même taille, mêmes octets)',attB.size===att.size&&attB.sum===att.sum&&attB.type==='image/png',attB);
await B.page.evaluate(id=>{averseSync.close();notesApi.open(id);},att.note);
await B.page.waitForFunction(()=>{const i=document.querySelector('img.att-img');return i&&i.complete&&i.naturalWidth===64;},{timeout:10000});
ok('B affiche l\'image de la pièce jointe dans la note',true);
await B.page.waitForTimeout(2600);
ok('ouvrir une note ne met pas la synchro « en attente d\'envoi »',await B.page.evaluate(()=>averseSync.state())==='ok',await B.page.evaluate(()=>averseSync.status()));
await B.page.screenshot({path:OUT+'/appairage-B-note-et-image.png'});

/* ================= v33 : réglages IA synchronisés (chiffrés avec la clé maître) ================= */
const AIKEY='gsk_E2E_'+Math.random().toString(36).slice(2)+'_cleSecreteTest';
await A.page.evaluate(async k=>{await AI.ready;AI.setPref('provider','mistral');AI.setPref('lang','en');AI.setPref('skipFree',true);await AI.setKey('mistral',k);},AIKEY);
s=await sync(A.page);ok('synchro A (réglages IA)',s.state==='ok',s);
srv=await serverItems(A.page);
ok('serveur : un élément « settings-ai » (type meta)',srv.items.some(i=>i.id==='settings-ai'&&i.kind==='meta'),srv.items.map(i=>i.id+':'+i.kind));
s=await sync(B.page);ok('synchro B (réglages IA)',s.state==='ok',s);
let bAI=await B.page.evaluate(()=>{const c=AI.cfg(),p=AI.syncPart();return{prov:c.provider,lang:c.lang,skip:c.skipFree,key:p&&p.keys&&p.keys.mistral};});
ok('B reçoit fournisseur, langue, case « ne plus demander » et la clé saisie sur A',bAI.prov==='mistral'&&bAI.lang==='en'&&bAI.skip===true&&bAI.key===AIKEY,Object.assign({},bAI,{key:bAI.key===AIKEY?'(identique)':'(différente : '+(bAI.key?'autre':'absente')+')'}));
await B.page.reload({waitUntil:'domcontentloaded'});await B.page.waitForFunction(()=>window.AI&&window.averseSync,{timeout:20000});
bAI=await B.page.evaluate(async()=>{await AI.ready;const p=AI.syncPart();return{key:p&&p.keys&&p.keys.mistral,has:AI.hasKey('mistral')};});
ok('B : clé gardée (chiffrée sur l\'appareil) après rechargement',bAI.key===AIKEY&&bAI.has===true);
ok('B : la clé est rangée chiffrée dans localStorage (pas en clair)',!(await B.page.evaluate(k=>JSON.stringify(localStorage).includes(k),AIKEY)));
await B.page.waitForFunction(()=>averseSync.unlocked&&averseSync.unlocked(),{timeout:20000}).catch(()=>{});
await B.page.evaluate(()=>AI.setPref('lang','fr'));await B.page.waitForTimeout(20);
s=await sync(B.page);ok('synchro B (langue changée sur B)',s.state==='ok',s);
s=await sync(A.page);
const aLang=await A.page.evaluate(()=>AI.cfg().lang);
ok('dernière modification gagne : la langue choisie sur B arrive sur A',aLang==='fr',aLang);
await A.page.evaluate(()=>AI.setKey('mistral',''));await sync(A.page);await sync(B.page);
ok('clé effacée sur A -> effacée sur B',await B.page.evaluate(()=>!AI.hasKey('mistral')));
ok('la clé IA n\'apparaît JAMAIS en clair dans le trafic avec le serveur',TRAFFIC.length>10&&!TRAFFIC.some(t=>t.includes(AIKEY)),TRAFFIC.length+' échanges lus');
{const fs=await import('node:fs'),path=await import('node:path');const dir=process.env.D1DIR||new URL('../.wrangler/state/v3/d1/miniflare-D1DatabaseObject',import.meta.url).pathname;   // D1 locale de `npm run dev`
 const files=fs.readdirSync(dir).filter(f=>/\.sqlite(-wal|-shm)?$/.test(f));let found=false;
 for(const f of files){const buf=fs.readFileSync(path.join(dir,f));if(buf.includes(AIKEY)||buf.includes(Buffer.from(AIKEY,'utf16le')))found=true;}
 ok('base du serveur (D1 locale) : aucune trace de la clé en clair',files.length>0&&!found,files.length+' fichier(s) lus');}
/* ================= v33 : hors ligne -> envoi en attente -> reprise ================= */
await A.ctx.setOffline(true);
await A.page.waitForFunction(()=>averseSync.state()==='offline',{timeout:5000}).catch(()=>{});
await A.page.evaluate(()=>notesApi.create('Note hors ligne A','écrite sans réseau',['sync']));
await A.page.waitForTimeout(2500);
{const st=await A.page.evaluate(()=>({s:averseSync.state(),t:(document.getElementById('cloudState')||{}).textContent}));
 ok('hors ligne : état propre « envoi en attente » (pas d\'erreur)',st.s==='offline'&&/envoi en attente/.test(st.t),st);}
await A.page.screenshot({path:OUT+'/hors-ligne-A.png'});
await A.ctx.setOffline(false);
await A.page.waitForFunction(()=>averseSync.state()==='ok',{timeout:15000}).catch(()=>{});
ok('retour du réseau : envoi automatique',await A.page.evaluate(()=>averseSync.state())==='ok',await A.page.evaluate(()=>averseSync.state()));
s=await sync(B.page);ok('la note écrite hors ligne arrive sur B',(await titles(B.page)).includes('Note hors ligne A'),await titles(B.page));
const prfB=await B.page.evaluate(()=>averseSyncDebug?averseSyncDebug.M.prf:null).catch(()=>null);
/* PRF : la passkey de B a-t-elle enveloppé la clé ? on le vérifie en effaçant la copie locale puis en se reconnectant */
const prfOk=await B.page.evaluate(async()=>{
  const S=JSON.parse(localStorage.getItem('averse-sync-cfg'));
  const r=await fetch(S.url+'/sync/wraps',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+S.token},body:'{}'});
  return((await r.json()).wraps||[]).filter(w=>w.kind==='prf').length;});
console.log('INFO wraps PRF sur le compte après ajout de B :',prfOk);
/* modification sur B -> reçue sur A (sens retour) + suppression */
await B.page.evaluate(()=>notesApi.create('Note appareil B','écrite sur B',['sync']));
await B.page.waitForFunction(()=>averseSync.state()==='wait',{timeout:3000});
await B.page.waitForFunction(()=>averseSync.state()==='ok',{timeout:10000});
srv=await serverItems(B.page);
ok('envoi automatique ~2 s après la modification (sans clic)',srv.items.filter(i=>i.kind==='note').length===3,srv.items.length);
s=await sync(A.page);
ok('A reçoit la note créée sur B',(await titles(A.page)).includes('Note appareil B'));
ok('A garde ses exemples (premier appareil, jamais envoyés)',(await titles(A.page)).filter(t=>/^(Bienvenue|Liens|Graphe)$/.test(t)).length===3);
srv=await serverItems(B.page);
ok('aucun exemple sur le serveur',srv.items.filter(i=>i.kind==='note').length===3,srv.items.length);

/* conflit : la même note modifiée sur A et sur B avant synchro -> les deux versions gardées (conflict.js) */
await A.page.evaluate(id=>{notesApi.open(id);const b=document.getElementById('bodyIn');b.value+='\nligne écrite sur A';b.dispatchEvent(new Event('input',{bubbles:true}));},att.note);
await B.page.evaluate(id=>{averseSync.close();notesApi.open(id);const b=document.getElementById('bodyIn');b.value+='\nligne écrite sur B';b.dispatchEvent(new Event('input',{bubbles:true}));},att.note);
await A.page.waitForTimeout(50);
await sync(A.page);await sync(B.page);await sync(A.page);
const cA=await A.page.evaluate(()=>Object.values(notesApi.all()).filter(n=>/Note appareil A/.test(n.title)).map(n=>({t:n.title,a:/sur A/.test(n.body),b:/sur B/.test(n.body),c:(n.tags||[]).includes('conflit')})));
const cB=await B.page.evaluate(()=>Object.values(notesApi.all()).filter(n=>/Note appareil A/.test(n.title)).map(n=>({t:n.title,a:/sur A/.test(n.body),b:/sur B/.test(n.body),c:(n.tags||[]).includes('conflit')})));
ok('conflit : les deux versions existent sur A et sur B (une copie taguée « conflit »)',cA.length===2&&cB.length===2&&cA.some(x=>x.c)&&cA.some(x=>x.a)&&cA.some(x=>x.b)&&cB.some(x=>x.a)&&cB.some(x=>x.b),{cA,cB});
await B.page.screenshot({path:OUT+'/synchro-conflit.png'});
/* suppression d'une pièce jointe sur A -> retirée sur B */
await A.page.evaluate(id=>ATT.remove(id),att.id);
await sync(A.page);await sync(B.page);
const gone=await B.page.evaluate(async id=>({meta:!!ATT.get(id),blob:!!(await ATT.blob(id))}),att.id);
ok('pièce jointe supprimée sur A : retirée de B (liste et fichier)',!gone.meta&&!gone.blob,gone);
srv=await serverItems(A.page);
ok('… et libérée sur le serveur',!srv.items.some(i=>i.kind==='att'),srv);

/* PRF : déconnexion de B, oubli de la copie locale de la clé, reconnexion par passkey */
let prfLogin='non testé';
if(prfOk>0){
  await B.page.evaluate(async()=>{averseSync.open();});
  await B.page.click('[data-act="logout"]');
  await B.page.evaluate(()=>new Promise((ok,ko)=>{const r=indexedDB.open('averse-sync',1);r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite');t.objectStore('kv').delete('device-wrap');t.oncomplete=()=>{r.result.close();ok();};};r.onerror=ko;}));
  await B.page.click('#cloudBtn');await B.page.click('[data-act="login"]');
  await B.page.waitForFunction(()=>averseSync.unlocked()||!!(document.getElementById('syErr')||{}).textContent,{timeout:15000});
  const st=await B.page.evaluate(()=>({u:averseSync.unlocked(),e:(document.getElementById('syErr')||{}).textContent}));
  ok('PRF : reconnexion sans copie locale de la clé, clé ouverte par la passkey',st.u,st);
  prfLogin='ok';
}
console.log('INFO PRF virtuel :',prfOk>0?'supporté (hasPrf)':'non supporté par cette version de Chromium',prfLogin);

/* ================= 3. appareil C : récupération par code de secours ================= */
const C=await device('C',false);
await C.page.click('#cloudBtn');await C.page.click('[data-act="recover"]');
await C.page.fill('#sy-rec',recovery);
await C.page.click('[data-act="do-recover"]');
await C.page.waitForFunction(()=>averseSync.configured()&&averseSync.unlocked(),{timeout:20000});
s=await sync(C.page);
const tC=await titles(C.page);
ok('C (code de secours) reçoit les notes (avec la copie de conflit), sans ses exemples',tC.filter(x=>/^Note appareil A/.test(x)).length===2&&tC.includes('Note appareil B')&&!tC.includes('Bienvenue'),tC);
ok('C n\'a pas la pièce jointe supprimée entre-temps',await C.page.evaluate(async id=>!(await ATT.blob(id))&&!ATT.get(id),att.id));
const bad=await C.page.evaluate(async()=>{const r=await fetch(JSON.parse(localStorage.getItem('averse-sync-cfg')).url+'/auth/recover/begin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lookup:'x'.repeat(43)})});return r.status;});
ok('code de secours inconnu refusé (401)',bad===401,bad);
await C.page.screenshot({path:OUT+'/synchro-deux-appareils.png'});

/* ================= 4. appareil D : migration depuis l'ancien Gist (GitHub simulé) ================= */
const D=await device('D',false);
const old=await D.page.evaluate(async()=>{
  const {vault,dk}=await VAULT.create({iter:VAULT.MIN_ITER});
  const code=await VAULT.addRecovery(vault,dk);
  const key=await VAULT.dkKey(dk.slice());
  const t=Date.now()-86400000;
  const attId='aold'+Math.random().toString(36).slice(2,10);
  const c=document.createElement('canvas');c.width=40;c.height=40;const g=c.getContext('2d');g.fillStyle='#1971c2';g.fillRect(0,0,40,40);
  const png=new Uint8Array(await (await new Promise(r=>c.toBlob(r,'image/png'))).arrayBuffer());
  const b64=u=>{let s='';u.forEach(x=>s+=String.fromCharCode(x));return btoa(s);};
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('averse-att|'+attId)},key,png));
  const attGist='a'.repeat(8)+'0123456789abcdef0123456789ab'.slice(0,24);
  const payload={notes:{
      g1:{id:'g1',title:'Vieille note Gist',body:'Écrite avec l\'ancienne synchro\n![bleu](att:'+attId+')',tags:['gist'],created:t,updated:t},
      g2:{id:'g2',title:'Recette du Gist',body:'Farine, œufs',tags:['cuisine'],created:t,updated:t+1000}},
    deleted:{g9:t},
    att:{items:{[attId]:{id:attId,note:'g1',name:'bleu.png',type:'image/png',size:png.length,created:t,updated:t}},deleted:{},gist:{id:attGist,t}}};
  vault.by='x';await VAULT.sealData(vault,key,payload);
  return{vault,code,attId,attGist,attFile:'AVATT1.'+b64(iv)+'.'+b64(ct),size:png.length};
});
const VID='f00dbabe0123456789abcdef01234567';
const writes=[],reads=[];
await D.ctx.route('https://api.github.com/**',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(req.method()!=='GET'){writes.push(req.method()+' '+u.pathname);return route.fulfill({status:403,body:'{}'});}
  reads.push(u.pathname);
  if(req.headers()['authorization']!=='Bearer ghp_fauxjeton')return route.fulfill({status:401,body:'{}'});
  const J=o=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(o)});
  if(u.pathname==='/gists')return J([{id:VID,updated_at:'2026-11-30T10:00:00Z',description:'AVERSE',files:{'averse-carnet.json':{}}},{id:'0'.repeat(32),files:{'autre.txt':{}}}]);
  if(u.pathname==='/gists/'+VID)return J({id:VID,files:{'averse-carnet.json':{content:JSON.stringify(old.vault)}},history:[{version:'v1'}]});
  if(u.pathname==='/gists/'+old.attGist)return J({id:old.attGist,files:{['a-'+old.attId+'.bin']:{content:old.attFile},'LISEZMOI.txt':{content:'x'}}});
  return route.fulfill({status:404,body:'{}'});
});
await D.page.click('#cloudBtn');await D.page.click('[data-act="register"]');
await D.page.fill('#sy-invite',await invite());await D.page.click('[data-act="do-register"]');
await D.page.waitForSelector('.cw-code',{timeout:20000});
await D.page.click('[data-act="home"]');
await D.page.click('[data-act="gist"]');
await D.page.waitForSelector('#sy-gtok');
await D.page.fill('#sy-gtok','ghp_fauxjeton');
await D.page.fill('#sy-gcode','AAAA-BBBB');   // d'abord un mauvais code
await D.page.click('[data-act="do-gist"]');
await D.page.waitForFunction(()=>/code de secours/.test(document.getElementById('syErr').textContent),{timeout:15000});
ok('migration : mauvais code de secours refusé clairement',true,await D.page.textContent('#syErr'));
await D.page.fill('#sy-gcode',old.code);
await D.page.screenshot({path:OUT+'/migration-gist-formulaire.png'});
await D.page.click('[data-act="do-gist"]');
await D.page.waitForFunction(()=>/Envoyé sur ton serveur|Envoi :/.test((document.getElementById('syGistOut')||{}).textContent||''),{timeout:30000});
const outTxt=await D.page.textContent('#syGistOut');
await D.page.screenshot({path:OUT+'/migration-gist-resume.png'});
ok('migration : résumé « 2 notes, 1/1 pièce jointe, envoyé »',/2 note\(s\) et 1\/1 pièce/.test(outTxt)&&/Envoyé sur ton serveur/.test(outTxt),outTxt);
const tD=await titles(D.page);
ok('migration : notes du Gist importées, exemples retirés',tD.join()==='Recette du Gist,Vieille note Gist',tD);
const attD=await D.page.evaluate(async id=>{const b=await ATT.blob(id);return b?b.size:0;},old.attId);
ok('migration : pièce jointe du 2e Gist écrite localement',attD===old.size,attD);
srv=await serverItems(D.page);
ok('migration : poussé sur le nouveau serveur (2 notes + 1 pièce jointe)',srv.items.filter(i=>i.kind==='note').length===2&&srv.items.some(i=>i.id==='att-'+old.attId),srv.items);
ok('migration : le Gist n\'a reçu AUCUNE écriture',writes.length===0,{writes,reads});
ok('migration : Gist trouvé automatiquement (liste des Gists lue)',reads.includes('/gists'),reads);
/* un autre appareil du compte D reçoit la note migrée et sa pièce jointe */
await D.page.evaluate(()=>averseSync.close());

await browser.close();
console.log('\nE2E OK — '+Object.keys(R).length+' vérifications');
