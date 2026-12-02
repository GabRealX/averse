/* notes-page.js — petits branchements de la page carnet (CSP stricte, aucun script en ligne).
   v9 : menu « ... » des actions secondaires (ordinateur).
   v14 : sur écran étroit, ce même menu accueille aussi Éditeur, Graphe, IA, Synchro
   (plus de défilement horizontal ni de flèches < >). Menu « ... » des actions de la note
   (Exporter, PDF, Partager, Modèle, Supprimer) sur téléphone. */
(function(){
  const bn=$('blankNew');if(bn)bn.addEventListener('click',()=>$('newBtn').click());
  const mb=$('moreBtn'),mm=$('moreMenu'),mp=$('morePrimary'),row=document.querySelector('.bar-right');
  const mq=window.matchMedia('(max-width:799px)');
  function primaries(){
    return [document.querySelector('.bar .seg'),$('aiBtn'),$('syncState'),$('cloudBtn'),$('cloudState'),document.querySelector('.bar [data-install]')].filter(Boolean);
  }
  function placeBar(){
    if(!mb||!mm||!row)return;
    const narrow=mq.matches;
    if(mp)mp.hidden=!narrow;
    const dest=narrow&&mp?mp:row;
    primaries().forEach(el=>{
      if(narrow&&mp)mp.appendChild(el);
      else row.insertBefore(el, document.getElementById('barMore')||null);
    });
  }
  function itemsOf(menu){return [...menu.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"]')].filter(b=>b.offsetParent!==null||mq.matches);}
  function bindMenu(btn,menu,root){
    if(!btn||!menu)return;
    const items=()=>[...menu.querySelectorAll('button')].filter(b=>!b.disabled&&getComputedStyle(b).display!=='none');
    const open=(on,focus)=>{menu.classList.toggle('open',on);btn.setAttribute('aria-expanded',on?'true':'false');
      if(on&&focus){const it=items();if(it[0])it[0].focus();}};
    btn.addEventListener('click',e=>{e.stopPropagation();open(!menu.classList.contains('open'),e.detail===0);});
    menu.addEventListener('click',e=>{if(e.target.closest('button'))open(false);});
    document.addEventListener('click',e=>{if(menu.classList.contains('open')&&!e.target.closest(root))open(false);});
    menu.addEventListener('keydown',e=>{const it=items(),i=it.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(it.length)it[(i+(e.key==='ArrowDown'?1:-1)+it.length)%it.length].focus();}
      else if(e.key==='Home'){e.preventDefault();if(it[0])it[0].focus();}
      else if(e.key==='End'){e.preventDefault();if(it.length)it[it.length-1].focus();}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('open')){e.stopPropagation();open(false);btn.focus();}},true);
    btn.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open(true,true);}});
    return {open,isOpen:()=>menu.classList.contains('open')};
  }
  const barMore=bindMenu(mb,mm,'#barMore');
  if(barMore)window.barMore=barMore;
  bindMenu($('edMoreBtn'),$('edMoreMenu'),'#edActs');
  /* v32 : menu ▾ à côté de « + Nouvelle note » : Photo -> note et les modèles (la liste déroulante #tplSel reste la source) */
  const nm=$('newMenu'),nt=$('newTpls'),ts=$('tplSel');
  function fillTpls(){
    if(!nt||!ts)return;
    nt.innerHTML=[...ts.querySelectorAll('option')].filter(o=>o.value).map(o=>
      '<button type="button" class="btn" role="menuitem" data-new-tpl="'+esc(o.value)+'">'+esc(o.textContent.replace(/^Modèle : /,''))+'</button>').join('');
  }
  const newMenu=bindMenu($('newMoreBtn'),nm,'.new-row');
  if($('newMoreBtn'))$('newMoreBtn').addEventListener('click',fillTpls,true);   // avant l'ouverture : la liste est à jour (mes modèles)
  if(nm)nm.addEventListener('click',e=>{const b=e.target.closest('[data-new-tpl]');if(!b||!ts)return;
    ts.value=b.dataset.newTpl;
    if(ts.value==='__manage'){ts.dispatchEvent(new Event('change'));return;}
    $('newBtn').click();});
  fillTpls();
  window.newMenu=newMenu;
  placeBar();
  if(mq.addEventListener)mq.addEventListener('change',placeBar);else mq.addListener(placeBar);
  addEventListener('resize',placeBar);

  function syncDot(){
    const st=$('cloudState');
    if(mb){
      const err=st&&st.dataset.state==='err';
      mb.classList.toggle('has-err',!!err);
      if(err)mb.setAttribute('title','Plus d\'actions — erreur de synchro');
    }
  }
  window.barScroll={update:()=>{placeBar();syncDot();}};
  syncDot();

  /* v16 : mode lecture — préférence globale (comme le thème) : on lit souvent plusieurs notes d'affilée */
  const READ_KEY='averse-read';
  function readOn(){return document.documentElement.dataset.read==='1';}
  function applyRead(on){
    if(on)document.documentElement.dataset.read='1';else delete document.documentElement.dataset.read;
    try{localStorage.setItem(READ_KEY,on?'1':'0');}catch(e){}
    document.querySelectorAll('[data-read-btn]').forEach(b=>{
      b.textContent=on?'Éditer':'Lecture';
      b.setAttribute('aria-pressed',on?'true':'false');
    });
    const ti=$('titleIn'),ta=$('tagsIn');
    if(ti){ti.readOnly=!!on;if(ta)ta.readOnly=!!on;}
  }
  function toggleRead(){
    const on=!readOn();
    if(on&&typeof setView==='function')try{/* rester dans l'éditeur */const ed=document.querySelector('.seg [data-v="editor"]');if(ed)ed.click();}catch(e){}
    applyRead(on);
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-read-btn]');if(!b)return;e.preventDefault();toggleRead();});
  applyRead((()=>{try{return localStorage.getItem(READ_KEY)==='1';}catch(e){return false;}})());
  window.READ={on:readOn,toggle:toggleRead,apply:applyRead};
})();

