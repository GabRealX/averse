/* Comptes, invitations, passkeys, sessions. */
import {b64url, unb64url, sha256, utf8, rnd, now, hmac, timingEq, json, err, bearer, inviteCode, normInvite, rpIdFromOrigin, allowedOrigin, wrapBytes, wrapText} from './util.js';
import {verifyRegistration, verifyAssertion, prfSaltBytes} from './webauthn.js';

const CHALLENGE_MS=5*60*1000;
const SESSION_MS=7*24*3600*1000;
const PAIR_MS=5*60*1000;

export async function hashText(s){return b64url(await sha256(String(s)));}

async function putChallenge(db, kind, payload, ttl){
  const id=b64url(rnd(32));
  await db.prepare('INSERT INTO challenges(id,kind,payload,expires,used) VALUES(?,?,?,?,0)')
    .bind(id,kind,JSON.stringify(payload||{}), now()+(ttl||CHALLENGE_MS)).run();
  return id;
}
async function takeChallenge(db, id, kind){
  const row=await db.prepare('SELECT * FROM challenges WHERE id=?').bind(id).first();
  if(!row||row.kind!==kind||row.used||row.expires<now())return null;
  await db.prepare('UPDATE challenges SET used=1 WHERE id=? AND used=0').bind(id).run();
  const after=await db.prepare('SELECT used FROM challenges WHERE id=?').bind(id).first();
  if(!after||!after.used)return null;
  let payload={};try{payload=JSON.parse(row.payload||'{}');}catch(e){}
  return payload;
}

async function signSession(env, accountId){
  const sid=b64url(rnd(16));
  const exp=now()+SESSION_MS;
  await env.DB.prepare('INSERT INTO sessions(sid,account_id,expires,created) VALUES(?,?,?,?)').bind(sid,accountId,exp,now()).run();
  const secret=env.SESSION_SECRET||'dev-only-change-me';
  const body=b64url(utf8(JSON.stringify({aid:accountId,sid,exp})));
  const sig=b64url(await hmac(secret,body));
  return{token:body+'.'+sig, exp};
}
export async function readSession(env, req){
  const tok=bearer(req);
  if(!tok||!tok.includes('.'))return null;
  const [body,sig]=tok.split('.');
  const secret=env.SESSION_SECRET||'dev-only-change-me';
  const expect=b64url(await hmac(secret,body));
  if(!timingEq(unb64url(sig), unb64url(expect)))return null;
  let p;try{p=JSON.parse(new TextDecoder().decode(unb64url(body)));}catch(e){return null;}
  if(!p||!p.aid||!p.sid||!p.exp||p.exp<now())return null;
  const row=await env.DB.prepare('SELECT sid,account_id,expires FROM sessions WHERE sid=?').bind(p.sid).first();
  if(!row||row.account_id!==p.aid||row.expires<now())return null;
  return{accountId:p.aid,sid:p.sid,exp:p.exp};
}

function pubKeyOptions(challenge, rpId, origin, user){
  const salt=b64url(prfSaltBytes());
  return{
    challenge,
    rp:{id:rpId,name:'AVERSE'},
    user:user||undefined,
    pubKeyCredParams:[{type:'public-key',alg:-7}],
    timeout:CHALLENGE_MS,
    attestation:'none',
    authenticatorSelection:{residentKey:'required',requireResidentKey:true,userVerification:'required'},
    extensions:{prf:{eval:{first:salt}}},
    rpId, origin
  };
}

export async function registerBegin(env, body, origin){
  const code=normInvite(body&&body.invite);
  if(!code)return err(403,'invite','Un code d\'invitation est nécessaire pour créer un compte.');
  const hash=await hashText(code);
  const inv=await env.DB.prepare('SELECT hash,expires,used FROM invites WHERE hash=?').bind(hash).first();
  if(!inv||inv.used||inv.expires<now())return err(403,'invite','Code d\'invitation invalide ou déjà utilisé.');
  const rpId=rpIdFromOrigin(origin);
  const userId=b64url(rnd(16));
  const ch=b64url(rnd(32));
  const cid=await putChallenge(env.DB,'reg',{challenge:ch,invite:hash,userId,rpId,origin});
  const opt=pubKeyOptions(ch,rpId,origin,{id:userId,name:'averse',displayName:'AVERSE'});
  return json({challengeId:cid, options:opt});
}

export async function registerFinish(env, body, origin){
  const payload=await takeChallenge(env.DB, body&&body.challengeId, 'reg');
  if(!payload)return err(400,'challenge','Session d\'inscription expirée ou déjà utilisée.');
  if(payload.origin!==origin||!allowedOrigin(origin,env))return err(400,'origin','Origine non autorisée.');
  const inv=await env.DB.prepare('SELECT hash,expires,used FROM invites WHERE hash=?').bind(payload.invite).first();
  if(!inv||inv.used||inv.expires<now())return err(403,'invite','Code d\'invitation invalide ou déjà utilisé.');
  let cred;
  try{
    cred=await verifyRegistration({
      attestationObject:body.attestationObject,
      clientDataJSON:body.clientDataJSON,
      challenge:payload.challenge,
      origin, rpId:payload.rpId
    });
  }catch(e){return err(400,'webauthn','Inscription refusée.');}
  const exists=await env.DB.prepare('SELECT cred_id FROM passkeys WHERE cred_id=?').bind(cred.credId).first();
  if(exists)return err(409,'exists','Cette passkey est déjà enregistrée.');
  const accountId=b64url(rnd(16));
  const used=await env.DB.prepare('UPDATE invites SET used=1 WHERE hash=? AND used=0 AND expires>=?')
    .bind(payload.invite, now()).run();
  if(!used.meta||used.meta.changes!==1)return err(403,'invite','Code d\'invitation invalide ou déjà utilisé.');
  await env.DB.batch([
    env.DB.prepare('INSERT INTO accounts(id,created,used_bytes) VALUES(?,?,0)').bind(accountId, now()),
    env.DB.prepare('INSERT INTO passkeys(cred_id,account_id,pubkey,counter,transports,prf,created) VALUES(?,?,?,?,?,?,?)')
      .bind(cred.credId,accountId,cred.pubkey,cred.counter||0,JSON.stringify(body.transports||[]), body.prf?1:0, now())
  ]);
  const sess=await signSession(env,accountId);
  return json({accountId, token:sess.token, exp:sess.exp, prf:!!body.prf});
}

export async function loginBegin(env, body, origin){
  const rpId=rpIdFromOrigin(origin);
  const ch=b64url(rnd(32));
  const cid=await putChallenge(env.DB,'login',{challenge:ch,rpId,origin});
  const opt=pubKeyOptions(ch,rpId,origin);
  delete opt.user;delete opt.authenticatorSelection; /* découverte : pas de liste de comptes (pas d'énumération) */
  opt.userVerification='required';
  return json({challengeId:cid, options:opt});
}

export async function loginFinish(env, body, origin){
  const payload=await takeChallenge(env.DB, body&&body.challengeId, 'login');
  if(!payload)return err(400,'challenge','Session de connexion expirée ou déjà utilisée.');
  if(payload.origin!==origin)return err(400,'origin','Origine non autorisée.');
  const credId=String(body.credentialId||'');
  const pk=await env.DB.prepare('SELECT * FROM passkeys WHERE cred_id=?').bind(credId).first();
  /* même message si la passkey est inconnue : pas d'énumération */
  if(!pk)return err(401,'auth','Connexion refusée.');
  try{
    const v=await verifyAssertion({
      authenticatorData:body.authenticatorData,
      clientDataJSON:body.clientDataJSON,
      signature:body.signature,
      challenge:payload.challenge, origin, rpId:payload.rpId,
      pubkey:pk.pubkey, prevCounter:pk.counter
    });
    await env.DB.prepare('UPDATE passkeys SET counter=? WHERE cred_id=?').bind(v.counter, credId).run();
  }catch(e){return err(401,'auth','Connexion refusée.');}
  const sess=await signSession(env,pk.account_id);
  return json({accountId:pk.account_id, token:sess.token, exp:sess.exp, prf:!!pk.prf});
}

export async function logout(env, sess){
  if(sess)await env.DB.prepare('DELETE FROM sessions WHERE sid=?').bind(sess.sid).run();
  return json({ok:true});
}

export async function addPasskeyBegin(env, sess, origin){
  const rpId=rpIdFromOrigin(origin);
  const ch=b64url(rnd(32));
  const userId=b64url(unb64url(sess.accountId).length?unb64url(sess.accountId):rnd(16));
  const cid=await putChallenge(env.DB,'addkey',{challenge:ch,rpId,origin,accountId:sess.accountId});
  const opt=pubKeyOptions(ch,rpId,origin,{id:sess.accountId,name:'averse',displayName:'AVERSE'});
  return json({challengeId:cid, options:opt});
}
export async function addPasskeyFinish(env, sess, body, origin){
  const payload=await takeChallenge(env.DB, body&&body.challengeId, 'addkey');
  if(!payload||payload.accountId!==sess.accountId)return err(400,'challenge','Session expirée ou déjà utilisée.');
  if(payload.origin!==origin)return err(400,'origin','Origine non autorisée.');
  let cred;
  try{
    cred=await verifyRegistration({
      attestationObject:body.attestationObject, clientDataJSON:body.clientDataJSON,
      challenge:payload.challenge, origin, rpId:payload.rpId
    });
  }catch(e){return err(400,'webauthn','Passkey refusée.');}
  const exists=await env.DB.prepare('SELECT cred_id FROM passkeys WHERE cred_id=?').bind(cred.credId).first();
  if(exists)return err(409,'exists','Cette passkey est déjà enregistrée.');
  await env.DB.prepare('INSERT INTO passkeys(cred_id,account_id,pubkey,counter,transports,prf,created) VALUES(?,?,?,?,?,?,?)')
    .bind(cred.credId,sess.accountId,cred.pubkey,cred.counter||0,JSON.stringify(body.transports||[]), body.prf?1:0, now()).run();
  return json({ok:true, prf:!!body.prf});
}

export async function createInvite(env, ttlDays){
  const code=inviteCode();
  const hash=await hashText(normInvite(code));
  const days=Math.min(90, Math.max(1, +ttlDays||14));
  const exp=now()+days*24*3600*1000;
  await env.DB.prepare('INSERT INTO invites(hash,created,expires,used) VALUES(?,?,?,0)').bind(hash, now(), exp).run();
  return{code, expires:exp};
}

export async function adminInvites(env, req, body){
  const secret=env.INVITE_SECRET||'';
  const got=bearer(req);
  if(!secret||!got||!timingEq(utf8(got), utf8(secret)))return err(401,'admin','Non autorisé.');
  const out=await createInvite(env, body&&body.ttlDays);
  return json(out);
}

export async function recoverBegin(env, body){
  /* lookup = hash du code de secours complet (calculé côté client). Réponse identique si inconnu. */
  const lookup=String(body&&body.lookup||'');
  if(!lookup||lookup.length<16)return err(400,'recover','Code incomplet.');
  const row=await env.DB.prepare('SELECT account_id,blob FROM wraps WHERE kind=? AND lookup=?').bind('recovery', lookup).first();
  if(!row)return err(401,'recover','Récupération impossible.');
  const enroll=b64url(rnd(24));
  const cid=await putChallenge(env.DB,'recover',{accountId:row.account_id,enroll}, 15*60*1000);
  return json({challengeId:cid, enroll, wrap:wrapText(row.blob)});
}

export async function recoverFinish(env, body, origin){
  const payload=await takeChallenge(env.DB, body&&body.challengeId, 'recover');
  if(!payload)return err(400,'challenge','Session de récupération expirée ou déjà utilisée.');
  /* le client doit présenter le jeton d'enrôlement (prouve qu'il a reçu le wrap) */
  if(!body.enroll||body.enroll!==payload.enroll)return err(401,'recover','Récupération impossible.');
  let cred;
  try{
    cred=await verifyRegistration({
      attestationObject:body.attestationObject, clientDataJSON:body.clientDataJSON,
      challenge:body.webChallenge, origin, rpId:rpIdFromOrigin(origin)
    });
  }catch(e){
    /* recover finish also needs a stored webauthn challenge — handle via enroll-reg below */
    return err(400,'webauthn','Passkey refusée.');
  }
  /* This path expects body to include a prior /auth/enroll-begin challenge. See enrollFinish. */
  return err(400,'flow','Utilise /auth/enroll-begin puis /auth/enroll-finish.');
}

export async function enrollBegin(env, body, origin){
  const payload=await env.DB.prepare('SELECT * FROM challenges WHERE id=? AND kind IN (\'recover\',\'pair-enroll\')')
    .bind(body&&body.challengeId).first();
  if(!payload||payload.used||payload.expires<now())return err(400,'challenge','Session expirée ou déjà utilisée.');
  let p={};try{p=JSON.parse(payload.payload);}catch(e){}
  if(!body.enroll||body.enroll!==p.enroll)return err(401,'enroll','Jeton d\'enrôlement invalide.');
  const rpId=rpIdFromOrigin(origin);
  const ch=b64url(rnd(32));
  const cid=await putChallenge(env.DB,'enroll',{challenge:ch,rpId,origin,accountId:p.accountId,parent:payload.id});
  const opt=pubKeyOptions(ch,rpId,origin,{id:p.accountId,name:'averse',displayName:'AVERSE'});
  return json({challengeId:cid, options:opt});
}

export async function enrollFinish(env, body, origin){
  const payload=await takeChallenge(env.DB, body&&body.challengeId, 'enroll');
  if(!payload)return err(400,'challenge','Session expirée ou déjà utilisée.');
  if(payload.origin!==origin)return err(400,'origin','Origine non autorisée.');
  let cred;
  try{
    cred=await verifyRegistration({
      attestationObject:body.attestationObject, clientDataJSON:body.clientDataJSON,
      challenge:payload.challenge, origin, rpId:payload.rpId
    });
  }catch(e){return err(400,'webauthn','Passkey refusée.');}
  const exists=await env.DB.prepare('SELECT cred_id FROM passkeys WHERE cred_id=?').bind(cred.credId).first();
  if(exists)return err(409,'exists','Cette passkey est déjà enregistrée.');
  await env.DB.prepare('INSERT INTO passkeys(cred_id,account_id,pubkey,counter,transports,prf,created) VALUES(?,?,?,?,?,?,?)')
    .bind(cred.credId,payload.accountId,cred.pubkey,cred.counter||0,JSON.stringify(body.transports||[]), body.prf?1:0, now()).run();
  if(payload.parent)await env.DB.prepare('UPDATE challenges SET used=1 WHERE id=?').bind(payload.parent).run();
  const sess=await signSession(env,payload.accountId);
  return json({accountId:payload.accountId, token:sess.token, exp:sess.exp, prf:!!body.prf});
}

export async function pairBegin(env, sess){
  const id=b64url(rnd(16));
  const enroll=b64url(rnd(24));
  await env.DB.prepare('INSERT INTO pairings(id,account_id,created,expires,used,enroll) VALUES(?,?,?,?,0,?)')
    .bind(id,sess.accountId,now(), now()+PAIR_MS, enroll).run();
  return json({pairId:id, enroll, exp:now()+PAIR_MS});
}
export async function pairJoin(env, body){
  const row=await env.DB.prepare('SELECT * FROM pairings WHERE id=?').bind(body&&body.pairId).first();
  if(!row||row.used||row.expires<now())return err(400,'pair','Appairage expiré ou introuvable.');
  if(row.b_pub)return err(409,'pair','Un appareil a déjà rejoint cet appairage.');
  const bPub=String(body.bPub||'');
  if(!bPub||bPub.length>2048)return err(400,'pair','Clé invalide.');
  await env.DB.prepare('UPDATE pairings SET b_pub=? WHERE id=? AND b_pub IS NULL').bind(bPub, row.id).run();
  return json({ok:true, enroll:row.enroll, aPub:row.a_pub||null, wrap:row.wrap?wrapText(row.wrap):null});
}
export async function pairPublish(env, sess, body){
  const row=await env.DB.prepare('SELECT * FROM pairings WHERE id=?').bind(body&&body.pairId).first();
  if(!row||row.account_id!==sess.accountId||row.used||row.expires<now())return err(400,'pair','Appairage expiré ou introuvable.');
  const aPub=body.aPub?String(body.aPub):row.a_pub;
  if(aPub&&aPub.length>2048)return err(400,'pair','Clé invalide.');
  let wrap=null;
  if(body.wrap){try{wrap=wrapBytes(body.wrap);}catch(e){return err(400,'pair','Coffre invalide.');}}
  await env.DB.prepare('UPDATE pairings SET a_pub=?, wrap=? WHERE id=?').bind(aPub||null, wrap, row.id).run();
  return json({ok:true, bPub:row.b_pub||null});
}
export async function pairStatus(env, body){
  const row=await env.DB.prepare('SELECT id,expires,used,a_pub,b_pub,wrap,enroll FROM pairings WHERE id=?').bind(body&&body.pairId).first();
  if(!row||row.expires<now())return err(400,'pair','Appairage expiré ou introuvable.');
  return json({
    bPub:row.b_pub||null, aPub:row.a_pub||null,
    wrap:row.wrap?wrapText(row.wrap):null,
    enroll:row.enroll, used:!!row.used, exp:row.expires
  });
}
export async function pairDone(env, sess, body){
  const row=await env.DB.prepare('SELECT * FROM pairings WHERE id=?').bind(body&&body.pairId).first();
  if(!row||row.account_id!==sess.accountId)return err(400,'pair','Appairage introuvable.');
  await env.DB.prepare('UPDATE pairings SET used=1 WHERE id=?').bind(row.id).run();
  return json({ok:true});
}

/* Après pair-join, le nouvel appareil passe par enroll-begin avec challengeId synthétique.
   On crée un challenge pair-enroll au join si besoin. */
export async function pairEnrollTicket(env, pairId){
  const row=await env.DB.prepare('SELECT * FROM pairings WHERE id=?').bind(pairId).first();
  if(!row||row.used||row.expires<now())return err(400,'pair','Appairage expiré ou introuvable.');
  if(!row.wrap)return err(400,'pair','La clé n\'a pas encore été transmise.');
  const cid=await putChallenge(env.DB,'pair-enroll',{accountId:row.account_id,enroll:row.enroll}, PAIR_MS);
  return json({challengeId:cid, enroll:row.enroll, wrap:wrapText(row.wrap)});
}

export {putChallenge, takeChallenge, signSession};
