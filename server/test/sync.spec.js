import {describe,it,expect} from 'vitest';
import {call, invite, register, genAuthenticator, env, ORIGIN} from './helpers.js';
import worker from '../src/index.js';
import {createExecutionContext, waitOnExecutionContext} from 'cloudflare:test';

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
    const after1=(await call('/sync/pull',{token:a.token,body:{since:0}})).json.next;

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

    /* pull incrémental depuis le curseur reçu après la v1 : seule la v2 revient */
    const inc=await call('/sync/pull',{token:a.token,body:{since:after1}});
    expect(inc.json.items.length).toBe(1);
    expect(inc.json.items[0]).toMatchObject({id:'note-x',rev:2,blob:blob('v2-appareil-B')});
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
  it('refuse d\'écraser à l\'aveugle un élément existant (sans baseRev) et numérote côté serveur',async()=>{
    const a=await account();
    const p1=await call('/sync/push',{token:a.token,body:{items:[{id:'nz',kind:'note',rev:99,updated:1,blob:blob('v1')}]}});
    expect(p1.json.results[0]).toMatchObject({status:'ok',rev:1});
    const p2=await call('/sync/push',{token:a.token,body:{items:[{id:'nz',kind:'note',updated:2,blob:blob('autre')}]}});
    expect(p2.json.results[0].status).toBe('conflict');
    expect(p2.json.conflicts[0].server.blob).toBe(blob('v1'));
    const p3=await call('/sync/push',{token:a.token,body:{items:[{id:'nz',kind:'note',baseRev:1,updated:3,blob:blob('v2')}]}});
    expect(p3.json.results[0]).toMatchObject({status:'ok',rev:2});
  });
  it('pull incrémental par ordre serveur : une note envoyée tard avec une vieille date est reçue, et la pagination ne perd rien',async()=>{
    const a=await account();
    const first=await call('/sync/pull',{token:a.token,body:{since:0}});
    const cur=first.json.next;
    await call('/sync/push',{token:a.token,body:{items:[{id:'late',kind:'note',updated:5,blob:blob('écrite hors ligne il y a longtemps')}]}});
    const inc=await call('/sync/pull',{token:a.token,body:{since:cur}});
    expect(inc.json.items.map(i=>i.id)).toContain('late');
    /* 25 notes, pages de 7 : on retrouve tout, dans l'ordre, sans doublon */
    for(let k=0;k<25;k+=5){
      const items=[];for(let i=k;i<k+5;i++)items.push({id:'p'+i,kind:'note',updated:1000-i,blob:blob('n'+i)});
      const r=await call('/sync/push',{token:a.token,body:{items}});expect(r.status).toBe(200);
    }
    let since=inc.json.next,got=[],pages=0,more=true;
    while(more&&pages<20){const r=await call('/sync/pull',{token:a.token,body:{since,limit:7}});got=got.concat(r.json.items.map(i=>i.id));since=r.json.next;more=r.json.more;pages++;}
    expect(got.filter(x=>/^p/.test(x)).length).toBe(25);
    expect(new Set(got).size).toBe(got.length);
    expect(pages).toBeGreaterThanOrEqual(4);
  });

  it('pièces jointes en binaire : envoi, liste sans contenu, relecture, quota, isolation',async()=>{
    const a=await account(), b=await account();
    const bytes=new Uint8Array(3000);for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
    const put=async(tok,id,body,extra='')=>{
      const req=new Request('https://averse-sync.test/sync/blob?id='+id+'&updated=7'+extra,{method:'PUT',headers:{authorization:'Bearer '+tok,origin:ORIGIN,'content-type':'application/octet-stream'},body});
      const ctx=createExecutionContext();const res=await worker.fetch(req,env,ctx);await waitOnExecutionContext(ctx);return{status:res.status,json:await res.json()};
    };
    const get=async(tok,id)=>{
      const req=new Request('https://averse-sync.test/sync/blob?id='+id,{headers:{authorization:'Bearer '+tok,origin:ORIGIN}});
      const ctx=createExecutionContext();const res=await worker.fetch(req,env,ctx);await waitOnExecutionContext(ctx);return{status:res.status,buf:new Uint8Array(await res.arrayBuffer())};
    };
    const r=await put(a.token,'att-x1',bytes);
    expect(r.status).toBe(200);expect(r.json.result).toMatchObject({status:'ok',rev:1});
    expect(r.json.usedBytes).toBe(3000);
    const pl=await call('/sync/pull',{token:a.token,body:{since:0}});
    const it=pl.json.items.find(i=>i.id==='att-x1');
    expect(it.kind).toBe('att');expect(it.size).toBe(3000);expect(it.blob).toBeUndefined();
    const g=await get(a.token,'att-x1');expect(g.status).toBe(200);expect([...g.buf]).toEqual([...bytes]);
    expect((await get(b.token,'att-x1')).status).toBe(404);          // autre compte : introuvable
    expect((await put(a.token,'att-x1',bytes)).json.result.status).toBe('conflict');   // sans baseRev
    const big=new Uint8Array(6000);                                   // quota de test : 8192 octets
    const q=await put(a.token,'att-x2',big);
    expect(q.status).toBe(403);expect(q.json.error).toBe('quota');expect(q.json.message).toMatch(/Mo par compte/);
    /* un marqueur de suppression libère la place */
    const d=await call('/sync/push',{token:a.token,body:{items:[{id:'att-x1',kind:'att',deleted:1,baseRev:1,updated:9}]}});
    expect(d.json.results[0].status).toBe('ok');expect(d.json.usedBytes).toBe(0);
    expect((await get(a.token,'att-x1')).status).toBe(404);
  });
});
