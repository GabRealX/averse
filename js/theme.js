/* theme.js — v7 : THÈMES COMPLETS (fond, police, ambiance), combinables avec la couleur d'accent (accent.js).
   Principe : un seul attribut data-theme sur <html> ; css/base.css ne redéfinit que des VARIABLES par thème
   (--bg, --bg-rgb, --panel, opacités du texte, polices). Aucune règle CSS dupliquée.
   accent.js lit THEME.cur() pour adapter l'accent au fond (éclaircir sur fond noir, foncer sur papier)
   et garder le texte lisible (contraste WCAG AA ≥ 4,5:1 pour le texte principal ET secondaire).
   Mémorisé dans localStorage « averse-theme » (et dans la Sauvegarde, comme l'accent).
   Chargé dans <head> AVANT accent.js : pas de flash au chargement.
   v32 : défaut = « Nuit chaude » ; « Papier encre » remplace Papier ; l'ancien Défaut s'appelle « Classique ». */
const THEME=(function(){
const KEY='averse-theme';
/* bg : fond (RVB) · soft/faint : opacités du texte secondaire / discret · light : fond clair
   base : accent par défaut du thème si l'utilisateur n'en a pas choisi (null = violet d'AVERSE)
   rain : multiplicateur de densité · rainAlpha : opacité de la pluie · storm : éclairs */
const LIST={
  /* v32 : trois styles principaux (Réglages) — Nuit chaude par défaut, Papier encre, Classique (l'ancien Défaut, sombre et froid) */
  chaude:   {name:'Nuit chaude',   bg:[23,19,16],   soft:.80,faint:.56,light:false,base:'#f2d3a6',rain:1,  rainAlpha:.8, main:true,doux:true},
  encre:    {name:'Papier encre',  bg:[246,240,228],soft:.84,faint:.60,light:true, base:'#3b2a1f',rain:.5, rainAlpha:.3, main:true,doux:true},
  classique:{name:'Classique',     bg:[6,6,10],     soft:.68,faint:.36,light:false,base:null,     rain:1,  rainAlpha:1,  main:true},
  neon:     {name:'Néon',          bg:[2,1,8],      soft:.80,faint:.50,light:false,base:'#e879ff',rain:1,  rainAlpha:1,  sat:true},
  terminal: {name:'Terminal',      bg:[0,0,0],      soft:.74,faint:.44,light:false,base:'#4dff88',rain:1,  rainAlpha:1},
  orage:    {name:'Nuit d\'orage', bg:[4,6,12],     soft:.70,faint:.38,light:false,base:null,     rain:2.4,rainAlpha:1.1,storm:true}
};
const DEF='chaude';
/* v32 : anciens réglages -> nouveaux noms (migration faite une fois, au premier chargement) :
   « papier » devient « Papier encre » ; « defaut » (jamais stocké, mais présent dans de vieilles sauvegardes) = le défaut actuel */
const OLD={papier:'encre',defaut:DEF};
const ok=k=>Object.prototype.hasOwnProperty.call(LIST,k);
const norm=k=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(OLD,k)?OLD[k]:k;
function get(){try{const v=localStorage.getItem(KEY),n=norm(v);
  if(n!==v&&ok(n)){if(n===DEF)localStorage.removeItem(KEY);else localStorage.setItem(KEY,n);}   // migration propre
  return ok(n)?n:DEF;}catch(e){return DEF;}}
let cur=DEF;
function apply(k){
  k=norm(k);if(!ok(k))k=DEF;cur=k;
  const r=document.documentElement;r.dataset.theme=k;
  if(LIST[k].doux)r.dataset.doux='1';else delete r.dataset.doux;   // v32 : coins arrondis, casse normale (css/doux.css)
  if(window.ACCENT)ACCENT.apply(ACCENT.get());      // l'accent dépend du fond
  if(window.rainTheme)try{rainTheme();}catch(e){}
  document.querySelectorAll('[data-theme-label]').forEach(e=>e.textContent='thème : '+LIST[k].name.toLowerCase());
  try{document.dispatchEvent(new CustomEvent('averse-theme',{detail:{theme:k}}));}catch(e){}
  return k;
}
function set(k){k=norm(k);if(!ok(k))return cur;try{if(k===DEF)localStorage.removeItem(KEY);else localStorage.setItem(KEY,k);}catch(e){}return apply(k);}
apply(get());
addEventListener('storage',e=>{if(e.key===KEY)apply(get());});
addEventListener('DOMContentLoaded',()=>apply(cur));     // libellés du pied de page
/* [data-theme-btn] ouvre la fenêtre « Apparence » (thème + couleur) */
document.addEventListener('click',e=>{const a=e.target.closest('[data-theme-btn]');if(a&&window.ACCENT){e.preventDefault();ACCENT.picker();}});
return{KEY,LIST,DEF,get,set,apply,norm,ok,cur:()=>cur,def:()=>LIST[cur],ids:()=>Object.keys(LIST),main:()=>Object.keys(LIST).filter(k=>LIST[k].main)};
})();
window.THEME=THEME;
