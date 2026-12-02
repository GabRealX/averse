import {describe,it,expect} from 'vitest';
import {call, invite, register, genAuthenticator} from './helpers.js';

function blob(s){
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

async function account(){
  const auth=await genAuthenticator();
  const r=await register(auth, await invite());
  if(r.status!==200)throw new Error('reg '+r.status+' '+JSON.stringify(r.json));
  return{auth, token:r.json.token, id:r.json.accountId};
}

describe('synchro et quotas',()=>{
  it('isole les notes de deux comptes',async()=>{
    const a=await account(), b=await account();
    const push=await call('/sync/push',{token:a.token,body:{items:[
      {id:'n1',kind:'note',rev:1,updated:100,blob:blob('secret-de-A')}
    ]}});
    expect(push.status).toBe(200);
    expect(push.json.results[0].status).toBe('ok');

    const pullB=await call('/sync/pull',{token:b.token,body:{since:0}});
    expect(pullB.status).toBe(200);
    expect(pullB.json.items.length).toBe(0);

    const pullA=await call('/sync/pull',{token:a.token,body:{since:0}});
    expect(pullA.json.items.length).toBe(1);
    expect(pullA.json.items[0].id).toBe('n1');
    expect(pullA.json.items[0].blob).toBe(blob('secret-de-A'));
  });

  it('applique le quota et renvoie une erreur claire',async()=>{
    const a=await account();
    const big='x'.repeat(9000); /* quota de test = 8192 */
    const r=await call('/sync/push',{token:a.token,body:{items:[
      {id:'fat',kind:'note',rev:1,updated:1,blob:blob(big)}
    ]}});
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('quota');
    expect(r.json.message).toMatch(/Mo par compte/);
  });

  it('synchronise deux appareils et signale un conflit',async()=>{
    const a=await account();
    const p1=await call('/sync/push',{token:a.token,body:{items:[
      {id:'note-x',kind:'note',rev:1,updated:10,blob:blob('v1')}
    ]}});
    expect(p1.status).toBe(200);

    /* appareil 2 (même compte, autre session : on réutilise le jeton — suffisant pour le stockage) */
    const p2=await call('/sync/push',{token:a.token,body:{items:[
      {id:'note-x',kind:'note',rev:2,updated:20,baseRev:1,blob:blob('v2-appareil-B')}
    ]}});
    expect(p2.json.results[0].status).toBe('ok');

    /* appareil 1 pousse encore depuis baseRev=1 -> conflit */
    const p3=await call('/sync/push',{token:a.token,body:{items:[
      {id:'note-x',kind:'note',rev:2,updated:25,baseRev:1,blob:blob('v2-appareil-A')}
    ]}});
    expect(p3.json.conflicts.length).toBe(1);
    expect(p3.json.conflicts[0].server.blob).toBe(blob('v2-appareil-B'));
    expect(p3.json.results[0].status).toBe('conflict');

    /* pull incrémental */
    const inc=await call('/sync/pull',{token:a.token,body:{since:15}});
    expect(inc.json.items.some(i=>i.id==='note-x'&&i.rev===2)).toBe(true);
  });

  it('accepte un blob au format iv.ct et le rend tel quel',async()=>{
    const a=await account();
    const cipher='AAAAAAAAAAAA.BBBBBBBBBBBBCCCC';
    const p=await call('/sync/push',{token:a.token,body:{items:[
      {id:'n-ct',kind:'note',rev:1,updated:1,blob:cipher}
    ]}});
    expect(p.status).toBe(200);
    expect(p.json.results[0].status).toBe('ok');
    const g=await call('/sync/pull',{token:a.token,body:{since:0}});
    const it=g.json.items.find(x=>x.id==='n-ct');
    expect(it).toBeTruthy();
    expect(it.blob).toBe(cipher);
  });

  it('refuse l\'accès sans jeton et après déconnexion',async()=>{
    const a=await account();
    const no=await call('/sync/pull',{body:{since:0}});
    expect(no.status).toBe(401);
    await call('/auth/logout',{token:a.token,body:{}});
    const after=await call('/sync/pull',{token:a.token,body:{since:0}});
    expect(after.status).toBe(401);
  });
});
