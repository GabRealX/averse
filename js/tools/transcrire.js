/* tools/transcrire.js — audio ou vidéo -> texte.
   Par défaut : Whisper dans le navigateur (js/asr-worker.js), français, WebGPU sinon WebAssembly.
   Le modèle n'est téléchargé qu'au premier passage, dans les mêmes caches que l'autre IA locale.
   Si une clé d'API sait transcrire (Groq, Mistral, OpenAI, Gemini), on peut l'utiliser à la place :
   l'audio ne part que lorsque tu cliques, et seulement chez ce fournisseur. */
(function(){
const {register}=NOXE;
const LANGS=[
  ['fr','Français','french'],
  ['en','Anglais','english'],
  ['es','Espagnol','spanish'],
  ['de','Allemand','german'],
  ['it','Italien','italian'],
  ['pt','Portugais','portuguese'],
  ['auto','Auto','']
];
const MODELS=[['tiny','Léger (~44 Mo)'],['base','Meilleur (~80 Mo)']];
const MEDIA=/\.(mp3|wav|wave|ogg|oga|opus|flac|m4a|aac|mp4|m4v|webm|mov|mkv)$/i;
const HOP=25;
const NAME={french:'français',english:'anglais',spanish:'espagnol',german:'allemand',italian:'italien',portuguese:'portugais'};

NOXE.isMediaFile=f=>!!f&&(/^(audio|video)\//.test(f.type||'')||MEDIA.test(f.name||''));

function pad(n,w){n=Math.max(0,n|0);return String(n).padStart(w||2,'0');}
/* temps SRT : 00:00:01,250 (la virgule est dans la norme) */
function srtTime(sec){
  sec=Math.max(0,+sec||0);
  let ms=Math.round((sec%1)*1000),s=Math.floor(sec);
  if(ms===1000){s+=1;ms=0;}
  return pad(s/3600)+':'+pad((s%3600)/60)+':'+pad(s%60)+','+pad(ms,3);
}
function clock(sec){
  sec=Math.max(0,+sec||0);
  const s=Math.floor(sec),h=Math.floor(s/3600);
  return (h?h+':':'')+pad((s%3600)/60)+':'+pad(s%60);
}
/* morceaux renvoyés par le worker (fenêtres de 30 s, on garde le milieu, pas le recouvrement) */
function merge(parts){
  const out=[];
  const list=(parts||[]).filter(Boolean).slice().sort((a,b)=>(a.offset||0)-(b.offset||0)||(a.index||0)-(b.index||0));
  for(const part of list){
    const start=+part.offset||0,hop=part.hop||HOP,end=part.last?Infinity:start+hop;
    let chunks=part.chunks;
    if(!chunks||!chunks.length){
      const t=String(part.text||'').trim();
      chunks=t?[{timestamp:[0,hop],text:t}]:[];
    }
    for(const c of chunks){
      const ts=c.timestamp||[0,0];
      const a0=ts[0]==null?0:+ts[0],b0=ts[1]==null?a0:+ts[1];
      const a=a0+start,b=Math.max(a,b0+start),mid=(a+b)/2;
      if(mid<start-1e-3||mid>=end)continue;
      const text=String(c.text||'').replace(/\s+/g,' ').trim();
      if(text)out.push({start:a,end:b,text});
    }
  }
  return out;
}
function normalize(segs,dur){
  return (segs||[]).map((s,i)=>{
    const start=Math.max(0,+s.start||0);
    let end=s.end==null?NaN:+s.end;
    if(!isFinite(end)||end<=start){
      const n=segs[i+1];
      end=n&&+n.start>start?+n.start:(dur&&dur>start?dur:start+0.4);
    }
    return {start,end,text:String(s.text||'').replace(/\s+/g,' ').trim()};
  }).filter(s=>s.text);
}
function toTxt(segs,stamps){
  if(stamps)return segs.map(s=>'['+clock(s.start)+'] '+s.text).join('\n');
  let out='',prev=0;
  segs.forEach(s=>{
    if(out&&s.start-prev>1.2)out+='\n\n';
    else if(out)out+=' ';
    out+=s.text;prev=s.end;
  });
  return out.trim();
}
function toSrt(segs){
  return segs.map((s,i)=>(i+1)+'\n'+srtTime(s.start)+' --> '+srtTime(Math.max(s.end,s.start+0.2))+'\n'+s.text+'\n').join('\n');
}
/* réponse d'un fournisseur (Whisper verbose_json, ou Gemini) -> mêmes morceaux */
function fromApi(j,dur){
  if(!j||typeof j!=='object')return [];
  if(j.candidates){
    const text=((j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[]).map(p=>p&&p.text||'').join('').trim();
    return text?normalize([{start:0,end:dur||0,text}],dur):[];
  }
  const segs=(Array.isArray(j.segments)?j.segments:[]).map(s=>({
    start:+s.start||0,end:s.end==null?null:+s.end,text:String(s.text||'')
  }));
  if(segs.some(s=>s.text.trim()))return normalize(segs,dur);
  const text=String(j.text||'').trim();
  return text?normalize([{start:0,end:dur||0,text}],dur):[];
}
function mixdown(buf){
  const n=buf.length,ch=buf.numberOfChannels,out=new Float32Array(n);
  for(let c=0;c<ch;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)out[i]+=d[i];}
  if(ch>1)for(let i=0;i<n;i++)out[i]/=ch;
  if(buf.sampleRate===16000)return out;
  const m=Math.max(1,Math.round(n*16000/buf.sampleRate)),res=new Float32Array(m);
  for(let i=0;i<m;i++){
    const x=i*buf.sampleRate/16000,i0=Math.floor(x),i1=Math.min(n-1,i0+1),f=x-i0;
    res[i]=out[i0]*(1-f)+out[i1]*f;
  }
  return res;
}
async function decodeElement(file){
  const url=URL.createObjectURL(file);
  const video=/^video\//.test(file.type||'')||/\.(mp4|m4v|mov|mkv)$/i.test(file.name||'');
  const el=document.createElement(video?'video':'audio');
  el.src=url;el.crossOrigin='anonymous';
  try{
    await new Promise((ok,ko)=>{
      const t=setTimeout(()=>ko(new Error('illisible')),12000);
      el.onloadedmetadata=()=>{clearTimeout(t);ok();};
      el.onerror=()=>{clearTimeout(t);ko(new Error('illisible'));};
    });
    if(!isFinite(el.duration)||el.duration<=0)throw new Error('durée inconnue');
    const ctx=new AudioContext({sampleRate:16000});
    const src=ctx.createMediaElementSource(el);
    const proc=ctx.createScriptProcessor(4096,1,1);
    const parts=[];
    proc.onaudioprocess=ev=>{parts.push(new Float32Array(ev.inputBuffer.getChannelData(0)));};
    src.connect(proc);proc.connect(ctx.destination);
    el.volume=0.001;
    await el.play();
    await new Promise(ok=>{el.onended=ok;});
    proc.disconnect();src.disconnect();
    try{await ctx.close();}catch(e){}
    let n=0;parts.forEach(p=>{n+=p.length;});
    const out=new Float32Array(n);let o=0;
    for(const p of parts){out.set(p,o);o+=p.length;}
    return out;
  }finally{URL.revokeObjectURL(url);}
}
async function decode(file){
  const ctx=new AudioContext({sampleRate:16000});
  try{
    const raw=await file.arrayBuffer();
    try{
      const audio=await ctx.decodeAudioData(raw.slice(0));
      return mixdown(audio);
    }catch(e){
      return decodeElement(file);
    }
  }finally{try{await ctx.close();}catch(e){}}
}
let workerFactory=null;
function makeWorker(){
  if(workerFactory)return workerFactory();
  try{if(sessionStorage.getItem('averse-tests')==='1')return null;}catch(e){}
  return new Worker(new URL('js/asr-worker.js',location.href),{type:'module'});
}

NOXE.asr={
  LANGS,MODELS,HOP,srtTime,clock,merge,normalize,toTxt,toSrt,fromApi,decode,isMedia:NOXE.isMediaFile,
  set workerFactory(f){workerFactory=f;},
  get workerFactory(){return workerFactory;}
};

register({
  key:'transcrire',cat:'fichiers',title:'Transcription',
  words:'transcription transcrire audio video voix parole micro microphone enregistrement whisper sous-titres sous titres srt cours conference dictee dicter speech stt mp3',
  desc:'Transforme un audio ou une vidéo (un cours, un mémo) en texte. Par défaut sur ton appareil. Tu peux aussi parler au micro.',
  run(p){
    let file=null,pcm=null,segs=[],parts=[],token=0,worker=null,wModel='',rec=null,recTimer=null,abort=null,alive=true;
    const langOf=()=>LANGS.find(l=>l[0]===$('tr_lang').value)||LANGS[0];
    const modelOf=()=>$('tr_model').value==='base'?'base':'tiny';
    const engine=()=>$('tr_eng').value||'local';
    const stamps=()=>$('tr_time').checked;
    const cloudName=()=>{const o=$('tr_eng').selectedOptions&&$('tr_eng').selectedOptions[0];return o?o.textContent:'ce service';};

    p.innerHTML=
      '<div class="dropzone" id="drop" tabindex="0" role="button">'+
        '<p>Glisse un audio ou une vidéo ici, ou <b>clique pour choisir</b></p>'+
        '<small>MP3 · WAV · M4A · OGG · WEBM · MP4 — le fichier reste ici, sauf si tu choisis un service avec ta clé</small></div>'+
      '<input type="file" id="tr_file" accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm,.mp4,.mov,.mkv" hidden>'+
      '<div class="btn-row tr-actions" style="margin-top:12px"><button type="button" class="btn ghost" id="tr_mic">Enregistrer au micro</button>'+
        (window.AI&&AI.settings?'<button type="button" class="btn ghost" id="tr_key">Clé d\'API…</button>':'')+'</div>'+
      '<audio id="tr_au" class="tr-prev" controls hidden></audio>'+
      '<video id="tr_vi" class="tr-prev" controls playsinline hidden></video>'+
      '<p class="info" id="tr_fileinfo" hidden></p>'+
      '<div class="row tr-form" style="margin-top:14px">'+
        '<div class="field"><label for="tr_eng">Où</label><select id="tr_eng"><option value="local">Sur cet appareil</option></select></div>'+
        '<div class="field"><label for="tr_model">Modèle local</label><select id="tr_model">'+
          MODELS.map(m=>'<option value="'+m[0]+'">'+esc(m[1])+'</option>').join('')+'</select></div>'+
        '<div class="field"><label for="tr_lang">Langue</label><select id="tr_lang">'+
          LANGS.map(l=>'<option value="'+l[0]+'"'+(l[0]==='fr'?' selected':'')+'>'+esc(l[1])+'</option>').join('')+'</select></div>'+
      '</div>'+
      '<label class="check" style="margin-top:12px"><input type="checkbox" id="tr_time"> Afficher les repères de temps</label>'+
      '<p class="info" id="tr_off"></p>'+
      '<p class="info" id="tr_warn" hidden></p>'+
      '<p class="info" id="tr_st" role="status" aria-live="polite">Choisis un fichier, ou parle au micro.</p>'+
      '<progress id="tr_pg" class="tr-meter" max="1" value="0"></progress>'+
      '<div class="field" style="margin-top:14px"><label for="tr_out">Texte</label>'+
        '<textarea id="tr_out" readonly data-result rows="10" spellcheck="true" placeholder="Le texte apparaîtra ici."></textarea></div>'+
      '<span id="tr_md" hidden></span>'+
      '<div class="btn-row tr-actions"><button type="button" class="btn primary" id="tr_go" data-main>Transcrire</button>'+
        '<button type="button" class="btn ghost" id="tr_cp">Copier</button>'+
        '<button type="button" class="btn ghost" id="tr_txt">Télécharger .txt</button>'+
        '<button type="button" class="btn ghost" id="tr_srt">Télécharger .srt</button>'+
        '<button type="button" class="btn ghost" id="tr_note">-> Carnet</button>'+
        '<button type="button" class="btn ghost" data-again>Autre fichier</button></div>';

    const st=$('tr_st'),pg=$('tr_pg'),out=$('tr_out');
    function paintEngines(){
      const sel=$('tr_eng');if(!sel)return;
      const cur=sel.value;
      const list=window.AI&&AI.sttChoices?AI.sttChoices():[];
      const opts=[['local','Sur cet appareil']].concat(list.map(c=>[c.id,c.name+' — envoie l\'audio']));
      sel.innerHTML=opts.map(([v,l])=>'<option value="'+esc(v)+'">'+esc(l)+'</option>').join('');
      const mem=(getLS('averse-in',{})||{}).transcrire;
      const want=opts.some(o=>o[0]===cur)?cur:(mem&&opts.some(o=>o[0]===mem.tr_eng)?mem.tr_eng:'local');
      sel.value=want;hintEngine();
    }
    function hintEngine(){
      const w=$('tr_warn');if(!w)return;
      const local=engine()==='local';
      $('tr_model').disabled=!local;
      w.hidden=local;
      if(!local)w.textContent='L\'enregistrement part chez '+cloudName()+'. Rien d\'autre n\'est envoyé. Clique « Envoyer » pour confirmer.';
      const go=$('tr_go');if(go&&!go.dataset.busy)go.textContent=local?'Transcrire':'Envoyer et transcrire';
    }
    async function offlineHint(){
      const el=$('tr_off');if(!el||!('caches' in window))return;
      try{
        const id=modelOf()==='base'?'Xenova/whisper-base':'Xenova/whisper-tiny';
        const c=await caches.open('transformers-cache');
        const keys=await c.keys();
        const ok=keys.some(r=>r.url.includes(id)&&/encoder_model_quantized\.onnx/.test(r.url));
        const mo=modelOf()==='base'?'80':'44';
        el.textContent=ok?'[ok] Modèle déjà sur cet appareil : tu peux t\'en servir hors ligne.'
          :'Premier usage : environ '+mo+' Mo à télécharger (plus environ 22 Mo de moteur, une seule fois, le même que la recherche par le sens). Ensuite, hors ligne.';
      }catch(e){el.textContent='';}
    }
    function showPreview(f){
      const video=/^video\//.test(f.type||'')||/\.(mp4|m4v|mov|mkv)$/i.test(f.name||'');
      const au=$('tr_au'),vi=$('tr_vi'),url=NOXE.urlOf(f);
      au.hidden=!video?false:true;vi.hidden=video?false:true;
      (video?vi:au).src=url;(video?au:vi).removeAttribute('src');
      const info=$('tr_fileinfo');info.hidden=false;
      info.textContent=(f.name||'enregistrement')+' · '+NOXE.bytes(f.size);
    }
    function render(){
      const list=normalize(segs,pcm?pcm.length/16000:0);
      const text=toTxt(list,stamps());
      out.value=text;
      const md=$('tr_md');if(md)md.dataset.noteMd=text;
      return text;
    }
    function needText(){if(out.value.trim())return true;toast('Pas encore de texte');return false;}
    function stem(){return file&&file.name?NOXE.stem(file):'transcription';}
    function stopRec(){
      if(recTimer){clearInterval(recTimer);recTimer=null;}
      if(rec){const r=rec;rec=null;try{if(r.state!=='inactive')r.stop();}catch(e){}
        try{r.stream&&r.stream.getTracks().forEach(t=>t.stop());}catch(e){}}
      const b=$('tr_mic');if(b)b.textContent='Enregistrer au micro';
    }
    function stopWorker(){if(worker){try{worker.postMessage({type:'cancel'});worker.terminate();}catch(e){}worker=null;wModel='';}}
    function cancel(){token++;if(abort){try{abort.abort();}catch(e){}abort=null;}stopWorker();}
    function ensureWorker(model){
      if(worker&&wModel===model)return worker;
      stopWorker();
      const w=makeWorker();
      if(!w)return null;
      wModel=model;worker=w;
      w.onmessage=onMsg;
      return w;
    }
    function onMsg(e){
      const m=e.data||{};
      if(!alive||m.id!=null&&m.id!==token)return;
      if(m.type==='progress'){if(m.label)st.textContent=m.label+(m.p?' — '+Math.round(m.p*100)+' %':'');if(m.p)pg.value=Math.min(0.7,0.08+m.p*0.62);return;}
      if(m.type==='lang'){st.textContent=m.detected?'Langue détectée : '+(NAME[m.language]||m.language):'Langue : '+(NAME[m.language]||'français');return;}
      if(m.type==='part'){
        parts[m.index]=m;
        segs=merge(parts.filter(Boolean));
        render();
        pg.value=0.7+0.3*((m.index+1)/Math.max(1,m.total));
        st.textContent='Lecture '+(m.index+1)+' / '+m.total+'…';
        return;
      }
      if(m.type==='done'){pg.value=1;finish(m.device);return;}
      if(m.type==='error'){fail(m.message);stopWorker();}
    }
    function finish(device){
      const go=$('tr_go');if(go){go.dataset.busy='';go.disabled=false;go.textContent=engine()==='local'?'Transcrire':'Envoyer et transcrire';}
      const sec=pcm?pcm.length/16000:0;
      const where=engine()==='local'?(device==='webgpu'?'carte graphique':'processeur'):cloudName();
      st.textContent=out.value.trim()
        ?'Terminé'+(sec?' — '+sec.toFixed(1).replace('.',',')+' s d\'audio':'')+' — '+where+'.'
        :'Aucun mot reconnu.';
      pg.value=1;offlineHint();
    }
    function fail(msg){
      const go=$('tr_go');if(go){go.dataset.busy='';go.disabled=false;hintEngine();}
      st.textContent='Erreur : '+msg;
    }
    async function run(){
      if(!file){toast('Choisis d\'abord un fichier, ou enregistre au micro');return;}
      const my=++token;
      if(abort){try{abort.abort();}catch(e){}abort=null;}
      parts=[];segs=[];out.value='';
      const go=$('tr_go');go.dataset.busy='1';go.disabled=false;go.textContent='Arrêter';
      st.textContent='Préparation du son…';pg.value=0.02;
      try{
        if(!pcm){
          st.textContent=/^video\//.test(file.type||'')?'Lecture du son…':'Préparation du son…';
          pcm=await decode(file);
          if(my!==token||!alive)return;
          if(!pcm||pcm.length<1600){fail('Enregistrement trop court.');return;}
          const info=$('tr_fileinfo');
          if(info)info.textContent=(file.name||'enregistrement')+' · '+NOXE.bytes(file.size)+' · '+(pcm.length/16000).toFixed(1).replace('.',',')+' s';
        }
        if(engine()==='local'){
          const w=ensureWorker(modelOf());
          if(!w){fail('Modèle non chargé ici (page de tests).');return;}
          st.textContent='Démarrage…';
          const copy=new Float32Array(pcm);
          const lang=langOf()[2]||null;
          w.postMessage({type:'run',id:my,audio:copy,language:lang,model:modelOf()},[copy.buffer]);
          return;
        }
        if(!window.AI||!AI.transcribeAudio){fail('Transcription en ligne indisponible.');return;}
        if(!navigator.onLine){fail('Hors ligne : ce service a besoin du réseau. Choisis « Sur cet appareil ».');return;}
        abort=new AbortController();
        st.textContent='Envoi vers '+cloudName()+'…';pg.value=0.35;
        const j=await AI.transcribeAudio(file,{provider:engine(),language:langOf()[0]==='auto'?'':langOf()[0],signal:abort.signal});
        if(my!==token||!alive)return;
        segs=fromApi(j,pcm.length/16000);
        render();finish();
      }catch(e){
        if(my!==token||!alive)return;
        if(e&&e.name==='AbortError'){st.textContent='Arrêté.';go.dataset.busy='';go.textContent=engine()==='local'?'Transcrire':'Envoyer et transcrire';return;}
        fail(e&&e.message||String(e));
      }
    }
    function take(f){
      if(!f||!NOXE.isMediaFile(f)){toast('Choisis un fichier audio ou vidéo');return;}
      cancel();file=f;pcm=null;segs=[];parts=[];out.value='';
      showPreview(f);
      if(engine()==='local')run();
      else{st.textContent='Prêt. Rien n\'est envoyé tant que tu n\'as pas cliqué.';pg.value=0;}
    }

    const drop=$('drop'),input=$('tr_file');
    drop.onclick=()=>input.click();
    drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click();}};
    input.onchange=()=>{if(input.files&&input.files[0])take(input.files[0]);};
    ['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();e.stopPropagation();drop.classList.add('hot');}));
    ['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();e.stopPropagation();drop.classList.remove('hot');}));
    drop.addEventListener('drop',e=>{const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)take(f);});
    NOXE.onFiles(fs=>{const f=[...fs].find(NOXE.isMediaFile);if(f)take(f);else toast('Choisis un fichier audio ou vidéo');});

    $('tr_mic').onclick=async()=>{
      if(rec){stopRec();return;}
      if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Micro indisponible dans ce navigateur');return;}
      let stream;
      try{stream=await navigator.mediaDevices.getUserMedia({audio:true});}
      catch(e){st.textContent='Micro refusé ou indisponible.';return;}
      if(!alive){stream.getTracks().forEach(t=>t.stop());return;}
      const mime=window.MediaRecorder&&MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':'';
      let mr;try{mr=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);}catch(e){stream.getTracks().forEach(t=>t.stop());st.textContent='Enregistrement impossible ici.';return;}
      rec=mr;const bits=[];
      mr.ondataavailable=ev=>{if(ev.data&&ev.data.size)bits.push(ev.data);};
      mr.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        if(recTimer){clearInterval(recTimer);recTimer=null;}
        const b=$('tr_mic');if(b)b.textContent='Enregistrer au micro';
        if(!alive||!bits.length)return;
        const type=mr.mimeType||'audio/webm';
        const ext=/mp4|aac/.test(type)?'m4a':'webm';
        const name='micro-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.'+ext;
        take(new File(bits,name,{type}));
      };
      mr.start();
      const t0=Date.now();
      const tick=()=>{$('tr_mic').textContent='Arrêter · '+clock((Date.now()-t0)/1000);};
      tick();recTimer=setInterval(tick,500);
      st.textContent='Enregistrement… clique Arrêter quand tu as fini.';
    };
    if($('tr_key'))$('tr_key').onclick=()=>{if(window.AI&&AI.settings)AI.settings();};
    $('tr_eng').onchange=()=>{hintEngine();if(file&&engine()==='local')run();else if(file){st.textContent='Prêt. Rien n\'est envoyé tant que tu n\'as pas cliqué.';}};
    $('tr_model').onchange=()=>{offlineHint();if(file&&engine()==='local'){stopWorker();run();}};
    $('tr_lang').onchange=()=>{if(file&&engine()==='local'&&pcm)run();};
    $('tr_time').onchange=render;
    $('tr_go').onclick=()=>{if($('tr_go').dataset.busy){cancel();st.textContent='Arrêté.';$('tr_go').dataset.busy='';hintEngine();return;}run();};
    $('tr_cp').onclick=()=>{if(needText())copy(out.value,'Texte copié');};
    $('tr_txt').onclick=()=>{if(needText())NOXE.download(new Blob([out.value+'\n'],{type:'text/plain;charset=utf-8'}),stem()+'.txt');};
    $('tr_srt').onclick=()=>{
      const list=normalize(segs.length?segs:(out.value.trim()?[{start:0,end:pcm?pcm.length/16000:1,text:out.value.trim()}]:[]),pcm?pcm.length/16000:0);
      if(!list.length){toast('Pas encore de texte');return;}
      NOXE.download(new Blob([toSrt(list)],{type:'application/x-subrip;charset=utf-8'}),stem()+'.srt');
    };
    $('tr_note').onclick=()=>{
      if(!needText())return;
      addToNotebook('Transcription — '+(file&&file.name||new Date().toLocaleDateString('fr-FR')),out.value,['transcription']);
      toast('Ajouté au carnet — Ctrl+J pour le voir');if(NOXE.notesChanged)NOXE.notesChanged();
    };
    NOXE.onClose(()=>{alive=false;cancel();stopRec();});
    paintEngines();
    if(window.AI&&AI.ready)AI.ready.then(()=>{if(alive&&NOXE.current()==='transcrire')paintEngines();});
    offlineHint();hintEngine();
    NOXE.asr.show=list=>{segs=normalize(list,pcm?pcm.length/16000:0);return render();};
  }
});
})();
