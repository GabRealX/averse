/* fit.js — v33 : un petit menu ouvert ne doit jamais sortir de la partie visible de l'écran
   (iPhone : les barres de Safari mangent le haut et le bas). On réduit sa hauteur à la place
   réellement disponible ; il défile alors à l'intérieur. Aucune dépendance, CSP stricte. */
(function(){
const SEL='.more-menu.open,.ed-more-menu.open,.new-menu.open,details[open]>.att-pop,details[open]>.btn-pop,.send-menu,.ctx';
function box(){const v=window.visualViewport;return v?{top:v.offsetTop,bottom:v.offsetTop+v.height}:{top:0,bottom:innerHeight};}
function fit(el){
  el.style.maxHeight='';
  const r=el.getBoundingClientRect();if(!r.height)return;
  const b=box(),m=8;
  if(r.bottom>b.bottom-m)el.style.maxHeight=Math.max(120,Math.floor(b.bottom-m-r.top))+'px';
  else if(r.top<b.top+m)el.style.maxHeight=Math.max(120,Math.floor(r.bottom-b.top-m))+'px';
}
function all(){document.querySelectorAll(SEL).forEach(fit);}
let raf=0;const soon=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;all();});};
document.addEventListener('click',soon,true);
document.addEventListener('toggle',soon,true);
document.addEventListener('keydown',soon,true);
addEventListener('resize',soon);
if(window.visualViewport){visualViewport.addEventListener('resize',soon);visualViewport.addEventListener('scroll',soon);}
new MutationObserver(soon).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','open']});
window.fitMenus=all;
})();
