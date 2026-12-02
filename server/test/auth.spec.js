import {describe,it,expect} from 'vitest';
import {call, invite, register, login, genAuthenticator, attestation, ORIGIN} from './helpers.js';

describe('inscription et connexion',()=>{
  it('refuse une inscription sans invitation',async()=>{
    const r=await call('/auth/register/begin',{body:{}});
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('invite');
  });

  it('refuse un mauvais code d\'invitation',async()=>{
    const r=await call('/auth/register/begin',{body:{invite:'AVERSE-FAUX-FAUX-FAUX-FAUX'}});
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('invite');
  });

  it('crée un compte avec un code, refuse le réemploi du code, puis connecte',async()=>{
    const code=await invite();
    const auth=await genAuthenticator();
    const reg=await register(auth,code);
    expect(reg.status).toBe(200);
    expect(reg.json.token).toBeTruthy();
    expect(reg.json.accountId).toBeTruthy();

    const reuse=await register(await genAuthenticator(),code);
    expect(reuse.status).toBe(403);

    const lg=await login(auth);
    expect(lg.status).toBe(200);
    expect(lg.json.accountId).toBe(reg.json.accountId);
    expect(lg.json.token).toBeTruthy();
  });

  it('refuse le rejeu d\'un challenge d\'inscription',async()=>{
    const code=await invite();
    const auth=await genAuthenticator();
    const b=await call('/auth/register/begin',{body:{invite:code},origin:ORIGIN});
    expect(b.status).toBe(200);
    const att=await attestation(auth,b.json.options.challenge,ORIGIN,b.json.options.rp.id);
    const first=await call('/auth/register/finish',{body:{challengeId:b.json.challengeId,...att},origin:ORIGIN});
    expect(first.status).toBe(200);
    const second=await call('/auth/register/finish',{body:{challengeId:b.json.challengeId,...att},origin:ORIGIN});
    expect(second.status).toBe(400);
    expect(second.json.error).toBe('challenge');
  });

  it('refuse un CORS d\'une origine inconnue',async()=>{
    const r=await call('/auth/login/begin',{body:{},origin:'https://evil.example'});
    expect(r.status).toBe(403);
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('un défi utilisé deux fois en même temps ne sert qu\'une fois',async()=>{
    const auth=await genAuthenticator();
    const code=await invite();
    const b=await call('/auth/register/begin',{body:{invite:code}});
    const att=await attestation(auth,b.json.options.challenge,ORIGIN,b.json.options.rp.id);
    const body={challengeId:b.json.challengeId,...att,prf:false};
    const [r1,r2]=await Promise.all([call('/auth/register/finish',{body}),call('/auth/register/finish',{body})]);
    expect([r1.status,r2.status].filter(s=>s===200).length).toBe(1);
  });
});
