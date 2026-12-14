/* Client WebAuthn de test (ES256) + appels HTTP vers le Worker. */
import {env, createExecutionContext, waitOnExecutionContext} from 'cloudflare:test';
import worker from '../src/index.js';
import {b64url, unb64url, utf8, sha256} from '../src/util.js';

export const ORIGIN='http://localhost:8781';
const ADMIN='dev-invite-secret-local';

function cborEncode(value){
  const out=[];
  const push=u=>{for(const x of u)out.push(x);};
  const u8=n=>{out.push(n&255);};
  const lenHead=(maj,n)=>{
    if(n<24)u8((maj<<5)|n);
    else if(n<256){u8((maj<<5)|24);u8(n);}
    else if(n<65536){u8((maj<<5)|25);u8(n>>8);u8(n);}
    else{u8((maj<<5)|26);u8((n>>>24)&255);u8((n>>>16)&255);u8((n>>>8)&255);u8(n&255);}
  };
  function enc(v){
    if(v===false){u8(0xf4);return;}
    if(v===true){u8(0xf5);return;}
    if(v===null){u8(0xf6);return;}
    if(typeof v==='number'){
      if(v>=0&&Number.isInteger(v)){lenHead(0,v);return;}
      if(v<0&&Number.isInteger(v)){lenHead(1,-1-v);return;}
    }
    if(typeof v==='string'){const b=utf8(v);lenHead(3,b.length);push(b);return;}
    if(v instanceof Uint8Array){lenHead(2,v.length);push(v);return;}
    if(Array.isArray(v)){lenHead(4,v.length);v.forEach(enc);return;}
    if(v instanceof Map){lenHead(5,v.size);for(const [k,val] of v){enc(k);enc(val);}return;}
    if(v&&typeof v==='object'){const keys=Object.keys(v);lenHead(5,keys.length);for(const k of keys){enc(k);enc(v[k]);}return;}
    throw new Error('encode '+v);
  }
  enc(value);
  return new Uint8Array(out);
}

function derSig(raw){
  const r=raw.subarray(0,32), s=raw.subarray(32,64);
  function int(x){
    let i=0;while(i<x.length-1&&x[i]===0)i++;
    let v=x.subarray(i);
    if(v[0]&0x80){const n=new Uint8Array(v.length+1);n.set(v,1);v=n;}
    return v;
  }
  const R=int(r), S=int(s);
  const body=new Uint8Array(2+R.length+2+S.length);
  body[0]=0x02;body[1]=R.length;body.set(R,2);
  body[2+R.length]=0x02;body[3+R.length]=S.length;body.set(S,4+R.length);
  const out=new Uint8Array(2+body.length);
  out[0]=0x30;out[1]=body.length;out.set(body,2);
  return out;
}

export async function genAuthenticator(){
  const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',key.privateKey);
  const credId=crypto.getRandomValues(new Uint8Array(16));
  return{key,jwk,credId,counter:0};
}

function cose(jwk){
  const m=new Map();
  m.set(1,2);m.set(3,-7);m.set(-1,1);
  m.set(-2,unb64url(jwk.x));m.set(-3,unb64url(jwk.y));
  return cborEncode(m);
}

async function makeAuthData(auth, rpId, withCred, flags){
  const rpHash=await sha256(utf8(rpId));
  auth.counter++;
  if(flags==null)flags=withCred?0x45:0x05; /* UP + UV (+ AT) par défaut */
  const ctr=new Uint8Array(4);
  const c=auth.counter;ctr[0]=c>>>24;ctr[1]=(c>>>16)&255;ctr[2]=(c>>>8)&255;ctr[3]=c&255;
  if(!withCred){
    const out=new Uint8Array(37);
    out.set(rpHash,0);out[32]=flags;out.set(ctr,33);
    return out;
  }
  const aaguid=new Uint8Array(16);
  const id=auth.credId;
  const cs=cose(auth.jwk);
  const out=new Uint8Array(37+16+2+id.length+cs.length);
  out.set(rpHash,0);out[32]=flags;out.set(ctr,33);
  out.set(aaguid,37);
  out[37+16]=id.length>>8;out[37+17]=id.length&255;
  out.set(id,37+18);
  out.set(cs,37+18+id.length);
  return out;
}

function clientData(type, challenge, origin){
  return utf8(JSON.stringify({type,challenge:String(challenge).replace(/=+$/,''),origin,crossOrigin:false}));
}

async function sign(auth, ad, cd){
  const hash=await sha256(cd);
  const msg=new Uint8Array(ad.length+hash.length);
  msg.set(ad,0);msg.set(hash,ad.length);
  const raw=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},auth.key.privateKey,msg));
  return derSig(raw);
}

export async function attestation(auth, challenge, origin, rpId, flags){
  const ad=await makeAuthData(auth,rpId,true,flags);
  const att=cborEncode({fmt:'none',attStmt:new Map(),authData:ad});
  const cd=clientData('webauthn.create',challenge,origin);
  return{attestationObject:b64url(att),clientDataJSON:b64url(cd),credentialId:b64url(auth.credId)};
}

export async function assertion(auth, challenge, origin, rpId, flags){
  const ad=await makeAuthData(auth,rpId,false,flags);
  const cd=clientData('webauthn.get',challenge,origin);
  const sig=await sign(auth,ad,cd);
  return{authenticatorData:b64url(ad),clientDataJSON:b64url(cd),signature:b64url(sig),credentialId:b64url(auth.credId)};
}

export async function call(path, {method='POST', body, token, origin=ORIGIN, headers}={}){
  const h={'content-type':'application/json'};
  if(token)h.authorization='Bearer '+token;
  if(origin)h.origin=origin;
  Object.assign(h, headers||{});
  const req=new Request('https://averse-sync.test'+path,{method,headers:h,body:body!=null?JSON.stringify(body):undefined});
  const ctx=createExecutionContext();
  const res=await worker.fetch(req, env, ctx);
  await waitOnExecutionContext(ctx);
  const text=await res.text();
  let json=null;try{json=JSON.parse(text);}catch(e){json={raw:text};}
  return{status:res.status, json, headers:res.headers};
}

export async function invite(){
  const r=await call('/admin/invites',{body:{ttlDays:14}, token:ADMIN, origin:''});
  if(r.status!==200)throw new Error('invite '+r.status+' '+JSON.stringify(r.json));
  return r.json.code;
}

export async function register(auth, code, origin=ORIGIN){
  const b=await call('/auth/register/begin',{body:{invite:code},origin});
  if(b.status!==200)return b;
  const rpId=b.json.options.rp.id;
  const att=await attestation(auth,b.json.options.challenge,origin,rpId);
  return call('/auth/register/finish',{body:{challengeId:b.json.challengeId,...att,prf:false},origin});
}

export async function login(auth, origin=ORIGIN){
  const b=await call('/auth/login/begin',{body:{},origin});
  if(b.status!==200)return b;
  const rpId=b.json.options.rpId||b.json.options.rp.id;
  const as=await assertion(auth,b.json.options.challenge,origin,rpId);
  return call('/auth/login/finish',{body:{challengeId:b.json.challengeId,...as},origin});
}

export {env};
