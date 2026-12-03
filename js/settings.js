/* settings.js — v32 : UNE seule fenêtre « Réglages », la même sur l'accueil et dans le carnet.
   Remplace les 7 petits liens du pied de page (sauvegarde, stockage, raccourcis, pluie, thème, IA, signaler)
   et les entrées « stockage / apparence / signaler » du menu ⋯ du carnet.
   - Style en 1 clic : Nuit chaude (défaut), Papier encre, Classique (THEME.main()) ; « Couleur et autres thèmes… » ouvre Apparence.
   - Les autres lignes réutilisent les déclencheurs existants ([data-storage-btn], [data-keys-help], [data-ai-settings],
     [data-feedback-btn], [data-accent-btn]) : leurs gestionnaires sont délégués sur document, rien n'est dupliqué.
   - Synchro : ouvre le panneau dans le carnet, ou va au carnet (notes.html?sync=1) depuis l'accueil.
   Ouvert par tout élément [data-settings-btn] et par SETTINGS.open(). CSP stricte : aucun script en ligne. */
const SETTINGS=(function(){
const onNotes=()=>!!document.getElementById('noteApp');
let ov=null,prev=null;
function row(attrs,label,hint){return'<button type="button" class="set-row" '+attrs+'><span>'+label+'</span>'+(hint?'<small>'+hint+'</small>':'')+'</button>';}
/* v33 : « Installer l'app » — masquée si AVERSE tourne déjà en appli */
const INSTALL_HELP={
  ios:'Sur iPhone / iPad, dans <b>Safari</b> : touche <b>Partager</b> (le carré avec une flèche), puis <b>Sur l\'écran d\'accueil</b>, puis <b>Ajouter</b>. AVERSE s\'ouvre alors comme une appli, et marche hors ligne.',
  menu:'Ton navigateur ne propose pas encore l\'installation ici. Chrome / Edge : menu <b>⋮</b> → <b>Installer AVERSE</b> (ou l\'icône à droite de l\'adresse). Android : menu <b>⋮</b> → <b>Installer l\'application</b>. Firefox sur ordinateur ne sait pas installer : le site marche quand même hors ligne après une première visite.'};
function installState(){return window.averseInstall&&averseInstall.state?averseInstall.state():'menu';}
function installRow(){
  const s=installState();if(s==='installed')return'';
  return'<div class="acc-l" data-install-l>Application</div>'+row('data-set-install','Installer l\'app',s==='prompt'?'icône, hors ligne':s==='ios'?'Partager → écran d\'accueil':'depuis le menu')+
    '<p class="set-help" data-install-help hidden></p>';
}
function refreshInstall(){
  if(!ov)return;const b=ov.querySelector('[data-set-install]'),h=ov.querySelector('[data-install-help]');
  const s=installState();
  if(s==='installed'){ov.querySelectorAll('[data-set-install],[data-install-help],[data-install-l]').forEach(x=>x.remove());return;}
  if(b){const sm=b.querySelector('small');if(sm)sm.textContent=s==='prompt'?'icône, hors ligne':s==='ios'?'Partager → écran d\'accueil':'depuis le menu';}
  if(h&&s==='prompt')h.hidden=true;
}
function rainLabel(){return'Pluie : '+(window.rainOn&&rainOn()?'activée':'coupée');}
function html(){
  const th=window.THEME?THEME.main().map(k=>'<button type="button" role="radio" class="set-th th-'+k+'" data-set-th="'+k+'" aria-checked="'+(THEME.cur()===k)+'"><b>Aa</b><span>'+esc(THEME.LIST[k].name)+'</span></button>').join(''):'';
  return'<div class="ctx-dlg set-dlg" role="dialog" aria-modal="true" aria-labelledby="setT">'+
    '<div class="set-head"><div class="ctx-dt" id="setT">Réglages</div><button type="button" class="set-x" data-x aria-label="Fermer les réglages">x</button></div>'+
    (th?'<div class="acc-l">Style</div><div class="set-ths" role="radiogroup" aria-label="Style">'+th+'</div>'+
      '<button type="button" class="set-link" data-accent-btn>Couleur et autres thèmes…</button>':'')+
    installRow()+
    '<div class="acc-l">Données</div>'+
    row('data-set-sync','Synchro entre appareils','chiffrée, avec passkey')+
    row('data-set-backup','Sauvegarde','un fichier avec tout')+
    row('data-storage-btn','Stockage','espace utilisé, caches')+
    '<div class="acc-l">Confort</div>'+
    (window.rainToggle?row('data-set-rain','<span data-rain-label>'+rainLabel()+'</span>',''):'')+
    row('data-keys-help','Raccourcis clavier','touche ?')+
    row('data-ai-settings','Assistant IA','désactivé tant qu\'il n\'est pas réglé')+
    row('data-feedback-btn','Signaler / suggérer','bug, idée')+
  '</div>';
}
function mark(){if(!ov||!window.THEME)return;ov.querySelectorAll('[data-set-th]').forEach(b=>b.setAttribute('aria-checked',b.dataset.setTh===THEME.cur()?'true':'false'));}
function close(){if(!ov)return;ov.remove();ov=null;removeEventListener('keydown',key,true);document.removeEventListener('averse-theme',mark);document.removeEventListener('averse-install',refreshInstall);if(prev&&prev.focus&&prev.isConnected)prev.focus({preventScroll:true});}
const key=e=>{if(e.key==='Escape'&&ov){e.preventDefault();e.stopImmediatePropagation();close();}};
function open(){
  if(ov)return ov;
  prev=document.activeElement;
  ov=document.createElement('div');ov.className='ctx-ov';ov.id='setDlg';ov.innerHTML=html();
  document.body.appendChild(ov);
  ov.addEventListener('click',e=>{
    if(e.target===ov||e.target.closest('[data-x]')){close();return;}
    const t=e.target.closest('[data-set-th]');if(t){if(window.THEME)THEME.set(t.dataset.setTh);mark();return;}
    if(e.target.closest('[data-set-rain]')){if(window.rainToggle)rainToggle();const l=ov.querySelector('[data-rain-label]');if(l)l.textContent=rainLabel();return;}
    if(e.target.closest('[data-set-install]')){const s=installState(),h=ov.querySelector('[data-install-help]');
      if(s==='prompt'){averseInstall.prompt().then(ok=>{if(ok)refreshInstall();});return;}
      if(h){h.innerHTML=INSTALL_HELP[s]||INSTALL_HELP.menu;h.hidden=!h.hidden;}return;}
    if(e.target.closest('[data-set-sync]')){close();if(window.averseSync&&onNotes())averseSync.open();else location.href='notes.html?sync=1';return;}
    if(e.target.closest('[data-set-backup]')){close();if(onNotes())location.href='index.html#/sauvegarde';else location.hash='#/sauvegarde';return;}
    /* les autres lignes : leur gestionnaire (délégué sur document) ouvre sa fenêtre ; on ferme celle-ci */
    if(e.target.closest('[data-storage-btn],[data-keys-help],[data-ai-settings],[data-feedback-btn],[data-accent-btn]'))close();
  });
  addEventListener('keydown',key,true);
  document.addEventListener('averse-theme',mark);
  document.addEventListener('averse-install',refreshInstall);
  const f=ov.querySelector('[aria-checked="true"]')||ov.querySelector('button');if(f)f.focus({preventScroll:true});
  return ov;
}
document.addEventListener('click',e=>{const a=e.target.closest('[data-settings-btn]');if(a){e.preventDefault();open();}});
return{open,close,isOpen:()=>!!ov};
})();
window.SETTINGS=SETTINGS;
