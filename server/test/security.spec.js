import {describe,it,expect} from 'vitest';
import {env, createExecutionContext, waitOnExecutionContext} from 'cloudflare:test';
import worker from '../src/index.js';
import {call, invite, register, login, genAuthenticator, attestation, assertion, ORIGIN} from './helpers.js';

function envNoSecret(){
  return new Proxy(env,{
    get(t,p){
      if(p==='SESSION_SECRET')return '';
      const v=Reflect.get(t,p);
      return typeof v==='function'?v.bind(t):v;
    }
  });
}
async function hit(path, host, e){
  const req=new Request('https://'+host+path,{method:'GET',headers:{origin:ORIGIN}});
  const ctx=createExecutionContext();
  const res=await worker.fetch(req, e, ctx);
  await waitOnExecutionContext(ctx);
  const text=await res.text();
  let json={};try{json=JSON.parse(text);}catch(err){json={raw:text};}
  return {status:res.status, json};
}

describe('SESSION_SECRET',()=>{
  it('en production, un secret absent fait échouer tout de suite',async()=>{
    const r=await hit('/me','averse-sync.gabmulr17.workers.dev', envNoSecret());
    expect(r.status).toBe(500);
    expect(r.json.error).toBe('config');
    expect(r.json.message).toMatch(/SESSION_SECRET/);
  });
  it('la santé du serveur répond même sans secret',async()=>{
    const r=await hit('/health','averse-sync.gabmulr17.workers.dev', envNoSecret());
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
  });
  it('en local, un secret absent ne bloque pas (repli de développement)',async()=>{
    const r=await hit('/me','127.0.0.1', envNoSecret());
    expect(r.status).toBe(401);
    expect(r.json.error).toBe('auth');
  });
});

describe('vérification utilisateur WebAuthn',()=>{
  it('refuse une inscription sans userVerified',async()=>{
    const code=await invite();
    const auth=await genAuthenticator();
    const b=await call('/auth/register/begin',{body:{invite:code},origin:ORIGIN});
    expect(b.status).toBe(200);
    expect(b.json.options.authenticatorSelection.userVerification).toBe('required');
    const att=await attestation(auth, b.json.options.challenge, ORIGIN, b.json.options.rp.id, 0x41); /* UP + AT, pas UV */
    const r=await call('/auth/register/finish',{body:{challengeId:b.json.challengeId,...att},origin:ORIGIN});
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('webauthn');
  });
  it('refuse une connexion sans userVerified',async()=>{
    const code=await invite();
    const auth=await genAuthenticator();
    const reg=await register(auth, code);
    expect(reg.status).toBe(200);
    const b=await call('/auth/login/begin',{body:{},origin:ORIGIN});
    expect(b.json.options.userVerification).toBe('required');
    const rpId=b.json.options.rpId||b.json.options.rp.id;
    const as=await assertion(auth, b.json.options.challenge, ORIGIN, rpId, 0x01); /* UP seul */
    const r=await call('/auth/login/finish',{body:{challengeId:b.json.challengeId,...as},origin:ORIGIN});
    expect(r.status).toBe(401);
    expect(r.json.error).toBe('auth');
  });
  it('accepte une connexion avec userVerified',async()=>{
    const code=await invite();
    const auth=await genAuthenticator();
    expect((await register(auth, code)).status).toBe(200);
    expect((await login(auth)).status).toBe(200);
  });
});

describe('nettoyage D1',()=>{
  it('efface les défis et sessions expirés et garde les valides',async()=>{
    const aid='acc-sweep';
    const past=Date.now()-60*1000, future=Date.now()+3600*1000;
    await env.DB.prepare('INSERT INTO accounts(id,created,used_bytes) VALUES(?,?,0)').bind(aid, past).run();
    await env.DB.prepare('INSERT INTO sessions(sid,account_id,expires,created) VALUES(?,?,?,?)').bind('sid-old', aid, past, past).run();
    await env.DB.prepare('INSERT INTO sessions(sid,account_id,expires,created) VALUES(?,?,?,?)').bind('sid-new', aid, future, past).run();
    await env.DB.prepare('INSERT INTO challenges(id,kind,payload,expires,used) VALUES(?,?,?,?,0)').bind('ch-old','login','{}', past).run();
    await env.DB.prepare('INSERT INTO challenges(id,kind,payload,expires,used) VALUES(?,?,?,?,0)').bind('ch-new','login','{}', future).run();
    const health=await call('/health',{method:'GET'});
    expect(health.status).toBe(200);
    const sessions=await env.DB.prepare('SELECT sid FROM sessions WHERE account_id=?').bind(aid).all();
    expect(sessions.results.map(r=>r.sid)).toEqual(['sid-new']);
    const challenges=await env.DB.prepare('SELECT id FROM challenges WHERE id IN (\'ch-old\',\'ch-new\')').all();
    expect(challenges.results.map(r=>r.id)).toEqual(['ch-new']);
    const account=await env.DB.prepare('SELECT id FROM accounts WHERE id=?').bind(aid).first();
    expect(account.id).toBe(aid);
  });
});
