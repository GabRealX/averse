/* pwa.js — installer AVERSE comme une appli, et prévenir qu'une nouvelle version est prête.
   Le navigateur envoie « beforeinstallprompt » quand l'installation est possible :
   on garde l'événement et on affiche les boutons [data-install] (cachés sinon).
   v30 : si un nouveau service worker s'installe alors qu'un ancien contrôle déjà la page,
   on affiche un bandeau « Nouvelle version disponible · Recharger » au lieu de prendre
   la main tout de suite (pour ne pas couper une note en cours de frappe). */
(function(){
let ev=null;
const show=on=>document.querySelectorAll('[data-install]').forEach(b=>{b.hidden=!on;});
addEventListener('beforeinstallprompt',e=>{e.preventDefault();ev=e;show(true);});
addEventListener('appinstalled',()=>{ev=null;show(false);toast('AVERSE est installée');});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-install]');if(!b)return;
  e.preventDefault();
  if(!ev){toast('Installation proposée par le menu du navigateur');return;}
  const p=ev;ev=null;show(false);
  try{p.prompt();await p.userChoice;}catch(err){}   // un événement ne sert qu'une fois ; le navigateur en renverra un si besoin
});
window.averseInstall={ready:()=>!!ev};

/* ---------- nouvelle version (service worker) ---------- */
const FLAG='averse-sw-reloaded';
let reg=null,bar=null,pending=false,timer=0,gap=30*60*1000,reloadWait=2000,onReload=null;
try{if(sessionStorage.getItem(FLAG))sessionStorage.removeItem(FLAG);}catch(e){}

function flush(){
  try{if(typeof flushSave==='function')flushSave();}catch(e){}
  try{if(window.notesApi&&typeof notesApi.flush==='function')notesApi.flush();}catch(e){}
  try{if(window.notesFlush)notesFlush();}catch(e){}
}
function reloadOnce(){
  try{if(sessionStorage.getItem(FLAG)){pending=false;return;}sessionStorage.setItem(FLAG,'1');}catch(e){}
  pending=false;
  if(typeof onReload==='function'){onReload();return;}
  location.reload();
}
function hideBar(){if(bar){bar.remove();bar=null;}}
function showBar(){
  if(bar)return bar;
  bar=document.createElement('div');
  bar.id='swBar';bar.className='sw-bar';bar.setAttribute('role','status');
  bar.innerHTML='<span>Nouvelle version disponible</span> <button type="button" class="btn primary" data-sw-reload>Recharger</button>';
  document.body.appendChild(bar);
  bar.querySelector('[data-sw-reload]').addEventListener('click',accept);
  return bar;
}
async function accept(){
  flush();
  pending=true;
  const w=reg&&(reg.waiting||(reg.installing&&reg.installing.state==='installed'&&reg.installing));
  if(w){try{w.postMessage({type:'SKIP_WAITING'});}catch(e){}}
  if(reloadWait)setTimeout(()=>{if(pending)reloadOnce();},reloadWait);else if(pending)reloadOnce();
}
function onInstalled(sw){
  /* un contrôleur existe déjà : c'est une mise à jour, pas la 1re installation */
  if(navigator.serviceWorker.controller)showBar();
}
function watchWorker(sw){
  if(!sw)return;
  if(sw.state==='installed')onInstalled(sw);
  sw.addEventListener('statechange',()=>{if(sw.state==='installed')onInstalled(sw);});
}
function arm(r){
  if(!r)return;
  reg=r;
  if(r.waiting&&navigator.serviceWorker.controller)showBar();
  if(r.installing)watchWorker(r.installing);
  r.addEventListener('updatefound',()=>watchWorker(r.installing));
}
function check(){if(reg)return reg.update().catch(()=>{});}
function tick(){clearInterval(timer);if(gap>0)timer=setInterval(()=>{if(!document.hidden)check();},gap);}

if('serviceWorker' in navigator&&location.protocol!=='file:'){
  addEventListener('load',()=>{
    navigator.serviceWorker.register('sw.js').then(r=>{arm(r);check();tick();}).catch(()=>{});
  });
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(pending)reloadOnce();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
}

window.averseUpdate={
  show:showBar,hide:hideBar,check,accept,
  setTimes:ms=>{gap=+ms||0;tick();},
  flush,reloadOnce,
  armed:()=>!!bar,
  get registration(){return reg;},
  /* tests : simuler un SW déjà prêt à prendre la main */
  simulate(r){arm(r||{waiting:{},addEventListener(){},installing:null,update:()=>Promise.resolve()});showBar();},
  setReloadWait:ms=>{reloadWait=+ms||0;},
  set onReload(fn){onReload=fn;},get onReload(){return onReload;}
};
})();
