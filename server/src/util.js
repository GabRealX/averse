/* Petites fonctions communes du Worker. Aucun secret n'est journalisé. */
export const te = new TextEncoder();
export const td = new TextDecoder();

export function b64url(u){
  const b=u instanceof Uint8Array?u:new Uint8Array(u);
  let s='';for(const x of b)s+=String.fromCharCode(x);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function unb64url(s){
  s=String(s||'').replace(/-/g,'+').replace(/_/g,'/');
  while(s.length%4)s+='=';
  const bin=atob(s),u=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
  return u;
}
export function utf8(s){return te.encode(String(s));}
export function rnd(n){const u=new Uint8Array(n);crypto.getRandomValues(u);return u;}
export function hex(u){return[...u].map(x=>x.toString(16).padStart(2,'0')).join('');}

export async function sha256(data){
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data instanceof Uint8Array?data:utf8(data)));
}
export async function hmac(secret, msg){
  const key=await crypto.subtle.importKey('raw', typeof secret==='string'?utf8(secret):secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, typeof msg==='string'?utf8(msg):msg));
}
export function timingEq(a,b){
  const x=a instanceof Uint8Array?a:utf8(a), y=b instanceof Uint8Array?b:utf8(b);
  if(x.length!==y.length)return false;
  let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];
  return d===0;
}
export function now(){return Date.now();}
export function json(data, status, headers){
  return new Response(JSON.stringify(data),{status:status||200,headers:Object.assign({'content-type':'application/json; charset=utf-8','cache-control':'no-store'},headers||{})});
}
export function err(status, code, message, extra){
  return json(Object.assign({error:code,message},extra||{}),status);
}

export function allowedOrigin(origin, env){
  if(!origin)return '';
  let list=(env.ALLOWED_ORIGINS||'https://gabrealx.github.io,http://localhost,http://127.0.0.1').split(',').map(s=>s.trim()).filter(Boolean);
  try{
    const u=new URL(origin);
    for(const raw of list){
      if(origin===raw)return origin;
      if(raw==='http://localhost'&&u.protocol==='http:'&&u.hostname==='localhost')return origin;
      if(raw==='http://127.0.0.1'&&u.protocol==='http:'&&u.hostname==='127.0.0.1')return origin;
      if(raw.endsWith(':*')){
        const base=raw.slice(0,-2);
        if(origin===base||origin.startsWith(base+':'))return origin;
      }
    }
  }catch(e){return '';}
  return '';
}
export function corsHeaders(origin, env){
  const allow=allowedOrigin(origin,env);
  const h={'vary':'Origin','x-content-type-options':'nosniff'};
  if(allow){
    h['access-control-allow-origin']=allow;
    h['access-control-allow-methods']='GET,POST,PUT,OPTIONS';
    h['access-control-allow-headers']='Authorization,Content-Type';
    h['access-control-max-age']='86400';
  }
  return h;
}
export function rpIdFromOrigin(origin){
  try{return new URL(origin).hostname;}catch(e){return 'localhost';}
}
export const DEFAULT_QUOTA=50*1024*1024; /* 50 Mo par compte */
export function quotaBytes(env){const n=parseInt(env.QUOTA_BYTES||String(DEFAULT_QUOTA),10);return isFinite(n)&&n>0?n:DEFAULT_QUOTA;}

/* Limitation du débit en mémoire d'isolat (s'efface au redémarrage : suffisant en local, et un filet en prod). */
const buckets=new Map();
export function rateLimit(key, max, windowMs){
  const t=Date.now();
  let b=buckets.get(key);
  if(!b||t-b.t>windowMs){b={t,n:0};buckets.set(key,b);}
  b.n++;
  if(buckets.size>2000){for(const [k,v] of buckets){if(t-v.t>windowMs)buckets.delete(k);}}
  return b.n<=max;
}
export function clientIp(req){
  return req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')||'local';
}

export const MAX_BODY=2_000_000; /* ~2 Mo par requête JSON (les pièces jointes passent en binaire par /sync/blob) */
export async function readJson(req){
  const len=parseInt(req.headers.get('content-length')||'0',10);
  if(len>MAX_BODY)throw Object.assign(new Error('too large'),{status:413,code:'too_large'});
  const buf=await req.arrayBuffer();
  if(buf.byteLength>MAX_BODY)throw Object.assign(new Error('too large'),{status:413,code:'too_large'});
  if(!buf.byteLength)return{};
  try{return JSON.parse(td.decode(buf));}catch(e){throw Object.assign(new Error('json'),{status:400,code:'bad_json'});}
}

export function bearer(req){
  const a=req.headers.get('authorization')||'';
  const m=a.match(/^Bearer\s+(\S+)/i);
  return m?m[1]:'';
}
export function inviteCode(){
  /* 10 octets ~ 16 caractères base32, groupés : assez d'entropie, facile à dicter */
  const s=b64url(rnd(12)).replace(/[^A-Za-z0-9]/g,'').slice(0,16).toUpperCase();
  return 'AVERSE-'+s.slice(0,4)+'-'+s.slice(4,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16);
}
export function normInvite(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}

/* Enveloppe de clé : chaîne « iv.ct » (base64url), stockée telle quelle en BLOB. */
export function wrapBytes(s){
  s=String(s||'');
  if(!s||s.length>16000||!s.includes('.'))throw Object.assign(new Error('wrap'),{status:400,code:'wrap'});
  return utf8(s);
}
export function wrapText(blob){
  const u=blob instanceof Uint8Array?blob:(blob?new Uint8Array(blob):new Uint8Array());
  const s=td.decode(u);
  return s.includes('.')?s:b64url(u);
}
