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
  /* v34 : mêmes identifiants (le choix déjà enregistré reste valable). Chaque style a sa propre palette et sa police.
     doux = casse normale + boutons teintés (Nuit chaude, Papier encre). Les coins ne sont plus dedans : voir averse-corners. */
  chaude:   {name:'Nuit chaude',   bg:[28,24,21],   soft:.84,faint:.58,light:false,base:'#f0e2cc',rain:1,  rainAlpha:.8, main:true,doux:true},
  encre:    {name:'Papier encre',  bg:[243,239,228],soft:.88,faint:.64,light:true, base:'#241c16',rain:.5, rainAlpha:.3, main:true,doux:true},
  classique:{name:'Classique',     bg:[6,6,10],     soft:.68,faint:.36,light:false,base:null,     rain:1,  rainAlpha:1,  main:true},
  neon:     {name:'Néon',          bg:[12,12,12],   soft:.86,faint:.55,light:false,base:'#ff4d1c',rain:1,  rainAlpha:1,  sat:true},
  terminal: {name:'Terminal',      bg:[0,0,0],      soft:.82,faint:.50,light:false,base:'#3dff7a',rain:1,  rainAlpha:1},
  orage:    {name:'Nuit d\'orage', bg:[22,26,32],   soft:.82,faint:.52,light:false,base:'#d5dbe4',rain:2.4,rainAlpha:1.1,storm:true}
};
/* Coins, indépendants du style. none = carrés, g1 = border-radius, g2 = squircle (continuité de courbure).
   Rien d'enregistré : Nuit chaude et Papier encre gardent le continu (comme avant), les autres restent carrés. */
const CKEY='averse-corners';
const CORNER_OK={none:1,g1:1,g2:1};
function cornersStored(){try{const v=localStorage.getItem(CKEY);return CORNER_OK[v]?v:null;}catch(e){return null;}}
function cornersFor(k){const s=cornersStored();if(s)return s;return LIST[k]&&LIST[k].doux?'g2':'none';}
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
function applyCorners(k){
  const m=cornersFor(k), r=document.documentElement;
  if(m==='none')delete r.dataset.corners;else r.dataset.corners=m;
  return m;
}
function setCorners(m){if(!CORNER_OK[m])return cornersFor(cur);try{localStorage.setItem(CKEY,m);}catch(e){}return applyCorners(cur);}
function clearCorners(){try{localStorage.removeItem(CKEY);}catch(e){}return applyCorners(cur);}
function apply(k){
  k=norm(k);if(!ok(k))k=DEF;cur=k;
  const r=document.documentElement;r.dataset.theme=k;
  if(LIST[k].doux)r.dataset.doux='1';else delete r.dataset.doux;   // casse normale + boutons teintés (css/doux.css)
  applyCorners(k);
  if(window.ACCENT)ACCENT.apply(ACCENT.get());      // l'accent dépend du fond
  if(window.rainTheme)try{rainTheme();}catch(e){}
  document.querySelectorAll('[data-theme-label]').forEach(e=>e.textContent='thème : '+LIST[k].name.toLowerCase());
  try{document.dispatchEvent(new CustomEvent('averse-theme',{detail:{theme:k}}));}catch(e){}
  return k;
}
function set(k){k=norm(k);if(!ok(k))return cur;try{if(k===DEF)localStorage.removeItem(KEY);else localStorage.setItem(KEY,k);}catch(e){}return apply(k);}
apply(get());
addEventListener('storage',e=>{if(e.key===KEY||e.key===CKEY)apply(get());});
addEventListener('DOMContentLoaded',()=>apply(cur));     // libellés du pied de page
/* [data-theme-btn] ouvre la fenêtre « Apparence » (thème + couleur) */
document.addEventListener('click',e=>{const a=e.target.closest('[data-theme-btn]');if(a&&window.ACCENT){e.preventDefault();ACCENT.picker();}});
return{KEY,CKEY,LIST,DEF,get,set,apply,norm,ok,cur:()=>cur,def:()=>LIST[cur],ids:()=>Object.keys(LIST),main:()=>Object.keys(LIST).filter(k=>LIST[k].main),
  corners:()=>cornersFor(cur),cornersStored,setCorners,clearCorners};
})();
window.THEME=THEME;
