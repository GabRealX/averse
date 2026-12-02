/* Synchro par note : le serveur ne voit que des blobs opaques, un numéro de version et une date. */
import {b64url, unb64url, json, err, now, quotaBytes, wrapBytes, wrapText} from './util.js';

const MAX_ITEM=1_200_000;      /* octets décodés par élément */
const MAX_ITEMS=80;            /* par requête (limite des 50 requêtes D1 + batch) */
const CHUNK=400_000;           /* morceaux D1 largement sous 2 Mo / 100 paramètres */

function u8of(v){
  if(!v)return new Uint8Array();
  if(v instanceof Uint8Array)return v;
  if(v instanceof ArrayBuffer)return new Uint8Array(v);
  return new Uint8Array(v);
}

async function recount(db, accountId){
  const row=await db.prepare('SELECT COALESCE(SUM(size),0) AS u FROM items WHERE account_id=? AND deleted=0').bind(accountId).first();
  const used=+row.u||0;
  await db.prepare('UPDATE accounts SET used_bytes=? WHERE id=?').bind(used, accountId).run();
  return used;
}

export async function me(env, sess){
  const a=await env.DB.prepare('SELECT id,created,used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  if(!a)return err(401,'auth','Session invalide.');
  const keys=await env.DB.prepare('SELECT cred_id,prf,created FROM passkeys WHERE account_id=?').bind(sess.accountId).all();
  return json({
    accountId:a.id, created:a.created,
    usedBytes:a.used_bytes||0, quotaBytes:quotaBytes(env),
    passkeys:(keys.results||[]).map(k=>({id:k.cred_id,prf:!!k.prf,created:k.created}))
  });
}

export async function putWrap(env, sess, body){
  const kind=String(body&&body.kind||'');
  if(!['prf','recovery','device'].includes(kind))return err(400,'wrap','Type de clé inconnu.');
  const lookup=String(body.lookup||'');
  if(kind==='recovery'&&lookup.length<16)return err(400,'wrap','Identifiant de récupération manquant.');
  let blob;try{blob=wrapBytes(body.blob);}catch(e){return err(400,'wrap','Coffre invalide.');}
  if(blob.length>16000)return err(400,'wrap','Coffre trop grand.');
  await env.DB.prepare('INSERT INTO wraps(account_id,kind,lookup,blob,updated) VALUES(?,?,?,?,?) ON CONFLICT(account_id,kind,lookup) DO UPDATE SET blob=excluded.blob, updated=excluded.updated')
    .bind(sess.accountId, kind, lookup, blob, now()).run();
  return json({ok:true});
}

export async function getWraps(env, sess){
  const rows=await env.DB.prepare('SELECT kind,lookup,blob,updated FROM wraps WHERE account_id=?').bind(sess.accountId).all();
  return json({wraps:(rows.results||[]).map(r=>({
    kind:r.kind, lookup:r.lookup,
    blob:wrapText(r.blob), updated:r.updated
  }))});
}

async function loadChunks(db, accountId, itemId, nchunks){
  const rows=await db.prepare('SELECT n,data FROM chunks WHERE account_id=? AND item_id=? ORDER BY n').bind(accountId,itemId).all();
  const list=rows.results||[];
  if(!list.length)return '';
  let total=0;const parts=list.map(r=>{const u=u8of(r.data);total+=u.length;return u;});
  const out=new Uint8Array(total);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}
  return wrapText(out);
}

export async function pull(env, sess, body){
  const since=Math.max(0, +(body&&body.since||0));
  const limit=Math.min(200, Math.max(1, +(body&&body.limit||100)));
  const rows=await env.DB.prepare('SELECT id,kind,rev,updated,deleted,size,nchunks FROM items WHERE account_id=? AND updated>? ORDER BY updated,id LIMIT ?')
    .bind(sess.accountId, since, limit).all();
  const items=[];
  for(const r of rows.results||[]){
    const it={id:r.id,kind:r.kind,rev:r.rev,updated:r.updated,deleted:!!r.deleted,size:r.size};
    if(!r.deleted&&r.nchunks)it.blob=await loadChunks(env.DB, sess.accountId, r.id, r.nchunks);
    items.push(it);
  }
  const a=await env.DB.prepare('SELECT used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  return json({items, usedBytes:a&&a.used_bytes||0, quotaBytes:quotaBytes(env), serverTime:now()});
}

function split(buf){
  const u=u8of(buf), parts=[];
  for(let i=0;i<u.length;i+=CHUNK)parts.push(u.subarray(i,i+CHUNK));
  return parts.length?parts:[new Uint8Array(0)];
}

export async function push(env, sess, body){
  const list=body&&Array.isArray(body.items)?body.items:[];
  if(list.length>MAX_ITEMS)return err(400,'too_many','Trop d\'éléments dans cette requête.');
  const quota=quotaBytes(env);
  const acc=await env.DB.prepare('SELECT used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  if(!acc)return err(401,'auth','Session invalide.');
  let used=acc.used_bytes||0;
  const results=[], conflicts=[];
  for(const it of list){
    const id=String(it.id||'');
    const kind=String(it.kind||'note');
    if(!id||id.length>80){results.push({id,error:'id'});continue;}
    if(!['note','att','tpl','meta'].includes(kind)){results.push({id,error:'kind'});continue;}
    const rev=+it.rev||0;
    const updated=+it.updated||now();
    const deleted=it.deleted?1:0;
    let blob=null;
    if(!deleted&&it.blob){
      try{blob=String(it.blob).includes('.')?wrapBytes(it.blob):unb64url(it.blob);}catch(e){results.push({id,error:'blob'});continue;}
      if(blob.length>MAX_ITEM){results.push({id,error:'too_large'});continue;}
    }
    const cur=await env.DB.prepare('SELECT rev,updated,deleted,size FROM items WHERE account_id=? AND id=?').bind(sess.accountId,id).first();
    const base=it.baseRev!=null?+it.baseRev:null;
    if(cur&&base!=null&&cur.rev!==base){
      /* conflit : on renvoie la version du serveur, on n'écrase pas */
      const blobSrv=cur.deleted?null:await loadChunks(env.DB,sess.accountId,id,0);
      conflicts.push({id,kind,server:{rev:cur.rev,updated:cur.updated,deleted:!!cur.deleted,blob:blobSrv}, client:{rev,updated,deleted:!!deleted,blob:it.blob||null}});
      results.push({id,status:'conflict',rev:cur.rev});
      continue;
    }
    const newSize=deleted?0:(blob?blob.length:(cur&&cur.size||0));
    const oldSize=cur&&!cur.deleted?cur.size:0;
    const next=used-oldSize+newSize;
    if(next>quota){
      return err(403,'quota','Espace plein : '+(Math.round(quota/1024/1024))+' Mo par compte.',{usedBytes:used,quotaBytes:quota,id});
    }
    const parts=deleted?[]:split(blob||new Uint8Array(0));
    const stmts=[
      env.DB.prepare('DELETE FROM chunks WHERE account_id=? AND item_id=?').bind(sess.accountId,id),
      env.DB.prepare('INSERT INTO items(id,account_id,kind,rev,updated,deleted,size,nchunks) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account_id,id) DO UPDATE SET kind=excluded.kind, rev=excluded.rev, updated=excluded.updated, deleted=excluded.deleted, size=excluded.size, nchunks=excluded.nchunks')
        .bind(id,sess.accountId,kind,rev||((cur&&cur.rev||0)+1),updated,deleted,newSize,parts.length)
    ];
    parts.forEach((p,i)=>{stmts.push(env.DB.prepare('INSERT INTO chunks(account_id,item_id,n,data) VALUES(?,?,?,?)').bind(sess.accountId,id,i,p));});
    await env.DB.batch(stmts);
    used=next;
    results.push({id,status:'ok',rev:rev||((cur&&cur.rev||0)+1)});
  }
  used=await recount(env.DB, sess.accountId);
  return json({results, conflicts, usedBytes:used, quotaBytes:quota, serverTime:now()});
}
