/* asr-worker.js — transcription locale (Whisper) hors du fil principal.
   Rien ne se télécharge tant que la page n'envoie pas {type:'run'}.
   Même moteur que la recherche par le sens (ai-worker.js) :
   - Transformers.js vendorisé (js/vendor/transformers/)
   - WebAssembly ONNX vérifié SHA-384, cache « averse-ai-1 » (partagé)
   - modèle Hugging Face à révision figée, cache « transformers-cache »
   WebGPU si le navigateur le propose, sinon WebAssembly.
   Découpage : fenêtres de 30 s, recouvrement de 5 s (aligné sur NOXE.asr, HOP = 25).
   Messages : {type:'run', id, audio:Float32Array, language|null, model:'tiny'|'base'}
              {type:'progress', p, label} · {type:'lang', id, language, detected}
              {type:'part', id, index, total, offset, last, hop, text, chunks}
              {type:'done', id, device} · {type:'error', id, message}
              {type:'cancel'} abandonne le passage en cours (le morceau déjà lancé finit) */
import {pipeline,env} from './vendor/transformers/transformers.min.js';

const WASM_URL='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/ort-wasm-simd-threaded.jsep.wasm';
const WASM_SRI='sha384-u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02';
const CACHE='averse-ai-1';
const SR=16000,WIN=30*SR,OVER=5*SR,HOP=WIN-OVER;
/* code Whisper -> nom attendu par generate({language}) */
const LANG={en:'english',zh:'chinese',de:'german',es:'spanish',ru:'russian',ko:'korean',fr:'french',ja:'japanese',pt:'portuguese',tr:'turkish',pl:'polish',ca:'catalan',nl:'dutch',ar:'arabic',sv:'swedish',it:'italian',id:'indonesian',hi:'hindi',fi:'finnish',vi:'vietnamese',he:'hebrew',uk:'ukrainian',el:'greek',ms:'malay',cs:'czech',ro:'romanian',da:'danish',hu:'hungarian',ta:'tamil',no:'norwegian',th:'thai',ur:'urdu',hr:'croatian',bg:'bulgarian',lt:'lithuanian',la:'latin',mi:'maori',ml:'malayalam',cy:'welsh',sk:'slovak',te:'telugu',fa:'persian',lv:'latvian',bn:'bengali',sr:'serbian',az:'azerbaijani',sl:'slovenian',kn:'kannada',et:'estonian',mk:'macedonian',br:'breton',eu:'basque',is:'icelandic',hy:'armenian',ne:'nepali',mn:'mongolian',bs:'bosnian',kk:'kazakh',sq:'albanian',sw:'swahili',gl:'galician',mr:'marathi',pa:'punjabi',si:'sinhala',km:'khmer',sn:'shona',yo:'yoruba',so:'somali',af:'afrikaans',oc:'occitan',ka:'georgian',be:'belarusian',tg:'tajik',sd:'sindhi',gu:'gujarati',am:'amharic',yi:'yiddish',lo:'lao',uz:'uzbek',fo:'faroese',ht:'haitian creole',ps:'pashto',tk:'turkmen',nn:'nynorsk',mt:'maltese',sa:'sanskrit',lb:'luxembourgish',my:'myanmar',bo:'tibetan',tl:'tagalog',mg:'malagasy',as:'assamese',tt:'tatar',haw:'hawaiian',ln:'lingala',ha:'hausa',ba:'bashkir',jw:'javanese',su:'sundanese'};
const MODELS={
  tiny:{id:'Xenova/whisper-tiny',rev:'5332fcc35e32a33b86612b9a57a89be7906102b1',bytes:44e6},
  base:{id:'Xenova/whisper-base',rev:'64da57285918e20ea79ea5c88eed7197933abaa8',bytes:80e6}
};

let pipe=null,pipeKey='',pipeDevice='',loading=null,active=0;
const files={};
function report(label){
  let l=0,t=0;for(const k in files){l+=files[k].loaded||0;t+=files[k].total||0;}
  postMessage({type:'progress',p:t?Math.min(1,l/t):0,loaded:l,total:t,label:label||''});
}
async function wasmBytes(){
  const c=await caches.open(CACHE);let res=await c.match(WASM_URL),fromCache=!!res;
  if(!res){
    res=await fetch(WASM_URL,{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!res.ok)throw new Error('moteur : téléchargement impossible ('+res.status+')');
  }
  const total=+res.headers.get('content-length')||21596019;files.wasm={loaded:fromCache?total:0,total};
  if(fromCache){report('moteur déjà sur cet appareil');}
  const rd=res.body.getReader(),parts=[];let n=0;
  for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;files.wasm.loaded=n;if(!fromCache)report('téléchargement du moteur');}
  const buf=new Uint8Array(n);let o=0;for(const p of parts){buf.set(p,o);o+=p.length;}
  const dg=new Uint8Array(await crypto.subtle.digest('SHA-384',buf));
  let b='';for(const x of dg)b+=String.fromCharCode(x);
  if('sha384-'+btoa(b)!==WASM_SRI)throw new Error('moteur : empreinte SHA-384 incorrecte, fichier refusé');
  if(!fromCache)await c.put(WASM_URL,new Response(buf,{headers:{'content-type':'application/wasm'}}));
  files.wasm.loaded=files.wasm.total=n;report('moteur prêt');
  return buf.buffer;
}
async function pickDevice(){
  try{
    if(navigator.gpu){const a=await navigator.gpu.requestAdapter();if(a)return 'webgpu';}
  }catch(e){}
  return 'wasm';
}
async function makePipe(spec,device){
  env.allowLocalModels=false;env.useBrowserCache=true;
  const w=env.backends.onnx.wasm;
  w.numThreads=1;w.proxy=false;
  w.wasmPaths={mjs:new URL('./vendor/transformers/ort-wasm-simd-threaded.jsep.mjs',import.meta.url).href};
  if(!w.wasmBinary)w.wasmBinary=await wasmBytes();
  return pipeline('automatic-speech-recognition',spec.id,{
    revision:spec.rev,dtype:'q8',device,
    progress_callback:e=>{
      if(e&&e.status==='progress'&&e.file){files[e.file]={loaded:e.loaded||0,total:e.total||0};report('téléchargement du modèle');}
      else if(e&&e.status==='done'&&e.file)report('modèle');
    }
  });
}
async function load(which){
  const key=MODELS[which]?which:'tiny';
  if(pipe&&pipeKey===key)return pipe;
  if(loading&&pipeKey===key)return loading;
  pipe=null;pipeKey=key;pipeDevice='';
  const spec=MODELS[key];
  files._model={loaded:0,total:spec.bytes};
  loading=(async()=>{
    let device=await pickDevice();
    try{pipe=await makePipe(spec,device);}
    catch(e){
      if(device!=='webgpu')throw e;
      device='wasm';
      postMessage({type:'progress',p:0,label:'WebGPU indisponible, passage au processeur'});
      pipe=await makePipe(spec,device);
    }
    pipeDevice=device;
    delete files._model;
    return pipe;
  })();
  try{return await loading;}catch(e){loading=null;pipe=null;pipeKey='';throw e;}
  finally{loading=null;}
}
/* Détection : un pas du décodeur après <|startoftranscript|>, le jeton de langue le plus probable.
   Si l'API interne ne répond pas, on revient au français (le public de l'appli). */
async function detectLanguage(p,audio){
  try{
    const slice=audio.length>WIN?audio.subarray(0,WIN):audio;
    const feats=await p.processor(slice);
    const cfg=p.model.generation_config||{};
    const map=cfg.lang_to_id;
    const Tensor=feats.input_features&&feats.input_features.constructor;
    if(!map||!Tensor||cfg.decoder_start_token_id==null)return null;
    const sot=cfg.decoder_start_token_id|0;
    let out=null;
    for(const [typ,data] of [['int64',new BigInt64Array([BigInt(sot)])],['int32',new Int32Array([sot])]]){
      try{out=await p.model({input_features:feats.input_features,decoder_input_ids:new Tensor(typ,data,[1,1])});if(out&&out.logits)break;}catch(e){out=null;}
    }
    const logits=out&&out.logits;
    if(!logits||!logits.data||!logits.dims)return null;
    const vocab=logits.dims[logits.dims.length-1]|0,row=logits.data;
    let best=-Infinity,bestId=-1;
    for(const id of Object.values(map)){const i=id|0,s=row[i];if(s>best){best=s;bestId=i;}}
    let code=null;
    for(const tok in map)if((map[tok]|0)===bestId){const m=/<\|([a-z]{2,3})\|>/.exec(tok);if(m)code=m[1];}
    return code&&LANG[code]||null;
  }catch(e){return null;}
}
function windows(n){
  if(n<=WIN)return [[0,n,true]];
  const out=[];
  for(let s=0;s<n;){const e=Math.min(n,s+WIN),last=e>=n;out.push([s,e,last]);if(last)break;s+=HOP;}
  return out;
}
async function run(m){
  const id=m.id;
  if(!m.audio||!m.audio.length)throw new Error('audio vide');
  const p=await load(m.model==='base'?'base':'tiny');
  if(active!==id)return;
  let language=m.language||null,detected=false;
  if(!language){
    postMessage({type:'progress',p:1,label:'détection de la langue…'});
    const found=await detectLanguage(p,m.audio);
    if(active!==id)return;
    detected=!!found;language=found||'french';
    postMessage({type:'lang',id,language,detected});
  }
  const spans=windows(m.audio.length);
  for(let i=0;i<spans.length;i++){
    if(active!==id)return;
    const [s,e,last]=spans[i];
    postMessage({type:'progress',p:i/spans.length,label:'lecture '+(i+1)+' / '+spans.length});
    const out=await p(m.audio.slice(s,e),{language,task:'transcribe',return_timestamps:true});
    if(active!==id)return;
    postMessage({type:'part',id,index:i,total:spans.length,offset:s/SR,last,hop:25,
      text:String(out&&out.text||'').trim(),chunks:out&&out.chunks||[]});
  }
  if(active===id)postMessage({type:'done',id,device:pipeDevice||'wasm',language});
}
let chain=Promise.resolve();
onmessage=e=>{
  const m=e.data||{};
  if(m.type==='cancel'){active=0;return;}
  if(m.type!=='run')return;
  active=m.id;
  const id=m.id;
  chain=chain.then(()=>active===id?run(m):null).catch(err=>{
    if(active===id)postMessage({type:'error',id,message:String(err&&err.message||err).slice(0,300)});
  });
};
