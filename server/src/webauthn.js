/* Vérification WebAuthn minimale (ES256, attestation « none » ou juste authData).
   Challenges à usage unique, origin et rpId contrôlés. */
import {b64url, unb64url, sha256, utf8, timingEq} from './util.js';

export function cborDecode(buf){
  const u=buf instanceof Uint8Array?buf:new Uint8Array(buf);
  let i=0;
  function fail(){throw new Error('cbor');}
  function u8(){if(i>=u.length)fail();return u[i++];}
  function take(n){if(i+n>u.length)fail();const s=u.subarray(i,i+n);i+=n;return s;}
  function nint(add){
    if(add<24)return add;
    if(add===24)return u8();
    if(add===25){const a=u8(),b=u8();return(a<<8)|b;}
    if(add===26){const a=u8(),b=u8(),c=u8(),d=u8();return((a*0x1000000)+(b<<16)+(c<<8)+d)>>>0;}
    fail();
  }
  function val(){
    const ib=u8(), maj=ib>>5, add=ib&31;
    if(maj===0)return nint(add);
    if(maj===1)return -1-nint(add);
    if(maj===2)return take(nint(add));
    if(maj===3)return new TextDecoder().decode(take(nint(add)));
    if(maj===4){const n=nint(add),a=[];for(let k=0;k<n;k++)a.push(val());return a;}
    if(maj===5){const n=nint(add),m=new Map();for(let k=0;k<n;k++)m.set(val(),val());return m;}
    if(maj===6){nint(add);return val();}
    if(maj===7){
      if(add===20)return false;if(add===21)return true;if(add===22||add===23)return null;
    }
    fail();
  }
  return val();
}

function derToRaw(sig){
  /* ECDSA ASN.1 DER -> r||s (32+32) */
  const u=sig instanceof Uint8Array?sig:new Uint8Array(sig);
  if(u[0]!==0x30)throw new Error('sig');
  let i=2;
  if(u[1]&0x80)i+=u[1]&0x7f;
  if(u[i++]!==0x02)throw new Error('sig');
  let n=u[i++]; const r=u.subarray(i,i+n);i+=n;
  if(u[i++]!==0x02)throw new Error('sig');
  n=u[i++]; const s=u.subarray(i,i+n);
  const out=new Uint8Array(64);
  const rr=trimInt(r), ss=trimInt(s);
  out.set(rr,32-rr.length);out.set(ss,64-ss.length);
  return out;
}
function trimInt(u){let i=0;while(i<u.length-1&&u[i]===0)i++;return u.subarray(i);}

async function importCose(cose){
  const m=cose instanceof Map?cose:cborDecode(cose);
  if(m.get(3)!==-7&&m.get(3)!=null)throw new Error('alg');
  const x=m.get(-2), y=m.get(-3);
  if(!(x instanceof Uint8Array)||!(y instanceof Uint8Array)||x.length!==32||y.length!==32)throw new Error('cose');
  const jwk={kty:'EC',crv:'P-256',x:b64url(x),y:b64url(y),ext:true};
  return crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
}

export function parseAuthData(ad){
  const u=ad instanceof Uint8Array?ad:new Uint8Array(ad);
  if(u.length<37)throw new Error('authData');
  const rpIdHash=u.subarray(0,32);
  const flags=u[32];
  const counter=((u[33]<<24)|(u[34]<<16)|(u[35]<<8)|u[36])>>>0;
  const hasAtt=!!(flags&0x40);
  let credId=null,cose=null,rest=u.subarray(37);
  if(hasAtt){
    if(rest.length<18)throw new Error('attested');
    const idLen=(rest[16]<<8)|rest[17];
    credId=rest.subarray(18,18+idLen);
    const keyBytes=rest.subarray(18+idLen);
    cose=cborDecode(keyBytes);
  }
  return{rpIdHash,flags,counter,userPresent:!!(flags&0x01),userVerified:!!(flags&0x04),credId,cose};
}

export async function parseAttestation(attObjB64){
  const att=cborDecode(unb64url(attObjB64));
  const authData=att instanceof Map?att.get('authData'):att.authData;
  if(!(authData instanceof Uint8Array))throw new Error('attestation');
  const p=parseAuthData(authData);
  if(!p.credId||!p.cose)throw new Error('credential manquant');
  const j=await jwkOf(p.cose);
  return{credId:p.credId,pubkey:{kty:'EC',crv:'P-256',x:j.x,y:j.y},counter:p.counter,flags:p.flags,rpIdHash:p.rpIdHash,authData};
}
async function jwkOf(cose){
  const m=cose instanceof Map?cose:cborDecode(cose);
  return{x:b64url(m.get(-2)),y:b64url(m.get(-3))};
}

export async function verifyClientData(clientDataJSON, expect, origin){
  const raw=typeof clientDataJSON==='string'?unb64url(clientDataJSON):clientDataJSON;
  let o;try{o=JSON.parse(new TextDecoder().decode(raw));}catch(e){throw new Error('clientData');}
  if(o.type!==expect)throw new Error('type');
  const ch=String(o.challenge||'').replace(/=+$/,'');
  if(!ch)throw new Error('challenge');
  if(o.origin!==origin)throw new Error('origin');
  return{json:o,raw,challenge:ch};
}

export async function verifyRpId(rpIdHash, rpId){
  const h=await sha256(utf8(rpId));
  if(!timingEq(h,rpIdHash))throw new Error('rpId');
}

export async function verifyRegistration({attestationObject, clientDataJSON, challenge, origin, rpId}){
  const cd=await verifyClientData(clientDataJSON,'webauthn.create',origin);
  if(cd.challenge!==String(challenge).replace(/=+$/,''))throw new Error('challenge');
  const att=await parseAttestation(attestationObject);
  await verifyRpId(att.rpIdHash,rpId);
  if(!(att.flags&0x01))throw new Error('presence');
  /* L'inscription demande userVerification:'required' : la présence seule (toucher la clé) ne suffit pas. */
  if(!(att.flags&0x04))throw new Error('verified');
  return{credId:b64url(att.credId),pubkey:JSON.stringify(att.pubkey),counter:att.counter};
}

export async function verifyAssertion({authenticatorData, clientDataJSON, signature, challenge, origin, rpId, pubkey, prevCounter}){
  const cd=await verifyClientData(clientDataJSON,'webauthn.get',origin);
  if(cd.challenge!==String(challenge).replace(/=+$/,''))throw new Error('challenge');
  const ad=typeof authenticatorData==='string'?unb64url(authenticatorData):authenticatorData;
  const p=parseAuthData(ad);
  await verifyRpId(p.rpIdHash,rpId);
  if(!p.userPresent)throw new Error('presence');
  if(!p.userVerified)throw new Error('verified');
  const jwk=typeof pubkey==='string'?JSON.parse(pubkey):pubkey;
  const key=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:jwk.x,y:jwk.y},{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const hash=await sha256(cd.raw);
  const signed=new Uint8Array(ad.length+hash.length);
  signed.set(ad,0);signed.set(hash,ad.length);
  const sig=typeof signature==='string'?unb64url(signature):signature;
  let raw=sig;
  try{if(sig[0]===0x30)raw=derToRaw(sig);}catch(e){}
  const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,raw,signed);
  if(!ok)throw new Error('signature');
  /* compteur : on refuse un recul (sauf 0/0, authenticators qui ne comptent pas) */
  if(prevCounter&&p.counter&&p.counter<=prevCounter)throw new Error('counter');
  return{counter:p.counter,flags:p.flags};
}

export const PRF_SALT='AVERSE-PRF-v1'; /* premier sel PRF, constant : la même passkey produit la même clé */
export function prfSaltBytes(){return utf8(PRF_SALT);}
