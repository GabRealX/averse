import {describe,it,expect} from 'vitest';
import {call, invite, register, genAuthenticator, attestation, ORIGIN} from './helpers.js';
import {quotaBytes, DEFAULT_QUOTA} from '../src/util.js';

async function account(){
  const auth=await genAuthenticator();
  const r=await register(auth, await invite());
  if(r.status!==200)throw new Error('reg '+r.status);
  return{auth, token:r.json.token, id:r.json.accountId};
}

describe('quota par défaut',()=>{
  it('vaut 50 Mo sans réglage, et respecte QUOTA_BYTES',()=>{
    expect(DEFAULT_QUOTA).toBe(52428800);
    expect(quotaBytes({})).toBe(52428800);
    expect(quotaBytes({QUOTA_BYTES:'abc'})).toBe(52428800);
    expect(quotaBytes({QUOTA_BYTES:'8192'})).toBe(8192);
  });
});

describe('appairage QR',()=>{
  it('transmet la clé au seul appareil qui a rejoint, une seule fois',async()=>{
    const a=await account(), other=await account();
    const b=await call('/pair/begin',{token:a.token,body:{}});
    expect(b.status).toBe(200);
    const pairId=b.json.pairId;
    expect(b.json.enroll).toBeUndefined();
    await call('/pair/publish',{token:a.token,body:{pairId,aPub:'A'.repeat(87)}});

    /* status : réservé à l'appareil connecté du même compte */
    expect((await call('/pair/status',{body:{pairId}})).status).toBe(401);
    expect((await call('/pair/status',{token:other.token,body:{pairId}})).status).toBe(400);

    const j=await call('/pair/join',{body:{pairId,bPub:'B'.repeat(87)}});
    expect(j.status).toBe(200);
    expect(j.json.aPub).toBe('A'.repeat(87));
    expect(typeof j.json.joinSecret).toBe('string');
    /* un 2e appareil ne peut plus rejoindre */
    expect((await call('/pair/join',{body:{pairId,bPub:'C'.repeat(87)}})).status).toBe(409);

    const st=await call('/pair/status',{token:a.token,body:{pairId}});
    expect(st.json.bPub).toBe('B'.repeat(87));
    expect(st.json.wrap).toBeUndefined();

    /* pas encore de clé transmise */
    expect((await call('/pair/ticket',{body:{pairId,joinSecret:j.json.joinSecret}})).status).toBe(409);
    /* un autre compte ne peut pas publier dans cet appairage */
    expect((await call('/pair/publish',{token:other.token,body:{pairId,wrap:'aaaa.bbbb'}})).status).toBe(400);
    expect((await call('/pair/publish',{token:a.token,body:{pairId,wrap:'aaaa.bbbb'}})).status).toBe(200);

    /* sans le secret du join : refusé, même avec l'id du QR */
    expect((await call('/pair/ticket',{body:{pairId}})).status).toBe(403);
    expect((await call('/pair/ticket',{body:{pairId,joinSecret:'faux'}})).status).toBe(403);

    const t=await call('/pair/ticket',{body:{pairId,joinSecret:j.json.joinSecret}});
    expect(t.status).toBe(200);
    expect(t.json.wrap).toBe('aaaa.bbbb');
    /* usage unique */
    expect((await call('/pair/ticket',{body:{pairId,joinSecret:j.json.joinSecret}})).status).toBe(400);

    /* enrôlement d'une nouvelle passkey sur le compte A */
    const auth2=await genAuthenticator();
    const en=await call('/auth/enroll/begin',{body:{challengeId:t.json.challengeId,enroll:t.json.enroll}});
    expect(en.status).toBe(200);
    const att=await attestation(auth2,en.json.options.challenge,ORIGIN,en.json.options.rp.id);
    const fin=await call('/auth/enroll/finish',{body:Object.assign({challengeId:en.json.challengeId},att)});
    expect(fin.status).toBe(200);
    expect(fin.json.accountId).toBe(a.id);
    /* le ticket ne resert pas */
    expect((await call('/auth/enroll/begin',{body:{challengeId:t.json.challengeId,enroll:t.json.enroll}})).status).toBe(400);
  });
});
